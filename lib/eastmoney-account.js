/**
 * Eastmoney account bridge.
 *
 * Eastmoney has no public OAuth, so personal lists can only be read with the
 * browser login cookie. The web watchlist is served by the `myfavor` gateway
 * (JSONP): groups -> stocks per group. If the account keeps a group named
 * 「持仓」 it is surfaced as the holdings list; real brokerage positions are
 * not exposed on the web, so a myhkw position probe is kept as a fallback.
 */

import { inferSecid } from './report.js'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
const FAVOR = 'https://myhkw.eastmoney.com' // metadata host, kept for the position fallback
const FAVOR_API = 'https://myfavor.eastmoney.com/v4/webouter'
const APPKEY = 'e9166c7e9cdfad3aa3fd7d93b757e9b1'
const TIMEOUT = 12_000

const POSITION_URLS = [
  (ut) => `${FAVOR}/api/Position/GetPositionList?ut=${encodeURIComponent(ut)}&_=${Date.now()}`,
  (ut) => `${FAVOR}/api/Trade/GetPositionList?ut=${encodeURIComponent(ut)}&_=${Date.now()}`,
]

export function parseCookie(input) {
  const raw = String(input || '')
    .trim()
    .replace(/^cookie\s*[:=]\s*/i, '')
  if (!raw) throw new Error('请粘贴东财 Cookie，或只粘贴 ut 值')
  if (raw.length > 8000) throw new Error('Cookie 过长，请只保留必要字段')

  if (!raw.includes('=')) {
    const ut = raw.replace(/^ut[=:]\s*/i, '').trim()
    if (!/^[0-9A-Za-z]{6,}$/.test(ut)) {
      throw new Error('无法识别 ut，请复制浏览器里的完整 Cookie（至少包含 ut=…）')
    }
    return { ut, cookie: `ut=${ut}` }
  }

  const map = {}
  for (const pair of raw.split(';')) {
    const index = pair.indexOf('=')
    if (index <= 0) continue
    map[pair.slice(0, index).trim()] = pair.slice(index + 1).trim()
  }
  const ut = map.ut || map.UT || ''
  if (!ut) throw new Error('Cookie 里缺少 ut 字段，请重新登录东财后复制完整 Cookie')
  const utMatch = ut
  return { ut: utMatch, cookie: raw }
}

function codeOf(item) {
  const security = item?.security || item?.secid || ''
  if (typeof security === 'string' && security.includes('$')) {
    // myfavor uses "<market>$<code>$<internal id>"
    const [prefix, code = ''] = security.split('$')
    if (/^\d{5,6}$/.test(code)) return { code, prefix }
  }
  for (const key of ['Code', 'SecurityCode', 'StockCode', 'code', 'f12', 'scode']) {
    const value = item?.[key]
    if (value === undefined || value === null) continue
    const text = String(value).trim()
    if (/^\d{5,6}$/.test(text)) return { code: text, prefix: '' }
  }
  return null
}

function nameOf(item) {
  for (const key of ['sname', 'sn', 'Name', 'SecurityName', 'StockName', 'name', 'f14']) {
    const value = item?.[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

function sharesOf(item) {
  for (const key of ['CurrentAmount', 'Quantity', 'Shares', 'Position', 'StockAmount']) {
    const value = Number(item?.[key])
    if (Number.isFinite(value) && value > 0) return value
  }
  return null
}

function costOf(item) {
  for (const key of ['CostPrice', 'Cost', 'OpenPrice', 'AvgPrice']) {
    const value = Number(item?.[key])
    if (Number.isFinite(value) && value > 0) return value
  }
  return null
}

function normalize(items) {
  const seen = new Set()
  const list = []
  const skipped = []
  for (const item of items) {
    const hit = codeOf(item)
    if (!hit) continue
    const code = hit.code.padStart(hit.code.length === 5 ? 5 : 6, '0')
    if (seen.has(code)) continue
    const isHk = hit.prefix === '116' || /^\d{5}$/.test(code)
    const isUs = hit.prefix === '105' || hit.prefix === '106'
    if (isUs && !/^\d+$/.test(code)) {
      skipped.push(code)
      continue
    }
    const kind = isHk ? 'hk' : /^[15]\d{5}$/.test(code) ? 'etf' : 'astock'
    const secid = inferSecid(code, kind)
    seen.add(code)
    list.push({
      code,
      name: nameOf(item) || code,
      secid,
      market: secid.startsWith('116.') ? 'HK' : secid.startsWith('1.') ? 'SH' : 'SZ',
      kind,
      shares: sharesOf(item),
      cost: costOf(item),
    })
  }
  return { list, skipped }
}

/**
 * The myfavor gateway is guarded by a WAF. Verified requirements (2026-12-01):
 * the public appkey below must be present, the request must look like the
 * quote page (Referer + Origin + Accept) and the Cookie jar must carry both
 * `ut` and `ct` from a logged-in session.
 */
async function requestJsonp(url, cookie) {
  let response
  try {
    response = await fetch(url, {
      headers: {
        'User-Agent': UA,
        Referer: 'https://quote.eastmoney.com/zixuan/',
        Origin: 'https://quote.eastmoney.com',
        Accept: '*/*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        Cookie: cookie,
      },
      signal: AbortSignal.timeout(TIMEOUT),
    })
  } catch (error) {
    throw new Error(`无法连接东财自选接口：${error.message}`)
  }
  const text = await response.text()
  if (response.status === 403) {
    throw new Error('东财拒绝了请求（HTTP 403），Cookie 可能未登录或已过期，请重新用浏览器登录后再同步')
  }
  if (!response.ok) {
    const snippet = text.replace(/\s+/g, ' ').slice(0, 90)
    throw new Error(`东财接口返回 HTTP ${response.status}${snippet ? `：${snippet}` : ''}`)
  }
  const trimmed = text.trim()
  if (!trimmed || trimmed.startsWith('<')) {
    throw new Error('东财返回了登录页，Cookie 可能已失效，请重新登录后复制完整 Cookie')
  }
  const match = trimmed.match(/^[\w$.]+\((.*)\)\s*;?$/s)
  let json
  try {
    json = JSON.parse(match ? match[1] : trimmed)
  } catch {
    throw new Error('东财返回内容无法解析，接口可能已变更')
  }
  if (json.state !== 0) {
    const message = json.message || `state=${json.state}`
    if (/CUToken|登录|token/i.test(message)) {
      throw new Error(`Cookie 校验失败（${message}），请重新登录东财后复制完整 Cookie（包含 ct）`)
    }
    throw new Error(`东财接口返回：${message}`)
  }
  return json.data || {}
}

async function groups(cookie) {
  const stamp = Date.now()
  const data = await requestJsonp(
    `${FAVOR_API}/ggdefstkindexinfos?appkey=${APPKEY}&cb=cb&g=1&_=${stamp}`,
    cookie,
  )
  const list = data.ginfolist || data.groups || []
  return Array.isArray(list) ? list : []
}

async function groupStocks(cookie, gid) {
  const stamp = Date.now()
  const data = await requestJsonp(
    `${FAVOR_API}/gstkinfos?appkey=${APPKEY}&cb=cb&g=${encodeURIComponent(gid)}&_=${stamp}`,
    cookie,
  )
  const list = data.stkinfolist || data.list || []
  return Array.isArray(list) ? list : []
}

async function fallbackPositions(cookie, ut) {
  for (const build of POSITION_URLS) {
    try {
      const data = await requestJsonp([build(ut)], cookie)
      const raw = data?.pool || data?.list || data?.positions || []
      if (Array.isArray(raw) && raw.length) return normalize(raw).list.filter((item) => item.shares)
    } catch {
      /* ignore, the web does not expose brokerage positions */
    }
  }
  return []
}

export async function buildAccount({ ut = '', cookie = '', groups: groupList, loadGroup, fallback }) {
  const list = groupList || []
  if (!list.length) throw new Error('账号下没有自选分组，请先在东方财富网页添加自选')

  const pick = (pattern) => {
    const hit = list.find((group) => pattern.test(String(group.gname || group.name || '')))
    return hit ? String(hit.gid ?? hit.id ?? hit.gid ?? '') : ''
  }
  const selfGid = pick(/自选|默认/) || String(list[0]?.gid ?? list[0]?.id ?? '')
  const positionGid = pick(/持仓|实盘|仓/)

  const selfRaw = selfGid ? await loadGroup(selfGid) : []
  const self = normalize(selfRaw)

  let positions = []
  let warning = ''
  if (positionGid && positionGid !== selfGid) {
    const norm = normalize(await loadGroup(positionGid))
    positions = norm.list
    if (!positions.length) warning = '「持仓」分组为空'
  } else if (typeof fallback === 'function') {
    positions = await fallback()
    if (!positions.length) {
      warning = '账号里没有「持仓」分组，网页版也不开放券商持仓接口；可在东财自选里新建「持仓」分组，或改用文本粘贴导入'
    }
  } else {
    warning = '账号里没有「持仓」分组；可在东财自选里新建「持仓」分组后重新同步'
  }

  const groupNames = list.map((group) => String(group.gname || group.name || '')).filter(Boolean)
  return {
    ut,
    cookie,
    groups: groupNames,
    self: self.list,
    positions,
    warning,
    fetchedAt: Date.now(),
    counts: { self: self.list.length, positions: positions.length },
  }
}

export async function fetchEastmoneyAccount(cookieText) {
  const { ut, cookie } = parseCookie(cookieText)
  const list = await groups(cookie)
  return buildAccount({
    ut,
    cookie,
    groups: list,
    loadGroup: (gid) => groupStocks(cookie, gid),
    fallback: () => fallbackPositions(cookie, ut),
  })
}
