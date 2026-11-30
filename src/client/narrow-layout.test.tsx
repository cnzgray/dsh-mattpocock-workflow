/**
 * 窄侧栏（< 320px）下的布局契约：详情头部必须折行，滚动区必须自己成为
 * 绝对定位浮层的包含块。jsdom 不排版，这里固定 280px 容器后断言参与排版的样式。
 */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import * as React from 'react'

import { clearDetailCache } from './detail-cache.ts'
import { fakeBackend, view } from './ticket-detail-view-test-support.tsx'

afterEach(() => {
  cleanup()
  clearDetailCache()
})

function renderNarrowDetail(): HTMLElement {
  const { container } = render(<div style={{ width: 280 }}>{view(fakeBackend().client)}</div>)
  return container
}

describe('窄侧栏布局', () => {
  it('详情头部在 280px 下折行，不撑出页面级横向滚动条', async () => {
    const container = renderNarrowDetail()
    await screen.findByTestId('detail-title')

    const header = container.querySelector('header')
    if (header === null) throw new Error('缺少详情头部')
    const style = getComputedStyle(header)
    expect(style.flexWrap).toBe('wrap')
    expect(style.columnGap).toBe('6px')
    expect(style.rowGap).toBe('4px')
  })

  it('详情滚动区是定位上下文，绝对定位说明不会撑出滚动区', async () => {
    const container = renderNarrowDetail()
    await screen.findByTestId('detail-title')

    const content = container.querySelector('[data-testid="detail-content"]')
    if (content === null) throw new Error('缺少详情滚动区')
    expect(getComputedStyle(content).position).toBe('relative')
  })
})
