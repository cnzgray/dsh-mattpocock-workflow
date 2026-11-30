/**
 * 解析外部 JSON 时的共用守卫。这里只证明“是一个普通对象”，
 * 字段形状由调用方继续收窄，避免各 adapter 各写一份。
 */

/**
 * 判断值是否为非数组对象。
 * @param value - 任意 JSON 值。
 * @returns 是普通对象时为 true。
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 读取一个非负整数；缺失、非数字、小数或负数时为 undefined。
 * 各后端把「计数」字段的容错口径统一在这里，避免各写一份。
 * @param value - 任意 JSON 值。
 * @returns 非负整数，或 undefined。
 */
export function readNonNegativeInteger(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return undefined
  return value
}
