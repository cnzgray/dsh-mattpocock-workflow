/**
 * 悬停卡定位：纯函数，不读 DOM。锚点是行的视口矩形，卡片尺寸是渲染后的实测值，
 * 边界是面板（右侧栏）的视口矩形——卡片只铺在面板里，不盖到主界面。
 *
 * 默认贴行下方；下方放不下就翻到上方；两边都放不下时贴住面板上边距，内容由
 * `max-height` 自己滚动。水平方向按面板左右边距夹紧，窄侧栏里不会伸出边界。
 */

/** 视口里的一个矩形；只取定位需要的四边。 */
export interface HoverRect {
  readonly top: number
  readonly left: number
  readonly width: number
  readonly height: number
}

/** 卡片与锚点之间的间距。 */
export const HOVER_CARD_GAP = 6

/** 卡片与面板边缘的最小留白。 */
export const HOVER_CARD_MARGIN = 8

/** 卡片在宽面板里的目标宽度；面板更窄时按边界收窄。 */
export const HOVER_CARD_WIDTH = 360

/** 卡片与视口的尺寸。 */
export interface HoverCardSize {
  readonly width: number
  readonly height: number
}

/** 定位结果：fixed 定位的 top/left。 */
export interface HoverCardPlacement {
  readonly top: number
  readonly left: number
}

/**
 * 计算卡片位置。
 * @param anchor - 锚定行的视口矩形。
 * @param card - 卡片实测尺寸。
 * @param bounds - 面板的视口矩形，卡片不越过它的边距。
 * @returns 固定定位坐标。
 */
export function placeHoverCard(
  anchor: HoverRect,
  card: HoverCardSize,
  bounds: HoverRect,
): HoverCardPlacement {
  const minTop = bounds.top + HOVER_CARD_MARGIN
  const belowTop = anchor.top + anchor.height + HOVER_CARD_GAP
  const aboveTop = anchor.top - HOVER_CARD_GAP - card.height
  const bottomLimit = bounds.top + bounds.height - HOVER_CARD_MARGIN

  let top: number
  if (belowTop + card.height <= bottomLimit) {
    top = belowTop
  } else if (aboveTop >= minTop) {
    top = aboveTop
  } else {
    // 面板比卡片还矮：优先贴住上边距，内容由 max-height 滚动。
    top = minTop
  }

  const minLeft = bounds.left + HOVER_CARD_MARGIN
  const maxLeft = bounds.left + bounds.width - HOVER_CARD_MARGIN - card.width
  const left = maxLeft <= minLeft ? minLeft : Math.max(minLeft, Math.min(anchor.left, maxLeft))

  return { top, left }
}
