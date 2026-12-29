/**
 * 服务端插件入口。DSH 把包模块当 Cordis 插件加载：具名 `name` / `inject` / `apply` 是文档化形态，
 * 不依赖 Loader 的 `unwrapExports` 兼容路径。inject 里列出的服务就绪后才调用 apply。
 * 这里只做组装：工单规则在 core，各后端读取在 adapters，RPC 契约在 protocol。
 *
 * 每个 `ctx.get` 都做存在性检查：DSH 版本不同或某个服务缺失时，
 * 插件降级并记日志，而不是抛错让整个客户端加载失败。
 */
import { createNodeEnvFiles } from '../adapters/fs/env-files.ts'
import { createNodeSnapshotStore } from '../adapters/fs/snapshot-store.ts'
import { createGiteaEnvProbe } from '../adapters/gitea/env.ts'
import { createGithubEnvProbe } from '../adapters/github/env.ts'
import { createGitlabEnvProbe } from '../adapters/gitlab/env.ts'
import { createLocalIssuesProbe } from '../adapters/markdown/env.ts'
import { createNodeWorkspaceFiles } from '../adapters/markdown/files.ts'
import type { CommandRunner } from '../core/ticket.ts'
import { HOST_CAPABILITY_IDS, type CapabilityDiagnostic } from '../protocol/env-check.ts'
import { TRACKER_LABELS } from '../protocol/labels.ts'
import { RPC_METHODS, RPC_PATH } from '../protocol/tracker.ts'
import { createBackendResolver } from './backend-resolver.ts'
import {
  readConnection,
  readContextRoot,
  readSkills,
  readSubprocess,
  readTimer,
  type DshContext,
  type DshLogger,
  type TimerLike,
} from './dsh-types.ts'
import { createEnvCheckService, type SkillCatalog } from './env-check-service.ts'
import { createProbeDeadline, ENV_PROBE_TIMEOUT_MS } from './probe-deadline.ts'
import type { LogSink } from './log.ts'
import { createRpcFetchHandler, type RpcHandler } from './rpc-http.ts'
import { createSnapshotService } from './snapshot-service.ts'
import { createTicketService } from './ticket-service.ts'
import { createCommandRunner } from './subprocess-runner.ts'
import { registerWorkflowCommands } from './workflow-commands.ts'

const PLUGIN_NAME = '@cnzgray/dsh-mattpocock-workflow'

/** 插件名：Cordis 用它标记插件条目。 */
export const name = PLUGIN_NAME

/** 硬依赖：命令执行服务就绪后挂载，计时服务有新旧两种名称。 */
export const inject: string[] = ['subprocess']

// 同一宿主重载插件时也必须等旧路由按路径删除完毕。
const releasing = new WeakMap<object, Promise<void>>()

/**
 * 挂载插件。inject 列出的服务就绪后由 Cordis 调用。
 * @param rawCtx - 宿主上下文；按 dsh-types 里的窄接口逐个读取。
 */
export function apply(rawCtx: unknown): void {
  const ctx = rawCtx as DshContext
  const logger = ctx.logger(PLUGIN_NAME)

  // 插件命令是插件自带的内嵌技能：技能服务就绪后注册，缺失时只降级。
  if (ctx.get('skills') === undefined) {
    logger.info('%s', 'skills 服务尚未就绪，插件命令等待注册。')
  }
  ctx.inject(['skills'], (scope) => {
    registerWorkflowCommands(scope, logger)
  })

  watchRpc(ctx, logger)
}

function watchRpc(scope: DshContext, logger: DshLogger): void {
  // 两种注入可同时成立。只有最后一个作用域退出才撤销共享路由。
  const providers = new Set<symbol>()
  let dispose: (() => Promise<void>) | undefined
  for (const key of ['std:timer', 'timer']) {
    scope.inject(['connection', key], (child) => {
      if (!readTimer(child.get(key))) return
      const token = Symbol(key)
      providers.add(token)
      child.effect(() => () => {
        providers.delete(token)
        if (providers.size) return
        const release = dispose
        dispose = undefined
        return release?.()
      })
      register()
    })
  }

  function register(): void {
    if (dispose || !providers.size) return
    const connection = readConnection(scope.get('connection'))
    if (connection === undefined) {
      logger.warn('%s', 'connection 服务不可用，工单 RPC 未注册。')
      return
    }

    const owner = readContextRoot(scope) ?? connection
    const pending = releasing.get(owner)
    if (pending) {
      void pending.then(register)
      return
    }

    const subprocess = readSubprocess(scope.get('subprocess'))
    if (subprocess === undefined || !readHostTimer(scope)) {
      logger.warn('%s', 'subprocess 或 timer 服务不可用，工单 RPC 未注册。')
      return
    }

    // 路由和在途超时归插件作用域所有，切换服务时无需重建路由。
    const timer = liveTimer(scope)
    const rpc = createRpcHandler(
      scope,
      createCommandRunner(subprocess, timer),
      timer,
      createLog(logger),
    )

    try {
      const handle = createRpcFetchHandler(rpc)
      let active = true
      const release = connection.fetch.register({
        path: RPC_PATH,
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: (request) =>
          active ? handle(request) : Promise.resolve(new Response(null, { status: 503 })),
      })
      dispose = () => {
        active = false
        const task = Promise.resolve()
          .then(release)
          .catch((error: unknown) => {
            logger.error('%s %o', '工单 RPC 清理失败：', error)
          })
          .finally(() => releasing.delete(owner))
        releasing.set(owner, task)
        return task
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      logger.error('%s %s', '工单 RPC 注册失败：', reason)
      return
    }
    logger.info('%s %s', '工单 RPC 已注册：', RPC_PATH)
  }
}

/**
 * 组装快照与环境检查两个服务，并按方法名分发。
 * @param scope - connection 就绪后的宿主上下文。
 * @param run - 注入式命令执行器。
 * @param timer - 计时服务，用于探测超时。
 * @param log - 日志出口。
 * @returns RPC 处理器。
 */
function createRpcHandler(
  scope: DshContext,
  run: CommandRunner,
  timer: TimerLike,
  log: LogSink,
): RpcHandler {
  const now = (): number => Date.now()
  const workspaceFiles = createNodeWorkspaceFiles()
  const resolve = createBackendResolver({ run, now, files: workspaceFiles })
  // 环境检查每次都重新探测后端：刚装好 glab / tea 或刚加上远端时要能马上看到变化。
  const resolveFresh = createBackendResolver({ run, now, files: workspaceFiles, cache: false })
  // 本地快照库：跨进程保存最近一次成功拉取的工单数据，宿主重启后面板仍能先出数据。
  const store = createNodeSnapshotStore()

  const snapshot = createSnapshotService({ resolve, now, labels: TRACKER_LABELS, log, store })
  const ticket = createTicketService({ resolve, now, log, store })
  const envCheck = createEnvCheckService({
    resolve: resolveFresh,
    github: createGithubEnvProbe({ run }),
    gitlab: createGitlabEnvProbe({ run }),
    gitea: createGiteaEnvProbe({ run }),
    files: createNodeEnvFiles(),
    localIssues: createLocalIssuesProbe({ files: workspaceFiles }),
    skills: createSkillCatalog(scope),
    capabilities: () => readHostCapabilities(scope),
    now,
    deadline: createProbeDeadline(timer, ENV_PROBE_TIMEOUT_MS),
    log,
  })

  return {
    handle: (method, params) => {
      if (method === RPC_METHODS.envCheck) return envCheck.handle(method, params)
      if (method === RPC_METHODS.snapshotCache) return snapshot.cache(params)
      if (method === RPC_METHODS.snapshotRefresh) return snapshot.refresh(params)
      // 工单方法整体按前缀路由：新增方法只开工单服务一处，不再维护第二份白名单。
      if (method.startsWith('ticket.')) return ticket.handle(method, params)
      return snapshot.handle(method, params)
    },
  }
}

function createLog(logger: DshLogger): LogSink {
  return (level, event, fields) => {
    try {
      logger[level]('%s %o', event, fields)
    } catch (logError) {
      // 日志出口失败不能影响 RPC 响应，但也不能静默吞掉。
      console.error(`[${PLUGIN_NAME}] 日志写入失败`, logError)
    }
  }
}

function createSkillCatalog(scope: DshContext): SkillCatalog {
  return {
    async names(workspaceRoot) {
      const registry = readSkills(scope.get('skills'))
      if (registry === undefined) throw new Error('skills 服务不可用')
      const skills = await registry.list({ cwd: workspaceRoot })
      return skills.map((skill) => skill.name)
    },
  }
}

function liveTimer(scope: DshContext): TimerLike {
  return {
    timeout(callback, delay) {
      const current = readHostTimer(scope)
      if (!current) throw new Error('计时服务不可用')
      return current.timeout(callback, delay)
    },
  }
}

function readHostTimer(scope: DshContext): TimerLike | undefined {
  return readTimer(scope.get('std:timer')) ?? readTimer(scope.get('timer'))
}

function readHostCapabilities(scope: DshContext): readonly CapabilityDiagnostic[] {
  const services = {
    subprocess: readSubprocess(scope.get('subprocess')),
    timer: readHostTimer(scope),
    connection: readConnection(scope.get('connection')),
    skills: readSkills(scope.get('skills')),
  }
  return HOST_CAPABILITY_IDS.map((id) => ({
    id,
    category: 'host-service' as const,
    status: services[id] === undefined ? 'missing' : 'present',
  }))
}
