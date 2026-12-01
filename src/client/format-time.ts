/**
 * 把 ISO 时间截成 `YYYY-MM-DD HH:mm`；不是 ISO 格式时原样返回。
 * @param value - 后端给的时间字符串。
 * @returns 显示用的时间。
 */
export function formatTime(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(value)
  return match === null ? value : `${match[1] ?? ''} ${match[2] ?? ''}`
}
