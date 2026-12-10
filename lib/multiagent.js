/**
 * Multi-role analysis for the `flow` task type.
 *
 * The analyze stage can fan out to several independent analysts (technical,
 * fundamental, sentiment, risk) and then ask the model to merge their views
 * into one structured decision. Every call shares a token budget and a wall
 * clock, so a slow or chatty role cannot stall the whole task.
 */

export const ROLE_CATALOG = [
  {
    id: 'technical',
    label: '技术面',
    description: '均线、量价、关键位、形态与指标',
    data: ['quotes', 'technical'],
    system:
      '你是一名严谨的技术分析师，只依据给定的行情与技术指标说话。不使用未提供的数据，不做基本面推测。',
    prompt: [
      '请做技术面分析：{{date}} {{time}}',
      '指数：{{indices}}',
      '个股行情与指标：',
      '{{stocks}}',
      '规则信号：{{triggers}}',
      '要求：逐票给出 1-2 句判断，说明趋势、量价、关键位（支撑/压力）与失效条件；控制在 300 字内，不要输出 JSON。',
    ].join('\n'),
  },
  {
    id: 'fundamental',
    label: '基本面',
    description: '估值、行业景气、信息面',
    data: ['quotes', 'news'],
    system:
      '你是一名基本面研究员，只依据给定的资讯和行情数据。信息不足时直说，不编造财报或事件。',
    prompt: [
      '请做基本面与信息面分析：{{date}} {{time}}',
      '市场环境：{{market}}',
      '板块共振：{{sector}}',
      '资讯：{{news}}',
      '个股：{{stocks}}',
      '要求：说明每只票的估值/景气/事件驱动是否支持当前方向，指出哪些是纯情绪、哪些有基本面支撑；300 字内，不要输出 JSON。',
    ].join('\n'),
  },
  {
    id: 'sentiment',
    label: '情绪面',
    description: '市场情绪、涨跌家数、板块热度',
    data: ['quotes', 'indices', 'breadth', 'boards'],
    system: '你是一名市场情绪观察员，只依据给定的涨跌家数、板块热度和指数表现判断情绪温度。',
    prompt: [
      '请做情绪面分析：{{date}} {{time}}',
      '指数：{{indices}}',
      '涨跌家数：{{breadth}}',
      '情绪温度：{{sentiment}}',
      '板块：{{sector}}',
      '自选：{{stocks}}',
      '要求：判断当前情绪处于什么阶段、是否适合追涨/防守，逐票说明情绪是否已透支；300 字内，不要输出 JSON。',
    ].join('\n'),
  },
  {
    id: 'risk',
    label: '风控',
    description: '仓位、集中度、回撤与止损',
    data: ['quotes', 'indices'],
    system:
      '你是一名组合风控官，优先考虑回撤与可执行性。只依据给定数据，明确给出仓位上限与止损/失效条件。',
    prompt: [
      '请做风控审查：{{date}} {{time}}',
      '持仓与组合：{{portfolio}}',
      '市场风险：{{market}}',
      '自选：{{stocks}}',
      '要求：指出最需要减仓或回避的标的、单票仓位上限、失效价；对想加仓的标的说明最坏情形；300 字内，不要输出 JSON。',
    ].join('\n'),
  },
]

export const DEFAULT_ROLES = ['technical', 'fundamental', 'sentiment', 'risk']
export const DEFAULT_BUDGET_TOKENS = 16000
export const DEFAULT_TIMEOUT_MS = 150_000
export const ACTION_SET = ['add', 'hold', 'watch', 'flat', 'trim', 'avoid']

export function roleDef(id) {
  return ROLE_CATALOG.find((role) => role.id === id) || null
}

export function normalizeRoles(raw) {
  const list = Array.isArray(raw) ? raw : DEFAULT_ROLES
  const seen = new Set()
  const roles = []
  for (const item of list) {
    const id = String(item || '')
    if (!roleDef(id) || seen.has(id)) continue
    seen.add(id)
    roles.push(id)
  }
  return roles.length ? roles.slice(0, ROLE_CATALOG.length) : [...DEFAULT_ROLES]
}

export function normalizeMulti(raw) {
  const budget = Number(raw?.budgetTokens)
  const timeout = Number(raw?.timeoutMs)
  return {
    roles: normalizeRoles(raw?.roles),
    budgetTokens: Number.isFinite(budget) ? Math.min(60_000, Math.max(800, Math.round(budget))) : DEFAULT_BUDGET_TOKENS,
    timeoutMs: Number.isFinite(timeout) ? Math.min(300_000, Math.max(8_000, Math.round(timeout))) : DEFAULT_TIMEOUT_MS,
  }
}

function approxTokens(text) {
  return Math.max(1, Math.round(String(text || '').length / 3))
}

/**
 * Run every role in parallel. A failed role is reported inline instead of
 * failing the whole analysis, because one missing perspective is still usable.
 */
export async function runRoles({ llm, provider, model, roles, budgetTokens, timeoutMs, purpose = 'multi-role' }) {
  const items = roles.map((item) => (typeof item === 'string' ? roleDef(item) : item)).filter(Boolean)
  const perRole = Math.max(600, Math.min(3000, Math.floor((budgetTokens || DEFAULT_BUDGET_TOKENS) / Math.max(1, items.length))))
  const started = Date.now()
  const results = await Promise.all(
    items.map(async (role) => {
      const begin = Date.now()
      const call = (cap, budget) =>
        llm.complete({
          provider,
          model,
          system: role.system,
          prompt: role.prompt,
          maxTokens: cap,
          temperature: 0.4,
          timeoutMs: budget,
          purpose: `${purpose}:${role.id}`,
        })
      try {
        let text
        try {
          text = await call(perRole, timeoutMs)
        } catch (error) {
          const retryable = error?.code === 'truncated' || /超时|aborted|截断/i.test(String(error?.message || ''))
          if (!retryable) throw error
          text = await call(Math.min(4000, Math.round(perRole * 1.5)), Math.round(timeoutMs * 1.5))
        }
        return { id: role.id, label: role.label, ok: true, text, ms: Date.now() - begin, tokens: approxTokens(text) }
      } catch (error) {
        return {
          id: role.id,
          label: role.label,
          ok: false,
          text: '',
          error: error instanceof Error ? error.message : String(error),
          ms: Date.now() - begin,
          tokens: 0,
        }
      }
    }),
  )
  return { roles: results, ms: Date.now() - started, budgetTokens: perRole * items.length, perRole }
}

export function synthesisPrompt({ roleResults, stocks, indices, market }) {
  const views = roleResults
    .map((item) => `【${item.label}】${item.ok ? item.text : `（不可用：${item.error}）`}`)
    .join('\n\n')
  const lines = [
    '你是首席交易员。下面是多位分析师的独立观点与行情数据，请合并成一个可执行的结论。',
    `时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    `指数：${indices || '无'}`,
    `市场：${market || '无'}`,
    stocks || '自选：无',
    '',
    views,
    '',
    '只输出一个 JSON 对象，不要 markdown 代码块、不要解释。字段：',
    '{"action":"add|hold|watch|trim|avoid","price":数字或null,"invalidation":"失效条件","reason":"一句话理由","stocks":[{"code":"600519","name":"贵州茅台","action":"hold","price":数字或null,"invalidation":"跌破 1400 减仓","reason":"理由"}]}',
    '规则：stocks 覆盖上面出现的全部个股；action 只能取给定五个值；无法判断时用 watch；price 用当前价或关键触发价。',
  ]
  return lines.join('\n')
}

/** Tolerant JSON extraction: models sometimes wrap the object in prose. */
export function parseSynthesis(text) {
  const raw = String(text || '').trim()
  if (!raw) throw new Error('模型没有返回结构化结论')
  const stripped = raw.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()
  const start = stripped.indexOf('{')
  if (start < 0) throw new Error('模型没有返回结构化结论')
  const body = stripped.slice(start)
  const end = balancedEnd(body)
  if (end > 0) {
    try {
      return normalizeSynthesis(JSON.parse(body.slice(0, end)))
    } catch {
      // Fall through to the lenient field parser.
    }
  }
  // Truncated or malformed JSON: recover the scalar fields and whatever stock
  // entries are complete enough to be actionable.
  const repaired = repairSynthesis(body)
  if (!repaired) throw new Error('模型返回的结论不是合法 JSON')
  return repaired
}

function balancedEnd(text) {
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return i + 1
    }
  }
  return -1
}

function unescape(text) {
  return String(text || '').replace(/\\"/g, '"').replace(/\\n/g, ' ').replace(/\\\\/g, '\\')
}

function repairSynthesis(text) {
  const action = /"action"\s*:\s*"([a-z]+)"/i.exec(text)
  if (!action) return null
  const pick = (field) => {
    const match = new RegExp(`"${field}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(text)
    return match ? unescape(match[1]) : ''
  }
  const priceMatch = /"price"\s*:\s*(-?\d+(?:\.\d+)?)/.exec(text)
  const stocks = []
  const stockRe = /"code"\s*:\s*"(\d{5,6})"[\s\S]{0,400}?"action"\s*:\s*"([a-z]+)"/gi
  let hit
  while ((hit = stockRe.exec(text)) && stocks.length < 60) {
    stocks.push({
      code: hit[1],
      name: '',
      action: ACTION_SET.includes(hit[2]) ? hit[2] : 'watch',
      price: null,
      invalidation: '',
      reason: '',
    })
  }
  return {
    action: ACTION_SET.includes(action[1]) ? action[1] : 'watch',
    price: priceMatch ? Number(priceMatch[1]) : null,
    invalidation: pick('invalidation').slice(0, 160),
    reason: pick('reason').slice(0, 200),
    stocks,
    repaired: true,
  }
}

function normalizeSynthesis(data) {
  const action = ACTION_SET.includes(data?.action) ? data.action : 'watch'
  const price = Number.isFinite(Number(data?.price)) ? Number(data.price) : null
  const stocks = (Array.isArray(data?.stocks) ? data.stocks : [])
    .map((row) => ({
      code: String(row?.code || '').replace(/\D/g, '').slice(0, 6),
      name: String(row?.name || ''),
      action: ACTION_SET.includes(row?.action) ? row.action : 'watch',
      price: Number.isFinite(Number(row?.price)) ? Number(row.price) : null,
      invalidation: String(row?.invalidation || '').slice(0, 120),
      reason: String(row?.reason || '').slice(0, 160),
    }))
    .filter((row) => row.code)
  return {
    action,
    price,
    invalidation: String(data?.invalidation || '').slice(0, 160),
    reason: String(data?.reason || '').slice(0, 200),
    stocks,
    repaired: false,
  }
}
