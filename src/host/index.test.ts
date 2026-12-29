import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RPC_PATH } from '../protocol/tracker.ts'
import type { ConnectionRouteLike, DshContext } from './dsh-types.ts'
import { apply, inject } from './index.ts'

let workspaceRoot: string
beforeEach(async () => {
  workspaceRoot = await mkdtemp(join(tmpdir(), 'workflow-host-'))
  vi.stubEnv('DSH_HOME', workspaceRoot)
})
afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(workspaceRoot, { recursive: true, force: true })
})

function timer() {
  return { timeout: vi.fn(() => () => undefined) }
}

function host(release?: Promise<unknown>) {
  const services = new Map<string, unknown>()
  const spawn = vi.fn(() => ({ collected: {}, done: Promise.resolve({ exitCode: 0 }) }))
  services.set('subprocess', {
    resolveExecutable: (command: string) => Promise.resolve(command),
    spawn,
  })
  const routes = new Map<string, ConnectionRouteLike>()
  const register = vi.fn((route: ConnectionRouteLike) => {
    if (routes.has(route.path)) throw new Error('重复注册')
    routes.set(route.path, route)
    return async () => {
      if (release) await release
      routes.delete(route.path)
    }
  })
  const connection = { fetch: { register } }
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  // 每个注入都有自己的作用域。撤销时先让服务不可见，再执行作用域清理。
  type Dispose = () => void | Promise<void>
  const watchers = new Set<(changed?: string) => void>()
  function context(cleanups: Dispose[]): DshContext {
    return {
      root: services,
      logger: () => logger,
      get: (key) => services.get(key),
      inject(deps, setup) {
        let active: Dispose[] | undefined
        async function stop() {
          const previous = active
          active = undefined
          if (previous)
            await Promise.all(previous.reverse().map((dispose) => Promise.resolve(dispose())))
        }
        function update(changed?: string) {
          if (!deps.every((key) => services.has(key))) {
            void stop()
          } else if (!active) {
            active = []
            setup(context(active))
          } else if (changed && deps.includes(changed)) {
            // 重复就绪通知也调用注册回调，撤销时清理每一次通知。
            setup(context(active))
          }
        }
        watchers.add(update)
        cleanups.push(() => {
          watchers.delete(update)
          return stop()
        })
        update()
      },
      effect(setup) {
        cleanups.push(setup())
      },
    }
  }
  function load() {
    const cleanups: Dispose[] = []
    context(cleanups).inject(inject, apply)
    return () => Promise.all(cleanups.map((dispose) => Promise.resolve(dispose())))
  }
  function provide(key: string, value?: unknown) {
    if (value === undefined) services.delete(key)
    else services.set(key, value)
    for (const update of watchers) update(key)
  }
  async function request(method: string) {
    const route = routes.get(RPC_PATH)
    if (!route) return new Response(null, { status: 404 })
    return route.fetch(
      new Request('http://localhost' + RPC_PATH, {
        method: 'POST',
        body: JSON.stringify({ method, params: { workspaceRoot } }),
      }),
    )
  }
  return { spawn, services, provide, connection, load, request, register, logger, routes }
}

it.each(['std:timer', 'timer'])('仅提供 %s 时可读取 Markdown 快照', async (key) => {
  const h = host()
  const clock = timer()
  h.services.set(key, clock).set('connection', h.connection)
  h.load()
  const response = await h.request('snapshot.get')
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ ok: true, result: { backend: 'markdown' } })
  const env = await h.request('env.check')
  expect(await env.json()).toMatchObject({
    ok: true,
    result: {
      capabilities: expect.arrayContaining([
        { id: 'timer', category: 'host-service', status: 'present' },
      ]) as unknown,
    },
  })
  expect(clock.timeout).toHaveBeenCalledWith(expect.any(Function), 30_000)
})

it('两种计时器共存时优先新名，环境探测保留超时保护', async () => {
  const h = host()
  const legacy = timer()
  const current = timer()
  h.services.set('timer', legacy).set('std:timer', current).set('connection', h.connection)
  h.load()
  expect(h.register).toHaveBeenCalledTimes(1)
  const response = await h.request('env.check')
  expect(await response.json()).toMatchObject({ ok: true })
  expect(current.timeout).toHaveBeenCalledWith(expect.any(Function), 10_000)
  expect(legacy.timeout).not.toHaveBeenCalled()
})

it.each(['timer', 'std:timer'])(
  '连接先到时等待 %s，计时器撤销后停止服务并支持恢复',
  async (key) => {
    const h = host()
    const register = vi.fn(() => () => undefined)
    h.services.set('skills', { list: () => Promise.resolve([]), register })
    const unload = h.load()
    expect(register).toHaveBeenCalled()
    h.provide('connection', h.connection)
    expect(h.routes.size).toBe(0)
    h.provide(key, timer())
    expect(h.routes.size).toBe(1)
    h.provide(key)
    await vi.waitFor(() => {
      expect(h.routes.size).toBe(0)
    })
    h.provide(key, timer())
    await vi.waitFor(() => {
      expect(h.routes.size).toBe(1)
    })
    await unload()
    expect(h.routes.size).toBe(0)
  },
)

it('旧计时器先到，新服务接管并在撤销后回退，连接重建时只有一个有效注册', async () => {
  const h = host()
  const legacy = timer()
  const current = timer()
  h.load()
  h.provide('timer', legacy)
  expect(h.routes.size).toBe(0)
  h.provide('connection', h.connection)
  h.provide('std:timer', current)
  h.provide('std:timer', current)
  h.provide('connection', h.connection)
  await h.request('env.check')
  expect(current.timeout).toHaveBeenCalled()
  expect(legacy.timeout).not.toHaveBeenCalled()
  h.provide('std:timer')
  await h.request('snapshot.get')
  expect(legacy.timeout).toHaveBeenCalled()
  expect(h.register).toHaveBeenCalledTimes(1)
  h.provide('connection')
  await vi.waitFor(() => {
    expect(h.routes.size).toBe(0)
  })
  h.provide('connection', h.connection)
  await vi.waitFor(() => {
    expect(h.routes.size).toBe(1)
  })
  expect(h.logger.error).not.toHaveBeenCalled()
})

it.each(['connection', 'timer', 'plugin'])(
  '%s 在异步清理完成前重载，旧路由失效且不会删除新路由',
  async (key) => {
    const gate = Promise.withResolvers<undefined>()
    const h = host(gate.promise)
    h.services.set('timer', timer()).set('connection', h.connection)
    const unload = h.load()
    if (key === 'plugin') {
      void unload()
      h.load()
    } else {
      h.provide(key)
      h.provide(key, key === 'timer' ? timer() : h.connection)
    }
    expect(h.register).toHaveBeenCalledTimes(1)
    expect((await h.request('snapshot.get')).ok).toBe(false)
    gate.resolve(undefined)
    await vi.waitFor(() => {
      expect(h.register).toHaveBeenCalledTimes(2)
    })
    expect(await (await h.request('snapshot.get')).json()).toMatchObject({ ok: true })
    expect(h.logger.error).not.toHaveBeenCalled()
  },
)

it('不可用的新计时器不会放行命令或遮蔽旧计时器，诊断按可用性报告', async () => {
  const h = host()
  h.services.set('connection', h.connection).set('skills', {}).set('std:timer', {})
  h.load()
  expect(h.routes.size).toBe(0)
  const legacy = timer()
  h.provide('timer', legacy)
  const env = await h.request('env.check')
  expect(legacy.timeout).toHaveBeenCalled()
  expect(await env.json()).toMatchObject({
    ok: true,
    result: {
      capabilities: [
        { id: 'subprocess', status: 'present' },
        { id: 'timer', status: 'present' },
        { id: 'connection', status: 'present' },
        { id: 'skills', status: 'missing' },
      ],
    },
  })
})

it('环境检查读取请求体时撤销唯一计时器，不泄漏拒绝或执行无超时命令，重供后恢复', async () => {
  const h = host()
  h.services.set('connection', h.connection).set('std:timer', timer())
  const unload = h.load()
  const route = h.routes.get(RPC_PATH)
  if (!route) throw new Error('未注册 RPC')
  const request = new Request('http://localhost' + RPC_PATH, {
    method: 'POST',
    body: JSON.stringify({ method: 'env.check', params: { workspaceRoot } }),
  })
  const unhandled = vi.fn()
  process.on('unhandledRejection', unhandled)
  try {
    const pending = route.fetch(request)
    expect(request.bodyUsed).toBe(true)
    h.provide('std:timer')
    const response = await pending
    expect(await response.json()).toMatchObject({ ok: true, result: { backend: null } })
    await new Promise((resolve) => setImmediate(resolve))
    expect(h.spawn).not.toHaveBeenCalled()
    expect(unhandled).not.toHaveBeenCalled()
  } finally {
    process.off('unhandledRejection', unhandled)
  }
  const replacement = timer()
  h.provide('timer', replacement)
  const recovered = await h.request('env.check')
  expect(await recovered.json()).toMatchObject({ ok: true, result: { backend: 'markdown' } })
  expect(replacement.timeout).toHaveBeenCalledWith(expect.any(Function), 30_000)
  expect(h.spawn).toHaveBeenCalled()
  await unload()
})
