/**
 * 关键词搜索在列表视图里的行为：默认隐藏、Ctrl+F / ⌘F 打开、
 * 只过滤已加载窗口、与状态筛选叠加、关闭后恢复。
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  type RenderResult,
} from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import * as React from 'react'

import { fakeInjection } from './injection-test-support.ts'
import type { PanelClient } from './rpc.ts'
import { fakeClient, NOW, rowRefs, SNAPSHOT } from './task-panel-test-support.ts'
import { TicketsViewWithRequest } from './tickets-view-test-support.tsx'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

function viewElement(client: PanelClient, workspaceRoot = '/repo'): React.ReactElement {
  return (
    <TicketsViewWithRequest
      client={client}
      workspaceRoot={workspaceRoot}
      injection={fakeInjection()}
      now={() => NOW}
      onOpenEnvCheck={() => undefined}
      onOpenTicket={() => undefined}
    />
  )
}

function renderView(client: PanelClient, workspaceRoot = '/repo'): RenderResult {
  return render(viewElement(client, workspaceRoot))
}

function searchBox(): HTMLInputElement {
  const input = screen.getByTestId('ticket-search')
  if (!(input instanceof HTMLInputElement)) throw new Error('缺少搜索框')
  return input
}

function typeQuery(value: string): void {
  fireEvent.change(searchBox(), { target: { value } })
}

function readyClient(): PanelClient {
  return fakeClient({ ok: true, result: SNAPSHOT }).client
}

/** 在窗口级别按快捷键，模拟焦点在会话编辑器等列表之外的位置。 */
function pressSearchShortcut(key: 'ctrl' | 'meta'): void {
  fireEvent.keyDown(window, {
    key: 'f',
    ctrlKey: key === 'ctrl',
    metaKey: key === 'meta',
  })
}

describe('关键词搜索', () => {
  it('默认不显示搜索框，Ctrl+F 打开后过滤，关闭后恢复', async () => {
    renderView(readyClient())
    await screen.findAllByTestId('ticket-row')

    expect(screen.queryByTestId('ticket-search')).toBeNull()
    expect(rowRefs()).toEqual(['#1', '#5', '#2', '#4'])

    pressSearchShortcut('ctrl')
    expect(document.activeElement).toBe(searchBox())

    typeQuery('alpha')
    expect(rowRefs()).toEqual(['#2'])
    expect(screen.getByTestId('stat-closed').textContent).toContain('1')
    expect(screen.getByTestId('loaded-total').textContent).toContain('已加载 5 / 共 30')

    fireEvent.click(screen.getByTestId('ticket-search-close'))
    expect(screen.queryByTestId('ticket-search')).toBeNull()
    expect(rowRefs()).toEqual(['#1', '#5', '#2', '#4'])
  })

  it('Esc 清空搜索词并关闭浮层，输入法组合中的 Esc 不关闭', async () => {
    renderView(readyClient())
    await screen.findAllByTestId('ticket-row')

    pressSearchShortcut('ctrl')
    typeQuery('alpha')

    fireEvent.keyDown(window, { key: 'Escape', isComposing: true })
    expect(screen.getByTestId('ticket-search')).toBeTruthy()
    expect(rowRefs()).toEqual(['#2'])

    // 焦点不在输入框里，Esc 也要能关：监听挂在 window 上。
    searchBox().blur()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByTestId('ticket-search')).toBeNull()
    expect(rowRefs()).toEqual(['#1', '#5', '#2', '#4'])
  })

  it('Cmd+F 同样打开搜索框，并把已有搜索词选中', async () => {
    renderView(readyClient())
    await screen.findAllByTestId('ticket-row')

    pressSearchShortcut('meta')
    typeQuery('bravo')
    searchBox().blur()

    pressSearchShortcut('meta')
    expect(document.activeElement).toBe(searchBox())
    expect(searchBox().selectionStart).toBe(0)
    expect(searchBox().selectionEnd).toBe('bravo'.length)
  })

  it('与状态筛选叠加：先状态再搜索', async () => {
    renderView(readyClient())
    await screen.findAllByTestId('ticket-row')

    pressSearchShortcut('ctrl')
    fireEvent.click(screen.getByTestId('filter-all'))
    typeQuery('charlie')
    expect(rowRefs()).toEqual(['#3'])

    fireEvent.click(screen.getByTestId('filter-open'))
    expect(screen.queryAllByTestId('ticket-row')).toHaveLength(0)
    expect(screen.getByTestId('empty').textContent).toBe('没有符合筛选条件的工单。')
  })

  it('标签与编号也在命中范围内', async () => {
    renderView(readyClient())
    await screen.findAllByTestId('ticket-row')

    pressSearchShortcut('ctrl')
    fireEvent.click(screen.getByTestId('filter-all'))
    typeQuery('ready-for-agent')
    expect(rowRefs()).toEqual(['#1'])

    typeQuery('#3')
    expect(rowRefs()).toEqual(['#3'])
  })

  it('记住的搜索词会保持搜索框可见，切换工作区时不串用', async () => {
    const client = readyClient()
    const view = renderView(client, '/one')
    await screen.findAllByTestId('ticket-row')

    pressSearchShortcut('ctrl')
    typeQuery('alpha')
    expect(rowRefs()).toEqual(['#2'])

    view.rerender(viewElement(client, '/two'))
    await waitFor(() => {
      expect(screen.queryByTestId('ticket-search')).toBeNull()
    })
    await waitFor(() => {
      expect(rowRefs()).toEqual(['#1', '#5', '#2', '#4'])
    })

    view.rerender(viewElement(client, '/one'))
    await waitFor(() => {
      expect(searchBox().value).toBe('alpha')
    })
    await waitFor(() => {
      expect(rowRefs()).toEqual(['#2'])
    })
  })
})
