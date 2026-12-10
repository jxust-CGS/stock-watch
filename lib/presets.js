/**
 * Preset screen rules for the pick module.
 *
 * Pure data: every threshold lives here so the UI can render the same numbers
 * the engine applies. Ranges are `[min, max]` with `null` meaning "no bound";
 * a range of `null` for both ends means the field is not part of the rule.
 */

/** Trading-day windows available to the scorecard. */
export const WINDOWS = [1, 3, 5, 10, 20, 30]

/** How many trading days a batch is tracked before it is frozen. */
export const TRACK_DAYS = 30

/** Default number of members per batch. */
export const DEFAULT_LIMIT = 8
export const MAX_LIMIT = 30

/** One-way cost used when turning member returns into a batch return (percent). */
export const COST_PCT = 0.2

export const MARKETS = [
  { id: 'main', label: 'A 股主板', short: '主板', fs: 'm:0+t:6,m:1+t:2', limitPct: 10 },
  { id: 'gem', label: '创业板', short: '创业板', fs: 'm:0+t:80', limitPct: 20 },
  { id: 'star', label: '科创板', short: '科创板', fs: 'm:1+t:23', limitPct: 20 },
]

export const MARKET_BY_ID = new Map(MARKETS.map((item) => [item.id, item]))

export const PRESETS = [
  {
    id: 'breakout',
    order: 1,
    name: '强势突破',
    desc: '趋势已成，量能确认，跟随强者',
    holdDays: [3, 5],
    window: 5,
    weight: { trend: 0.4, volume: 0.4, capital: 0.1, amp: 0.1 },
    invert: [],
    filter: {
      change: [2, 7],
      turnover: [3, 15],
      volRatio: [1.5, null],
      chg60: [null, null],
      mainPct: [null, null],
      amplitude: [null, null],
      net3Positive: false,
      amount: 2e8,
      pbMax: null,
      needProfit: false,
      conceptTop: false,
      sectorTop: null,
      sectorHeatMin: null,
    },
    needMa20: true,
  },
  {
    id: 'dip',
    order: 2,
    name: '回踩低吸',
    desc: '中期趋势向上，缩量回踩不破位',
    holdDays: [5, 10],
    window: 5,
    weight: { trend: 0.45, volume: 0.35, capital: 0.1, amp: 0.1 },
    invert: ['volume', 'trend'],
    filter: {
      change: [-4, 1],
      turnover: [2, 8],
      volRatio: [null, 1],
      chg60: [10, null],
      mainPct: [0, null],
      amplitude: [null, null],
      net3Positive: false,
      outflowGate: false,
      amount: 1e8,
      pbMax: null,
      needProfit: false,
      conceptTop: false,
      sectorTop: null,
      sectorHeatMin: null,
    },
    needMa20: true,
  },
  {
    id: 'inflow',
    order: 3,
    name: '资金流入',
    desc: '主力持续净流入，量价配合',
    holdDays: [5, 10],
    window: 5,
    weight: { trend: 0.3, volume: 0.3, capital: 0.3, amp: 0.1 },
    invert: [],
    filter: {
      change: [0, 6],
      turnover: [2, 12],
      volRatio: [1.2, null],
      chg60: [null, null],
      mainPct: [5, null],
      amplitude: [null, null],
      net3Positive: true,
      amount: 2e8,
      pbMax: null,
      needProfit: false,
      conceptTop: false,
      sectorTop: null,
      sectorHeatMin: null,
    },
    needMa20: false,
  },
  {
    id: 'rotation',
    order: 4,
    name: '行业轮动',
    desc: '热门概念里选非龙头，赚板块扩散',
    holdDays: [5, 10],
    window: 5,
    weight: { trend: 0.35, volume: 0.3, capital: 0.25, amp: 0.1 },
    invert: [],
    filter: {
      change: [0, 8],
      turnover: [3, 15],
      volRatio: [1.2, null],
      chg60: [null, null],
      mainPct: [0, null],
      amplitude: [null, null],
      net3Positive: false,
      amount: 1.5e8,
      pbMax: null,
      needProfit: false,
      conceptTop: true,
      sectorTop: null,
      sectorHeatMin: null,
    },
    needMa20: false,
  },
  {
    id: 'oversold',
    order: 5,
    name: '超跌反弹',
    desc: '深跌之后首次放量止跌',
    holdDays: [10, 20],
    window: 10,
    weight: { trend: 0.5, volume: 0.3, capital: 0.1, amp: 0.1 },
    invert: ['trend'],
    filter: {
      change: [0, 5],
      turnover: [1.5, null],
      volRatio: [null, null],
      chg60: [null, -20],
      mainPct: [null, null],
      amplitude: [null, null],
      net3Positive: false,
      outflowGate: false,
      amount: 0.8e8,
      pbMax: 3,
      needProfit: true,
      conceptTop: false,
      sectorTop: null,
      sectorHeatMin: null,
    },
    needMa20: true,
  },
  {
    id: 'lowvol',
    order: 6,
    name: '低波价值',
    desc: '低估值、低波动、资金不撤，弱市防守',
    holdDays: [5, 10],
    window: 10,
    weight: { trend: 0.3, volume: 0.35, capital: 0.25, amp: 0.1 },
    // 低换手是这道规则的加分项：拥挤度低才扛得住回撤
    invert: ['volume', 'trend'],
    filter: {
      change: [-1, 3],
      turnover: [1, 6],
      volRatio: [null, 2.5],
      chg60: [null, 30],
      mainPct: [null, null],
      amplitude: [null, 4],
      net3Positive: false,
      outflowGate: false,
      amount: 3e8,
      pbMax: 3,
      needProfit: true,
      conceptTop: false,
      sectorTop: null,
      sectorHeatMin: null,
    },
    needMa20: false,
  },
  {
    id: 'sector',
    order: 7,
    name: '板块动量轮动',
    desc: '先选当日最强的板块，再在板块内选资金最强的一只',
    holdDays: [5, 10],
    window: 5,
    weight: { trend: 0.35, volume: 0.3, capital: 0.25, amp: 0.1 },
    invert: [],
    filter: {
      change: [0.5, 9],
      turnover: [1, 25],
      volRatio: [0.8, null],
      chg60: [null, null],
      mainPct: [0, null],
      amplitude: [null, null],
      net3Positive: false,
      amount: 5e7,
      pbMax: null,
      needProfit: false,
      conceptTop: false,
      // 先取热度前 N 的板块，再只在这些板块的成分股里选
      sectorTop: 5,
      sectorHeatMin: 0.55,
    },
    needMa20: false,
  },
  {
    id: 'resonance',
    order: 8,
    name: '热门概念共振',
    desc: '同时踩中两个以上当日热门概念，量价确认后再跟',
    holdDays: [3, 5],
    window: 5,
    weight: { trend: 0.3, volume: 0.35, capital: 0.25, amp: 0.1 },
    invert: [],
    filter: {
      change: [1, 8],
      turnover: [2, 20],
      volRatio: [1.1, null],
      chg60: [null, null],
      mainPct: [null, null],
      amplitude: [null, 12],
      net3Positive: false,
      amount: 8e7,
      pbMax: null,
      needProfit: false,
      conceptTop: false,
      sectorTop: null,
      sectorHeatMin: null,
      // 共振门槛：至少同时属于几个「当日热门概念」
      resonanceMin: 2,
    },
    needMa20: false,
  },
]

export const PRESET_BY_ID = new Map(PRESETS.map((item) => [item.id, item]))

export function presetById(id) {
  return PRESET_BY_ID.get(String(id || '')) || null
}

/** Ordered presets for the picker UI. */
export function presetList() {
  return PRESETS.slice()
    .sort((a, b) => a.order - b.order)
    .map((preset) => ({
      id: preset.id,
      order: preset.order,
      name: preset.name,
      desc: preset.desc,
      holdDays: preset.holdDays,
      window: preset.window,
      weight: preset.weight,
      filter: preset.filter,
      weight: preset.weight,
      invert: preset.invert,
      needMa20: preset.needMa20,
      summary: describePreset(preset),
      conditions: describeConditions(preset),
      weightsText: `趋势 ${Math.round(preset.weight.trend * 100)} / 量价 ${Math.round(preset.weight.volume * 100)} / 资金 ${Math.round(preset.weight.capital * 100)} / 振幅 ${Math.round((Number(preset.weight.amp) || 0) * 100)}`,
    }))
}

/**
 * Human readable gate list for the preset detail panel. Kept next to
 * `describePreset` so both stay in sync with the thresholds above.
 */
export function describeConditions(preset) {
  const f = preset.filter
  const out = []
  const change = pctRange(f.change)
  if (change) out.push(`当日涨幅 ${change}`)
  const turnover = pctRange(f.turnover)
  if (turnover) out.push(`换手率 ${turnover}`)
  const volRatio = pctRange(f.volRatio, '')
  if (volRatio) out.push(`量比 ${volRatio}`)
  const chg60 = pctRange(f.chg60)
  if (chg60) out.push(`60 日涨幅 ${chg60}`)
  const mainPct = pctRange(f.mainPct)
  if (mainPct) out.push(`主力净占比 ${mainPct}`)
  const amplitude = pctRange(f.amplitude)
  if (amplitude) out.push(`当日振幅 ${amplitude}`)
  if (Number.isFinite(f.sectorTop)) {
    const heat = Number.isFinite(f.sectorHeatMin) ? `，热度 ≥ ${Math.round(f.sectorHeatMin * 100)}%` : ''
    out.push(`只取热度前 ${f.sectorTop} 的板块成分股${heat}`)
  }
  if (f.net3Positive) out.push('近 3 日主力净流入 > 0')
  if (f.pbMax !== null) out.push(`PB < ${f.pbMax}`)
  if (f.needProfit) out.push('市盈率必须为正')
  if (Number.isFinite(f.amount)) out.push(`成交额 ≥ ${(f.amount / 1e8).toFixed(1)} 亿`)
  if (Number.isFinite(f.resonanceMin)) out.push(`同时属于 ≥ ${f.resonanceMin} 个当日热门概念`)
  if (f.conceptTop) out.push('必须属于热门概念')
  if (preset.needMa20) out.push('价格站上 MA20')
  if (preset.invert && preset.invert.length) out.push(`反转因子：${preset.invert.join('、')}`)
  return out
}

function pctRange(bounds, unit = '%') {
  const [min, max] = Array.isArray(bounds) ? bounds : [null, null]
  if (min === null && max === null) return null
  if (min === null) return `≤ ${max}${unit}`
  if (max === null) return `≥ ${min}${unit}`
  return `${min}${unit}~${max}${unit}`
}

export function describePreset(preset) {
  const f = preset.filter
  const parts = []
  const change = pctRange(f.change)
  if (change) parts.push(`涨幅 ${change}`)
  const turnover = pctRange(f.turnover)
  if (turnover) parts.push(`换手 ${turnover}`)
  const volRatio = pctRange(f.volRatio, '')
  if (volRatio) parts.push(`量比 ${volRatio}`)
  const chg60 = pctRange(f.chg60)
  if (chg60) parts.push(`60日 ${chg60}`)
  const mainPct = pctRange(f.mainPct)
  if (mainPct) parts.push(`主力 ${mainPct}`)
  const amplitude = pctRange(f.amplitude)
  if (amplitude) parts.push(`振幅 ${amplitude}`)
  if (Number.isFinite(f.sectorTop)) parts.push(`板块前 ${f.sectorTop}`)
  if (f.net3Positive) parts.push('3 日主力净流入')
  if (f.pbMax !== null) parts.push(`PB < ${f.pbMax}`)
  if (Number.isFinite(f.resonanceMin)) parts.push(`概念共振 ≥${f.resonanceMin}`)
  if (f.conceptTop) parts.push('热门概念内')
  return parts.join(' · ')
}

/**
 * Merge user overrides into a preset without mutating the defaults. Overrides
 * only touch `filter` keys that already exist, so a stale UI cannot inject a
 * condition the engine does not understand.
 */
export function withOverrides(preset, overrides) {
  if (!overrides || typeof overrides !== 'object') return preset
  const filter = { ...preset.filter }
  for (const [key, value] of Object.entries(overrides)) {
    if (!(key in filter)) continue
    if (Array.isArray(value) && Array.isArray(filter[key]) && value.length === 2) {
      filter[key] = [value[0] === null || value[0] === '' ? null : Number(value[0]), value[1] === null || value[1] === '' ? null : Number(value[1])]
    } else if (typeof filter[key] === 'boolean') {
      filter[key] = Boolean(value)
    } else if (typeof filter[key] === 'number' || filter[key] === null) {
      filter[key] = value === null || value === '' ? null : Number(value)
    }
  }
  return { ...preset, filter }
}

/** Stable hash of the effective thresholds, used to group results by strategy. */
export function paramsHash(preset) {
  const source = JSON.stringify({ id: preset.id, filter: preset.filter, weight: preset.weight, invert: preset.invert })
  let hash = 2166136261
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

/**
 * 规则之间的硬冲突检测。命中 error 就不该开跑——那不是「可能选得少」，而是
 * 按定义必然一只都选不出来。
 */
export function ruleConflicts({ presets = [], limit = 8, options = {}, market = {} } = {}) {
  const ids = new Set(presets.map((preset) => preset.id))
  const nameOf = (id) => (presets.find((preset) => preset.id === id) || {}).name || id
  const conflicts = []

  const bearishFilter = options.excludeBearish !== false && Number.isFinite(market.score) && market.score < -30
  if (ids.has('oversold') && bearishFilter) {
    conflicts.push({
      code: 'oversold-bearish',
      level: 'error',
      text: `「${nameOf('oversold')}」与「弱势行情只留抗跌」互斥：前者要求 60 日涨幅 ≤ −20%，后者要求 60 日涨幅 > 0，同时开启必然一只都选不出来。请关闭其一。`,
    })
  }

  if (limit > 0 && ids.size > limit) {
    conflicts.push({
      code: 'quota-short',
      level: 'warn',
      text: `选了 ${ids.size} 条规则但只取 ${limit} 只，候选池小的规则（低波价值、强势突破、回踩低吸）很可能一只都出不来。建议把数量提到 ≥ ${ids.size}，或减少规则。`,
    })
  }

  const conceptRules = ['rotation', 'sector'].filter((id) => ids.has(id))
  if (options.conceptOnly !== false && conceptRules.length) {
    conflicts.push({
      code: 'concept-stack',
      level: 'warn',
      text: `「只看热门概念」已经限制题材，再叠加${conceptRules.map(nameOf).join('、')}的板块门槛会三重收窄，容易空集。建议只保留一条概念类规则，或关掉「只看热门概念」。`,
    })
  }

  return conflicts
}

/** Normalize the API request into a validated selection. */
export function normalizeSelection({ presetIds, markets, limit, options } = {}, rules = null) {
  // `rules` is the live registry; only enabled rules may be screened. Falls back
  // to the built-in presets for callers that do not pass a registry.
  const pool = (Array.isArray(rules) && rules.length ? rules : PRESETS).filter((item) => item.enabled !== false)
  const ids = Array.isArray(presetIds) && presetIds.length ? presetIds : pool.map((item) => item.id)
  const picked = ids.map((id) => pool.find((item) => String(item.id) === String(id))).filter(Boolean)
  const marketIds = Array.isArray(markets) && markets.length ? markets : MARKETS.map((item) => item.id)
  const chosenMarkets = marketIds.map((id) => MARKET_BY_ID.get(id)).filter(Boolean)
  const size = Math.max(1, Math.min(MAX_LIMIT, Number(limit) || DEFAULT_LIMIT))
  if (!picked.length) throw new Error('请至少选择一个已启用的规则')
  return {
    presets: picked,
    markets: chosenMarkets.length ? chosenMarkets : MARKETS.slice(),
    limit: size,
    options: {
      conceptOnly: options?.conceptOnly === true,
      excludeBearish: options?.excludeBearish === true,
      onlyNew: options?.onlyNew === true,
      auto: options?.auto === true,
    },
  }
}

/* ------------------------------------------------------------------ */
/* Rule registry (editable rules with version history)                 */
/* ------------------------------------------------------------------ */

/** How many旧版本 snapshots a rule keeps. */
export const RULE_HISTORY_LIMIT = 20

const FILTER_RANGES = ['change', 'turnover', 'volRatio', 'chg60', 'mainPct', 'amplitude']
const FILTER_FLAGS = ['net3Positive', 'needProfit', 'conceptTop']
/** Numeric (non-range) filter keys, with their bounds. */
const FILTER_NUMBERS = {
  amount: [0, null],
  pbMax: [0, null],
  sectorTop: [1, 10],
  sectorHeatMin: [0, 1],
  resonanceMin: [1, 4],
}
const FACTOR_KEYS = ['trend', 'volume', 'capital']

function cloneData(value) {
  return JSON.parse(JSON.stringify(value))
}

/** Immutable copy of a rule (or a preset used as a seed). */
export function cloneRule(rule) {
  return {
    id: String(rule.id),
    order: Number(rule.order) || 0,
    name: rule.name,
    desc: rule.desc || '',
    holdDays: Array.isArray(rule.holdDays) ? rule.holdDays.slice(0, 2) : [3, 5],
    window: Number(rule.window) || 5,
    filter: cloneData(rule.filter),
    weight: cloneData(rule.weight),
    invert: Array.isArray(rule.invert) ? rule.invert.slice() : [],
    needMa20: rule.needMa20 === true,
  }
}

/** The fields that跟着版本号一起变. */
function snapshotOf(rule) {
  return {
    name: rule.name,
    desc: rule.desc || '',
    holdDays: Array.isArray(rule.holdDays) ? rule.holdDays.slice(0, 2) : [3, 5],
    window: Number(rule.window) || 5,
    filter: cloneData(rule.filter),
    weight: cloneData(rule.weight),
    invert: Array.isArray(rule.invert) ? rule.invert.slice() : [],
    needMa20: rule.needMa20 === true,
  }
}

/** True when两个规则在筛选口径上完全一致（启停不算口径）. */
export function sameRule(a, b) {
  return JSON.stringify(snapshotOf(a)) === JSON.stringify(snapshotOf(b))
}

/** Seed the store from the built-in presets. */
export function seedRules(now = Date.now()) {
  return PRESETS.map((preset) => ({
    ...cloneRule(preset),
    version: 1,
    enabled: true,
    createdAt: now,
    updatedAt: now,
    history: [],
  }))
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function normalizeRange(value, fallback) {
  if (!Array.isArray(value) || value.length !== 2) return fallback
  const min = toNumberOrNull(value[0])
  const max = toNumberOrNull(value[1])
  if (min === null && max === null) return [null, null]
  if (min !== null && max !== null && min > max) return [Math.min(min, max), Math.max(min, max)]
  return [min, max]
}

/**
 * Validate one rule payload against `base` (an existing rule, or a preset
 * shape when creating). Unknown keys are ignored so a stale UI cannot inject
 * conditions the engine does not understand.
 */
export function normalizeRuleInput(input, base) {
  const source = base ? snapshotOf(base) : snapshotOf(PRESETS[0])
  const body = input && typeof input === 'object' ? input : {}
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 24) : source.name
  const desc = typeof body.desc === 'string' ? body.desc.trim().slice(0, 60) : source.desc
  let holdDays = Array.isArray(body.holdDays) && body.holdDays.length === 2
    ? body.holdDays.map((value) => Math.max(1, Math.min(TRACK_DAYS, Math.round(Number(value) || 0))))
    : source.holdDays
  holdDays = [Math.min(holdDays[0], holdDays[1]), Math.max(holdDays[0], holdDays[1])]
  const window = Math.max(1, Math.min(TRACK_DAYS, Math.round(Number(body.window ?? source.window) || 5)))
  const filter = { ...source.filter }
  // Accept both `{ filter: {...} }` and a flat payload so the UI can send
  // either shape without a translation layer.
  const filterInput = body.filter && typeof body.filter === 'object' ? body.filter : body
  for (const key of FILTER_RANGES) {
    if (key in filterInput) filter[key] = normalizeRange(filterInput[key], filter[key])
  }
  for (const key of FILTER_FLAGS) {
    if (key in filterInput) filter[key] = filterInput[key] === true
  }
  for (const [key, bounds] of Object.entries(FILTER_NUMBERS)) {
    if (!(key in filterInput)) continue
    const value = toNumberOrNull(filterInput[key])
    if (value === null) {
      filter[key] = null
      continue
    }
    const [min, max] = bounds
    let next = Math.max(min, value)
    if (Number.isFinite(max)) next = Math.min(max, next)
    if (key === 'sectorTop' || key === 'resonanceMin') next = Math.round(next)
    filter[key] = next
  }
  const rawWeight = body.weight && typeof body.weight === 'object' ? body.weight : source.weight
  const weight = {}
  let total = 0
  for (const key of FACTOR_KEYS) {
    const value = Math.max(0, Number(rawWeight[key]))
    weight[key] = Number.isFinite(value) ? value : 0
    total += weight[key]
  }
  if (total <= 0) {
    weight.trend = source.weight.trend
    weight.volume = source.weight.volume
    weight.capital = source.weight.capital
  } else {
    for (const key of FACTOR_KEYS) weight[key] = Number((weight[key] / total).toFixed(4))
  }
  const invert = Array.isArray(body.invert) ? body.invert.filter((key) => FACTOR_KEYS.includes(key)) : source.invert
  const needMa20 = 'needMa20' in body ? body.needMa20 === true : source.needMa20
  return { name, desc, holdDays, window, filter, weight, invert, needMa20 }
}

/** Create a brand new rule at version 1. */
export function createRule(input, { now = Date.now(), id, order } = {}) {
  const snapshot = normalizeRuleInput(input, null)
  return {
    id: String(id || `r${now.toString(36)}`),
    order: Number(order) || 99,
    ...snapshot,
    version: 1,
    enabled: true,
    createdAt: now,
    updatedAt: now,
    history: [],
  }
}

/**
 * Apply an edit. Returns `{ rule, changed }`; the version only bumps when the
 * screening criteria actually changed (re-saving identical values is a no-op).
 */
export function editRule(rule, input, { now = Date.now(), note = '' } = {}) {
  const next = normalizeRuleInput(input, rule)
  if (sameRule(rule, next)) {
    return { rule: { ...rule, updatedAt: now }, changed: false }
  }
  const history = Array.isArray(rule.history) ? rule.history.slice() : []
  history.unshift({
    ...snapshotOf(rule),
    version: Number(rule.version) || 1,
    at: now,
    note: String(note || '').slice(0, 60),
  })
  const version = (Number(rule.version) || 1) + 1
  return {
    rule: {
      ...rule,
      ...next,
      version,
      updatedAt: now,
      history: history.slice(0, RULE_HISTORY_LIMIT),
    },
    changed: true,
  }
}

/** Enable/disable without touching the version: it is not a筛选口径 change. */
export function setRuleEnabled(rule, enabled, now = Date.now()) {
  return { ...rule, enabled: enabled !== false, updatedAt: now }
}

/** Roll a rule back to an earlier snapshot by creating a new version. */
export function restoreRuleVersion(rule, version, { now = Date.now() } = {}) {
  const target = (rule.history || []).find((entry) => Number(entry.version) === Number(version))
  if (!target) return { rule, changed: false }
  const history = Array.isArray(rule.history) ? rule.history.slice() : []
  history.unshift({
    ...snapshotOf(rule),
    version: Number(rule.version) || 1,
    at: now,
    note: `回滚到 v${version}`,
  })
  return {
    rule: {
      ...rule,
      ...snapshotOf(target),
      version: (Number(rule.version) || 1) + 1,
      updatedAt: now,
      history: history.slice(0, RULE_HISTORY_LIMIT),
    },
    changed: true,
  }
}

/** UI view of the registry, including the numbers the editor needs. */
export function ruleList(rules) {
  const list = Array.isArray(rules) && rules.length ? rules : PRESETS
  return list
    .slice()
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
    .map((rule) => ({
      id: rule.id,
      order: rule.order,
      name: rule.name,
      desc: rule.desc || '',
      holdDays: rule.holdDays,
      window: rule.window,
      weight: rule.weight,
      filter: rule.filter,
      invert: rule.invert,
      needMa20: rule.needMa20 === true,
      enabled: rule.enabled !== false,
      version: Number(rule.version) || 1,
      createdAt: rule.createdAt || null,
      updatedAt: rule.updatedAt || null,
      history: (Array.isArray(rule.history) ? rule.history : []).map((entry) => ({
        version: Number(entry.version) || 1,
        at: entry.at || null,
        note: entry.note || '',
        name: entry.name || rule.name,
      })),
      summary: describePreset(rule),
      conditions: describeConditions(rule),
      weightsText: `趋势 ${Math.round(Number(rule.weight.trend) * 100)} / 量价 ${Math.round(Number(rule.weight.volume) * 100)} / 资金 ${Math.round(Number(rule.weight.capital) * 100)} / 振幅 ${Math.round((Number(rule.weight.amp) || 0) * 100)}`,
    }))
}
