const DAY = 86_400_000

// Three calendar months, clamped at month end (e.g. May 31 -> February 28).
export function analyticsRange(now = new Date()) {
  const start = new Date(now)
  const day = start.getUTCDate()
  start.setUTCDate(1)
  start.setUTCMonth(start.getUTCMonth() - 3)
  const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate()
  start.setUTCDate(Math.min(day, lastDay))
  return { start: start.toISOString(), end: now.toISOString() }
}

export function fillDailyClicks(start: string, end: string, rows: { day: number; count: number }[]) {
  const counts = new Map(rows.map(row => [Number(row.day) * 1000, Number(row.count)]))
  const first = Math.floor(Date.parse(start) / DAY) * DAY
  const last = Math.floor(Date.parse(end) / DAY) * DAY
  return Array.from({ length: Math.floor((last - first) / DAY) + 1 }, (_, index) => {
    const timestamp = first + index * DAY
    return { date: new Date(timestamp).toISOString().slice(0, 10), count: counts.get(timestamp) ?? 0 }
  })
}
