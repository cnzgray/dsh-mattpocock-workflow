/**
 * 列表头关键词搜索框的样式：与「已加载」计数、布局切换同一行，
 * 占中间剩余宽度；放大镜、输入框与关闭按钮共用一枚紧凑的输入壳。
 */
import type { CSSProperties } from 'react'

import { COLORS } from './task-panel-styles.ts'

/** 列表头里的槽位：靠右排在布局切换前，窄面板下先收缩再换行。 */
export const SEARCH_INLINE_STYLE: CSSProperties = {
  flex: '1 1 160px',
  minWidth: 0,
  maxWidth: 280,
  marginLeft: 'auto',
}

/** 输入壳：与行内 20px 的分段控件等高，开关时不改变列表头高度。 */
export const SEARCH_WRAP_STYLE: CSSProperties = {
  boxSizing: 'border-box',
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  height: 20,
  padding: '0 2px 0 6px',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 6,
  background: COLORS.surfaceRaised,
  transition: 'border-color 120ms ease',
}

/** 聚焦态：边框加一圈强调色描边，键盘聚焦也够醒目。 */
export const SEARCH_WRAP_FOCUSED_STYLE: CSSProperties = {
  borderColor: COLORS.accent,
  boxShadow: `0 0 0 1px ${COLORS.accent}`,
}

/** 放大镜：固定在输入壳左侧，不参与收缩。 */
export const SEARCH_ICON_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  color: COLORS.tertiary,
  flex: 'none',
}

/** 输入框：无边框、无焦点外框，焦点态由外层壳表达。 */
export const SEARCH_INPUT_STYLE: CSSProperties = {
  flex: 1,
  minWidth: 0,
  padding: 0,
  border: 'none',
  background: 'transparent',
  color: COLORS.text,
  font: 'inherit',
  fontSize: 12,
  lineHeight: '18px',
  outline: 'none',
}

/** 清除按钮：小一号的圆角方块，悬停反馈交给宿主。 */
export const SEARCH_CLEAR_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 16,
  height: 16,
  padding: 0,
  border: 'none',
  borderRadius: 4,
  background: 'transparent',
  color: COLORS.tertiary,
  cursor: 'pointer',
  flex: 'none',
}
