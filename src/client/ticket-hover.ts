/**
 * 列表行的悬停控制：停留计时、换行让位、离开宽限与全局收起。
 * 只把「哪张票、锚在哪、边界多大」交给列表；卡片内容仍由列表快照决定。
 */
import * as React from 'react'

import type { TicketSnapshot } from '../protocol/tracker.ts'
import type { HoverRect } from './hover-card-position.ts'

/** 悬停卡的展开延时：扫过列表时不闪，停留才展开。 */
const HOVER_OPEN_DELAY_MS = 350

/** 指针离开行或卡后的收尾宽限：允许指针从行移到卡上。 */
const HOVER_CLOSE_DELAY_MS = 120

/** 悬停卡当前锚定的行；锚点与面板边界都是视口矩形。 */
export interface HoverState {
  readonly ref: string
  readonly anchor: HoverRect
  readonly bounds: HoverRect
}

/** 一次悬停命中的锚点与面板边界。 */
export interface HoverTarget {
  readonly anchor: HoverRect
  readonly bounds: HoverRect
}

/** 列表悬停状态与事件入口。 */
export interface TicketHover {
  readonly hovered: HoverState | null
  readonly listRef: React.RefObject<HTMLDivElement | null>
  readonly open: (ref: string, anchor: HoverRect, bounds: HoverRect) => void
  readonly leave: (ref: string) => void
  readonly enterCard: () => void
  readonly leaveCard: () => void
}

/** 清掉一个定时器；重复调用安全。 */
function clearTimer(timer: React.RefObject<number | null>): void {
  if (timer.current === null) return
  window.clearTimeout(timer.current)
  timer.current = null
}

/**
 * 从行内元素读出卡片的锚点与面板边界。
 * 触发区只有标题与元信息，定位却对齐整张行卡片，卡片左缘不会比行缩进。
 * @param element - 行内容元素。
 * @returns 锚点与面板的视口矩形；面板缺失时退回视口。
 */
export function hoverTargetOf(element: HTMLElement): HoverTarget {
  const surface = element.closest('[data-hover="card"]')
  const rect = (surface ?? element).getBoundingClientRect()
  const panelRect = element.closest('[data-anvil-panel]')?.getBoundingClientRect()

  return {
    anchor: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
    bounds:
      panelRect === undefined
        ? { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight }
        : {
            top: panelRect.top,
            left: panelRect.left,
            width: panelRect.width,
            height: panelRect.height,
          },
  }
}

/**
 * 管理列表行的悬停卡状态。
 * @param tickets - 当前渲染的票；悬停中的票被移出或重排时卡片立即收起。
 * @returns 悬停状态、滚动容器 ref 与行/卡片的事件入口。
 */
export function useTicketHover(tickets: readonly TicketSnapshot[]): TicketHover {
  const [hovered, setHovered] = React.useState<HoverState | null>(null)
  const listRef = React.useRef<HTMLDivElement>(null)
  const openTimer = React.useRef<number | null>(null)
  const closeTimer = React.useRef<number | null>(null)
  const targetRef = React.useRef<string | null>(null)

  const close = React.useCallback((): void => {
    clearTimer(openTimer)
    clearTimer(closeTimer)
    targetRef.current = null
    setHovered(null)
  }, [])

  const scheduleClose = React.useCallback((): void => {
    clearTimer(closeTimer)
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null
      targetRef.current = null
      setHovered(null)
    }, HOVER_CLOSE_DELAY_MS)
  }, [])

  const open = React.useCallback((ref: string, anchor: HoverRect, bounds: HoverRect): void => {
    clearTimer(openTimer)
    clearTimer(closeTimer)
    // 换行时旧卡立刻让位；新卡仍要等满停留时间，扫过列表不会连环弹。
    if (targetRef.current !== null && targetRef.current !== ref) {
      targetRef.current = null
      setHovered(null)
    }
    targetRef.current = ref
    openTimer.current = window.setTimeout(() => {
      openTimer.current = null
      setHovered({ ref, anchor, bounds })
    }, HOVER_OPEN_DELAY_MS)
  }, [])

  const leave = React.useCallback(
    (ref: string): void => {
      clearTimer(openTimer)
      if (targetRef.current === ref) scheduleClose()
    },
    [scheduleClose],
  )

  const enterCard = React.useCallback((): void => {
    clearTimer(closeTimer)
  }, [])

  const leaveCard = React.useCallback((): void => {
    scheduleClose()
  }, [scheduleClose])

  // 卸载时清掉两个定时器；卡片关闭后监听器随 effect 一起移除。
  React.useEffect(
    () => () => {
      clearTimer(openTimer)
      clearTimer(closeTimer)
    },
    [],
  )

  useDismissHover(hovered !== null, listRef, close)
  useCloseOnListChange(tickets, targetRef, close)

  return { hovered, listRef, open, leave, enterCard, leaveCard }
}

/**
 * 卡片展开期间监听缩放、失焦、Esc 与卡片外按下；列表滚动常驻监听，
 * 连停留计时尚未结束时的滚动也会取消，避免卡片按过期锚点出现。
 */
function useDismissHover(
  active: boolean,
  listRef: React.RefObject<HTMLDivElement | null>,
  close: () => void,
): void {
  React.useEffect(() => {
    const list = listRef.current
    if (list === null) return undefined
    list.addEventListener('scroll', close, { passive: true })
    return () => {
      list.removeEventListener('scroll', close)
    }
  }, [listRef, close])

  React.useEffect(() => {
    if (!active) return undefined
    const onResize = (): void => {
      close()
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close()
    }
    const onPointerDown = (): void => {
      close()
    }
    const onBlur = (): void => {
      close()
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('blur', onBlur)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [active, close])
}

/**
 * 快照刷新或筛选改变行集合与顺序时，丢掉悬停目标：
 * 行可能换位，旧锚点不再可信。
 */
function useCloseOnListChange(
  tickets: readonly TicketSnapshot[],
  targetRef: React.RefObject<string | null>,
  close: () => void,
): void {
  const refs = tickets.map((ticket) => ticket.ref).join('\n')
  const previous = React.useRef(refs)

  React.useEffect(() => {
    if (previous.current === refs) return
    previous.current = refs
    if (targetRef.current !== null) close()
  }, [refs, targetRef, close])
}
