/**
 * 列表搜索框的显示状态：默认隐藏，Ctrl+F / ⌘F 打开并聚焦，Esc 清空搜索词并收起。
 * 搜索词非空时保持显示，避免已生效的过滤被藏起来；切换工作区时收起空的搜索框。
 */
import * as React from 'react'

/** 搜索框的打开状态、输入节点与关闭入口。 */
export interface SearchShortcut {
  readonly open: boolean
  readonly inputRef: React.RefObject<HTMLInputElement | null>
  readonly close: () => void
}

/**
 * 快捷键驱动的搜索框状态。
 * @param workspaceRoot - 当前工作区；换工作区时收起空搜索框。
 * @param query - 已保存的搜索词；非空时强制显示。
 * @param clear - 关闭时清空搜索词。
 * @returns 显示状态、输入节点与关闭函数。
 */
export function useSearchShortcut(
  workspaceRoot: string | undefined,
  query: string,
  clear: () => void,
): SearchShortcut {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [state, setState] = React.useState({ root: workspaceRoot, opened: false })
  const active = state.root === workspaceRoot ? state : { root: workspaceRoot, opened: false }
  if (active !== state) setState(active)
  const open = active.opened || query !== ''

  // 关闭时一并清空搜索词：只把 opened 置回 false 的话，非空查询会让浮层继续显示。
  const clearRef = React.useRef(clear)
  clearRef.current = clear
  const close = React.useCallback(() => {
    clearRef.current()
    setState({ root: workspaceRoot, opened: false })
  }, [workspaceRoot])

  React.useEffect(() => {
    if (!active.opened) return
    const input = inputRef.current
    input?.focus()
    input?.select()
  }, [active.opened])

  // 监听 window 而不是列表根节点：面板打开时焦点通常在会话编辑器里，
  // 只在根节点上监听收不到按键。详情 / 其他视图挂载时不渲染列表，监听随之移除。
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.altKey || event.shiftKey) return
      if (!event.metaKey && !event.ctrlKey) return
      if (event.key.toLowerCase() !== 'f') return
      event.preventDefault()
      setState({ root: workspaceRoot, opened: true })
      const input = inputRef.current
      input?.focus()
      input?.select()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [workspaceRoot])

  // Esc 关闭：浮层可见时在窗口级监听，焦点落在列表或编辑器里也能收起。
  // 输入法组合过程中的 Esc 先交给输入法取消候选，不关搜索框。
  React.useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing || event.key !== 'Escape') return
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      event.preventDefault()
      close()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open, close])

  return { open, inputRef, close }
}
