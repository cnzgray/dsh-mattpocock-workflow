/**
 * 面板打开期的周期核对：可见时每分钟增量刷新一次，后台不刷，回到前台补一次。
 * 失败退避由宿主闸门负责，这里只验证客户端节拍与「刚核对过不补」。
 */
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as React from 'react'

import { fakeInjection } from './injection-test-support.ts'
import type { PanelClient } from './rpc.ts'
import { AUTO_REFRESH_INTERVAL_MS, FOCUS_REFRESH_MIN_MS } from './snapshot-request.ts'
import { clientWith, NOW, SNAPSHOT } from './task-panel-test-support.ts'
import { TicketsViewWithRequest } from './tickets-view-test-support.tsx'

// 用例会临时改写 visibilityState；记下原始描述符，结束后原样恢复。
const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState')

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  if (originalVisibility === undefined) {
    Reflect.deleteProperty(document, 'visibilityState')
  } else {
    Object.defineProperty(document, 'visibilityState', originalVisibility)
  }
})

function view(client: PanelClient): React.ReactElement {
  return (
    <TicketsViewWithRequest
      client={client}
      workspaceRoot="/repo"
      injection={fakeInjection()}
      now={() => NOW}
      onOpenEnvCheck={() => undefined}
      onOpenTicket={() => undefined}
      refreshSignal={0}
    />
  )
}

/** 把首屏或刷新留下的 promise 链跑完。 */
async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
  })
}

/** 记录每次增量刷新；首屏读取固定返回同一份快照。 */
function trackingClient(refreshes: string[]): PanelClient {
  return clientWith({
    get: () => Promise.resolve({ ok: true, result: SNAPSHOT }),
    refresh: (root) => {
      refreshes.push(root)
      return Promise.resolve({ ok: true, result: SNAPSHOT })
    },
  })
}

function hideDocument(): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => 'hidden',
  })
}

describe('面板打开期的周期核对', () => {
  it('可见时每分钟增量核对一次', async () => {
    vi.useFakeTimers()
    const refreshes: string[] = []
    render(view(trackingClient(refreshes)))
    await settle()
    expect(refreshes).toEqual([])

    act(() => {
      vi.advanceTimersByTime(AUTO_REFRESH_INTERVAL_MS)
    })
    await settle()

    expect(refreshes).toEqual(['/repo'])
  })

  it('面板藏在后台时不发请求，回到前台再补一次', async () => {
    vi.useFakeTimers()
    const refreshes: string[] = []
    render(view(trackingClient(refreshes)))
    await settle()

    hideDocument()
    act(() => {
      vi.advanceTimersByTime(AUTO_REFRESH_INTERVAL_MS * 3)
    })
    await settle()
    expect(refreshes).toEqual([])

    Reflect.deleteProperty(document, 'visibilityState')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await settle()
    expect(refreshes).toEqual(['/repo'])
  })

  it('刚核对过时连续聚焦不重复发请求', async () => {
    vi.useFakeTimers()
    const refreshes: string[] = []
    render(view(trackingClient(refreshes)))
    await settle()

    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    await settle()
    expect(refreshes).toEqual([])

    // 后台待了一会儿再回来：时间越过最短间隔，定时器本身还没走到。
    vi.setSystemTime(Date.now() + FOCUS_REFRESH_MIN_MS)
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    await settle()
    expect(refreshes).toEqual(['/repo'])
  })

  it('面板卸载后不再核对', async () => {
    vi.useFakeTimers()
    const refreshes: string[] = []
    const rendered = render(view(trackingClient(refreshes)))
    await settle()

    rendered.unmount()
    act(() => {
      vi.advanceTimersByTime(AUTO_REFRESH_INTERVAL_MS * 3)
    })
    await settle()

    expect(refreshes).toEqual([])
  })
})
