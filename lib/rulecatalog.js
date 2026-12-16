/**
 * Rule catalog: the building blocks a rule set can combine.
 *
 * A rule kind declares its parameters (rendered by the client) and an
 * `evaluate(rule, ctx)` function returning signals/triggers/notes. Rule sets
 * are ordered lists of `{ id, kind, name, enabled, params }` records.
 */

const num = (value) => {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

const round2 = (value) => (value === null || value === undefined ? null : Math.round(value * 100) / 100)
const signed = (value) => `${value > 0 ? '+' : ''}${round2(value)}%`

function parseHHMM(text) {
  const match = String(text || '').match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

export const RULE_KINDS = [
  {
    id: 'price-jump',
    name: '价格异动',
    description: '单轮涨跌幅变化或当日涨跌幅超过阈值时提示',
    data: ['quotes'],
    params: [
      { key: 'jumpPct', label: '阈值（%）', type: 'number', default: 1.5, min: 0.2, max: 20 },
      { key: 'scope', label: '比较口径', type: 'select', default: 'delta', options: [
        { value: 'delta', label: '较上一轮' },
        { value: 'abs', label: '当日涨跌幅' },
      ] },
    ],
  },
  {
    id: 'limit-move',
    name: '涨跌停',
    description: 'A 股接近涨停/跌停时提示',
    data: ['quotes'],
    params: [{ key: 'threshold', label: '阈值（%）', type: 'number', default: 9.8, min: 5, max: 10 }],
  },
  {
    id: 'index-move',
    name: '指数异动',
    description: '宽基指数单轮变化超过阈值',
    data: ['indices'],
    params: [{ key: 'indexPct', label: '阈值（pp）', type: 'number', default: 1, min: 0.2, max: 10 }],
  },
  {
    id: 'breadth-shift',
    name: '涨跌家数骤变',
    description: '全市场上涨家数占比单轮变化超过阈值',
    data: ['breadth'],
    params: [{ key: 'shift', label: '占比变化', type: 'number', default: 0.15, min: 0.05, max: 0.9 }],
  },
  {
    id: 'volume-spike',
    name: '放量',
    description: '当日成交量超过近 5 日均量的倍数',
    data: ['quotes', 'technical'],
    params: [{ key: 'ratio', label: '倍数', type: 'number', default: 3, min: 1.2, max: 20 }],
  },
  {
    id: 'ma-break',
    name: '均线破位',
    description: '价格跌破或站上指定均线',
    data: ['quotes', 'technical'],
    params: [
      { key: 'ma', label: '均线', type: 'select', default: '20', options: [
        { value: '5', label: 'MA5' },
        { value: '10', label: 'MA10' },
        { value: '20', label: 'MA20' },
        { value: '60', label: 'MA60' },
      ] },
      { key: 'direction', label: '方向', type: 'select', default: 'below', options: [
        { value: 'below', label: '跌破' },
        { value: 'above', label: '站上' },
      ] },
    ],
  },
  {
    id: 'fund-inflow',
    name: '主力资金',
    description: '近 N 日主力净流入占比均值达到阈值时提示（东财资金流，失败时回退 stock-sdk）',
    data: ['fundflow', 'quotes'],
    params: [
      { key: 'mainPct', label: '主力净流入占比（%）', type: 'number', default: 5, min: 0.5, max: 30 },
      { key: 'days', label: '统计天数', type: 'number', default: 2, min: 1, max: 5 },
    ],
  },
  {
    id: 'chip-support',
    name: '筹码分布',
    description: '获利盘过高提示抛压，过低提示套牢盘压制（stock-sdk 筹码）',
    data: ['chip', 'quotes'],
    params: [
      { key: 'highProfit', label: '获利比例高位', type: 'number', default: 0.85, min: 0.5, max: 1 },
      { key: 'lowProfit', label: '获利比例低位', type: 'number', default: 0.15, min: 0, max: 0.5 },
    ],
  },
  {
    id: 'signal-cross',
    name: '技术信号',
    description: '最近 N 个交易日内出现金叉/死叉、超买超卖或通道突破（stock-sdk 信号）',
    data: ['signals', 'quotes'],
    params: [
      { key: 'direction', label: '信号方向', type: 'select', default: 'up', options: [
        { value: 'up', label: '看多信号' },
        { value: 'down', label: '看空信号' },
        { value: 'both', label: '全部信号' },
      ] },
      { key: 'within', label: '最近天数', type: 'number', default: 3, min: 1, max: 30 },
    ],
  },
  {
    id: 'key-slot',
    name: '关键时点',
    description: '在开盘/尾盘等关键时点强制输出播报',
    data: [],
    params: [{ key: 'times', label: '时点（逗号分隔）', type: 'text', default: '09:40,10:30,13:10,14:30,15:40' }],
  },
  {
    id: 'news-hit',
    name: '资讯关键词',
    description: '个股资讯标题命中关键词时提示',
    data: ['news'],
    params: [
      { key: 'keywords', label: '关键词（逗号分隔）', type: 'text', default: '国常会,算力,国产替代,BIS,送测,订单,涨价,扩产,中标,增持,回购,减持,停牌,立案' },
      { key: 'limit', label: '最多条数', type: 'number', default: 3, min: 1, max: 10 },
    ],
  },
  {
    id: 'sector-cluster',
    name: '板块共振',
    description: '板块涨幅与上涨家数占比同时达标，提示资金正在做方向',
    data: ['boards'],
    params: [
      { key: 'minPct', label: '板块涨幅（%）', type: 'number', default: 8, min: 2, max: 30 },
      { key: 'minUpRatio', label: '上涨家数占比', type: 'number', default: 0.95, min: 0.5, max: 1 },
      { key: 'minStocks', label: '最少家数', type: 'number', default: 20, min: 5, max: 200 },
      { key: 'top', label: '提示数量', type: 'number', default: 3, min: 1, max: 6 },
    ],
  },
  {
    id: 'limit-breadth',
    name: '涨停温度',
    description: '用涨停家数、20cm 家数与最高连板衡量市场情绪，骤降时提示退潮',
    data: ['limits'],
    params: [
      { key: 'minUp', label: '涨停家数阈值', type: 'number', default: 80, min: 10, max: 500 },
      { key: 'minMulti', label: '连板家数阈值', type: 'number', default: 15, min: 2, max: 300 },
    ],
  },
  {
    id: 'gap-open',
    name: '跳空缺口',
    description: '开盘跳空超过阈值且未回补时提示（强势/弱势确认）',
    data: ['quotes'],
    params: [{ key: 'gapPct', label: '跳空幅度（%）', type: 'number', default: 2, min: 0.5, max: 10 }],
  },
  {
    id: 'tail-reversal',
    name: '尾盘回撤',
    description: '尾盘时段自当日高点回落超过阈值，提示日内离场',
    data: ['quotes'],
    params: [
      { key: 'from', label: '起算时点', type: 'text', default: '14:30' },
      { key: 'dropPct', label: '回落幅度（%）', type: 'number', default: 2, min: 0.5, max: 10 },
    ],
  },
  {
    id: 'amount-surge',
    name: '成交额异动',
    description: '两市成交额突破整数关口，或较上一轮明显放大',
    data: ['indices'],
    params: [
      { key: 'level', label: '关口（万亿）', type: 'number', default: 2, min: 0.5, max: 4 },
      { key: 'ratio', label: '放大倍数', type: 'number', default: 1.3, min: 1.05, max: 3 },
    ],
  },
  {
    id: 'ranking',
    name: '涨跌排行',
    description: '汇总自选里涨幅/跌幅最大的几只',
    data: ['quotes'],
    params: [{ key: 'top', label: '每侧数量', type: 'number', default: 3, min: 1, max: 5 }],
  },
]

const KIND_MAP = new Map(RULE_KINDS.map((kind) => [kind.id, kind]))

export function ruleKind(id) {
  return KIND_MAP.get(id) || null
}

export function defaultParams(kindId) {
  const kind = KIND_MAP.get(kindId)
  if (!kind) return {}
  const params = {}
  for (const field of kind.params) params[field.key] = field.default
  return params
}

/** Default data blocks a rule kind needs; rules may override per instance. */
export function defaultData(kindId) {
  const kind = KIND_MAP.get(kindId)
  return Array.isArray(kind?.data) ? [...kind.data] : []
}

function normalizeData(raw, kindId) {
  const list = Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' && id.trim()) : null
  if (!list) return defaultData(kindId)
  return [...new Set(list)].slice(0, 8)
}

export function normalizeRule(raw) {
  const kindId = KIND_MAP.has(raw?.kind) ? raw.kind : 'price-jump'
  const kind = KIND_MAP.get(kindId)
  const params = { ...defaultParams(kindId) }
  for (const field of kind.params) {
    const value = raw?.params?.[field.key]
    if (value === undefined || value === null || value === '') continue
    params[field.key] = field.type === 'number' ? num(value) ?? field.default : String(value)
  }
  return {
    id: String(raw?.id || `rule-${Math.random().toString(36).slice(2, 9)}`),
    kind: kindId,
    name: String(raw?.name || kind.name).slice(0, 40),
    enabled: raw?.enabled !== false,
    params,
    data: normalizeData(raw?.data, kindId),
  }
}

function eachQuoted(ctx, fn) {
  for (const row of ctx.rows) {
    if (row.pct === null || row.pct === undefined) continue
    fn(row)
  }
}

/**
 * Evaluate one rule. Returns { signals, triggers, notes, hints } where hints map
 * code -> action override (add|hold|watch|trim|avoid).
 */
export function evaluateRule(rule, ctx) {
  const signals = []
  const triggers = []
  const notes = []
  const hints = {}
  const params = rule.params || {}
  const kind = rule.kind

  if (kind === 'price-jump') {
    const threshold = Math.max(0.2, num(params.jumpPct) ?? 1.5)
    eachQuoted(ctx, (row) => {
      const value = params.scope === 'abs' ? row.pct : row.delta
      if (value === null || value === undefined || Math.abs(value) < threshold) return
      const text = params.scope === 'abs' ? `当日 ${signed(value)}` : `较上轮 ${signed(value)}`
      triggers.push(`${row.name} ${text}`)
      signals.push({ code: row.code, level: value > 0 ? 'up' : 'down', title: `${row.name} ${text}`, detail: row.reason || '' })
      if (value > 0 && row.pct > 2) hints[row.code] = hints[row.code] || 'add'
      if (value < 0 && row.pct < -2) hints[row.code] = hints[row.code] || 'trim'
    })
  }

  if (kind === 'limit-move') {
    const threshold = Math.max(5, num(params.threshold) ?? 9.8)
    eachQuoted(ctx, (row) => {
      if (row.kind === 'hk' || row.kind === 'us' || Math.abs(row.pct) < threshold) return
      const up = row.pct > 0
      triggers.push(`${row.name} ${up ? '涨停' : '跌停'}`)
      signals.push({ code: row.code, level: up ? 'up' : 'down', title: `${row.name} ${up ? '涨停' : '跌停'}`, detail: signed(row.pct) })
      hints[row.code] = up ? 'hold' : 'avoid'
    })
  }

  if (kind === 'index-move') {
    const threshold = Math.max(0.2, num(params.indexPct) ?? 1)
    for (const index of ctx.indexes) {
      if (index.delta === null || Math.abs(index.delta) < threshold) continue
      triggers.push(`${index.name} 单轮 ${signed(index.delta)}`)
      signals.push({ level: index.delta > 0 ? 'up' : 'down', title: `${index.name} 单轮 ${signed(index.delta)}`, detail: `现 ${signed(index.pct)}` })
    }
  }

  if (kind === 'breadth-shift') {
    const shift = Math.max(0.05, num(params.shift) ?? 0.15)
    if (ctx.breadth && ctx.previous?.breadth?.total > 300 && ctx.breadth.total > 300) {
      const before = ctx.previous.breadth.up / ctx.previous.breadth.total
      const after = ctx.breadth.up / ctx.breadth.total
      if (Math.abs(after - before) >= shift) {
        triggers.push(`涨跌家数骤变（涨 ${ctx.breadth.up} / 跌 ${ctx.breadth.down}）`)
        signals.push({ level: after > before ? 'up' : 'down', title: '涨跌家数骤变', detail: `${Math.round(before * 100)}% → ${Math.round(after * 100)}%` })
      }
    }
  }

  if (kind === 'volume-spike') {
    const ratio = Math.max(1.2, num(params.ratio) ?? 3)
    for (const row of ctx.rows) {
      const bars = ctx.bars?.[row.code]
      const volume = num(row.volume)
      if (!bars || bars.length < 6 || volume === null || !volume) continue
      const previous = bars.slice(-6, -1).map((bar) => num(bar.volume)).filter((value) => value)
      if (previous.length < 5) continue
      const average = previous.reduce((sum, value) => sum + value, 0) / previous.length
      if (average <= 0) continue
      const actual = volume / average
      if (actual < ratio) continue
      triggers.push(`${row.name} 放量 ${actual.toFixed(1)}×`)
      signals.push({ code: row.code, level: row.pct >= 0 ? 'up' : 'down', title: `${row.name} 放量 ${actual.toFixed(1)}×`, detail: `当日 ${row.pct === null ? '—' : signed(row.pct)}` })
    }
  }

  if (kind === 'ma-break') {
    const period = Math.max(3, Number(params.ma) || 20)
    const direction = params.direction === 'above' ? 'above' : 'below'
    for (const row of ctx.rows) {
      const bars = ctx.bars?.[row.code]
      if (!bars || bars.length < period + 1 || row.price === null) continue
      const slice = bars.slice(-period - 1, -1).map((bar) => num(bar.close)).filter((value) => value)
      if (slice.length < period) continue
      const ma = slice.reduce((sum, value) => sum + value, 0) / slice.length
      const broken = direction === 'below' ? row.price < ma : row.price > ma
      if (!broken) continue
      triggers.push(`${row.name} ${direction === 'below' ? '跌破' : '站上'} MA${period}（${round2(ma)}）`)
      signals.push({ code: row.code, level: direction === 'below' ? 'down' : 'up', title: `${row.name} ${direction === 'below' ? '跌破' : '站上'} MA${period}`, detail: `现价 ${row.price} / 均线 ${round2(ma)}` })
      hints[row.code] = direction === 'below' ? (row.pct < -2 ? 'trim' : 'watch') : (row.pct > 2 ? 'add' : 'watch')
    }
  }

  if (kind === 'fund-inflow') {
    const threshold = Math.max(0.5, num(params.mainPct) ?? 5)
    const days = Math.max(1, Math.min(5, num(params.days) ?? 2))
    for (const row of ctx.rows) {
      const flow = ctx.fundflow?.[row.code]?.flow
      if (!Array.isArray(flow) || !flow.length) continue
      const recent = flow.slice(-days)
      const pcts = recent.map((item) => num(item.mainPct)).filter((value) => value !== null)
      if (!pcts.length) continue
      const average = pcts.reduce((sum, value) => sum + value, 0) / pcts.length
      if (average >= threshold) {
        triggers.push(`${row.name} 主力净流入占比 ${signed(average)}`)
        signals.push({ code: row.code, level: 'up', title: `${row.name} 主力净流入`, detail: `近 ${recent.length} 日平均 ${signed(average)}` })
        hints[row.code] = hints[row.code] || 'add'
      } else if (average <= -threshold) {
        triggers.push(`${row.name} 主力净流出占比 ${signed(average)}`)
        signals.push({ code: row.code, level: 'down', title: `${row.name} 主力净流出`, detail: `近 ${recent.length} 日平均 ${signed(average)}` })
        hints[row.code] = hints[row.code] || 'trim'
      }
    }
  }

  if (kind === 'chip-support') {
    const high = Math.max(0.5, Math.min(1, num(params.highProfit) ?? 0.85))
    const low = Math.max(0, Math.min(0.5, num(params.lowProfit) ?? 0.15))
    let emitted = 0
    for (const row of ctx.rows) {
      if (emitted >= 6) break
      const chip = ctx.chip?.[row.code]
      if (!chip) continue
      const ratio = num(chip.profitRatio)
      if (ratio === null) continue
      const cost = chip.avgCost === null || chip.avgCost === undefined ? '—' : chip.avgCost
      const text = `获利盘 ${Math.round(ratio * 100)}%`
      if (ratio >= high) {
        emitted += 1
        triggers.push(`${row.name} ${text}`)
        signals.push({ code: row.code, level: 'down', title: `${row.name} 获利盘高位`, detail: `${text} · 平均成本 ${cost}` })
        if (row.pct !== null && row.pct > 0) hints[row.code] = hints[row.code] || 'trim'
      } else if (ratio <= low) {
        emitted += 1
        triggers.push(`${row.name} ${text}`)
        signals.push({ code: row.code, level: 'info', title: `${row.name} 筹码低位`, detail: `${text} · 平均成本 ${cost}` })
        hints[row.code] = hints[row.code] || 'watch'
      }
    }
  }

  if (kind === 'signal-cross') {
    const direction = params.direction === 'down' || params.direction === 'both' ? params.direction : 'up'
    const within = Math.max(1, Math.min(30, num(params.within) ?? 3))
    const cutoff = (ctx.now instanceof Date ? ctx.now.getTime() : Date.now()) - within * 86400000
    for (const row of ctx.rows) {
      const list = ctx.signals?.[row.code]
      if (!Array.isArray(list) || !list.length) continue
      let emitted = 0
      for (const signal of list) {
        if (emitted >= 2) break
        const type = String(signal.type || '')
        const up = /golden_cross|oversold|breakout_up|reversal_up/.test(type)
        const down = /death_cross|overbought|breakout_down|reversal_down/.test(type)
        if (!up && !down) continue
        if (direction === 'up' && !up) continue
        if (direction === 'down' && !down) continue
        const at = Date.parse(signal.date || '')
        if (Number.isFinite(at) && at < cutoff) continue
        emitted += 1
        const label = signal.label || type
        triggers.push(`${row.name} ${label}`)
        signals.push({
          code: row.code,
          level: up ? 'up' : 'down',
          title: `${row.name} ${label}`,
          detail: `${signal.date || '—'}${signal.close === null || signal.close === undefined ? '' : ` · 收盘 ${signal.close}`}`,
        })
        if (up) hints[row.code] = hints[row.code] || (row.pct !== null && row.pct >= 1 ? 'add' : 'watch')
        else hints[row.code] = hints[row.code] || (row.pct !== null && row.pct <= -1 ? 'trim' : 'watch')
      }
    }
  }

  if (kind === 'key-slot') {
    const times = String(params.times || '')
      .split(/[\s,，;；]+/)
      .map((item) => item.trim())
      .filter(Boolean)
    if (ctx.hh && times.some((time) => time === ctx.hh)) {
      triggers.push(`关键时点 ${ctx.hh}`)
      notes.push(`本轮处于关键时点 ${ctx.hh}，按完整播报输出。`)
    }
  }

  if (kind === 'news-hit') {
    const keywords = String(params.keywords || '')
      .split(/[\s,，;；]+/)
      .map((item) => item.trim())
      .filter(Boolean)
    const limit = Math.max(1, num(params.limit) ?? 3)
    let emitted = 0
    for (const row of ctx.rows) {
      const items = ctx.news?.[row.code] || []
      for (const item of items) {
        if (emitted >= limit) break
        const title = String(item.title || '')
        if (!keywords.some((keyword) => title.includes(keyword))) continue
        emitted += 1
        triggers.push(`${row.name} 资讯：${title.slice(0, 40)}`)
        signals.push({ code: row.code, level: 'info', title: `${row.name} 资讯`, detail: title.slice(0, 80) })
      }
    }
  }

  if (kind === 'sector-cluster') {
    const minPct = num(params.minPct) ?? 8
    const minUpRatio = num(params.minUpRatio) ?? 0.95
    const minStocks = num(params.minStocks) ?? 20
    const top = Math.max(1, num(params.top) ?? 3)
    const reached = (ctx.boards || [])
      .filter((board) => {
        if (board.changePct === null || board.changePct === undefined) return false
        const total = (board.up || 0) + (board.down || 0)
        if (total < minStocks) return false
        if (board.changePct < minPct) return false
        return (board.up || 0) / total >= minUpRatio
      })
      .sort((a, b) => b.changePct - a.changePct)
      .slice(0, top)
    ctx.sector = reached
    for (const board of reached) {
      const detail = `${signed(board.changePct)} · ${board.up} 涨 / ${board.down} 跌`
      triggers.push(`板块共振：${board.name} ${detail}`)
      signals.push({ level: 'up', title: `板块共振：${board.name}`, detail: `${signed(board.changePct)} · ${board.up} 涨 ${board.down} 跌` })
      for (const row of ctx.rows) {
        if (row.pct === null || row.pct <= 0) continue
        const hit = (row.boards || []).some((item) => item.name === board.name || item.code === board.code)
        if (hit) hints[row.code] = hints[row.code] || 'add'
      }
    }
  }

  if (kind === 'limit-breadth') {
    const minUp = num(params.minUp) ?? 80
    const minMulti = num(params.minMulti) ?? 15
    const limits = ctx.limits
    if (limits) {
      const detail = `${limits.up} 家涨停${limits.twenty ? ` · 20cm ${limits.twenty}` : ''}${limits.streak ? ` · 最高 ${limits.streak} 板` : ''}`
      if ((limits.up || 0) >= minUp) {
        triggers.push(`涨停温度：${detail}`)
        signals.push({ level: 'up', title: '涨停温度', detail: `${detail} · 情绪偏热，注意次日分化` })
      }
      if ((limits.multi || 0) >= minMulti && (limits.streak || 0) >= 3) {
        notes.push(`连板家数 ${limits.multi}、最高 ${limits.streak} 板，短线情绪活跃。`)
      }
      const before = num(ctx.previous?.limits?.up)
      if (before !== null && before - (limits.up || 0) >= 40) {
        triggers.push(`涨停家数骤降：${before} → ${limits.up}`)
        signals.push({ level: 'down', title: '涨停家数骤降', detail: `${before} → ${limits.up}，注意退潮` })
      }
    }
  }

  if (kind === 'gap-open') {
    const gapPct = Math.max(0.5, num(params.gapPct) ?? 2)
    for (const row of ctx.rows) {
      if (row.gapPct === null || row.gapPct === undefined || row.price === null || row.open === null) continue
      if (row.gapPct >= gapPct && row.price >= row.open) {
        triggers.push(`${row.name} 高开 ${signed(row.gapPct)} 未回补`)
        signals.push({ code: row.code, level: 'up', title: `${row.name} 高开未回补`, detail: `高开 ${signed(row.gapPct)}，现价仍在开盘价上方` })
        if (row.pct > 0) hints[row.code] = hints[row.code] || 'add'
      } else if (row.gapPct <= -gapPct && row.price <= row.open) {
        triggers.push(`${row.name} 低开 ${signed(row.gapPct)} 未回补`)
        signals.push({ code: row.code, level: 'down', title: `${row.name} 低开未回补`, detail: `低开 ${signed(row.gapPct)}，现价仍在开盘价下方` })
        hints[row.code] = hints[row.code] || 'trim'
      }
    }
  }

  if (kind === 'tail-reversal') {
    const from = parseHHMM(params.from || '14:30')
    const dropPct = Math.max(0.5, num(params.dropPct) ?? 2)
    const live = ctx.aOpen === true || ctx.hkOpen === true
    if (live && from !== null && ctx.minutes !== null && ctx.minutes >= from) {
      for (const row of ctx.rows) {
        if (row.price === null || !row.high || row.high <= 0) continue
        const drop = ((row.price - row.high) / row.high) * 100
        if (drop > -dropPct) continue
        triggers.push(`${row.name} 自高点回落 ${Math.abs(drop).toFixed(2)}%`)
        signals.push({ code: row.code, level: 'down', title: `${row.name} 尾盘回撤`, detail: `高点 ${row.high} → 现价 ${row.price}` })
        hints[row.code] = hints[row.code] || 'trim'
      }
    }
  }

  if (kind === 'amount-surge') {
    const level = num(params.level) ?? 2
    const ratio = num(params.ratio) ?? 1.3
    const amount = num(ctx.amount)
    if (amount && amount >= level * 1e12) {
      triggers.push(`两市成交额 ${(amount / 1e12).toFixed(2)} 万亿`)
      signals.push({ level: 'up', title: '成交额破关口', detail: `${(amount / 1e12).toFixed(2)} 万亿` })
    }
    const before = num(ctx.previous?.amount)
    if (amount && before && amount / before >= ratio) {
      triggers.push(`成交额较上轮放大 ${(amount / before).toFixed(2)}×`)
      signals.push({ level: 'up', title: '成交额放大', detail: `${(before / 1e12).toFixed(2)} → ${(amount / 1e12).toFixed(2)} 万亿` })
    }
  }

  if (kind === 'ranking') {
    const top = Math.max(1, num(params.top) ?? 3)
    const sorted = ctx.rows.filter((row) => row.pct !== null).sort((a, b) => b.pct - a.pct)
    if (sorted.length) {
      notes.push(`领涨：${sorted.slice(0, top).map((row) => `${row.name} ${signed(row.pct)}`).join('、') || '—'}`)
      notes.push(`领跌：${sorted.slice(-top).reverse().map((row) => `${row.name} ${signed(row.pct)}`).join('、') || '—'}`)
    }
  }

  return { signals, triggers, notes, hints }
}
