import { isCnTradingDay } from './calendar.js'

/**
 * A-share session window used to label board data as "closed".
 * Pre-open (before 09:15) and after the close (15:05) count as closed.
 */
export function boardMarketClosed(now = Date.now()) {
  const at = new Date(now)
  if (!isCnTradingDay(at)) return true
  const minutes = at.getHours() * 60 + at.getMinutes()
  return minutes < 9 * 60 + 15 || minutes >= 15 * 60 + 5
}

/**
 * Start of the session the kept board snapshot belongs to: today's 09:15
 * when the market is trading today, otherwise the close of the previous
 * session. Kept boards older than this are genuinely closed data.
 */
export function boardSessionStart(now = Date.now()) {
  const at = new Date(now)
  const minutes = at.getHours() * 60 + at.getMinutes()
  if (isCnTradingDay(at) && minutes >= 9 * 60 + 15) {
    const start = new Date(at)
    start.setHours(9, 15, 0, 0)
    return start.getTime()
  }
  for (let offset = 1; offset <= 12; offset += 1) {
    const day = new Date(at)
    day.setDate(day.getDate() - offset)
    if (isCnTradingDay(day)) {
      day.setHours(16, 5, 0, 0)
      return day.getTime()
    }
  }
  return 0
}
