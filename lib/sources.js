/**
 * Market data sources.
 *
 * One registry owns provider adapters, failover order, and health. Callers ask
 * for normalized data and never touch a vendor endpoint directly, so adding a
 * provider or flipping the primary source is a settings change.
 *
 * Verified shapes:
 *  - Eastmoney: ulist quotes, kline history, related boards, peers, news search.
 *  - Tencent: GBK quote lines (`~` separated), ifzq daily kline, HK + index support.
 */

import { REGIME } from './scoring.js'

import * as Archive from './archive.js'
import {
  aShareCodeOf,
  chipFromMcp,
  codeOf,
  dragonTigerFromMcp,
  fundFlowFromMcp,
  mcpBreadth,
  signalsFromMcp,
  ztPoolFromMcp,
} from './mcp.js'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
const EASTMONEY_HEADERS = { 'User-Agent': UA, Referer: 'https://quote.eastmoney.com/' }
const TENCENT_HEADERS = { 'User-Agent': UA, Referer: 'https://gu.qq.com/' }
const DATACENTER = 'https://datacenter-web.eastmoney.com/api/data/v1/get'
const DATACENTER_HEADERS = { 'User-Agent': UA, Referer: 'https://data.eastmoney.com/' }
const SINA_HEADERS = { 'User-Agent': UA, Referer: 'https://finance.sina.com.cn/' }
const SINA_LIST = 'https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData'

/**
 * Sina covers the same ground as the eastmoney ranking for the three markets we
 * screen, which makes it a usable stand-in when push2.eastmoney.com is
 * unreachable. It has no 量比/主力资金/60 日涨幅, so those factors are left null
 * and the scorer falls back to the remaining ones.
 */
const SINA_NODES = {
  'm:0+t:6,m:1+t:2': 'hs_a',
  'm:0+t:80': 'cyb',
  'm:1+t:23': 'kcb',
}

function mapSinaRow(raw) {
  const symbol = String(raw.symbol || '')
  const code = String(raw.code || symbol.slice(2))
  const market = symbol.slice(0, 2) === 'sh' ? 1 : 0
  const mktcap = num(raw.mktcap)
  const nmc = num(raw.nmc)
  return {
    code,
    secid: code ? `${market}.${code}` : '',
    name: String(raw.name || ''),
    price: num(raw.trade),
    changePct: num(raw.changepercent),
    volume: num(raw.volume),
    amount: num(raw.amount),
    turnoverRate: num(raw.turnoverratio),
    pe: num(raw.per),
    volumeRatio: null,
    high: num(raw.high),
    low: num(raw.low),
    open: num(raw.open),
    preClose: num(raw.settlement),
    marketCap: mktcap === null ? null : mktcap * 10000,
    floatCap: nmc === null ? null : nmc * 10000,
    pb: num(raw.pb),
    chg60: null,
    chgYtd: null,
    mainFlow: null,
    industry: '',
    mainPct: null,
    net3: null,
    up: null,
    down: null,
  }
}

const sina = {
  async marketList({ fs = '', size = 100, page = 1 } = {}) {
    const node = SINA_NODES[fs]
    if (!node) return { total: 0, rows: [] }
    const url = `${SINA_LIST}?page=${page}&num=${size}&sort=amount&asc=0&node=${node}&symbol=`
    const body = parseJSONArray(await fetchText(url, SINA_HEADERS))
    const rows = Array.isArray(body) ? body : []
    return { total: 0, rows: rows.map(mapSinaRow) }
  },
}

const QUOTE = 'https://push2.eastmoney.com/api/qt'
const HISTORY = 'https://push2his.eastmoney.com/api/qt'
const TENCENT_QUOTE = 'https://qt.gtimg.cn/q='
const TENCENT_KLINE = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param='
const TENCENT_KLINE_PROXY = 'https://proxy.finance.qq.com/ifzqgtimg/appstock/app/fqkline/get?param='
const TENCENT_US_KLINE = 'https://web.ifzq.gtimg.cn/appstock/app/usfqkline/get?param='
const TENCENT_MINUTE = 'https://proxy.finance.qq.com/ifzqgtimg/appstock/app/kline/mkline?param='
const TENCENT_MINUTE_LINE = 'https://proxy.finance.qq.com/ifzqgtimg/appstock/app/minute/query?code='
const TENCENT_US_MINUTE = 'https://web.ifzq.gtimg.cn/appstock/app/UsMinute/query?code='

const INDEX_SECIDS = ['1.000001', '0.399001', '0.399006', '100.HSI', '124.HSTECH', '100.IXIC', '100.SPX', '100.DJIA']
const A_INDEX_SECIDS = INDEX_SECIDS.slice(0, 3)
const HK_INDEX_SECIDS = INDEX_SECIDS.slice(3, 5)
const US_INDEX_SECIDS = INDEX_SECIDS.slice(5)

const TIMEOUT_MS = 9000

function num(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function round(value, digits = 2) {
  if (!Number.isFinite(value)) return null
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/** Vendor feeds pad short names with spaces; A-share/HK names carry none. */
/** BK0438 → 438；港股/无法识别的板块返回 null。 */
function boardNumericCode(boardCode) {
  const matched = /^BK0*(\d+)$/i.exec(String(boardCode || ''))
  return matched ? matched[1] : null
}

function sinaSymbolOf(code) {
  if (/^[69]/.test(code)) return `sh${code}`
  if (/^[48]/.test(code)) return `bj${code}`
  return `sz${code}`
}

/** 批量取新浪实时价（GBK），用于给 datacenter 拿到的成分股补价格与涨跌幅。 */
async function sinaQuoteMap(codes) {
  const map = new Map()
  const list = codes.slice(0, 60).map(sinaSymbolOf).join(',')
  if (!list) return map
  const res = await fetch(`https://hq.sinajs.cn/list=${list}`, { headers: SINA_HEADERS })
  if (!res.ok) return map
  const text = new TextDecoder('gbk').decode(new Uint8Array(await res.arrayBuffer()))
  for (const line of text.split('\n')) {
    const matched = /hq_str_(?:sh|sz|bj)(\d{6})="([^"]*)"/.exec(line)
    if (!matched) continue
    const fields = matched[2].split(',')
    if (fields.length < 10) continue
    const price = num(fields[3])
    const preClose = num(fields[2])
    map.set(matched[1], {
      price,
      changePct: price !== null && preClose ? ((price - preClose) / preClose) * 100 : null,
      amount: num(fields[9]),
    })
  }
  return map
}

export function cleanName(value) {
  return String(value || '').replace(/\s+/g, '')
}

/**
 * Columns the pick engine needs from a `clist` row. Kept as one string so the
 * adapter and the screen module cannot drift apart.
 */
/** clist 不可用时用新浪板块榜（GBK JS 对象）取涨幅前 N 的概念板块。 */
async function sinaMarketBoards(size) {
  const res = await fetch('https://vip.stock.finance.sina.com.cn/q/view/newFLJK.php?param=class', {
    headers: SINA_HEADERS,
  })
  if (!res.ok) return []
  const text = new TextDecoder('gbk').decode(new Uint8Array(await res.arrayBuffer()))
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return []
  let table = null
  try {
    table = JSON.parse(text.slice(start, end + 1))
  } catch (error) {
    return []
  }
  const boards = Object.values(table || {})
    .map((value) => String(value).split(','))
    .filter((fields) => fields.length >= 6)
    .map((fields) => ({
      code: String(fields[0] || ''),
      name: cleanName(fields[1]),
      changePct: num(fields[5]),
      up: null,
      down: null,
    }))
    .filter((board) => board.name && board.changePct !== null)
  boards.sort((a, b) => b.changePct - a.changePct)
  return boards.slice(0, size)
}

/** push2 clist 不可用时的同类个股兜底：按板块数字代码取成分股，再用新浪补价格/涨跌幅。 */
async function datacenterPeers(boardCode, size) {
  const numeric = boardNumericCode(boardCode)
  if (!numeric) return []
  const url =
    `${DATACENTER}?reportName=RPT_F10_CORETHEME_BOARDTYPE&columns=SECURITY_CODE,SECURITY_NAME_ABBR` +
    `&filter=${encodeURIComponent(`(BOARD_CODE="${numeric}")`)}&pageNumber=1&pageSize=${Math.max(size * 3, 18)}` +
    '&source=WEB&client=WEB'
  const body = parseJSON(await fetchText(url, DATACENTER_HEADERS))
  const rows = body?.result?.data
  if (!Array.isArray(rows) || !rows.length) return []
  const base = rows
    .map((row) => ({ code: String(row.SECURITY_CODE || ''), name: cleanName(row.SECURITY_NAME_ABBR) }))
    .filter((row) => /^\d{6}$/.test(row.code))
  if (!base.length) return []
  const quotes = await sinaQuoteMap(base.map((row) => row.code)).catch(() => new Map())
  return base
    .map((row) => ({
      code: row.code,
      name: row.name,
      price: quotes.get(row.code)?.price ?? null,
      changePct: quotes.get(row.code)?.changePct ?? null,
      marketCap: null,
      amount: quotes.get(row.code)?.amount ?? 0,
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, size)
    .map(({ amount, ...rest }) => rest)
}

export const RANK_FIELDS =
  'f2,f3,f5,f6,f8,f9,f10,f12,f13,f14,f15,f16,f17,f18,f20,f21,f23,f24,f25,f62,f100,f184,f267'

/** `f268` returns a constant across rows, so it is deliberately absent. */
export function mapRankRow(row) {
  const code = String(row.f12 ?? '')
  const market = num(row.f13)
  return {
    code,
    secid: market === null ? '' : `${market}.${code}`,
    name: cleanName(row.f14),
    price: num(row.f2),
    changePct: num(row.f3),
    volume: num(row.f5),
    amount: num(row.f6),
    turnoverRate: num(row.f8),
    pe: num(row.f9),
    volumeRatio: num(row.f10),
    high: num(row.f15),
    low: num(row.f16),
    open: num(row.f17),
    preClose: num(row.f18),
    marketCap: num(row.f20),
    floatCap: num(row.f21),
    pb: num(row.f23),
    chg60: num(row.f24),
    chgYtd: num(row.f25),
    mainFlow: num(row.f62),
    industry: row.f100 ? String(row.f100) : '',
    mainPct: num(row.f184),
    net3: num(row.f267),
    up: num(row.f104),
    down: num(row.f105),
  }
}

async function fetchText(url, headers, timeoutMs = TIMEOUT_MS) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { headers, signal: controller.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await response.text()
  } finally {
    clearTimeout(timer)
  }
}

async function fetchBytes(url, headers, timeoutMs = TIMEOUT_MS) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { headers, signal: controller.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return new Uint8Array(await response.arrayBuffer())
  } finally {
    clearTimeout(timer)
  }
}

function parseJSON(text) {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('unexpected response body')
  return JSON.parse(text.slice(start, end + 1))
}

/** Sina answers with a bare JSON array, which parseJSON's object slicing breaks. */
function parseJSONArray(text) {
  const source = String(text || '').trim()
  if (!source || source === 'null') return []
  const start = source.indexOf('[')
  const end = source.lastIndexOf(']')
  if (start < 0 || end <= start) return []
  const body = JSON.parse(source.slice(start, end + 1))
  return Array.isArray(body) ? body : []
}

function parseKlines(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .map((line) => {
      const parts = String(line).split(',')
      if (parts.length < 6) return null
      return {
        date: parts[0],
        open: num(parts[1]),
        close: num(parts[2]),
        high: num(parts[3]),
        low: num(parts[4]),
        volume: num(parts[5]),
        amount: num(parts[6]),
        changePct: num(parts[8]),
        turnover: num(parts[10]),
      }
    })
    .filter(Boolean)
}

/* ------------------------------------------------------------------ */
/* Eastmoney                                                           */
/* ------------------------------------------------------------------ */

const EM_QUOTE_FIELDS = 'f2,f3,f4,f5,f6,f8,f9,f12,f13,f14,f15,f16,f17,f18,f20,f21,f23'

const eastmoney = {
  id: 'eastmoney',
  label: '东方财富',

  async quotes(stocks) {
    const map = new Map()
    if (!stocks.length) return map
    const url = `${QUOTE}/ulist.np/get?fltt=2&invt=2&fields=${EM_QUOTE_FIELDS}&secids=${stocks
      .map((stock) => stock.secid)
      .join(',')}`
    const body = parseJSON(await fetchText(url, EASTMONEY_HEADERS))
    const rows = body?.data?.diff
    if (!Array.isArray(rows)) return map
    for (const row of rows) {
      const code = String(row.f12)
      map.set(code, {
        code,
        name: cleanName(row.f14),
        price: num(row.f2),
        prevClose: num(row.f18),
        change: num(row.f4),
        changePct: num(row.f3),
        high: num(row.f15),
        low: num(row.f16),
        open: num(row.f17),
        volume: num(row.f5),
        amount: num(row.f6),
        turnoverRate: num(row.f8),
        pe: num(row.f9),
        marketCap: num(row.f20),
        floatCap: num(row.f21),
        pb: num(row.f23),
        source: 'eastmoney',
      })
    }
    return map
  },

  async kline(secid, limit) {
    const url =
      `${HISTORY}/stock/kline/get?secid=${secid}&klt=101&fqt=1&lmt=${limit}&end=20500101` +
      '&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61'
    const body = parseJSON(await fetchText(url, EASTMONEY_HEADERS))
    return parseKlines(body?.data?.klines)
  },

  async minuteBars(symbol, limit = 240) {
    const body = parseJSON(await fetchText(`${TENCENT_MINUTE_LINE}${symbol}`, TENCENT_HEADERS))
    const lines = body?.data?.[symbol]?.data?.data
    if (!Array.isArray(lines)) return []
    const stamp = new Date()
    const day = `${stamp.getFullYear()}-${String(stamp.getMonth() + 1).padStart(2, '0')}-${String(stamp.getDate()).padStart(2, '0')}`
    const buckets = new Map()
    let prevVolume = 0
    let prevAmount = 0
    for (const line of lines) {
      const parts = String(line).split(/\s+/)
      if (parts.length < 3 || parts[0].length !== 4) continue
      const minutes = Number(parts[0].slice(0, 2)) * 60 + Number(parts[0].slice(2, 4))
      const price = num(parts[1])
      const volume = num(parts[2])
      const amount = num(parts[3])
      if (price === null) continue
      const key = Math.floor(minutes / 5) * 5
      const deltaVolume = volume !== null ? Math.max(0, volume - prevVolume) : 0
      const deltaAmount = amount !== null ? Math.max(0, amount - prevAmount) : 0
      prevVolume = volume === null ? prevVolume : volume
      prevAmount = amount === null ? prevAmount : amount
      const bucket = buckets.get(key)
      if (!bucket) {
        buckets.set(key, { key, open: price, close: price, high: price, low: price, volume: deltaVolume, amount: deltaAmount })
      } else {
        bucket.close = price
        bucket.high = Math.max(bucket.high, price)
        bucket.low = Math.min(bucket.low, price)
        bucket.volume += deltaVolume
        bucket.amount += deltaAmount
      }
    }
    const bars = Array.from(buckets.values())
      .sort((a, b) => a.key - b.key)
      .map((bucket) => ({
        date: `${day} ${String(Math.floor(bucket.key / 60)).padStart(2, '0')}:${String(bucket.key % 60).padStart(2, '0')}`,
        open: bucket.open,
        close: bucket.close,
        high: bucket.high,
        low: bucket.low,
        volume: bucket.volume,
        amount: bucket.amount,
        changePct: null,
        turnover: null,
      }))
    return bars.slice(-limit)
  },

  async intraday(secid, limit = 240) {
    const url =
      `${HISTORY}/stock/kline/get?secid=${secid}&klt=5&fqt=1&lmt=${limit}&end=20500101` +
      '&fields1=f1,f2,f3,f4,f5&fields2=f51,f52,f53,f54,f55,f56,f57'
    const body = parseJSON(await fetchText(url, EASTMONEY_HEADERS))
    return parseKlines(body?.data?.klines)
  },

  async indices(secids) {
    const mapped = secids.map((secid) => ({ code: secid.split('.')[1], secid }))
    const byCode = await this.quotes(mapped)
    const map = new Map()
    for (const [index, secid] of secids.entries()) {
      const quote = byCode.get(mapped[index].code)
      if (quote) map.set(secid, quote)
    }
    return map
  },

  async boards(secid) {
    const url =
      `${QUOTE}/slist/get?spt=3&secid=${secid}&fields=f12,f13,f14,f3,f104,f105&pn=1&pz=24&po=1&np=1&fltt=2&invt=2`
    const body = parseJSON(await fetchText(url, EASTMONEY_HEADERS))
    const rows = body?.data?.diff
    if (!Array.isArray(rows)) return []
    return rows
      .filter((row) => /^(BK|HK)/.test(String(row.f12 || '')))
      .map((row, index) => ({
        code: String(row.f12),
        name: cleanName(row.f14),
        changePct: num(row.f3),
        up: num(row.f104),
        down: num(row.f105),
        kind: index === 0 ? 'industry' : 'concept',
      }))
  },

  async peers(boardCode, size = 16) {
    try {
      const url =
        `${QUOTE}/clist/get?pn=1&pz=${size}&po=1&np=1&fltt=2&invt=2&fid=f3&fs=b:${boardCode}` +
        '&fields=f2,f3,f12,f14,f20'
      const body = parseJSON(await fetchText(url, EASTMONEY_HEADERS))
      const rows = body?.data?.diff
      if (Array.isArray(rows) && rows.length) {
        return rows.map((row) => ({
          code: String(row.f12),
          name: cleanName(row.f14),
          price: num(row.f2),
          changePct: num(row.f3),
          marketCap: num(row.f20),
        }))
      }
    } catch (error) {
      // push2 的 clist 在部分网络下被阻断，继续走 datacenter 兜底
    }
    return datacenterPeers(boardCode, size)
  },

  async news(keyword, limit) {
    const param = JSON.stringify({
      uid: '',
      keyword,
      type: ['cmsArticleWebOld'],
      client: 'web',
      clientType: 'web',
      clientVersion: 'curr',
      param: {
        cmsArticleWebOld: {
          searchScope: 'default',
          sort: 'default',
          pageIndex: 1,
          pageSize: limit,
          preTag: '',
          postTag: '',
        },
      },
    })
    const url = `https://search-api-web.eastmoney.com/search/jsonp?cb=cb&param=${encodeURIComponent(param)}`
    const body = parseJSON(await fetchText(url, EASTMONEY_HEADERS))
    const rows = body?.result?.cmsArticleWebOld
    if (!Array.isArray(rows)) return { items: [], score: 0, label: 'neutral' }
    return this.summarizeNews(rows, limit)
  },

  summarizeNews(rows, limit) {
    const POSITIVE = [
      '增持', '回购', '中标', '预增', '扭亏', '新高', '突破', '利好', '签约', '合作',
      '提价', '获批', '分红', '超预期', '涨停', '加码', '扩产', '订单',
    ]
    const NEGATIVE = [
      '减持', '亏损', '预亏', '处罚', '立案', '诉讼', '退市', '质押', '下调', '违约',
      '风险', '警示', '问询', '解禁', '跌停', '终止', '调查',
    ]
    const items = rows.slice(0, limit).map((row) => {
      const title = String(row.title || '').replace(/<[^>]+>/g, '')
      const content = String(row.content || '').replace(/<[^>]+>/g, '')
      const text = `${title} ${content}`
      let score = 0
      for (const word of POSITIVE) if (text.includes(word)) score += 1
      for (const word of NEGATIVE) if (text.includes(word)) score -= 1
      return {
        title,
        excerpt: content.slice(0, 160),
        date: String(row.date || ''),
        source: String(row.mediaName || ''),
        url: String(row.url || ''),
        sentiment: score > 0 ? 'pos' : score < 0 ? 'neg' : 'neutral',
      }
    })
    const total = items.reduce(
      (sum, item) => sum + (item.sentiment === 'pos' ? 1 : item.sentiment === 'neg' ? -1 : 0),
      0,
    )
    return { items, score: total, label: total > 0 ? 'pos' : total < 0 ? 'neg' : 'neutral' }
  },

  async marketBoards(size = 8) {
    try {
      const url =
        `${QUOTE}/clist/get?pn=1&pz=${size}&po=1&np=1&fltt=2&invt=2&fid=f3&fs=m:90+t:3` +
        '&fields=f2,f3,f12,f14,f104,f105'
      const body = parseJSON(await fetchText(url, EASTMONEY_HEADERS))
      const rows = body?.data?.diff
      if (Array.isArray(rows) && rows.length) {
        return rows.map((row) => ({
          code: String(row.f12),
          name: cleanName(row.f14),
          changePct: num(row.f3),
          up: num(row.f104),
          down: num(row.f105),
        }))
      }
    } catch (error) {
      // push2 的 clist 在部分网络下被阻断，继续走新浪板块榜
    }
    return sinaMarketBoards(size)
  },

  async screen(size = 200) {
    const url =
      `${QUOTE}/clist/get?pn=1&pz=${size}&po=1&np=1&fltt=2&invt=2&fid=f3` +
      '&fs=m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23&fields=f2,f3,f8,f10,f12,f14,f20,f62'
    const body = parseJSON(await fetchText(url, EASTMONEY_HEADERS))
    const rows = body?.data?.diff
    if (!Array.isArray(rows)) return []
    return rows.map((row) => ({
      code: String(row.f12),
      name: cleanName(row.f14),
      price: num(row.f2),
      changePct: num(row.f3),
      turnoverRate: num(row.f8),
      volumeRatio: num(row.f10),
      marketCap: num(row.f20),
      mainFlow: num(row.f62),
    }))
  },

  async rank({ fs = '', fid = 'f6', size = 100, page = 1, fields = RANK_FIELDS } = {}) {
    const url =
      `${QUOTE}/clist/get?pn=${page}&pz=${size}&po=1&np=1&fltt=2&invt=2&fid=${fid}` +
      `&fs=${fs}&fields=${fields}`
    const body = parseJSON(await fetchText(url, EASTMONEY_HEADERS))
    const data = body?.data
    const rows = Array.isArray(data?.diff) ? data.diff : []
    return { total: num(data?.total) || rows.length, rows: rows.map(mapRankRow) }
  },

  async breadth() {
    const url =
      `${QUOTE}/ulist.np/get?fltt=2&invt=2&fields=f2,f3,f12,f14,f104,f105,f106` +
      '&secids=1.000001,0.399001'
    const body = parseJSON(await fetchText(url, EASTMONEY_HEADERS))
    const rows = body?.data?.diff
    if (!Array.isArray(rows) || rows.length === 0) return null
    let up = 0
    let down = 0
    let flat = 0
    for (const row of rows) {
      up += num(row.f104) || 0
      down += num(row.f105) || 0
      flat += num(row.f106) || 0
    }
    if (up + down + flat === 0) return null
    return { up, down, flat, total: up + down + flat, source: 'eastmoney' }
  },

  async limitPool() {
    const now = new Date()
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
    const url =
      'https://push2ex.eastmoney.com/getTopicZTPool?ut=7eea3edcaed734bea9cbfc24409ed989' +
      `&dpt=wz.ztzt&Pageindex=0&pagesize=600&sort=fbt%3Aasc&date=${stamp}`
    const body = parseJSON(await fetchText(url, EASTMONEY_HEADERS))
    const pool = body?.data?.pool
    if (!Array.isArray(pool) || pool.length === 0) return null
    let twenty = 0
    let multi = 0
    let streak = 0
    for (const item of pool) {
      if ((num(item.zdp) || 0) >= 19.5) twenty += 1
      const boards = num(item.lbc) || 0
      if (boards >= 2) multi += 1
      if (boards > streak) streak = boards
    }
    return { up: pool.length, twenty, multi, streak, date: stamp, source: 'eastmoney' }
  },

  async fundFlow(secid, limit = 5) {
    const url =
      `${HISTORY}/stock/fflow/daykline/get?lmt=${limit}&klt=101&secid=${secid}` +
      '&fields1=f1,f2,f3,f7&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63,f64,f65'
    const body = parseJSON(await fetchText(url, EASTMONEY_HEADERS))
    const rows = body?.data?.klines
    if (!Array.isArray(rows)) return []
    return rows.map((line) => {
      const parts = String(line).split(',')
      return {
        date: parts[0],
        main: num(parts[1]),
        small: num(parts[2]),
        medium: num(parts[3]),
        large: num(parts[4]),
        superLarge: num(parts[5]),
        mainPct: num(parts[6]),
      }
    })
  },

  async test() {
    const map = await this.quotes([{ code: '600519', secid: '1.600519', kind: 'astock' }])
    const quote = map.get('600519')
    if (!quote) throw new Error('未返回行情')
    return `贵州茅台 ${quote.price ?? '—'}`
  },
}

/* ------------------------------------------------------------------ */
/* Tencent (fallback)                                                  */
/* ------------------------------------------------------------------ */

const US_INDEX_TENCENT = {
  IXIC: 'us.IXIC',
  SPX: 'us.INX',
  DJIA: 'us.DJI',
  NDX: 'us.NDX',
}

const US_MARKET_SUFFIX = {
  '105': '.OQ',
  '106': '.N',
  '107': '.AM',
}

export function isUsSecid(secid) {
  const [market, code] = String(secid || '').split('.')
  if (!market || !code) return false
  if (market === '105' || market === '106' || market === '107') return true
  return market === '100' && Object.prototype.hasOwnProperty.call(US_INDEX_TENCENT, code)
}

export function tencentSymbol(secid) {
  const [market, code] = String(secid || '').split('.')
  if (!market || !code) return null
  if (market === '1') return `sh${code}`
  if (market === '0') return `sz${code}`
  if (market === '100' && US_INDEX_TENCENT[code]) return US_INDEX_TENCENT[code]
  if (market === '116' || market === '100' || market === '124') return `hk${code}`
  if (US_MARKET_SUFFIX[market]) return `us${code.replace(/_/g, '.')}`
  return null
}

export function tencentUsKlineSymbol(secid) {
  const [market, code] = String(secid || '').split('.')
  if (!market || !code) return null
  if (market === '100' && US_INDEX_TENCENT[code]) return US_INDEX_TENCENT[code]
  const suffix = US_MARKET_SUFFIX[market]
  if (suffix) return `us${code.replace(/_/g, '.')}${suffix}`
  return null
}

const tencent = {
  id: 'tencent',
  label: '腾讯行情',

  async quotes(stocks) {
    const map = new Map()
    const symbols = []
    const bySymbol = new Map()
    for (const stock of stocks) {
      const symbol = tencentSymbol(stock.secid)
      if (!symbol) continue
      symbols.push(symbol)
      bySymbol.set(symbol, stock)
    }
    if (!symbols.length) return map
    const text = new TextDecoder('gbk').decode(
      await fetchBytes(`${TENCENT_QUOTE}${symbols.join(',')}`, TENCENT_HEADERS),
    )
    for (const line of text.split(';')) {
      const marker = line.indexOf('="')
      if (marker < 0) continue
      const symbol = line.slice(0, marker).replace('v_', '').trim()
      const stock = bySymbol.get(symbol)
      if (!stock) continue
      const fields = line.slice(marker + 2).split('~')
      if (fields.length < 35) continue
      const isHongKong = symbol.startsWith('hk')
      const isUS = symbol.startsWith('us')
      const price = num(fields[3])
      map.set(stock.code, {
        code: isUS ? stock.code : String(fields[2] || stock.code),
        name: cleanName(fields[1]),
        price,
        prevClose: num(fields[4]),
        open: num(fields[5]),
        change: num(fields[31]),
        changePct: num(fields[32]),
        high: num(fields[33]),
        low: num(fields[34]),
        volume: num(fields[36]),
        amount: isHongKong || isUS ? num(fields[37]) : num(fields[37]) !== null ? num(fields[37]) * 1e4 : null,
        turnoverRate: num(fields[38]),
        pe: num(fields[39]),
        marketCap: num(fields[45]) !== null ? num(fields[45]) * 1e8 : null,
        floatCap: num(fields[44]) !== null ? num(fields[44]) * 1e8 : null,
        pb: isHongKong || isUS ? null : num(fields[46]),
        source: 'tencent',
      })
    }
    return map
  },

  async kline(secid, limit) {
    const us = isUsSecid(secid)
    const symbol = us ? tencentUsKlineSymbol(secid) : tencentSymbol(secid)
    if (!symbol) return []
    const query = `${symbol},day,,,${limit},qfq`
    // web.ifzq 会间歇返回 501 反爬页，proxy.finance 是同一接口的镜像，优先用它。
    const candidates = us
      ? [`${TENCENT_US_KLINE}${query}`, `${TENCENT_KLINE_PROXY}${query}`]
      : [`${TENCENT_KLINE_PROXY}${query}`, `${TENCENT_KLINE}${query}`]
    let body = null
    for (const url of candidates) {
      try {
        const parsed = parseJSON(await fetchText(url, TENCENT_HEADERS))
        if (parsed && parsed.data && parsed.data[symbol]) {
          body = parsed
          break
        }
      } catch {
        // try the next mirror
      }
    }
    const node = body?.data?.[symbol]
    const rows = node?.qfqday || node?.day || node?.hfqday
    if (!Array.isArray(rows)) return []
    const bars = []
    let previous = null
    for (const row of rows) {
      const close = num(row[2])
      const open = num(row[1])
      const high = num(row[3])
      const low = num(row[4])
      const volume = num(row[5])
      bars.push({
        date: String(row[0]),
        open,
        close,
        high,
        low,
        volume,
        amount: null,
        changePct: previous && previous !== 0 && close !== null ? round((close / previous - 1) * 100) : null,
        turnover: null,
      })
      previous = close
    }
    return bars
  },

  async minuteBars(symbol, limit = 240, baseUrl = TENCENT_MINUTE_LINE) {
    const body = parseJSON(await fetchText(`${baseUrl}${symbol}`, TENCENT_HEADERS))
    const dataNode = body?.data?.[symbol]?.data
    const lines = dataNode?.data
    if (!Array.isArray(lines)) return []
    const rawDate = String(dataNode?.date || '')
    const stamp = new Date()
    const day = /^\d{8}$/.test(rawDate)
      ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
      : `${stamp.getFullYear()}-${String(stamp.getMonth() + 1).padStart(2, '0')}-${String(stamp.getDate()).padStart(2, '0')}`
    const buckets = new Map()
    let prevVolume = 0
    let prevAmount = 0
    for (const line of lines) {
      const parts = String(line).split(/\s+/)
      if (parts.length < 3 || parts[0].length !== 4) continue
      const minutes = Number(parts[0].slice(0, 2)) * 60 + Number(parts[0].slice(2, 4))
      const price = num(parts[1])
      const volume = num(parts[2])
      const amount = num(parts[3])
      if (price === null) continue
      const key = Math.floor(minutes / 5) * 5
      const deltaVolume = volume !== null ? Math.max(0, volume - prevVolume) : 0
      const deltaAmount = amount !== null ? Math.max(0, amount - prevAmount) : 0
      prevVolume = volume === null ? prevVolume : volume
      prevAmount = amount === null ? prevAmount : amount
      const bucket = buckets.get(key)
      if (!bucket) {
        buckets.set(key, { key, open: price, close: price, high: price, low: price, volume: deltaVolume, amount: deltaAmount })
      } else {
        bucket.close = price
        bucket.high = Math.max(bucket.high, price)
        bucket.low = Math.min(bucket.low, price)
        bucket.volume += deltaVolume
        bucket.amount += deltaAmount
      }
    }
    const bars = Array.from(buckets.values())
      .sort((a, b) => a.key - b.key)
      .map((bucket) => ({
        date: `${day} ${String(Math.floor(bucket.key / 60)).padStart(2, '0')}:${String(bucket.key % 60).padStart(2, '0')}`,
        open: bucket.open,
        close: bucket.close,
        high: bucket.high,
        low: bucket.low,
        volume: bucket.volume,
        amount: bucket.amount,
        changePct: null,
        turnover: null,
      }))
    return bars.slice(-limit)
  },

  async intraday(secid, limit = 240) {
    if (isUsSecid(secid)) {
      const usSym = tencentUsKlineSymbol(secid)
      if (!usSym) return []
      const minutes = await this.minuteBars(usSym, limit, TENCENT_US_MINUTE)
      return Array.isArray(minutes) ? minutes : []
    }
    const symbol = tencentSymbol(secid)
    if (!symbol) return []
    const body = parseJSON(await fetchText(`${TENCENT_MINUTE}${symbol},m5,,${limit}`, TENCENT_HEADERS))
    const rows = body?.data?.[symbol]?.m5
    if (!Array.isArray(rows) || !rows.length) {
      const minutes = await this.minuteBars(symbol, limit)
      return Array.isArray(minutes) ? minutes : []
    }
    const bars = []
    for (const row of rows) {
      const stamp = String(row[0] || '')
      if (stamp.length < 12) continue
      const open = num(row[1])
      const close = num(row[2])
      const high = num(row[3])
      const low = num(row[4])
      if (open === null || close === null || high === null || low === null) continue
      bars.push({
        date: `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)} ${stamp.slice(8, 10)}:${stamp.slice(10, 12)}`,
        open,
        close,
        high,
        low,
        volume: num(row[5]),
        amount: null,
        changePct: null,
        turnover: null,
      })
    }
    return bars
  },

  async indices(secids) {
    const map = new Map()
    const symbols = []
    const bySymbol = new Map()
    for (const secid of secids) {
      const symbol = tencentSymbol(secid)
      if (!symbol) continue
      symbols.push(symbol)
      bySymbol.set(symbol, secid)
    }
    if (!symbols.length) return map
    const text = new TextDecoder('gbk').decode(
      await fetchBytes(`${TENCENT_QUOTE}${symbols.join(',')}`, TENCENT_HEADERS),
    )
    for (const line of text.split(';')) {
      const marker = line.indexOf('="')
      if (marker < 0) continue
      const symbol = line.slice(0, marker).replace('v_', '').trim()
      const secid = bySymbol.get(symbol)
      if (!secid) continue
      const fields = line.slice(marker + 2).split('~')
      if (fields.length < 35) continue
      map.set(secid, {
        code: String(fields[2] || ''),
        name: cleanName(fields[1]),
        price: num(fields[3]),
        prevClose: num(fields[4]),
        change: num(fields[31]),
        changePct: num(fields[32]),
        high: num(fields[33]),
        low: num(fields[34]),
        source: 'tencent',
      })
    }
    return map
  },

  async test() {
    const map = await this.quotes([{ code: '600519', secid: '1.600519', kind: 'astock' }])
    const quote = map.get('600519')
    if (!quote) throw new Error('未返回行情')
    return `贵州茅台 ${quote.price ?? '—'}`
  },
}

const ADAPTERS = { eastmoney, tencent }
export const SOURCE_IDS = Object.keys(ADAPTERS)

/* ------------------------------------------------------------------ */
/* Registry                                                            */
/* ------------------------------------------------------------------ */

export function createSources(getState, persist, options = {}) {
  const mcp = options.mcp || null
  let mcpBreadthCache = { at: 0, value: null }
  const mcpFlowCache = new Map()
  const mcpChipCache = new Map()
  let mcpLimitCache = { at: 0, value: null }
  let mcpDragonCache = { at: 0, value: null }

  function yyyymmdd(date) {
    return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`
  }

  function healthOf(name) {
    const state = getState()
    if (!state.sourceHealth[name]) {
      state.sourceHealth[name] = {
        attempts: 0,
        successes: 0,
        consecutiveFailures: 0,
        recent: [],
        lastOkAt: null,
        lastFailAt: null,
        lastError: null,
        latencyMs: null,
        latencyTotal: 0,
        latencySamples: 0,
        switchedTo: null,
        switchReason: null,
        switchedAt: null,
      }
    }
    const health = state.sourceHealth[name]
    if (!Array.isArray(health.recent)) health.recent = []
    return health
  }

  function record(name, ok, latencyMs, error) {
    const health = healthOf(name)
    health.attempts += 1
    health.recent.push(ok ? 1 : 0)
    if (health.recent.length > 8) health.recent.shift()
    if (ok) {
      health.successes += 1
      health.consecutiveFailures = 0
      health.lastOkAt = Date.now()
      health.latencyMs = Math.round(latencyMs)
      health.latencyTotal = (health.latencyTotal || 0) + latencyMs
      health.latencySamples = (health.latencySamples || 0) + 1
    } else {
      health.consecutiveFailures += 1
      health.lastFailAt = Date.now()
      health.lastError = error instanceof Error ? error.message : String(error)
    }
    persist()
  }

  /** Record why a request fell through to the next provider. */
  function markSwitch(name, error) {
    const candidates = order()
    const index = candidates.indexOf(name)
    const next = index >= 0 && index < candidates.length - 1 ? candidates[index + 1] : null
    if (!next) return
    const health = healthOf(name)
    health.switchedTo = next
    health.switchReason = error instanceof Error ? error.message : String(error)
    health.switchedAt = Date.now()
  }

  function order() {
    const settings = getState().settings.sources
    const list = []
    if (settings.enabled[settings.primary] !== false) list.push(settings.primary)
    for (const name of settings.fallback) {
      if (name !== settings.primary && settings.enabled[name] !== false && ADAPTERS[name]) list.push(name)
    }
    if (list.length === 0) list.push(settings.primary)

    // Circuit breaker: a provider failing repeatedly inside a short window
    // steps aside for ten minutes so requests do not keep retrying a blocked host.
    const now = Date.now()
    const healthy = list.filter((name) => {
      const health = healthOf(name)
      const recent = Array.isArray(health.recent) ? health.recent : []
      const failures = recent.filter((value) => value === 0).length
      const cooling = failures >= 3 && health.lastFailAt && now - health.lastFailAt < 600_000
      return !cooling
    })
    return healthy.length > 0 ? healthy : list
  }

  async function attempt(name, operation) {
    const adapter = ADAPTERS[name]
    if (!adapter) throw new Error(`未知数据源 ${name}`)
    const started = Date.now()
    try {
      const value = await operation(adapter)
      record(name, true, Date.now() - started)
      return value
    } catch (error) {
      record(name, false, Date.now() - started, error)
      markSwitch(name, error)
      throw error
    }
  }

  async function quotes(stocks) {
    const wanted = new Map(stocks.map((stock) => [stock.code, stock]))
    const result = new Map()
    const used = []
    const errors = []
    for (const name of order()) {
      const remaining = stocks.filter((stock) => !result.has(stock.code))
      if (remaining.length === 0) break
      try {
        const partial = await attempt(name, (adapter) => adapter.quotes(remaining))
        for (const [code, quote] of partial) {
          if (!result.has(code)) result.set(code, quote)
        }
        if (partial.size > 0) used.push(name)
      } catch (error) {
        errors.push(`${name}: ${error.message}`)
      }
    }
    return {
      quotes: result,
      source: used.length === 1 ? used[0] : used.length > 1 ? used.join('+') : null,
      missing: [...wanted.keys()].filter((code) => !result.has(code)),
      errors,
    }
  }

  /** Serve immutable daily bars from disk when the session is closed. */
  function archiveKline(key, limit) {
    if (!Archive.marketClosed()) return null
    const stored = Archive.read(key, { maxAgeMs: 30 * 24 * 60 * 60_000 })
    if (!stored || stored.at < Archive.lastSessionClose()) return null
    const bars = Array.isArray(stored.value) ? stored.value : null
    if (!bars || bars.length < 2) return null
    return { bars: bars.slice(-limit), source: 'cache' }
  }

  async function kline(stock, limit = 70) {
    const key = `kline:${stock.secid}:${limit}`
    const archived = archiveKline(key, limit)
    if (archived) return archived
    for (const name of order()) {
      try {
        const bars = await attempt(name, (adapter) => adapter.kline(stock.secid, limit))
        if (Array.isArray(bars) && bars.length >= 2) {
          Archive.write(key, bars)
          return { bars, source: name }
        }
      } catch {
        // Try the next provider.
      }
    }
    return { bars: [], source: null }
  }

  async function intraday(stock, limit = 240) {
    for (const name of order()) {
      try {
        const bars = await attempt(name, (adapter) => adapter.intraday(stock.secid, limit))
        if (Array.isArray(bars) && bars.length >= 2) return { bars, source: name }
      } catch {
        // Try the next provider.
      }
    }
    return { bars: [], source: null }
  }

  async function klineSecid(secid, limit = 40) {
    const key = `kline:${secid}:${limit}`
    const archived = archiveKline(key, limit)
    if (archived) return archived
    for (const name of order()) {
      try {
        const bars = await attempt(name, (adapter) => adapter.kline(secid, limit))
        if (Array.isArray(bars) && bars.length >= 2) {
          Archive.write(key, bars)
          return { bars, source: name }
        }
      } catch {
        // Try the next provider.
      }
    }
    return { bars: [], source: null }
  }

  async function indices(secids) {
    let map = new Map()
    for (const name of order()) {
      try {
        const partial = await attempt(name, (adapter) => adapter.indices(secids))
        for (const [secid, quote] of partial) if (!map.has(secid)) map.set(secid, quote)
        if (map.size >= secids.length) break
      } catch {
        // Try the next provider.
      }
    }
    return map
  }

  function isEnabled(name) {
    return getState().settings.sources.enabled[name] !== false
  }

  async function boards(stock) {
    if (stock?.kind === 'us') return { boards: [], source: null }
    if (!isEnabled('eastmoney')) return { boards: [], source: null }
    try {
      const rows = await attempt('eastmoney', (adapter) => adapter.boards(stock.secid))
      return { boards: rows.filter((board) => board.changePct !== null), source: 'eastmoney' }
    } catch {
      return { boards: [], source: null }
    }
  }

  async function peers(boardCode, size = 16) {
    if (!isEnabled('eastmoney')) return { peers: [], source: null }
    try {
      const rows = await attempt('eastmoney', (adapter) => adapter.peers(boardCode, size))
      return { peers: rows, source: 'eastmoney' }
    } catch {
      return { peers: [], source: null }
    }
  }

  /**
   * News lookup accepts several keywords (current name, former names, code).
   * A renamed stock keeps its old articles under the old name, so we query
   * each keyword and merge the hits instead of trusting a single one.
   */
  async function news(keywords, limit = 6) {
    if (!isEnabled('eastmoney')) return { news: null, source: null }
    const list = (Array.isArray(keywords) ? keywords : [keywords])
      .map((item) => String(item || '').trim())
      .filter(Boolean)
      .slice(0, 4)
    if (list.length === 0) return { news: null, source: null }
    let best = null
    const seen = new Set()
    const items = []
    for (const keyword of list) {
      try {
        const value = await attempt('eastmoney', (adapter) => adapter.news(keyword, limit))
        if (value && Array.isArray(value.items) && value.items.length) {
          if (!best || value.items.length > best.items.length) best = value
          for (const item of value.items) {
            const key = item.url || `${item.title || ''}|${item.date || ''}`
            if (seen.has(key)) continue
            seen.add(key)
            items.push(item)
          }
        }
      } catch {
        // A single keyword miss must not fail the whole lookup.
      }
      if (items.length >= limit) break
    }
    if (!best || items.length === 0) return { news: null, source: null }
    const merged = items
      .slice()
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      .slice(0, limit)
    return { news: { ...best, items: merged }, source: 'eastmoney' }
  }

  async function fundFlow(secid, limit = 5) {
    if (isEnabled('eastmoney')) {
      try {
        const rows = await attempt('eastmoney', (adapter) => adapter.fundFlow(secid, limit))
        if (rows && rows.length) return { flow: rows, source: 'eastmoney' }
      } catch {
        // Fall through to the MCP bridge below.
      }
    }
    const code = mcp ? aShareCodeOf(secid) : null
    if (mcp && code && mcp.has('stock-sdk', 'get_individual_fund_flow')) {
      const cached = mcpFlowCache.get(code)
      if (cached && Date.now() - cached.at < 300_000) {
        return { flow: cached.flow.slice(-limit), source: 'stock-sdk' }
      }
      try {
        const value = await mcp.call('stock-sdk', 'get_individual_fund_flow', { symbol: code, period: 'daily' })
        const flow = fundFlowFromMcp(value, 30)
        if (flow.length) {
          mcpFlowCache.set(code, { at: Date.now(), flow })
          return { flow: flow.slice(-limit), source: 'stock-sdk' }
        }
      } catch {
        // MCP source unavailable: report no flow data.
      }
    }
    return { flow: [], source: null }
  }

  async function chip(code) {
    if (!mcp || !code || !mcp.has('stock-sdk', 'get_chip_distribution')) return { chip: null, source: null }
    const cached = mcpChipCache.get(code)
    if (cached && Date.now() - cached.at < 60_000) return { chip: cached.chip, source: 'stock-sdk' }
    try {
      const value = await mcp.call('stock-sdk', 'get_chip_distribution', { symbol: code, days: 5 })
      const data = chipFromMcp(value)
      if (data) {
        mcpChipCache.set(code, { at: Date.now(), chip: data })
        return { chip: data, source: 'stock-sdk' }
      }
    } catch {
      // MCP source unavailable: leave chip data empty.
    }
    return { chip: null, source: null }
  }

  async function dragonTiger() {
    if (!mcp || !mcp.has('stock-sdk', 'get_dragon_tiger_detail')) return null
    if (mcpDragonCache.value && Date.now() - mcpDragonCache.at < 600_000) return mcpDragonCache.value
    try {
      const end = new Date()
      const start = new Date(end.getTime() - 6 * 86400000)
      const value = await mcp.call('stock-sdk', 'get_dragon_tiger_detail', {
        startDate: yyyymmdd(start),
        endDate: yyyymmdd(end),
      })
      const data = dragonTigerFromMcp(value, 12)
      if (data) {
        mcpDragonCache = { at: Date.now(), value: data }
        return data
      }
    } catch {
      // MCP source unavailable: caller falls back to its own error text.
    }
    return null
  }

  async function klineSignals(code, days = 35) {
    if (!mcp || !code || !mcp.has('stock-sdk', 'get_kline_signals')) return { signals: [], source: null }
    try {
      const start = new Date(Date.now() - days * 86400000)
      const value = await mcp.call('stock-sdk', 'get_kline_signals', {
        symbol: codeOf(code),
        startDate: yyyymmdd(start),
      })
      return { signals: signalsFromMcp(value, 8), source: 'stock-sdk' }
    } catch {
      return { signals: [], source: null }
    }
  }

  async function marketBoards(size = 8) {
    if (!isEnabled('eastmoney')) return { boards: [], source: null }
    try {
      return { boards: await attempt('eastmoney', (adapter) => adapter.marketBoards(size)), source: 'eastmoney' }
    } catch {
      return { boards: [], source: null }
    }
  }

  async function screen(size = 200) {
    if (!isEnabled('eastmoney')) return { rows: [], source: null }
    try {
      const rows = await attempt('eastmoney', (adapter) => adapter.screen(size))
      return { rows, source: 'eastmoney' }
    } catch {
      return { rows: [], source: null }
    }
  }

  /**
   * Parametric `clist` query used by the pick engine. Only the eastmoney
   * adapter speaks this protocol, so the fallback chain is not consulted.
   */
  async function rank(params = {}) {
    if (!isEnabled('eastmoney')) return { rows: [], total: 0, source: null, error: '东方财富已停用' }
    let primaryError = ''
    // 东财排行榜偶发连接重置（fetch failed），单次失败就切兜底会让候选池
    // 在 5000/2700 之间来回跳，选股结果自然每次都不同。这里先重试两次
    // （400ms / 900ms 退避），只有连续三次都失败才降级到新浪。
    const RETRIES = [0, 400, 900]
    for (let index = 0; index < RETRIES.length; index += 1) {
      if (RETRIES[index] > 0) await new Promise((resolve) => setTimeout(resolve, RETRIES[index]))
      try {
        const value = await attempt('eastmoney', (adapter) => {
          if (typeof adapter.rank !== 'function') throw new Error('数据源不支持排行榜查询')
          return adapter.rank(params)
        })
        return {
          rows: value.rows || [],
          total: value.total || 0,
          source: 'eastmoney',
          error: null,
          note: index ? `东方财富排行榜第 ${index + 1} 次重试成功` : '',
        }
      } catch (error) {
        primaryError = error instanceof Error ? error.message : String(error)
      }
    }

    // 东方财富排行榜不可达时，用新浪行情列表兜底，保证选股仍能跑
    if (SINA_NODES[params.fs]) {
      const started = Date.now()
      try {
        const value = await sina.marketList(params)
        record('sina', true, Date.now() - started)
        if (value.rows.length) {
          return {
            rows: value.rows,
            total: 0,
            source: 'sina',
            error: null,
            note: `东方财富排行榜不可用（${primaryError}），已改用新浪行情兜底：量比、主力资金、60 日涨幅暂缺`,
          }
        }
      } catch (error) {
        record('sina', false, Date.now() - started, error)
      }
    }
    return { rows: [], total: 0, source: null, error: `排行榜请求失败：${primaryError}` }
  }

  async function breadth() {
    if (isEnabled('eastmoney')) {
      try {
        const value = await attempt('eastmoney', (adapter) => adapter.breadth())
        if (value) return value
      } catch {
        // Fall through to the MCP bridge below.
      }
    }
    if (mcp) {
      if (mcpBreadthCache.value && Date.now() - mcpBreadthCache.at < 60_000) {
        return mcpBreadthCache.value
      }
      const value = await mcpBreadth(mcp)
      if (value) {
        mcpBreadthCache = { at: Date.now(), value }
        return value
      }
    }
    return null
  }

  async function limitPool() {
    if (isEnabled('eastmoney')) {
      try {
        const value = await attempt('eastmoney', (adapter) => adapter.limitPool())
        if (value) return value
      } catch {
        // Fall through to the MCP bridge below.
      }
    }
    if (mcp && mcp.has('stock-sdk', 'get_zt_pool')) {
      if (mcpLimitCache.value && Date.now() - mcpLimitCache.at < 60_000) return mcpLimitCache.value
      try {
        const value = await mcp.call('stock-sdk', 'get_zt_pool', {})
        const pool = ztPoolFromMcp(value, yyyymmdd(new Date()))
        if (pool) {
          mcpLimitCache = { at: Date.now(), value: pool }
          return pool
        }
      } catch {
        // MCP source unavailable: report no limit data.
      }
    }
    return null
  }

  async function test(name) {
    const started = Date.now()
    try {
      const detail = await attempt(name, (adapter) => adapter.test())
      return { ok: true, latencyMs: Date.now() - started, detail }
    } catch (error) {
      return { ok: false, latencyMs: Date.now() - started, error: error.message }
    }
  }

  return {
    quotes,
    kline,
    klineSecid,
    intraday,
    indices,
    boards,
    peers,
    news,
    fundFlow,
    chip,
    dragonTiger,
    klineSignals,
    marketBoards,
    screen,
    rank,
    breadth,
    limitPool,
    test,
    order,
  }
}

/* ------------------------------------------------------------------ */
/* Market overview                                                     */
/* ------------------------------------------------------------------ */

export function regimeOf(score) {
  const band = REGIME.bands.find((item) => score >= item.min)
  return band ? band.regime : 'weak'
}

export function computeRegime(indexQuotes, bars) {
  const values = indexQuotes.filter((quote) => quote && quote.price !== null)
  if (!values.length) {
    return { score: 0, regime: 'flat', ma20: null, fiveDayPct: null, aboveMa20: null }
  }
  const avgChange = values.reduce((sum, quote) => sum + (quote.changePct ?? 0), 0) / values.length
  const closes = (bars || []).map((bar) => bar.close).filter((value) => Number.isFinite(value))
  let ma20 = null
  let fiveDayPct = null
  if (closes.length >= 21) {
    const window = closes.slice(-20)
    ma20 = window.reduce((sum, value) => sum + value, 0) / window.length
    fiveDayPct = round((closes[closes.length - 1] / closes[closes.length - 6] - 1) * 100)
  }
  const aboveMa20 = ma20 !== null ? values[0].price > ma20 : null
  let score = clamp(avgChange * REGIME.changeScale, -REGIME.changeCap, REGIME.changeCap)
  if (aboveMa20 !== null) score += aboveMa20 ? REGIME.ma20Bonus : -REGIME.ma20Bonus
  if (fiveDayPct !== null) score += clamp(fiveDayPct * REGIME.fiveDayScale, -REGIME.fiveDayCap, REGIME.fiveDayCap)
  score = Math.round(clamp(score, -100, 100))
  return { score, regime: regimeOf(score), ma20: round(ma20), fiveDayPct, aboveMa20 }
}

export async function loadMarket(sources) {
  const quotes = await sources.indices(INDEX_SECIDS)
  const [sh, hk, us, boards] = await Promise.all([
    sources.klineSecid('1.000001', 40).catch(() => ({ bars: [] })),
    sources.klineSecid('124.HSTECH', 40).catch(() => ({ bars: [] })),
    sources.klineSecid('100.IXIC', 40).catch(() => ({ bars: [] })),
    sources.marketBoards(12).catch(() => ({ boards: [] })),
  ])

  const aQuotes = A_INDEX_SECIDS.map((secid) => quotes.get(secid)).filter(Boolean)
  const hkQuotes = HK_INDEX_SECIDS.map((secid) => quotes.get(secid)).filter(Boolean)
  const usQuotes = US_INDEX_SECIDS.map((secid) => quotes.get(secid)).filter(Boolean)
  const a = computeRegime(aQuotes, sh.bars)
  const h = computeRegime(hkQuotes, hk.bars)
  const u = computeRegime(usQuotes, us.bars)

  const indices = []
  for (const secid of INDEX_SECIDS) {
    const quote = quotes.get(secid)
    if (!quote || quote.price === null) continue
    indices.push({
      secid,
      name: quote.name,
      price: quote.price,
      changePct: quote.changePct,
      change: quote.change,
    })
  }

  return {
    indices,
    ma20: a.ma20,
    fiveDayPct: a.fiveDayPct,
    aboveMa20: a.aboveMa20,
    score: a.score,
    regime: a.regime,
    hk: h,
    us: u,
    topBoards: boards.boards,
    source: quotes.size ? 'live' : null,
    updatedAt: Date.now(),
  }
}
