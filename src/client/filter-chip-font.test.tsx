/**
 * 筛选胶囊的字体：选中态靠叠加 fontWeight 显示，
 * 基础样式只能用 fontFamily，不能再用 font 简写把字重重置掉。
 */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import * as React from 'react'

import { MyTicketsBar } from './my-tickets-bar.tsx'
import { Toolbar } from './tickets-toolbar.tsx'

afterEach(cleanup)

describe('筛选胶囊的字体', () => {
  it('选中态只继承字体家族，不用 font 简写重置字重', () => {
    render(
      <>
        <Toolbar
          filter="open"
          sortKey="status"
          direction="asc"
          counts={{ ready: 0, blocked: 0, closed: 0 }}
          fields={{
            showAuthor: true,
            showCreatedAt: true,
            showUpdatedAt: false,
            showAssignees: false,
          }}
          assigneesAvailable
          onFilter={() => undefined}
          onSort={() => undefined}
          onToggleField={() => undefined}
        />
        <MyTicketsBar
          viewer="cnzgray"
          counts={{ assignedToMe: 1, createdByMe: 0 }}
          assignedToMe
          createdByMe={false}
          onToggleAssigned={() => undefined}
          onToggleCreated={() => undefined}
          onClear={() => undefined}
        />
      </>,
    )

    for (const testId of ['filter-open', 'mine-assigned']) {
      const chip = screen.getByTestId(testId)
      const style = chip.getAttribute('style') ?? ''
      expect(style).toMatch(/(^|;)\s*font-family\s*:/)
      expect(style).not.toMatch(/(^|;)\s*font\s*:/)
      expect(getComputedStyle(chip).fontWeight).toBe('500')
    }
  })
})
