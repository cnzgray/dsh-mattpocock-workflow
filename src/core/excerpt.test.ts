import { describe, expect, it } from 'vitest'

import { EXCERPT_LIMIT, plainExcerpt } from './excerpt.ts'

describe('正文摘要', () => {
  it('剥离标题、列表、引用、链接与图片', () => {
    const text = [
      '## 目标',
      '',
      '- 第一项 [链接](https://example.com)',
      '- 第二项 ![图](img.png)',
      '',
      '> 引用',
    ].join('\n')

    expect(plainExcerpt(text)).toBe('目标 第一项 链接 第二项 图 引用')
  })

  it('保留代码围栏里的文本，去掉围栏与反引号', () => {
    const text = '说明\n```ts\nconst a = 1\n```\n结束'

    expect(plainExcerpt(text)).toBe('说明 const a = 1 结束')
  })

  it('压平空白并去掉 HTML', () => {
    expect(plainExcerpt('前 <b>粗</b> 后 <!-- 注释 -->')).toBe('前 粗 后')
    expect(plainExcerpt('第一段\n\n第二段')).toBe('第一段 第二段')
  })

  it('按 Unicode 码点截断并补省略号', () => {
    expect(plainExcerpt('一二三四五', 4)).toBe('一二三…')
    expect(plainExcerpt('😀😀😀', 2)).toBe('😀…')
    expect(plainExcerpt('短', 10)).toBe('短')
    expect(plainExcerpt('一二三', 1)).toBe('…')
  })

  it('没有可展示内容时返回 undefined', () => {
    expect(plainExcerpt('')).toBeUndefined()
    expect(plainExcerpt('## \n\n- \n\n---')).toBeUndefined()
  })

  it('纯文本原样返回', () => {
    expect(plainExcerpt('一段正文')).toBe('一段正文')
    expect(plainExcerpt('a'.repeat(EXCERPT_LIMIT + 10))).toHaveLength(EXCERPT_LIMIT)
  })
})
