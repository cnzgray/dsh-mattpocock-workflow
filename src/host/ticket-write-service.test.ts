/**
 * 工单属性写与评论：标题 / 正文补丁的最终状态语义、评论独立方法、能力位与错误映射。
 */
import { describe, expect, it } from 'vitest'

import type { TicketDetail, TicketPatch, TicketReference, Tracker } from '../core/ticket.ts'
import { TrackerError } from '../core/tracker-error.ts'
import type { BackendKind } from '../protocol/backend.ts'
import { LOG_EVENTS } from '../protocol/log-events.ts'
import type { RpcResult } from '../protocol/tracker.ts'
import type { ResolvedBackend } from './backend-resolver.ts'
import { createTicketService, type TicketService } from './ticket-service.ts'

const ROOT = '/workspace'
const REF: TicketReference = { ref: '#25', number: 25 }

interface LogRecord {
  readonly level: string
  readonly event: string
  readonly fields: Record<string, unknown>
}

function serviceWith(
  options: {
    readonly kind?: BackendKind
    readonly commentError?: Error
    readonly supportComment?: boolean
  } = {},
): {
  readonly service: TicketService
  readonly commentCalls: (readonly [string, TicketReference, string])[]
  readonly updateCalls: (readonly [string, TicketReference, TicketPatch])[]
  readonly logs: LogRecord[]
} {
  const kind = options.kind ?? 'github'
  const commentCalls: (readonly [string, TicketReference, string])[] = []
  const updateCalls: (readonly [string, TicketReference, TicketPatch])[] = []
  const logs: LogRecord[] = []
  const tracker: Tracker = {
    fetchSnapshot: () => Promise.reject(new Error('未使用')),
    fetchDetail: () =>
      Promise.resolve({
        ref: REF.ref,
        number: REF.number,
        title: '工单详情视图',
        state: 'open',
        author: 'dave',
        body: '正文',
        uploadsBaseUrl: null,
        labels: [],
        assignees: [],
        comments: [],
        url: null,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-02T00:00:00Z',
      } satisfies TicketDetail),
    updateTicket: (workspaceRoot, reference, patch) => {
      updateCalls.push([workspaceRoot, reference, patch])
      return Promise.resolve()
    },
    ...(options.supportComment === false
      ? {}
      : {
          createComment: (workspaceRoot: string, reference: TicketReference, body: string) => {
            commentCalls.push([workspaceRoot, reference, body])
            return options.commentError === undefined
              ? Promise.resolve()
              : Promise.reject(options.commentError)
          },
        }),
  }
  const resolved: ResolvedBackend = {
    kind,
    tracker,
    choice: { kind, source: kind === 'markdown' ? 'no-remote' : 'remote' },
    address: kind === 'markdown' ? undefined : { host: 'github.com', path: 'cnzgray/repo' },
  }
  return {
    service: createTicketService({
      resolve: () => Promise.resolve(resolved),
      now: () => 1_000,
      log: (level, event, fields) => {
        logs.push({ level, event, fields: { ...fields } })
      },
    }),
    commentCalls,
    updateCalls,
    logs,
  }
}

function unwrap(result: RpcResult<unknown>): unknown {
  expect(result.ok).toBe(true)
  if (!result.ok) throw new Error(result.error.message)
  return result.result
}

describe('工单属性写服务', () => {
  it('只有属性写能力时评论位为 false，标题正文位仍为 true', async () => {
    const { service } = serviceWith({ supportComment: false })

    const result = unwrap(await service.handle('ticket.get', { workspaceRoot: ROOT, ...REF }))

    expect(result).toMatchObject({ capabilities: { title: true, body: true, comment: false } })
  })

  it('标题与正文作为最终状态透传，空正文表示清空', async () => {
    const { service, updateCalls } = serviceWith()

    const result = unwrap(
      await service.handle('ticket.update', {
        workspaceRoot: ROOT,
        ...REF,
        patch: { title: '新标题', body: '' },
      }),
    )

    expect(result).toEqual({ applied: true })
    expect(updateCalls).toEqual([[ROOT, REF, { title: '新标题', body: '' }]])
  })
})

describe('工单评论服务', () => {
  it('把评论正文转给适配器并返回 created', async () => {
    const { service, commentCalls, logs } = serviceWith()

    const result = unwrap(
      await service.handle('ticket.comment', {
        workspaceRoot: ROOT,
        ...REF,
        body: '补充一条结论',
      }),
    )

    expect(result).toEqual({ created: true })
    expect(commentCalls).toEqual([[ROOT, REF, '补充一条结论']])
    expect(logs.at(-1)).toMatchObject({
      level: 'info',
      event: LOG_EVENTS.ticket,
      fields: { result: 'ok', action: 'comment', backend: 'github' },
    })
    expect(logs.at(-1)?.fields).not.toHaveProperty('body')
  })

  it.each([
    ['缺少正文', {}],
    ['正文为空', { body: '   ' }],
    ['正文不是字符串', { body: 1 }],
  ] as const)('%s 时返回 invalid-params，不调用适配器', async (_label, extra) => {
    const { service, commentCalls } = serviceWith()

    await expect(
      service.handle('ticket.comment', { workspaceRoot: ROOT, ...REF, ...extra }),
    ).resolves.toMatchObject({ ok: false, error: { code: 'invalid-params' } })
    expect(commentCalls).toEqual([])
  })

  it('后端不实现评论能力时返回 capability-unsupported', async () => {
    const { service, commentCalls } = serviceWith({ kind: 'markdown', supportComment: false })

    const result = await service.handle('ticket.comment', {
      workspaceRoot: ROOT,
      ...REF,
      body: '补充一条结论',
    })

    expect(result).toMatchObject({ ok: false, error: { code: 'capability-unsupported' } })
    if (!result.ok) expect(result.error.message).toContain('本地')
    expect(commentCalls).toEqual([])
  })

  it('跨仓库引用不发表评论', async () => {
    const { service, commentCalls } = serviceWith({ kind: 'gitea' })

    await expect(
      service.handle('ticket.comment', {
        workspaceRoot: ROOT,
        ref: 'other/repo#25',
        number: 25,
        repository: 'other/repo',
        body: '补充一条结论',
      }),
    ).resolves.toMatchObject({ ok: false, error: { code: 'capability-unsupported' } })
    expect(commentCalls).toEqual([])
  })

  it('适配器失败时返回后端错误码并记日志', async () => {
    const failed = serviceWith({ commentError: new TrackerError('gh-missing', '未找到 gh 命令。') })

    await expect(
      failed.service.handle('ticket.comment', {
        workspaceRoot: ROOT,
        ...REF,
        body: '补充一条结论',
      }),
    ).resolves.toEqual({
      ok: false,
      error: { code: 'gh-missing', message: '未找到 gh 命令。' },
    })
    expect(failed.logs.at(-1)).toMatchObject({
      level: 'warn',
      event: LOG_EVENTS.ticket,
      fields: { result: 'error', action: 'comment', code: 'gh-missing' },
    })
  })
})
