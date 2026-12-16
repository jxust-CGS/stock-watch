/**
 * MCP bridge: call tools exposed by installed MCP connectors through the Host
 * `tools` service. The bridge is optional — when a connector or tool is not
 * available callers fall back to the built-in HTTP sources.
 */

const MCP_PREFIX = 'mcp__'
const DEFAULT_TIMEOUT_MS = 15_000

function toNumber(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function rowsOf(value) {
  if (Array.isArray(value)) return value
  if (!value || typeof value !== 'object') return []
  for (const key of ['sample', 'rows', 'data', 'list', 'items', 'signals']) {
    if (Array.isArray(value[key])) return value[key]
  }
  return []
}

const A_SHARE_SECID = /^(0|1)\.(\d{6})$/

export function createMcpBridge(getTools, options = {}) {
  const timeoutMs =
    Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_TIMEOUT_MS
  let counter = 0
  const stats = { calls: 0, ok: 0, failed: 0, lastAt: 0, lastError: null, lastTool: null }

  function resolveTools() {
    const tools = typeof getTools === 'function' ? getTools() : getTools
    if (!tools || typeof tools.get !== 'function' || typeof tools.execute !== 'function') return null
    return tools
  }

  function toolId(server, name) {
    return `${MCP_PREFIX}${server}__${name}`
  }

  function has(server, name) {
    const tools = resolveTools()
    return Boolean(tools && tools.get(toolId(server, name)))
  }

  function parseText(text, full) {
    const body = String(text || '').trim()
    if (!body) throw new Error(`MCP 工具没有返回内容：${full}`)
    try {
      return JSON.parse(body)
    } catch {
      return body
    }
  }

  async function call(server, name, args = {}) {
    const tools = resolveTools()
    if (!tools) throw new Error('当前环境未提供 tools 服务，无法调用 MCP 数据源')
    const full = toolId(server, name)
    if (!tools.get(full)) throw new Error(`MCP 工具未启用：${full}`)
    stats.calls += 1
    stats.lastTool = full
    stats.lastAt = Date.now()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let result
    try {
      result = await tools.execute({
        callId: `stock-watch-mcp-${Date.now()}-${(counter += 1)}`,
        name: full,
        arguments: args,
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timer)
    }
    if (result?.isError) {
      const error = new Error(result.error?.message || `MCP 工具调用失败：${full}`)
      stats.failed += 1
      stats.lastError = error.message
      throw error
    }
    const value = result?.value
    stats.ok += 1
    if (value && typeof value === 'object' && value.structuredContent !== undefined && value.structuredContent !== null) {
      return value.structuredContent
    }
    const blocks =
      (value && Array.isArray(value.content) ? value.content : null) ||
      (Array.isArray(result?.content) ? result.content : [])
    const text = blocks
      .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('\n')
    return parseText(text, full)
  }

  return { has, call, status: () => ({ ...stats }) }
}

/**
 * Sum industry boards' rise/fall counts. Industry boards do not overlap, so the
 * total approximates the whole A-share market. Returns null when coverage is
 * too small to be meaningful.
 */
export function breadthFromIndustry(value) {
  let up = 0
  let down = 0
  const seen = new Set()
  for (const row of rowsOf(value)) {
    if (!row || typeof row !== 'object') continue
    const code = String(row.code ?? row.boardCode ?? row.id ?? '')
    if (code) {
      if (seen.has(code)) continue
      seen.add(code)
    }
    const rise = toNumber(row.riseCount)
    const fall = toNumber(row.fallCount)
    if (rise === null || fall === null) continue
    up += rise
    down += fall
  }
  const total = up + down
  if (total < 1500) return null
  return { up, down, flat: 0, total, source: 'stock-sdk', scope: 'industry' }
}

/**
 * 沪股通 + 深股通 rows of get_northbound_flow_summary carry the up/down counts
 * of northbound-eligible stocks — a narrower view than the whole market, kept
 * as a fallback when the industry board source is unavailable.
 */
export function breadthFromNorthbound(value) {
  let up = 0
  let down = 0
  let flat = 0
  let matched = 0
  for (const row of rowsOf(value)) {
    if (!row || typeof row !== 'object') continue
    const board = String(row.boardName ?? row.name ?? '')
    const direction = String(row.direction ?? '')
    if (direction && direction !== '北向') continue
    if (!/沪股通|深股通/.test(board)) continue
    const rise = toNumber(row.upCount)
    const fall = toNumber(row.downCount)
    if (rise === null || fall === null) continue
    up += rise
    down += fall
    flat += toNumber(row.flatCount) ?? 0
    matched += 1
  }
  const total = up + down + flat
  if (!matched || total <= 0) return null
  return { up, down, flat, total, source: 'stock-sdk', scope: 'northbound' }
}

/** Try the stock-sdk MCP connector for breadth: industry boards first, northbound summary second. */
export async function mcpBreadth(mcp) {
  if (!mcp) return null
  const plans = []
  if (mcp.has('stock-sdk', 'get_industry_list')) {
    plans.push(async () => breadthFromIndustry(await mcp.call('stock-sdk', 'get_industry_list')))
  }
  if (mcp.has('stock-sdk', 'get_northbound_flow_summary')) {
    plans.push(async () => breadthFromNorthbound(await mcp.call('stock-sdk', 'get_northbound_flow_summary')))
  }
  for (const plan of plans) {
    try {
      const value = await plan()
      if (value) return value
    } catch {
      // Try the next MCP source.
    }
  }
  return null
}

/** A-share (0/1 market prefix) code for tools that only accept a bare symbol. */
export function aShareCodeOf(secid) {
  const text = String(secid || '')
  if (/^\d{6}$/.test(text)) return text
  const match = A_SHARE_SECID.exec(text)
  return match ? match[2] : null
}

/** Bare symbol for any secid (`1.600519` → `600519`, `116.09988` → `09988`). */
export function codeOf(secid) {
  const text = String(secid || '')
  const index = text.indexOf('.')
  return index >= 0 ? text.slice(index + 1) : text
}

function sortByDate(rows) {
  return rows.slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
}

/** `get_individual_fund_flow` rows → the { date, main, small, medium, large, superLarge, mainPct } shape. */
export function fundFlowFromMcp(value, limit = 5) {
  const mapped = []
  for (const row of rowsOf(value)) {
    if (!row || typeof row !== 'object') continue
    const main = toNumber(row.mainNetInflow)
    if (main === null) continue
    mapped.push({
      date: String(row.date || ''),
      main,
      small: toNumber(row.smallNetInflow),
      medium: toNumber(row.mediumNetInflow),
      large: toNumber(row.largeNetInflow),
      superLarge: toNumber(row.superLargeNetInflow),
      mainPct: toNumber(row.mainNetInflowPercent),
    })
  }
  if (!mapped.length) return []
  const sorted = sortByDate(mapped)
  return sorted.slice(-Math.max(1, Number(limit) || 5))
}

/** `get_zt_pool` rows → the { up, twenty, multi, streak, date, source } shape used by limitPool(). */
export function ztPoolFromMcp(value, fallbackDate = '') {
  const rows = rowsOf(value).filter((row) => row && typeof row === 'object')
  if (!rows.length) return null
  let twenty = 0
  let multi = 0
  let streak = 0
  for (const row of rows) {
    const pct = toNumber(row.changePercent)
    if (pct !== null && pct >= 19.5) twenty += 1
    const boards = toNumber(row.continuousBoardCount ?? row.boardCount ?? row.boards) ?? 0
    if (boards >= 2) multi += 1
    if (boards > streak) streak = boards
  }
  const date = String(value?.date || fallbackDate || '')
  return { up: rows.length, twenty, multi, streak, date, source: 'stock-sdk' }
}

/** `get_dragon_tiger_detail` rows → the shape eventLines() reads ({ rows: [{ name, net, changePct }] }). */
export function dragonTigerFromMcp(value, limit = 12) {
  const mapped = []
  for (const row of rowsOf(value)) {
    if (!row || typeof row !== 'object') continue
    const net = toNumber(row.netBuyAmount ?? row.net ?? row.netAmount)
    if (net === null) continue
    mapped.push({
      code: String(row.code || ''),
      name: String(row.name || row.code || ''),
      date: String(row.date || ''),
      net,
      changePct: toNumber(row.changePercent),
      reason: String(row.reason ?? row.explanation ?? ''),
    })
  }
  if (!mapped.length) return null
  const rows = mapped.slice().sort((a, b) => Math.abs(b.net) - Math.abs(a.net)).slice(0, limit)
  return { rows, source: 'stock-sdk', at: Date.now() }
}

/** `get_chip_distribution` rows → the latest day's chip summary. */
export function chipFromMcp(value) {
  const rows = rowsOf(value).filter((row) => row && typeof row === 'object')
  if (!rows.length) return null
  const last = sortByDate(rows)[rows.length - 1]
  const chip = {
    date: String(last.date || ''),
    profitRatio: toNumber(last.profitRatio),
    avgCost: toNumber(last.avgCost),
    cost90Low: toNumber(last.cost90Low),
    cost90High: toNumber(last.cost90High),
    concentration90: toNumber(last.concentration90),
    cost70Low: toNumber(last.cost70Low),
    cost70High: toNumber(last.cost70High),
    concentration70: toNumber(last.concentration70),
  }
  if (chip.profitRatio === null && chip.avgCost === null) return null
  return chip
}

const SIGNAL_LABELS = {
  ma_golden_cross: 'MA 金叉',
  ma_death_cross: 'MA 死叉',
  macd_golden_cross: 'MACD 金叉',
  macd_death_cross: 'MACD 死叉',
  kdj_golden_cross: 'KDJ 金叉',
  kdj_death_cross: 'KDJ 死叉',
  kdj_overbought: 'KDJ 超买',
  kdj_oversold: 'KDJ 超卖',
  rsi_overbought: 'RSI 超买',
  rsi_oversold: 'RSI 超卖',
  boll_breakout_up: 'BOLL 上破',
  boll_breakout_down: 'BOLL 下破',
  sar_reversal_up: 'SAR 转多',
  sar_reversal_down: 'SAR 转空',
}

/** `get_kline_signals` rows → [{ type, label, date, close, detail }], newest first. */
export function signalsFromMcp(value, limit = 8) {
  const mapped = []
  for (const row of rowsOf(value)) {
    if (!row || typeof row !== 'object' || !row.type) continue
    const at = row.at ?? row.date ?? row.time
    let date = ''
    if (typeof at === 'number') date = new Date(at).toISOString().slice(0, 10)
    else if (typeof at === 'string') date = at.slice(0, 10)
    mapped.push({
      type: String(row.type),
      label: SIGNAL_LABELS[row.type] || String(row.type),
      date,
      close: toNumber(row.close ?? row.price ?? row.value),
      detail: row.detail ?? null,
    })
  }
  if (!mapped.length) return []
  return mapped
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit)
}
