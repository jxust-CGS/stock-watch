/**
 * Rule sets: ordered collections of catalog rules.
 *
 * The executor runs every enabled rule, merges signals/triggers and resolves
 * per-code action hints (first hint wins: avoid > trim > add > hold > watch).
 */
import { defaultParams, evaluateRule as evaluateOne, normalizeRule, RULE_KINDS } from './rulecatalog.js'

const ACTION_RANK = { avoid: 5, trim: 4, add: 3, hold: 2, watch: 1 }

export const BUILTIN_RULE_SETS = [
  {
    id: 'rs-intraday',
    name: '标准盯盘',
    description: '关键时点 + 价格/涨跌停/指数/家数异动 + 板块共振 + 涨停温度 + 尾盘回撤 + 均线破位',
    builtin: true,
    rules: [
      { kind: 'key-slot', name: '关键时点', params: { times: '09:40,10:30,13:10,14:30,15:40' } },
      { kind: 'price-jump', name: '价格异动', params: { jumpPct: 1.5, scope: 'delta' } },
      { kind: 'limit-move', name: '涨跌停', params: { threshold: 9.8 } },
      { kind: 'index-move', name: '指数异动', params: { indexPct: 1 } },
      { kind: 'breadth-shift', name: '涨跌家数骤变', params: { shift: 0.15 } },
      { kind: 'sector-cluster', name: '板块共振', params: { minPct: 8, minUpRatio: 0.95, minStocks: 20, top: 3 } },
      { kind: 'limit-breadth', name: '涨停温度', params: { minUp: 80, minMulti: 15 } },
      { kind: 'tail-reversal', name: '尾盘回撤', params: { from: '14:30', dropPct: 2 } },
      { kind: 'ma-break', name: '均线破位', params: { ma: '20', direction: 'below' } },
      { kind: 'ranking', name: '涨跌排行', params: { top: 3 } },
    ],
  },
  {
    id: 'rs-sensitive',
    name: '高频敏感',
    description: '更低的触发阈值，盯紧盘口、跳空、成交额与尾盘回撤',
    builtin: true,
    rules: [
      { kind: 'price-jump', name: '价格异动', params: { jumpPct: 0.8, scope: 'delta' } },
      { kind: 'limit-move', name: '涨跌停', params: { threshold: 9.8 } },
      { kind: 'volume-spike', name: '放量', params: { ratio: 2.5 } },
      { kind: 'index-move', name: '指数异动', params: { indexPct: 0.6 } },
      { kind: 'gap-open', name: '跳空缺口', params: { gapPct: 2 } },
      { kind: 'amount-surge', name: '成交额异动', params: { level: 1.8, ratio: 1.25 } },
      { kind: 'tail-reversal', name: '尾盘回撤', params: { from: '14:00', dropPct: 1.5 } },
      { kind: 'ma-break', name: '均线破位', params: { ma: '5', direction: 'below' } },
    ],
  },
  {
    id: 'rs-steady',
    name: '低频稳健',
    description: '只在关键时点与明确的停板/破位/高热度板块时提示',
    builtin: true,
    rules: [
      { kind: 'key-slot', name: '关键时点', params: { times: '09:40,14:30' } },
      { kind: 'limit-move', name: '涨跌停', params: { threshold: 9.8 } },
      { kind: 'sector-cluster', name: '板块共振', params: { minPct: 10, minUpRatio: 0.95, minStocks: 10, top: 2 } },
      { kind: 'limit-breadth', name: '涨停温度', params: { minUp: 100, minMulti: 20 } },
      { kind: 'ma-break', name: '均线破位', params: { ma: '20', direction: 'below' } },
      { kind: 'ranking', name: '涨跌排行', params: { top: 3 } },
    ],
  },
  {
    id: 'rs-news',
    name: '资讯事件',
    description: '盯政策与公告关键词（国常会/算力/国产替代/订单等），附带涨跌排行',
    builtin: true,
    rules: [
      {
        kind: 'news-hit',
        name: '资讯关键词',
        params: {
          keywords: '国常会,算力,国产替代,BIS,送测,订单,涨价,扩产,中标,增持,回购,减持,停牌,立案',
          limit: 3,
        },
      },
      { kind: 'limit-move', name: '涨跌停', params: { threshold: 9.8 } },
      { kind: 'ranking', name: '涨跌排行', params: { top: 3 } },
    ],
  },
  {
    id: 'rs-quant',
    name: '筹码信号',
    description: '主力资金 + 筹码分布 + 技术信号，配合价格/涨跌停/均线破位（依赖 stock-sdk MCP，未注册时自动跳过）',
    builtin: true,
    rules: [
      { kind: 'fund-inflow', name: '主力资金', params: { mainPct: 5, days: 2 } },
      { kind: 'chip-support', name: '筹码分布', params: { highProfit: 0.85, lowProfit: 0.15 } },
      { kind: 'signal-cross', name: '技术信号', params: { direction: 'both', within: 3 } },
      { kind: 'price-jump', name: '价格异动', params: { jumpPct: 1.5, scope: 'delta' } },
      { kind: 'limit-move', name: '涨跌停', params: { threshold: 9.8 } },
      { kind: 'ma-break', name: '均线破位', params: { ma: '20', direction: 'below' } },
      { kind: 'ranking', name: '涨跌排行', params: { top: 3 } },
    ],
  },
]

export function normalizeRuleSet(raw) {
  const rules = Array.isArray(raw?.rules) ? raw.rules.map((rule) => normalizeRule(rule)).slice(0, 30) : []
  return {
    id: String(raw?.id || `rs-${Math.random().toString(36).slice(2, 9)}`),
    name: String(raw?.name || '未命名规则集').slice(0, 40),
    description: String(raw?.description || '').slice(0, 160),
    builtin: raw?.builtin === true,
    enabled: raw?.enabled !== false,
    rules,
    updatedAt: Number(raw?.updatedAt) || Date.now(),
  }
}

export function builtinRuleSets() {
  return BUILTIN_RULE_SETS.map((set) =>
    normalizeRuleSet({
      ...set,
      updatedAt: 0,
      rules: set.rules.map((rule, index) => ({
        id: `${set.id}-r${index + 1}`,
        enabled: true,
        params: { ...defaultParams(rule.kind), ...rule.params },
        ...rule,
      })),
    }),
  )
}

export function ruleCatalog() {
  return RULE_KINDS.map((kind) => ({
    id: kind.id,
    name: kind.name,
    description: kind.description,
    data: kind.data,
    params: kind.params,
  }))
}

/** Merge hints: the more defensive action wins. */
export function mergeHints(target, hints) {
  for (const [code, action] of Object.entries(hints || {})) {
    if (!ACTION_RANK[action]) continue
    if (!target[code] || ACTION_RANK[action] > ACTION_RANK[target[code]]) target[code] = action
  }
  return target
}

/**
 * Run a rule set over the pipeline context.
 * Returns { triggers, signals, notes, hints, matched }.
 */
export function evaluateRuleSet(ruleSet, ctx) {
  const triggers = []
  const signals = []
  const notes = []
  const hints = {}
  let matched = 0
  if (!ruleSet) return { triggers, signals, notes, hints, matched }

  for (const rule of ruleSet.rules || []) {
    if (rule.enabled === false) continue
    let result
    try {
      // Lazy import keeps this module free of a cycle with rulecatalog.
      result = evaluateOne(rule, ctx)
    } catch (error) {
      notes.push(`规则「${rule.name}」执行失败：${error.message}`)
      continue
    }
    if (result.triggers.length || result.signals.length) matched += 1
    triggers.push(...result.triggers)
    signals.push(...result.signals)
    notes.push(...result.notes)
    mergeHints(hints, result.hints)
  }

  return { triggers: unique(triggers), signals, notes: unique(notes), hints, matched }
}

function unique(items) {
  return [...new Set(items.filter(Boolean))]
}
