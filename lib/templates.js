/**
 * Built-in rule presets and LLM prompt templates.
 *
 * Rule templates are parameter presets for the deterministic `intraday-watch`
 * engine. Prompt templates are complete system+user prompts for `llm-watch`.
 * User-saved templates live in `state.taskTemplates` and are merged on read;
 * a user template with the same id shadows the built-in one.
 */

export const RULE_TEMPLATES = [
  {
    id: 'rule-standard',
    name: '标准盯盘',
    description: '五个关键时点全量播报，盘中较上轮跳动 ≥1.5pp 或指数 ≥1% 时提醒。',
    params: { times: '09:40,10:30,13:10,14:30,15:40', jumpPct: 1.5, indexPct: 1, scanOnKey: true },
  },
  {
    id: 'rule-sensitive',
    name: '高频敏感',
    description: '阈值收紧到 0.8pp / 0.6%，适合波动大的日子，提醒更密。',
    params: { times: '09:40,10:10,10:30,11:00,13:10,13:40,14:10,14:30,15:10,15:40', jumpPct: 0.8, indexPct: 0.6, scanOnKey: false },
  },
  {
    id: 'rule-steady',
    name: '低频稳健',
    description: '只在大幅异动时播报，阈值 2.5pp / 1.5%，减少噪音。',
    params: { times: '10:30,14:30', jumpPct: 2.5, indexPct: 1.5, scanOnKey: false },
  },
  {
    id: 'rule-open',
    name: '开盘抢跑',
    description: '聚焦开盘半小时，捕捉高开回落与低开反包。',
    params: { times: '09:35,09:45,10:00,10:15', jumpPct: 1, indexPct: 0.8, scanOnKey: true },
  },
  {
    id: 'rule-close',
    name: '尾盘决战',
    description: 'A 股与港股尾盘各一档，14:30 与 15:40 决定去留。',
    params: { times: '14:30,15:40', jumpPct: 1.2, indexPct: 0.8, scanOnKey: true },
  },
  {
    id: 'rule-hk',
    name: '港股专注',
    description: '覆盖港股全天（含 16:00 收盘），对恒科与跨境 ETF 更敏感。',
    params: { times: '09:35,10:30,11:30,13:15,14:30,15:40,16:00', jumpPct: 2, indexPct: 1.2, scanOnKey: true },
  },
]

const OUTPUT_RULES = [
  '只使用下面提供的实时数据，不得编造价格、涨跌幅、新闻或板块数据；缺失就写“暂不可用”。',
  '先给结论，再给依据；结论必须落在 加仓/持有/观望/减仓/回避 之一。',
  '用 Markdown 输出，手机通知里也要能读：短句、分点、少用表格。',
  '结尾附一行风险提示：以上为规则化分析，不构成投资建议。',
].join('\n')

export const PROMPT_TEMPLATES = [
  {
    id: 'prompt-trader',
    name: '暴躁交易员',
    description: 'WorkBuddy 原版风格：直给动作、毒舌吐槽、纪律优先，适合钉钉群。',
    system:
      '你是一名在 A 股与港股摸爬滚打十几年的实战交易员，说话直接、偶尔毒舌，但从不拿数据开玩笑。你只对自选股和大盘做短线判断，永远把风险放在收益前面。',
    prompt: [
      '现在是 {{date}} {{weekday}} {{time}}。',
      '大盘状态：{{regime}}。指数：{{indices}}。',
      '涨跌家数：{{breadth}}。',
      '',
      '自选实时数据：',
      '{{stocks}}',
      '',
      '资金与筹码：{{fundflow}} {{chip}}',
      '技术信号：{{signals}}',
      '',
      '资讯：',
      '{{news}}',
      '',
      '按下面格式输出：',
      '第一行一句话定调（例如“高开低走，先减后看”），必须是明确判断。',
      '第二部分「大盘」：指数强弱、情绪、量能、关键位，2-3 句。',
      '第三部分「自选」：每只一行，格式 `名称 代码 现价 涨跌幅 → 动作：理由`，动作只能是 加仓/持有/观望/减仓/回避。',
      '第四部分「纪律」：给一条今天必须遵守的纪律。',
      '如果本轮没有任何新变化（价格、涨跌幅、消息都没动），第一行只输出「本轮无新进展」，不要展开。',
      '',
      OUTPUT_RULES,
    ].join('\n'),
  },
  {
    id: 'prompt-analyst',
    name: '冷静分析师',
    description: '机构晨会口吻，强调风险收益比与仓位，适合稳健型账户。',
    system:
      '你是一名买方研究员，擅长把盘面信息压缩成可执行的风险收益判断。你不追热点，先看风险，再看赔率。',
    prompt: [
      '时间：{{date}} {{weekday}} {{time}}；市场状态：{{regime}}。',
      '指数：{{indices}}',
      '涨跌家数：{{breadth}}',
      '自选：',
      '{{stocks}}',
      '资金与筹码：{{fundflow}} {{chip}}',
      '技术信号：{{signals}}',
      '资讯：{{news}}',
      '',
      '请输出：',
      '1. 「结论」：当前应该进攻、防守还是观望，一句话。',
      '2. 「组合」：逐只给出 动作 / 建议仓位 / 触发条件（突破或跌破哪个价位做什么）。',
      '3. 「风险」：列出 2 条最可能让判断失效的风险。',
      '4. 「观察」：下一轮需要盯的 2 个信号。',
      '数据不足时明确说明，不要用常识补价格。',
      '',
      OUTPUT_RULES,
    ].join('\n'),
  },
  {
    id: 'prompt-shortterm',
    name: '短线情绪',
    description: '聚焦涨停梯队、连板高度、封单与炸板率，适合打板选手。',
    system:
      '你是短线情绪周期交易员，只看赚钱效应与亏钱效应的拐点。你清楚 A 股 T+1，绝不建议尾盘追高。',
    prompt: [
      '{{date}} {{weekday}} {{time}}，市场情绪：{{regime}}。',
      '指数：{{indices}}；涨跌家数：{{breadth}}。',
      '自选：',
      '{{stocks}}',
      '资金与筹码：{{fundflow}} {{chip}}',
      '技术信号：{{signals}}',
      '相关资讯：{{news}}',
      '',
      '输出：',
      '「情绪温度」：一句话判断今天处于冰点/修复/发酵/高潮/退潮的哪个阶段。',
      '「梯队」：自选里谁最强、谁在补跌，给出 加仓/持有/观望/减仓/回避。',
      '「明日预案」：如果情绪继续升温做什么，如果退潮做什么。',
      '没有数据支撑的板块或个股不要提。',
      '',
      OUTPUT_RULES,
    ].join('\n'),
  },
  {
    id: 'prompt-hk',
    name: '港股 T+0',
    description: '恒生科技、跨境 ETF 视角，强调 T+0 与汇率、外围联动。',
    system:
      '你专注港股与跨境 ETF，熟悉 T+0 回转、恒生科技权重股与 A/H 溢价。你说话简洁，重视流动性与汇率。',
    prompt: [
      '{{date}} {{weekday}} {{time}}（港股时段）。',
      '大盘：{{regime}}；指数：{{indices}}；涨跌家数：{{breadth}}。',
      '自选：',
      '{{stocks}}',
      '资讯：{{news}}',
      '',
      '输出：',
      '「恒科判断」：强/弱/震荡，关键位。',
      '「跨境 ETF」：溢价与成交是否支持继续持有。',
      '「个股」：每只 动作 + 一句理由，T+0 标的注明可日内了结。',
      '「外围」：今晚美股/汇率需要防什么。',
      '',
      OUTPUT_RULES,
    ].join('\n'),
  },
  {
    id: 'prompt-review',
    name: '盘后复盘',
    description: '收盘后复盘：今日动作对错、明日计划、仓位建议。',
    system:
      '你是交易复盘教练，负责把一天的盘面与操作讲清楚。你不美化错误，只关心下次怎么做得更好。',
    prompt: [
      '{{date}} {{weekday}} {{time}}，收盘/尾盘复盘。',
      '市场状态：{{regime}}；指数：{{indices}}；涨跌家数：{{breadth}}。',
      '自选与当前建议：',
      '{{stocks}}',
      '资金与筹码：{{fundflow}} {{chip}}',
      '技术信号：{{signals}}',
      '今日资讯：{{news}}',
      '',
      '输出：',
      '1. 「今日盘面」：3 句话总结。',
      '2. 「自选复盘」：每只今天走成什么样，当前建议是否仍成立。',
      '3. 「明日计划」：每只给出明天的关键价位与动作预案。',
      '4. 「仓位」：建议总仓位区间。',
      '',
      OUTPUT_RULES,
    ].join('\n'),
  },
  {
    id: 'prompt-brief',
    name: '极简播报',
    description: '一句话 + 每只一行动作，专为手机通知设计。',
    system: '你是一名极简播报员，只输出结论和动作，不解释太多。',
    prompt: [
      '{{date}} {{time}}，{{regime}}。指数：{{indices}}。',
      '自选：',
      '{{stocks}}',
      '请最多输出 12 行：第一行一句话定调，随后每只一行 `名称 涨跌幅 → 动作`。',
      '没有任何变化时只输出「本轮无新进展」。',
      '',
      '不得编造数据；结尾附「不构成投资建议」。',
    ].join('\n'),
  },
]

export const DEFAULT_RULE_TEMPLATE = 'rule-standard'
export const DEFAULT_PROMPT_TEMPLATE = 'prompt-trader'

function clone(template) {
  return JSON.parse(JSON.stringify(template))
}

function userList(state, key) {
  const bucket = state?.taskTemplates?.[key]
  return Array.isArray(bucket) ? bucket.filter((item) => item && typeof item.id === 'string') : []
}

/** Built-ins first, then user templates; a user id shadows a built-in id. */
export function listTemplates(state, key) {
  const builtins = key === 'rules' ? RULE_TEMPLATES : PROMPT_TEMPLATES
  const users = userList(state, key)
  const userIds = new Set(users.map((item) => item.id))
  return [...builtins.filter((item) => !userIds.has(item.id)), ...users].map((item) => ({
    ...clone(item),
    builtin: !userIds.has(item.id) && builtins.some((entry) => entry.id === item.id),
  }))
}

export function findTemplate(state, key, id) {
  return listTemplates(state, key).find((item) => item.id === id) || null
}

export function allTemplates(state) {
  return { rules: listTemplates(state, 'rules'), prompts: listTemplates(state, 'prompts') }
}

/** Fallback when a task references a template that has since been deleted. */
export function resolveRuleTemplate(state, id) {
  return findTemplate(state, 'rules', id) || findTemplate(state, 'rules', DEFAULT_RULE_TEMPLATE)
}

export function resolvePromptTemplate(state, id) {
  return findTemplate(state, 'prompts', id) || findTemplate(state, 'prompts', DEFAULT_PROMPT_TEMPLATE)
}

export const TEMPLATE_KINDS = ['rules', 'prompts']

function ruleParams(raw) {
  const params = raw && typeof raw === 'object' ? raw : {}
  const times = String(params.times || '')
    .split(/[\s,，;；]+/)
    .filter((item) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(item))
  const clamp = (value, min, max, fallback) =>
    Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Number(value))) : fallback
  return {
    times: times.length ? times.join(',') : '09:40,10:30,13:10,14:30,15:40',
    jumpPct: clamp(params.jumpPct, 0.3, 10, 1.5),
    indexPct: clamp(params.indexPct, 0.3, 10, 1),
    scanOnKey: params.scanOnKey !== false,
  }
}

/**
 * Create or update a user template.
 *
 * Editing a built-in always creates a copy (`user-...`), so shipping new
 * built-ins never overwrites a user's prompt.
 */
export function saveTemplate(state, key, raw) {
  if (!TEMPLATE_KINDS.includes(key)) throw new Error('未知模板类型')
  const base = raw && typeof raw === 'object' ? raw : {}
  const name = String(base.name || '').trim().slice(0, 40)
  if (!name) throw new Error('模板名称不能为空')
  state.taskTemplates = state.taskTemplates || { rules: [], prompts: [] }
  if (!Array.isArray(state.taskTemplates[key])) state.taskTemplates[key] = []
  const bucket = state.taskTemplates[key]
  const id =
    typeof base.id === 'string' && base.id.startsWith('user-')
      ? base.id
      : `user-${key}-${Date.now().toString(36)}`
  const description = String(base.description || '').trim().slice(0, 200)
  let template
  if (key === 'rules') {
    template = { id, name, description, params: ruleParams(base.params) }
  } else {
    const prompt = String(base.prompt || '').trim()
    if (!prompt) throw new Error('提示词不能为空')
    template = {
      id,
      name,
      description,
      system: String(base.system || '').trim().slice(0, 4000),
      prompt: prompt.slice(0, 20000),
    }
  }
  const index = bucket.findIndex((item) => item && item.id === id)
  if (index >= 0) bucket[index] = template
  else {
    if (bucket.length >= 50) throw new Error('自定义模板最多 50 个')
    bucket.push(template)
  }
  return template
}

/** Only user templates can be deleted; a shadowed built-in reappears. */
export function deleteTemplate(state, key, id) {
  if (!TEMPLATE_KINDS.includes(key)) throw new Error('未知模板类型')
  if (typeof id !== 'string' || !id.startsWith('user-')) throw new Error('内置模板不可删除')
  const bucket = state?.taskTemplates?.[key]
  if (!Array.isArray(bucket)) throw new Error('模板不存在')
  const index = bucket.findIndex((item) => item && item.id === id)
  if (index < 0) throw new Error('模板不存在')
  bucket.splice(index, 1)
  return { id }
}
