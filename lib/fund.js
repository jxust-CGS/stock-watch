/**
 * Fund NAV (IOPV) for ETF / LOF holdings.
 *
 * Eastmoney's fund history endpoint returns the published unit NAV; it is the
 * only cross-check we have for ETF premium and for funds whose market price is
 * noisy. Cached for six hours because NAV updates once per day.
 */
import * as Archive from './archive.js'

const FUND_API = 'https://api.fund.eastmoney.com/f10/lsjz'
const FUND_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Referer: 'https://fundf10.eastmoney.com/',
  Accept: 'application/json, text/javascript, */*; q=0.01',
}
const CACHE = new Map()
const TTL_MS = 6 * 60 * 60_000

function num(value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** Latest NAV for a fund code, e.g. 588200 → { code, date, nav, accNav, changePct }. */
export async function fundNav(code, { force = false } = {}) {
  const key = String(code || '')
  if (!/^\d{6}$/.test(key)) return { code: key, error: '基金代码无效' }
  const hit = CACHE.get(key)
  if (!force && hit && Date.now() - hit.at < TTL_MS) return hit.value
  if (!force) {
    const stored = Archive.read(`fund:${key}`, { maxAgeMs: 7 * 24 * 60 * 60_000 })
    if (stored && stored.at >= Archive.lastSessionClose()) {
      CACHE.set(key, { at: stored.at, value: stored.value })
      return stored.value
    }
  }
  const url = `${FUND_API}?fundCode=${key}&pageIndex=1&pageSize=3&_=${Date.now()}`
  let value
  try {
    const response = await fetch(url, { headers: FUND_HEADERS })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const payload = await response.json()
    const rows = payload?.Data?.LSJZList
    if (!Array.isArray(rows) || !rows.length) throw new Error('没有净值数据')
    const latest = rows[0]
    const date = String(latest.FSRQ || '').slice(0, 10)
    const nav = num(latest.DWJZ)
    const previous = rows[1] ? num(rows[1].DWJZ) : null
    const change =
      num(latest.JZZZL) ?? (nav !== null && previous ? ((nav - previous) / previous) * 100 : null)
    value = {
      code: key,
      date,
      nav,
      accNav: num(latest.LJJZ),
      changePct: change === null ? null : Math.round(change * 100) / 100,
      source: 'eastmoney',
    }
  } catch (error) {
    value = { code: key, error: `基金净值获取失败：${error.message}` }
  }
  CACHE.set(key, { at: Date.now(), value })
  if (!value.error) Archive.write(`fund:${key}`, value)
  return value
}

export function resetFundCache() {
  CACHE.clear()
}
