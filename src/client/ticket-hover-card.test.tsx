/**
 * 列表行的悬停卡：停留展开、离开收起，补齐行内被省略的信息。
 * 卡片内容全部来自列表快照；这里直接渲染列表，不接宿主，也不发任何请求。
 */
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import * as React from 'react'

import type { TicketAuthor, TicketSnapshot } from '../protocol/tracker.ts'
import { fakeInjection } from './injection-test-support.ts'
import { TicketList } from './ticket-list.tsx'
import type { RowFields } from './view-preference.ts'

const NOW = Date.parse('2026-06-01T00:00:00Z')

const FIELDS: RowFields = {
  showAuthor: true,
  showCreatedAt: true,
  showUpdatedAt: true,
  showAssignees: true,
}

const ALICE: TicketAuthor = { login: 'alice', displayName: 'Alice Zhang', avatarUrl: null }

function ticket(ref: string, overrides: Partial<TicketSnapshot> = {}): TicketSnapshot {
  return {
    ref,
    number: Number.parseInt(ref.slice(1), 10),
    title: `票 ${ref}`,
    state: 'open',
    category: null,
    status: 'ready',
    labels: [],
    author: null,
    assignees: [],
    skillAction: 'implement',
    skillActionReason: 'ready-for-agent',
    createdAt: '2026-05-01T00:00:00Z',
    updatedAt: '2026-05-02T00:00:00Z',
    openBlockers: 0,
    ...overrides,
  }
}

function makeList(tickets: readonly TicketSnapshot[]): React.ReactElement {
  return (
    <TicketList
      tickets={tickets}
      emptyText="没有工单"
      injected={null}
      injection={fakeInjection()}
      now={NOW}
      fields={FIELDS}
      onPick={() => undefined}
      onSkillAction={() => undefined}
      onInject={() => undefined}
    />
  )
}

function pointerOver(element: HTMLElement, pointerType = 'mouse'): void {
  const event = new MouseEvent('pointerover', { bubbles: true, relatedTarget: null })
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  act(() => {
    element.dispatchEvent(event)
  })
}

function pointerOut(element: HTMLElement, pointerType = 'mouse'): void {
  const event = new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body })
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  act(() => {
    element.dispatchEvent(event)
  })
}

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

function nthRow(index: number): HTMLElement {
  const row = screen.getAllByTestId('ticket-row')[index]
  if (row === undefined) throw new Error(`缺少第 ${String(index)} 行`)
  return row
}

function mustHoverCard(): HTMLElement {
  const card = screen.queryByTestId('ticket-hover-card')
  if (card === null) throw new Error('缺少悬停卡')
  return card
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('工单行悬停卡', () => {
  it('停留 350ms 才展开，补齐行内被省略的信息', () => {
    render(
      makeList([
        ticket('#1', {
          title: '悬停卡的票',
          category: 'enhancement',
          labels: ['enhancement', 'ready-for-agent', 'needs-info'],
          author: ALICE,
          assignees: [
            { login: 'bob', displayName: null, avatarUrl: null },
            { login: 'carol', displayName: null, avatarUrl: null },
          ],
          openBlockers: 2,
          blockedBy: ['#7', '#8'],
          parent: '#9',
          excerpt: '把悬停卡里的完整信息补齐。',
          commentCount: 3,
        }),
      ]),
    )
    const row = screen.getByTestId('ticket-row')

    pointerOver(row)
    advance(349)
    expect(screen.queryByTestId('ticket-hover-card')).toBeNull()

    advance(1)
    const card = mustHoverCard()
    expect(card.getAttribute('aria-hidden')).toBe('true')
    expect(card.textContent).toContain('#1')
    expect(card.textContent).toContain('悬停卡的票')
    expect(card.textContent).toContain('可接')
    expect(card.textContent).toContain('enhancement')
    expect(
      within(card)
        .getAllByTestId('hover-label')
        .map((item) => item.textContent),
    ).toEqual(['ready-for-agent', 'needs-info'])
    expect(within(card).getByTestId('hover-author-avatar')).toBeTruthy()
    expect(card.textContent).toContain('Alice Zhang')
    expect(card.textContent).toContain('@alice')
    expect(within(card).getAllByTestId('hover-assignee-avatar')).toHaveLength(2)
    expect(card.textContent).toContain('bob')
    expect(card.textContent).toContain('carol')
    expect(card.textContent).toContain('2026-05-01 00:00')
    expect(card.textContent).toContain('31 天前')
    expect(card.textContent).toContain('2026-05-02 00:00')
    expect(card.textContent).toContain('30 天前')
    expect(within(card).getByTestId('hover-excerpt').textContent).toBe('把悬停卡里的完整信息补齐。')
    expect(within(card).getByTestId('hover-comments').textContent).toBe('3')
    expect(card.textContent).toContain('阻塞')
    expect(card.textContent).toContain('2 张：#7、#8')
    expect(card.textContent).toContain('父级')
    expect(card.textContent).toContain('#9（不在当前列表）')
    expect(card.textContent).toContain('点击行打开详情')

    pointerOut(row)
    advance(119)
    expect(screen.queryByTestId('ticket-hover-card')).not.toBeNull()

    advance(1)
    expect(screen.queryByTestId('ticket-hover-card')).toBeNull()
  })

  it('同一时刻只有一张卡，换行后旧卡立即让位', () => {
    render(makeList([ticket('#1'), ticket('#2')]))

    pointerOver(nthRow(0))
    advance(350)
    expect(mustHoverCard().textContent).toContain('票 #1')

    pointerOver(nthRow(1))
    expect(screen.queryByTestId('ticket-hover-card')).toBeNull()

    advance(350)
    expect(screen.getAllByTestId('ticket-hover-card')).toHaveLength(1)
    expect(mustHoverCard().textContent).toContain('票 #2')
  })

  it('父级也在当前列表里时只显示引用', () => {
    render(makeList([ticket('#1', { parent: '#2' }), ticket('#2')]))

    pointerOver(nthRow(0))
    advance(350)
    expect(mustHoverCard().textContent).toContain('父级')
    expect(mustHoverCard().textContent).toContain('#2')
    expect(mustHoverCard().textContent).not.toContain('不在当前列表')
  })

  it('阻塞引用只列未关闭的票，数量按列出的引用算', () => {
    render(
      makeList([
        ticket('#1', { openBlockers: 1, blockedBy: ['#2', '#3'] }),
        ticket('#2', { title: '未关闭的阻塞票' }),
        ticket('#3', { title: '已关闭的阻塞票', state: 'closed', status: 'closed' }),
      ]),
    )

    pointerOver(nthRow(0))
    advance(350)
    const card = mustHoverCard()
    expect(card.textContent).toContain('1 张：#2')
    expect(card.textContent).not.toContain('#3')
  })

  it('评论数为 0 时也显示 0', () => {
    render(makeList([ticket('#1', { commentCount: 0 })]))

    pointerOver(screen.getByTestId('ticket-row'))
    advance(350)
    expect(within(mustHoverCard()).getByTestId('hover-comments').textContent).toBe('0')
  })

  it('Esc 关闭卡片', () => {
    render(makeList([ticket('#1')]))
    pointerOver(screen.getByTestId('ticket-row'))
    advance(350)
    expect(screen.queryByTestId('ticket-hover-card')).not.toBeNull()

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(screen.queryByTestId('ticket-hover-card')).toBeNull()
  })

  it('列表滚动时关闭卡片', () => {
    render(makeList([ticket('#1')]))
    pointerOver(screen.getByTestId('ticket-row'))
    advance(350)
    expect(screen.queryByTestId('ticket-hover-card')).not.toBeNull()

    act(() => {
      screen.getByTestId('ticket-scroll').dispatchEvent(new Event('scroll'))
    })
    expect(screen.queryByTestId('ticket-hover-card')).toBeNull()
  })

  it('停留计时期间滚动列表不会展开卡片', () => {
    render(makeList([ticket('#1')]))
    pointerOver(screen.getByTestId('ticket-row'))
    advance(100)

    act(() => {
      screen.getByTestId('ticket-scroll').dispatchEvent(new Event('scroll'))
    })
    advance(300)
    expect(screen.queryByTestId('ticket-hover-card')).toBeNull()
  })

  it('在卡片内按下指针不会关闭卡片', () => {
    render(makeList([ticket('#1')]))
    pointerOver(screen.getByTestId('ticket-row'))
    advance(350)
    const card = mustHoverCard()

    act(() => {
      card.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    })
    expect(screen.queryByTestId('ticket-hover-card')).not.toBeNull()
  })

  it('卡片外按下指针时关闭', () => {
    render(makeList([ticket('#1')]))
    pointerOver(screen.getByTestId('ticket-row'))
    advance(350)
    expect(screen.queryByTestId('ticket-hover-card')).not.toBeNull()

    act(() => {
      document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    })
    expect(screen.queryByTestId('ticket-hover-card')).toBeNull()
  })

  it('触屏指针不会打开卡片', () => {
    render(makeList([ticket('#1')]))
    pointerOver(screen.getByTestId('ticket-row'), 'touch')
    advance(400)
    expect(screen.queryByTestId('ticket-hover-card')).toBeNull()
  })

  it('没有摘要、评论数、阻塞与父级时不渲染对应的行', () => {
    render(makeList([ticket('#1')]))
    pointerOver(screen.getByTestId('ticket-row'))
    advance(350)

    const card = mustHoverCard()
    expect(within(card).queryByTestId('hover-excerpt')).toBeNull()
    expect(within(card).queryByTestId('hover-comments')).toBeNull()
    expect(card.textContent).not.toContain('阻塞')
    expect(card.textContent).not.toContain('父级')
  })
})
