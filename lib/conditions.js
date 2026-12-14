// Conditional alerts: a small AND/OR tree over the latest snapshot fields.
// The tree is deliberately shallow (<= 3 levels, <= 8 items per group) so
// the rule stays readable in the UI and cheap to evaluate on every tick.

export const INDICATORS = [
  { id: 'price', label: '现价', scope: 'stock', unit: '元' },
  { id: 'changePct', label: '涨跌幅', scope: 'stock', unit: '%' },
  { id: 'volumeRatio', label: '量比', scope: 'stock', unit: '' },
  { id: 'rsi14', label: 'RSI14', scope: 'stock', unit: '' },
  { id: 'pct5d', label: '5 日涨幅', scope: 'stock', unit: '%' },
  { id: 'ma20dist', label: '距 20 日线', scope: 'stock', unit: '%' },
  { id: 'gapPct', label: '跳空幅度', scope: 'stock', unit: '%' },
  { id: 'turnover', label: '换手率', scope: 'stock', unit: '%' },
  { id: 'boardChange', label: '所属板块涨幅', scope: 'stock', unit: '%' },
  { id: 'indexChangePct', label: '上证涨跌幅', scope: 'market', unit: '%' },
]

export const COMPARATORS = ['>', '>=', '<', '<=', '==']

export const OPERATORS = ['and', 'or']

export const INDICATOR_MAP = new Map(INDICATORS.map((item) => [item.id, item]))

const MAX_DEPTH = 3
const MAX_ITEMS = 8

const num = (value) => {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value ?? '').replace(/%/g, ''))
  return Number.isFinite(parsed) ? parsed : null
}

const round2 = (value) => Math.round(value * 100) / 100

/** Resolve one indicator against the current snapshot context. */
export function indicatorValue(id, ctx) {
  const market = ctx?.market || null
  const stock = ctx?.stock || null
  if (id === 'indexChangePct') {
    const index = Array.isArray(market?.indices)
      ? market.indices.find((item) => item?.code === '000001' || item?.secid === '1.000001') || market.indices[0]
      : null
    return num(index?.changePct)
  }
  if (!stock) return null
  const quote = stock.quote || {}
  const trend = stock.trend || {}
  const price = num(quote.price)
  if (id === 'price') return price
  if (id === 'changePct') return num(quote.changePct)
  if (id === 'volumeRatio') return num(trend.volRatio)
  if (id === 'rsi14') return num(trend.rsi14)
  if (id === 'pct5d') return num(trend.fiveDayPct)
  if (id === 'turnover') return num(quote.turnover)
  if (id === 'boardChange') return num(stock.boards?.[0]?.changePct)
  if (id === 'ma20dist') {
    const ma20 = num(trend.ma20)
    return price !== null && ma20 ? round2(((price - ma20) / ma20) * 100) : null
  }
  if (id === 'gapPct') {
    const open = num(quote.open)
    const prevClose = num(quote.prevClose)
    return open !== null && prevClose ? round2(((open - prevClose) / prevClose) * 100) : null
  }
  return null
}

export function normalizeCondition(raw) {
  const indicator = INDICATOR_MAP.has(raw?.indicator) ? raw.indicator : 'changePct'
  const comparator = COMPARATORS.includes(raw?.comparator) ? raw.comparator : '>='
  const value = num(raw?.value)
  return {
    indicator,
    comparator,
    value: value === null ? 0 : round2(value),
  }
}

export function normalizeGroup(raw, depth = 0) {
  const operator = OPERATORS.includes(raw?.op) ? raw.op : 'and'
  const items = Array.isArray(raw?.items) ? raw.items : []
  const normalized = []
  for (const item of items.slice(0, MAX_ITEMS)) {
    if (item && Array.isArray(item.items)) {
      if (depth + 1 >= MAX_DEPTH) continue
      normalized.push(normalizeGroup(item, depth + 1))
    } else if (item) {
      normalized.push(normalizeCondition(item))
    }
  }
  return { op: operator, items: normalized }
}

export function normalizeConditionRule(raw) {
  const id = String(raw?.id || `cond-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`)
  const name = String(raw?.name || '').trim().slice(0, 60) || '未命名条件'
  const scope = raw?.scope === 'market' ? 'market' : 'stock'
  const codes = Array.isArray(raw?.codes)
    ? [...new Set(raw.codes.map((item) => String(item || '').trim().toUpperCase()).filter(Boolean))].slice(0, 50)
    : []
  const tree = normalizeGroup(raw?.tree)
  const dateOf = (value) => {
    const text = String(value || '').trim()
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : ''
  }
  const clampInt = (value, min, max, fallback) => {
    const parsed = Math.round(Number(value))
    if (!Number.isFinite(parsed)) return fallback
    return Math.min(max, Math.max(min, parsed))
  }
  return {
    id,
    name,
    enabled: raw?.enabled !== false,
    scope,
    codes: scope === 'market' ? [] : codes,
    tree: scope === 'market' ? { op: tree.op, items: tree.items } : tree,
    validFrom: dateOf(raw?.validFrom),
    validTo: dateOf(raw?.validTo),
    dailyLimit: clampInt(raw?.dailyLimit, 1, 500, 20),
    cooldownMin: clampInt(raw?.cooldownMin, 0, 1440, 30),
    channel: typeof raw?.channel === 'string' ? raw.channel : '',
    createdAt: Number(raw?.createdAt) || Date.now(),
    updatedAt: Date.now(),
  }
}

export function normalizeConditionRules(raw) {
  const list = Array.isArray(raw) ? raw : []
  const seen = new Set()
  const out = []
  for (const item of list.slice(0, 50)) {
    const rule = normalizeConditionRule(item)
    if (seen.has(rule.id)) continue
    seen.add(rule.id)
    out.push(rule)
  }
  return out
}

export function conditionText(condition) {
  const meta = INDICATOR_MAP.get(condition?.indicator)
  const unit = meta?.unit || ''
  return `${meta?.label || condition?.indicator} ${condition?.comparator} ${condition?.value}${unit}`
}

function evaluateCondition(condition, ctx) {
  const value = indicatorValue(condition.indicator, ctx)
  if (value === null) return { matched: false, text: `${conditionText(condition)}（无数据）` }
  let ok = false
  if (condition.comparator === '>') ok = value > condition.value
  else if (condition.comparator === '>=') ok = value >= condition.value
  else if (condition.comparator === '<') ok = value < condition.value
  else if (condition.comparator === '<=') ok = value <= condition.value
  else ok = Math.abs(value - condition.value) < 1e-9
  return {
    matched: ok,
    text: `${conditionText(condition)}（当前 ${round2(value)}）`,
  }
}

/** Evaluate a normalized tree. Returns {matched, hits[]} where hits describe the met leaves. */
export function evaluateTree(node, ctx) {
  if (!node || !Array.isArray(node.items) || node.items.length === 0) {
    return { matched: false, hits: [] }
  }
  const results = node.items.map((item) => (Array.isArray(item.items)
    ? evaluateTree(item, ctx)
    : evaluateCondition(item, ctx)))
  if (node.op === 'or') {
    const hit = results.find((item) => item.matched)
    return { matched: Boolean(hit), hits: hit ? hit.hits : [] }
  }
  if (!results.every((item) => item.matched)) {
    return { matched: false, hits: [] }
  }
  return { matched: true, hits: results.flatMap((item) => item.hits) }
}

export function conditionTreeText(node) {
  if (!node || !Array.isArray(node.items) || node.items.length === 0) return ''
  const joiner = node.op === 'or' ? ' 或 ' : ' 且 '
  const parts = node.items.map((item) => (Array.isArray(item.items)
    ? `(${conditionTreeText(item)})`
    : conditionText(item)))
  return parts.join(joiner)
}
