/**
 * 悬停卡样式：固定定位卡片、头部、摘要、两列元信息与人员/标签排布。
 * 与行内容样式分开，卡片改版时不需要动列表行。
 */
import type { CSSProperties } from 'react'

import { COLORS } from './task-panel-styles.ts'

/** 悬停卡：固定定位在行的上方或下方；宽高由面板边界算好后覆盖。 */
export const HOVER_CARD_STYLE: CSSProperties = {
  position: 'fixed',
  zIndex: 30,
  boxSizing: 'border-box',
  overflowY: 'auto',
  padding: '10px 12px 9px',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
  background: COLORS.surfaceRaised,
  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)',
  color: COLORS.text,
  cursor: 'default',
}

/** 卡片头部：编号、状态与分类一排；窄面板里允许换行。 */
export const HOVER_CARD_HEADER_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 6,
  marginBottom: 6,
}

/** 编号保持等宽数字，和列表里的徽标读法一致。 */
export const HOVER_CARD_REF_STYLE: CSSProperties = {
  color: COLORS.tertiary,
  fontSize: 12,
  fontWeight: 500,
  fontVariantNumeric: 'tabular-nums',
  overflowWrap: 'anywhere',
}

/** 标题最多两行；完整标题仍在行内，不在这里抢高度。 */
export const HOVER_CARD_TITLE_STYLE: CSSProperties = {
  maxHeight: '2.9em',
  overflow: 'hidden',
  marginBottom: 8,
  fontWeight: 600,
  lineHeight: '1.45',
  overflowWrap: 'anywhere',
}

/** 正文摘要：最多四行；行内只显示一行，这里补出更多上下文。 */
export const HOVER_CARD_EXCERPT_STYLE: CSSProperties = {
  maxHeight: 72,
  overflow: 'hidden',
  marginBottom: 8,
  color: COLORS.secondary,
  fontSize: 12,
  lineHeight: '18px',
  overflowWrap: 'anywhere',
}

/** 元信息两列：左列是固定字段名，右列是值，多行之间对齐。 */
export const HOVER_CARD_GRID_STYLE: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr)',
  columnGap: 8,
  rowGap: 4,
  alignItems: 'start',
  fontSize: 12,
  lineHeight: '18px',
}

/** 左侧字段名：弱化成辅助色，不参与正文阅读。 */
export const HOVER_CARD_LABEL_STYLE: CSSProperties = {
  color: COLORS.tertiary,
  fontSize: 11,
  lineHeight: '18px',
  whiteSpace: 'nowrap',
}

/** 右侧字段值：允许长路径与登录名在任意位置折行。 */
export const HOVER_CARD_VALUE_STYLE: CSSProperties = {
  color: COLORS.secondary,
  minWidth: 0,
  overflowWrap: 'anywhere',
}

/** 标签区：全部标签一次展开，不再折成 `+N`。 */
export const HOVER_CARD_LABELS_STYLE: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 4,
  minWidth: 0,
}

/** 人员区：多个人按行内流换行，每个头像与名字锁成一组。 */
export const HOVER_CARD_PEOPLE_STYLE: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '2px 8px',
  minWidth: 0,
}

/** 一个人：头像、展示名与登录名。 */
export const HOVER_CARD_PERSON_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  minWidth: 0,
}

/** 人员展示名：卡片里不再截断成 12ch。 */
export const HOVER_CARD_PERSON_NAME_STYLE: CSSProperties = {
  color: COLORS.secondary,
  overflowWrap: 'anywhere',
}

/** 登录名：只在有展示名时补充，避免和名字重复。 */
export const HOVER_CARD_LOGIN_STYLE: CSSProperties = {
  color: COLORS.tertiary,
  fontSize: 11,
}

/** 底部提示：和内容用一条细分隔线隔开。 */
export const HOVER_CARD_FOOTER_STYLE: CSSProperties = {
  marginTop: 8,
  paddingTop: 6,
  borderTop: `1px solid ${COLORS.border}`,
  color: COLORS.tertiary,
  fontSize: 11,
  lineHeight: '16px',
}
