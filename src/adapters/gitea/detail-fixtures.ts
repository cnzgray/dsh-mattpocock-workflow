/**
 * Gitea 详情与变更的测试夹具：一个会真正落地 tea issues edit / close / reopen / comments API 的假后端。
 */
import type { CommandRunner, Tracker } from '../../core/ticket.ts'
import { CommandError } from '../../core/tracker-error.ts'
import {
  GITEA_ASSIGNEES_OUTPUT,
  GITEA_COMMENTS,
  GITEA_LABEL_PAGES,
  GITEA_REMOTES_OUTPUT,
  GITEA_REPO_PERMISSION_OUTPUT,
  apiCall,
  failedApiCall,
  giteaComment,
  giteaIssueDetail,
  includeHeaders,
  type RecordedApiCall,
} from './fixtures.ts'
import { NOW } from './tracker-test-support.ts'
import { createGiteaTracker } from './tracker.ts'

export const GITEA_REPO = 'cnzgray/dsh-workflow'

interface MutableGiteaIssue {
  labels: string[]
  assignees: string[]
  state: 'open' | 'closed'
  title?: string
  body?: string
  comments?: readonly Record<string, unknown>[]
  /** 删除后详情按 404 处理。 */
  deleted?: boolean
  /** 仓库权限里的 `permissions.admin`；默认是管理员。 */
  admin?: boolean
}

function giteaDetailCall(issue: MutableGiteaIssue): RecordedApiCall {
  return apiCall(
    giteaIssueDetail({
      number: 15,
      title: issue.title ?? '右侧栏任务面板 MVP',
      state: issue.state,
      labels: issue.labels,
      assignees: issue.assignees,
      body: issue.body ?? '## 目标\n\n在面板里看工单。',
    }),
  )
}

/** 一个会真正落地 `tea issues edit` / `close` / `reopen` 的假后端。 */
function mutableGiteaRunner(issue: MutableGiteaIssue): {
  readonly runner: CommandRunner
  readonly calls: string[][]
} {
  const calls: string[][] = []
  const runner: CommandRunner = (command, args, options) => {
    calls.push([command, ...args])
    if (command === 'git') return Promise.resolve({ stdout: GITEA_REMOTES_OUTPUT, stderr: '' })
    if (args[0] === 'api') {
      const method = args[2] === '--method' ? args[3] : undefined
      const endpoint = method === undefined ? (args[2] ?? '') : (args[args.length - 1] ?? '')
      return Promise.resolve(apiResult(endpoint, issue, method, options?.stdin))
    }

    if (args[1] === 'edit') {
      applyGiteaEdit(issue, args, options)
      return Promise.resolve({ stdout: '', stderr: '' })
    }
    if (args[1] === 'close') {
      issue.state = 'closed'
      return Promise.resolve({ stdout: '', stderr: '' })
    }
    if (args[1] === 'reopen') {
      issue.state = 'open'
      return Promise.resolve({ stdout: '', stderr: '' })
    }
    return Promise.reject(
      new CommandError('failed', 'unexpected', `unexpected tea ${args.join(' ')}`, 1),
    )
  }
  return { runner, calls }
}

function apiResult(
  endpoint: string,
  issue: MutableGiteaIssue,
  method?: string,
  stdin?: string,
): RecordedApiCall {
  if (method === 'DELETE') {
    issue.deleted = true
    return { stdout: '', stderr: includeHeaders({ status: 204 }) }
  }
  if (endpoint === '/user') return apiCall({ login: 'me' })
  if (endpoint === `/repos/${GITEA_REPO}`) {
    return issue.admin === false
      ? apiCall({ permissions: { admin: false } })
      : GITEA_REPO_PERMISSION_OUTPUT
  }

  const labelPage = /\/labels\?[^#]*page=(\d+)/.exec(endpoint)
  if (labelPage !== null) {
    return GITEA_LABEL_PAGES.get(Number(labelPage[1])) ?? apiCall([], 4)
  }
  if (endpoint === `/repos/${GITEA_REPO}/assignees`) return GITEA_ASSIGNEES_OUTPUT

  if (method === 'POST' && endpoint.endsWith('/comments')) {
    const comments = issue.comments ?? GITEA_COMMENTS
    const comment = giteaComment({
      id: comments.length + 1,
      login: 'me',
      body: stdin ?? '',
      createdAt: '2026-11-13T11:00:00Z',
    })
    issue.comments = [...comments, comment]
    return apiCall(comment)
  }
  if (endpoint.includes('/comments?')) {
    const comments = issue.comments ?? GITEA_COMMENTS
    return apiCall(comments, comments.length)
  }
  if (endpoint === `/repos/${GITEA_REPO}/issues/15`) {
    if (issue.deleted === true) return failedApiCall(404, 'Not Found')
    return giteaDetailCall(issue)
  }
  throw new CommandError('failed', 'unexpected', `unexpected endpoint ${endpoint}`, 1)
}

function applyGiteaEdit(
  issue: MutableGiteaIssue,
  args: readonly string[],
  options?: { readonly stdin?: string },
): void {
  for (let index = 3; index + 1 < args.length; index += 2) {
    const flag = args[index]
    const value = args[index + 1] ?? ''
    if (flag === '--title') issue.title = value
    if (flag === '--description-file') issue.body = options?.stdin ?? ''
    if (flag === '--add-labels') {
      issue.labels = unique([...issue.labels, ...value.split(',')])
    }
    if (flag === '--remove-labels') {
      const removed = value.split(',')
      issue.labels = issue.labels.filter((label) => !removed.includes(label))
    }
    if (flag === '--set-assignees') {
      issue.assignees = value.split(',').filter((login) => login.length > 0)
    }
  }
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)]
}

export function mutableGiteaTracker(issue: MutableGiteaIssue): {
  readonly tracker: Tracker
  readonly calls: string[][]
} {
  const recorded = mutableGiteaRunner(issue)
  return {
    tracker: createGiteaTracker({ run: recorded.runner, now: () => NOW }),
    calls: recorded.calls,
  }
}
