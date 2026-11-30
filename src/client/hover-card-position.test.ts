import { describe, expect, it } from 'vitest'

import { HOVER_CARD_GAP, HOVER_CARD_MARGIN, placeHoverCard } from './hover-card-position.ts'

const PANEL = { top: 0, left: 0, width: 800, height: 600 }
const CARD = { width: 360, height: 200 }

describe('悬停卡定位', () => {
  it('下方放得下时贴在锚点下方', () => {
    expect(placeHoverCard({ top: 100, left: 40, width: 300, height: 40 }, CARD, PANEL)).toEqual({
      top: 100 + 40 + HOVER_CARD_GAP,
      left: 40,
    })
  })

  it('下方放不下时翻到上方', () => {
    expect(placeHoverCard({ top: 480, left: 40, width: 300, height: 40 }, CARD, PANEL)).toEqual({
      top: 480 - HOVER_CARD_GAP - CARD.height,
      left: 40,
    })
  })

  it('上下都放不下时贴住上边距，由 max-height 滚动', () => {
    expect(
      placeHoverCard(
        { top: 100, left: 40, width: 300, height: 40 },
        { width: 360, height: 700 },
        PANEL,
      ),
    ).toEqual({
      top: HOVER_CARD_MARGIN,
      left: 40,
    })
  })

  it('右侧放不下时向左夹紧', () => {
    expect(placeHoverCard({ top: 100, left: 700, width: 80, height: 40 }, CARD, PANEL)).toEqual({
      top: 100 + 40 + HOVER_CARD_GAP,
      left: PANEL.width - HOVER_CARD_MARGIN - CARD.width,
    })
  })

  it('面板比视口窄时从面板左边距开始', () => {
    expect(
      placeHoverCard(
        { top: 20, left: 0, width: 10, height: 10 },
        { width: 400, height: 200 },
        { top: 0, left: 0, width: 320, height: 600 },
      ),
    ).toEqual({
      top: 20 + 10 + HOVER_CARD_GAP,
      left: HOVER_CARD_MARGIN,
    })
  })

  it('侧栏在视口右侧时以侧栏边界夹紧，不伸到面板外', () => {
    // 侧栏 320px 宽、贴着视口右侧；卡片按侧栏宽度缩到 304px 后左右都放得下。
    const panel = { top: 0, left: 500, width: 320, height: 600 }
    expect(
      placeHoverCard(
        { top: 40, left: 520, width: 280, height: 40 },
        { width: 304, height: 160 },
        panel,
      ),
    ).toEqual({
      top: 40 + 40 + HOVER_CARD_GAP,
      left: 500 + HOVER_CARD_MARGIN,
    })
  })
})
