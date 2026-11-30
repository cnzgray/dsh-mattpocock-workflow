import { describe, expect, it } from 'vitest'

import { TrackerError } from '../../core/tracker-error.ts'
import { GH_ISSUES_OUTPUT } from './fixtures.ts'
import { parseIssueGraphql } from './graphql.ts'

/** 列表查询固定请求的末页分页信息。 */
const LAST_PAGE = { hasNextPage: false, endCursor: null }

describe('GraphQL 工单解析', () => {
  it('解析总数与每张票的字段', () => {
    const parsed = parseIssueGraphql(GH_ISSUES_OUTPUT)

    expect(parsed.total).toBe(30)
    expect(parsed.tickets).toHaveLength(5)
    expect(parsed.viewer).toBe('cnzgray')
    expect(parsed.tickets[0]).toEqual({
      ref: '#15',
      number: 15,
      title: '右侧栏任务面板 MVP',
      state: 'open',
      labels: ['enhancement', 'ready-for-agent'],
      author: {
        login: 'cnzgray',
        displayName: 'Cnzgray',
        avatarUrl: 'https://avatars.githubusercontent.com/u/1234?v=4',
      },
      assignees: [
        {
          login: 'alice',
          displayName: 'Alice',
          avatarUrl: 'https://avatars.githubusercontent.com/u/2?v=4',
        },
      ],
      createdAt: '2026-11-12T14:11:22Z',
      updatedAt: '2026-11-12T14:11:38Z',
      openBlockers: 0,
      excerpt: '目标 在右侧栏显示任务面板。',
      commentCount: 3,
    })
  })

  it('正文摘要与评论数缺失时省略字段', () => {
    const parsed = parseIssueGraphql(GH_ISSUES_OUTPUT)

    const bare = parsed.tickets.find((ticket) => ticket.number === 9)
    expect(bare?.excerpt).toBeUndefined()
    expect(bare?.commentCount).toBeUndefined()
    expect(Object.hasOwn(bare ?? {}, 'excerpt')).toBe(false)
    expect(Object.hasOwn(bare ?? {}, 'commentCount')).toBe(false)
    expect(parsed.tickets.find((ticket) => ticket.number === 12)?.commentCount).toBe(0)
  })

  it('把阻塞汇总映射成未关闭阻塞数', () => {
    const parsed = parseIssueGraphql(GH_ISSUES_OUTPUT)

    expect(parsed.tickets.find((ticket) => ticket.number === 16)?.openBlockers).toBe(1)
    expect(parsed.tickets.find((ticket) => ticket.number === 7)?.openBlockers).toBe(2)
  })

  it('缺少依赖汇总时按 0 处理', () => {
    const output = JSON.stringify({
      data: {
        repository: {
          issues: {
            totalCount: 1,
            pageInfo: LAST_PAGE,
            nodes: [
              {
                number: 1,
                title: '没有依赖',
                state: 'OPEN',
                createdAt: '2026-01-01T00:00:00Z',
                updatedAt: '2026-01-01T00:00:00Z',
                labels: { nodes: [] },
              },
            ],
          },
        },
      },
    })

    expect(parseIssueGraphql(output).tickets[0]?.openBlockers).toBe(0)
  })

  it('缺 viewer 时身份为 null，缺 assignees 时按空数组处理', () => {
    const output = JSON.stringify({
      data: {
        repository: {
          issues: {
            totalCount: 1,
            pageInfo: LAST_PAGE,
            nodes: [
              {
                number: 1,
                title: '没有身份字段',
                state: 'OPEN',
                createdAt: '2026-01-01T00:00:00Z',
                updatedAt: '2026-01-01T00:00:00Z',
              },
            ],
          },
        },
      },
    })

    const parsed = parseIssueGraphql(output)

    expect(parsed.viewer).toBeNull()
    expect(parsed.tickets[0]?.assignees).toEqual([])
    expect(parsed.tickets[0]?.excerpt).toBeUndefined()
    expect(parsed.tickets[0]?.commentCount).toBeUndefined()
  })

  it('分配人字段异常时跳过脏条目，不让整张列表失败', () => {
    const output = JSON.stringify({
      data: {
        viewer: { login: 'cnzgray' },
        repository: {
          issues: {
            totalCount: 1,
            pageInfo: LAST_PAGE,
            nodes: [
              {
                number: 1,
                title: '分配人字段脏了',
                state: 'OPEN',
                createdAt: '2026-01-01T00:00:00Z',
                updatedAt: '2026-01-01T00:00:00Z',
                assignees: { nodes: [{ login: 'alice' }, null, { login: '' }, { login: 7 }] },
              },
            ],
          },
        },
      },
    })

    expect(parseIssueGraphql(output).tickets[0]?.assignees).toEqual([
      { login: 'alice', displayName: null, avatarUrl: null },
    ])
  })

  it('缺少创建人时整张票仍然可用，创建人为 null', () => {
    const output = JSON.stringify({
      data: {
        repository: {
          issues: {
            totalCount: 1,
            pageInfo: LAST_PAGE,
            nodes: [
              {
                number: 1,
                title: '没有创建人',
                state: 'OPEN',
                createdAt: '2026-01-01T00:00:00Z',
                updatedAt: '2026-01-01T00:00:00Z',
                labels: { nodes: [] },
                author: null,
              },
            ],
          },
        },
      },
    })

    expect(parseIssueGraphql(output).tickets[0]?.author).toBeNull()
  })

  it('输出不是 JSON 时返回抓取失败', () => {
    expect(() => parseIssueGraphql('not json')).toThrow(TrackerError)
  })

  it('仓库不存在时返回抓取失败', () => {
    expect(() => parseIssueGraphql(JSON.stringify({ data: { repository: null } }))).toThrow(
      /找不到这个仓库/,
    )
  })

  it('缺少 totalCount 时返回数据格式错误，而不是静默当成已加载数', () => {
    const output = JSON.stringify({
      data: { repository: { issues: { nodes: [] } } },
    })

    expect(() => parseIssueGraphql(output)).toThrow(/totalCount/)
  })

  it('缺少 pageInfo 时返回数据格式错误，而不是静默当成末页', () => {
    const output = JSON.stringify({
      data: { repository: { issues: { totalCount: 0, nodes: [] } } },
    })

    expect(() => parseIssueGraphql(output)).toThrow(TrackerError)
    expect(() => parseIssueGraphql(output)).toThrow(/pageInfo/)
  })

  it('状态不是 open/closed 时返回数据格式错误', () => {
    const output = JSON.stringify({
      data: {
        repository: {
          issues: {
            totalCount: 1,
            pageInfo: LAST_PAGE,
            nodes: [
              {
                number: 1,
                title: '状态坏了',
                state: 'MERGED',
                createdAt: '2026-01-01T00:00:00Z',
                updatedAt: '2026-01-01T00:00:00Z',
              },
            ],
          },
        },
      },
    })

    expect(() => parseIssueGraphql(output)).toThrow(/状态不合法/)
  })

  it('阻塞数不是非负数时返回数据格式错误', () => {
    const output = JSON.stringify({
      data: {
        repository: {
          issues: {
            totalCount: 1,
            pageInfo: LAST_PAGE,
            nodes: [
              {
                number: 1,
                title: '阻塞数坏了',
                state: 'OPEN',
                createdAt: '2026-01-01T00:00:00Z',
                updatedAt: '2026-01-01T00:00:00Z',
                issueDependenciesSummary: { blockedBy: -1 },
              },
            ],
          },
        },
      },
    })

    expect(() => parseIssueGraphql(output)).toThrow(/blockedBy/)
  })

  it('同仓库父票存 #编号，跨仓库父票存完整引用', () => {
    const parsed = parseIssueGraphql(GH_ISSUES_OUTPUT)

    expect(parsed.tickets.find((ticket) => ticket.number === 16)?.parent).toBe('#15')
    expect(parsed.tickets.find((ticket) => ticket.number === 12)?.parent).toBe('other/repo#99')
  })

  it('父票为空或仓库不可见时按无父级处理', () => {
    const parsed = parseIssueGraphql(GH_ISSUES_OUTPUT)

    expect(
      Object.hasOwn(parsed.tickets.find((ticket) => ticket.number === 9) ?? {}, 'parent'),
    ).toBe(false)
    expect(
      Object.hasOwn(parsed.tickets.find((ticket) => ticket.number === 7) ?? {}, 'parent'),
    ).toBe(false)
  })

  it('响应没带当前仓库名时用调用方仓库判断同仓', () => {
    const output = JSON.stringify({
      data: {
        repository: {
          issues: {
            totalCount: 1,
            pageInfo: LAST_PAGE,
            nodes: [
              {
                number: 2,
                title: '子票',
                state: 'OPEN',
                createdAt: '2026-01-01T00:00:00Z',
                updatedAt: '2026-01-01T00:00:00Z',
                parent: {
                  number: 1,
                  repository: { nameWithOwner: 'CNZGRAY/dsh-mattpocock-workflow' },
                },
              },
            ],
          },
        },
      },
    })

    expect(parseIssueGraphql(output, 'cnzgray/dsh-mattpocock-workflow').tickets[0]?.parent).toBe(
      '#1',
    )
  })

  it('父票编号不合法时返回数据格式错误', () => {
    const output = JSON.stringify({
      data: {
        repository: {
          issues: {
            totalCount: 1,
            pageInfo: LAST_PAGE,
            nodes: [
              {
                number: 1,
                title: '父票坏了',
                state: 'OPEN',
                createdAt: '2026-01-01T00:00:00Z',
                updatedAt: '2026-01-01T00:00:00Z',
                parent: { number: 0, repository: { nameWithOwner: 'cnzgray/repo' } },
              },
            ],
          },
        },
      },
    })

    expect(() => parseIssueGraphql(output)).toThrow(/父票编号/)
  })

  it('带上 http(s) 网页地址，缺失或不是 http(s) 时省略', () => {
    const node = (number: number, url: unknown): Record<string, unknown> => ({
      number,
      title: `票 ${String(number)}`,
      url,
      state: 'OPEN',
      createdAt: '2026-11-12T14:11:22Z',
      updatedAt: '2026-11-12T14:11:38Z',
      labels: { nodes: [] },
    })
    const output = JSON.stringify({
      data: {
        repository: {
          issues: {
            totalCount: 3,
            pageInfo: LAST_PAGE,
            nodes: [
              node(1, 'https://github.com/cnzgray/dsh-mattpocock-workflow/issues/1'),
              node(2, 'javascript:alert(1)'),
              node(3, undefined),
            ],
          },
        },
      },
    })

    const tickets = parseIssueGraphql(output).tickets

    expect(tickets.map((ticket) => ticket.url)).toEqual([
      'https://github.com/cnzgray/dsh-mattpocock-workflow/issues/1',
      undefined,
      undefined,
    ])
    expect(Object.hasOwn(tickets[1] ?? {}, 'url')).toBe(false)
  })
})
