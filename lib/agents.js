/**
 * Agents: model + system/user prompts for the analysis stage.
 *
 * Agents only reason over the context the collect stage provides; they never
 * fetch data themselves (keeps cost predictable and replays reviewable).
 */
export const PROMPT_VARIABLES = ['{{date}}', '{{time}}', '{{stocks}}', '{{indices}}', '{{breadth}}', '{{sector}}', '{{sentiment}}', '{{market}}', '{{news}}', '{{fundflow}}', '{{chip}}', '{{boards}}', '{{triggers}}', '{{signals}}', '{{memory}}']

const BASE_SYSTEM = [
  '你是一名严谨的 A 股/港股盯盘助手。',
  '只能使用用户消息里提供的数据，不得编造行情、新闻或财务数据。',
  '先给结论，再给依据；结论必须落到可执行动作：加仓 / 持有 / 观望 / 减仓 / 回避。',
  '语言简洁，避免绝对化预测，结尾用一句话提示风险。',
].join('\n')

export const BUILTIN_AGENTS = [
  {
    id: 'agent-trader',
    name: '暴躁交易员',
    description: '语气直接、先给动作，适合盘中快速决策',
    builtin: true,
    temperature: 0.6,
    maxTokens: 3200,
    system: `${BASE_SYSTEM}\n风格：直给、短句、带一点情绪，但不夸张。`,
    prompt: [
      '现在是 {{date}} {{time}}。请基于以下数据输出盘中播报：',
      '',
      '【指数】',
      '{{indices}}',
      '',
      '【涨跌家数】{{breadth}}',
      '',
      '【板块共振】{{sector}}',
      '',
      '【情绪温度】{{sentiment}}',
      '',
      '【自选】',
      '{{stocks}}',
      '',
      '【规则信号】',
      '{{signals}}',
      '',
      '【触发】',
      '{{triggers}}',
      '',
      '要求：1) 一句话大盘结论；2) 逐只给动作与一句理由；3) 指出最需要立刻处理的一只；4) 结尾一句纪律。',
    ].join('\n'),
  },
  {
    id: 'agent-analyst',
    name: '冷静分析师',
    description: '结构化拆解大盘、板块与个股，适合复盘与稳健决策',
    builtin: true,
    temperature: 0.3,
    maxTokens: 3200,
    system: `${BASE_SYSTEM}\n风格：克制、分层论证，先环境后个股。`,
    prompt: [
      '时间 {{date}} {{time}}。',
      '【大盘】{{market}}',
      '【指数】{{indices}}',
      '【涨跌家数】{{breadth}}',
      '【板块共振】{{sector}}',
      '【情绪温度】{{sentiment}}',
      '【自选】{{stocks}}',
      '【信号】{{signals}}',
      '请分三段输出：大盘环境判断、逐只动作建议（含触发价或关键位）、风险与观察点。',
    ].join('\n'),
  },
  {
    id: 'agent-hk',
    name: '港股 T+0',
    description: '聚焦港股与跨境 ETF，强调 T+0 节奏与汇率/外围',
    builtin: true,
    temperature: 0.45,
    maxTokens: 3200,
    system: `${BASE_SYSTEM}\n补充：港股与跨境 ETF 可 T+0，注意恒科与外围联动。`,
    prompt: [
      '{{date}} {{time}} 港股时段。',
      '【恒指/恒科】{{indices}}',
      '【自选】{{stocks}}',
      '【信号】{{signals}}',
      '请只针对港股与跨境 ETF 给出动作，A 股标的一句带过；说明 T+0 下的加减仓节奏。',
    ].join('\n'),
  },
  {
    id: 'agent-brief',
    name: '极简播报',
    description: '三百字以内，只保留结论、关键标的与触发',
    builtin: true,
    temperature: 0.4,
    maxTokens: 1200,
    system: `${BASE_SYSTEM}\n风格：极简，最多 5 行。`,
    prompt: ['{{time}} 数据：{{indices}}；{{breadth}}；{{stocks}}；触发：{{triggers}}。', '输出不超过 5 行：大盘一句、动作一句、风险一句。'].join('\n'),
  },
]

export function normalizeAgent(raw) {
  const history = Array.isArray(raw?.promptHistory)
    ? raw.promptHistory
        .filter((entry) => entry && (entry.before || entry.after))
        .slice(0, 8)
        .map((entry) => ({
          at: Number(entry.at) || Date.now(),
          note: String(entry.note || '').slice(0, 200),
          score: typeof entry.score === 'number' ? entry.score : null,
          before: String(entry.before ?? '').slice(0, 8000),
          after: String(entry.after ?? '').slice(0, 8000),
        }))
    : []
  return {
    id: String(raw?.id || `agent-${Math.random().toString(36).slice(2, 9)}`),
    name: String(raw?.name || '未命名智能体').slice(0, 40),
    description: String(raw?.description || '').slice(0, 160),
    builtin: raw?.builtin === true,
    enabled: raw?.enabled !== false,
    provider: String(raw?.provider || ''),
    model: String(raw?.model || ''),
    temperature: Math.min(1.5, Math.max(0, Number(raw?.temperature ?? 0.4))),
    maxTokens: Math.min(8000, Math.max(200, Number(raw?.maxTokens ?? 1600))),
    system: String(raw?.system || '').slice(0, 4000),
    prompt: String(raw?.prompt || '').slice(0, 8000),
    discipline: String(raw?.discipline || '').slice(0, 300),
    updatedAt: Number(raw?.updatedAt) || Date.now(),
    promptHistory: history,
  }
}

export function builtinAgents() {
  return BUILTIN_AGENTS.map((agent) => normalizeAgent({ ...agent, updatedAt: 0 }))
}
