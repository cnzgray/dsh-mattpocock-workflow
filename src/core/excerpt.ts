/**
 * 列表用的正文摘要：把 Markdown 压成一行纯文本。
 *
 * 只做保守的格式剥离（标题、列表、引用、链接、图片、代码围栏、HTML），
 * 不做完整 Markdown 解析；详情正文仍由 `TicketDetail.body` 原样负责。
 */

/** 摘要最多保留的字符数（按 Unicode 码点计）。 */
export const EXCERPT_LIMIT = 240

/**
 * 生成正文摘要。
 * @param text - 原始 Markdown 或纯文本。
 * @param limit - 最多保留的字符数；默认 {@link EXCERPT_LIMIT}。
 * @returns 单行纯文本；没有可展示内容时为 undefined。
 */
export function plainExcerpt(text: string, limit = EXCERPT_LIMIT): string | undefined {
  const max = Math.max(1, Math.trunc(limit))
  const cleaned = text
    .replace(/\r\n?/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
    // 围栏行整行去掉，围栏内的代码文本保留。
    .replace(/^\s{0,3}```.*$/gm, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s{0,3}(?:[-*+]|\d{1,9}[.)])\s+/gm, '')
    .replace(/^\s*\[[ xX]\]\s*/gm, '')
    .replace(/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/gm, '')
    .replace(/`+/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (cleaned.length === 0) return undefined
  const points = Array.from(cleaned)
  if (points.length <= max) return cleaned
  return `${points.slice(0, max - 1).join('')}…`
}
