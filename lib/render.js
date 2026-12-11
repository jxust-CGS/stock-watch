/**
 * Output templates: format + section layout for the pipeline's final stage.
 *
 * Templates only decide *how* the report looks; delivery channels stay on the
 * task (panel/push/file/webhook + channel).
 */
const ACTION_LABEL = { add: '加仓', hold: '持有', watch: '观望', flat: '平盘', trim: '减仓', avoid: '回避' }
const ACTION_EMOJI = { add: '🟢', hold: '⚪', watch: '🟡', trim: '🔴', avoid: '⛔' }
const REGIME_LABEL = {
  bull: '偏强',
  strong: '强势',
  up: '偏强',
  neutral: '震荡',
  flat: '震荡',
  down: '偏弱',
  weak: '弱势',
  bear: '偏弱',
}

export const SECTION_CATALOG = [
  { id: 'summary', name: '结论摘要' },
  { id: 'market', name: '大盘环境' },
  { id: 'sector', name: '板块共振' },
  { id: 'sentiment', name: '情绪温度' },
  { id: 'events', name: '资金与事件' },
  { id: 'stocks', name: '自选播报' },
  { id: 'roles', name: '多角色观点' },
  { id: 'signals', name: '规则信号' },
  { id: 'triggers', name: '异动触发' },
  { id: 'funnel', name: '筛选漏斗' },
  { id: 'picks', name: '选股结果' },
  { id: 'notes', name: '补充提示' },
  { id: 'discipline', name: '交易纪律' },
  { id: 'meta', name: '数据说明' },
]

const DEFAULT_SECTIONS = ['summary', 'market', 'sector', 'sentiment', 'events', 'stocks', 'roles', 'signals', 'triggers', 'discipline', 'meta']

export const BUILTIN_OUTPUT_TEMPLATES = [
  {
    id: 'ot-markdown',
    name: '标准 Markdown',
    description: '适合面板与文件归档，信息密度高',
    format: 'markdown',
    sections: DEFAULT_SECTIONS,
    taskTypes: [],
    builtin: true,
  },
  {
    id: 'ot-html',
    name: '深色 HTML',
    description: '适合浏览器查看与群内卡片，带颜色区分动作',
    format: 'html',
    sections: DEFAULT_SECTIONS,
    taskTypes: [],
    builtin: true,
  },
  {
    id: 'ot-push',
    name: '手机推送短文',
    description: '压缩到几百字，只保留结论、情绪、关键标的与触发',
    format: 'text',
    sections: ['summary', 'sentiment', 'stocks', 'triggers', 'discipline'],
    taskTypes: [],
    builtin: true,
  },
  {
    id: 'ot-review',
    name: '盘后复盘',
    description: '面向收盘总结，弱化实时异动，突出环境与纪律',
    format: 'markdown',
    sections: ['summary', 'market', 'sector', 'sentiment', 'events', 'stocks', 'roles', 'signals', 'notes', 'discipline', 'meta'],
    taskTypes: ['flow', 'llm-watch'],
    builtin: true,
  },
  {
    id: 'ot-pick',
    name: '选股报告',
    description: '盘后选股专用：筛选漏斗、入选名单（规则依据 + 大模型点评）、提示与说明',
    format: 'markdown',
    scope: 'pick',
    sections: ['summary', 'funnel', 'picks', 'notes', 'meta'],
    taskTypes: ['pick-screen'],
    builtin: true,
  },
]

/** 输出模板的「适用任务」：空数组表示适用于全部任务类型。 */
export function normalizeTaskTypes(raw) {
  const list = Array.isArray(raw) ? raw : []
  return [...new Set(list.map((item) => String(item || '').trim()).filter(Boolean))].slice(0, 20)
}

/** 模板是否适用于某个任务类型；未声明适用范围即视为通用。 */
export function templateFitsTask(template, taskType) {
  const list = Array.isArray(template?.taskTypes) ? template.taskTypes : []
  if (!list.length) return true
  return list.includes(String(taskType || ''))
}

const BUILTIN_TASK_TYPE_FALLBACK = { 'ot-review': ['flow', 'llm-watch'], 'ot-pick': ['pick-screen'] }

// 内置模板的「分类 / 适用任务」以代码里的定义为准：state.json 里可能残留着这两个
// 字段出现之前的旧副本（把 taskTypes 存成 []），不能让旧副本把它们降级成通用模板。
const BUILTIN_SCOPE_TASK_TYPES = new Map(
  BUILTIN_OUTPUT_TEMPLATES.map((item) => [
    item.id,
    { scope: item.scope === 'pick' ? 'pick' : 'all', taskTypes: normalizeTaskTypes(item.taskTypes) },
  ]),
)

export function normalizeOutputTemplate(raw) {
  const known = new Set(SECTION_CATALOG.map((item) => item.id))
  const sections = Array.isArray(raw?.sections) ? raw.sections.filter((id) => known.has(id)) : []
  const id = String(raw?.id || `ot-${Math.random().toString(36).slice(2, 9)}`)
  const builtin = BUILTIN_SCOPE_TASK_TYPES.get(id)
  return {
    id,
    name: String(raw?.name || '未命名输出模板').slice(0, 40),
    description: String(raw?.description || '').slice(0, 160),
    format: ['markdown', 'html', 'text'].includes(raw?.format) ? raw.format : 'markdown',
    sections: sections.length ? [...new Set(sections)] : [...DEFAULT_SECTIONS],
    scope: builtin ? builtin.scope : raw?.scope === 'pick' ? 'pick' : 'all',
    taskTypes: builtin
      ? [...builtin.taskTypes]
      : normalizeTaskTypes(raw?.taskTypes ?? BUILTIN_TASK_TYPE_FALLBACK[id]),
    builtin: raw?.builtin === true,
    enabled: raw?.enabled !== false,
    updatedAt: Number(raw?.updatedAt) || Date.now(),
  }
}

export function builtinOutputTemplates() {
  return BUILTIN_OUTPUT_TEMPLATES.map((item) => normalizeOutputTemplate({ ...item, updatedAt: 0 }))
}

const fmtPct = (value) => (value === null || value === undefined ? '—' : `${value > 0 ? '+' : ''}${Number(value).toFixed(2)}%`)
const signed = (value) => (value === null || value === undefined ? '—' : `${value > 0 ? '+' : ''}${Number(value).toFixed(2)}`)

function marketLine(market) {
  if (!market) return '大盘数据暂不可用'
  const pieces = []
  if (market.regime) pieces.push(`情绪 ${REGIME_LABEL[market.regime] || market.regime}`)
  if (market.score !== undefined && market.score !== null) pieces.push(`评分 ${market.score}`)
  if (market.aboveMa20 !== undefined) pieces.push(`${market.aboveMa20 ? '站上' : '跌破'} MA20`)
  if (market.fiveDayPct !== undefined && market.fiveDayPct !== null) pieces.push(`五日 ${fmtPct(market.fiveDayPct)}`)
  return pieces.join(' · ') || '大盘数据暂不可用'
}

function buildSections(template, data) {
  const blocks = []
  const enabled = new Set((template && template.sections) || DEFAULT_SECTIONS)
  const time = data.time || ''
  const call = data.call || data.summary || ''

  if (enabled.has('summary')) {
    blocks.push({
      id: 'summary',
      heading: '结论',
      lines: [call || '本轮无明确结论'],
    })
  }
  if (enabled.has('market')) {
    const lines = [
      `${data.aOpen === false && data.hkOpen === false && data.usOpen === false ? '已收盘' : '交易中'} · ${marketLine(data.market)}`,
    ]
    if (data.breadth) lines.push(`涨跌家数：涨 ${data.breadth.up} / 跌 ${data.breadth.down}`)
    for (const index of data.indexes || []) lines.push(`${index.name} ${index.price ?? '—'} ${fmtPct(index.pct)}`)
    blocks.push({ id: 'market', heading: '大盘环境', lines })
  }
  if (enabled.has('sector')) {
    blocks.push({
      id: 'sector',
      heading: '板块共振',
      lines: (data.sectorLines || []).length ? data.sectorLines : ['暂无 9 成以上个股上涨的高热度板块'],
    })
  }
  if (enabled.has('events')) {
    blocks.push({
      id: 'events',
      heading: '资金与事件',
      lines: (data.eventLines || []).length ? data.eventLines : ['北向资金、龙虎榜与宏观数据暂不可用'],
    })
  }
  if (enabled.has('sentiment')) {
    blocks.push({
      id: 'sentiment',
      heading: '情绪温度',
      lines: (data.sentimentLines || []).length ? data.sentimentLines : ['涨跌家数与涨停数据暂不可用'],
    })
  }
  if (enabled.has('stocks')) {
    const lines = (data.rows || []).map(
      (row) =>
        `${ACTION_EMOJI[row.action] || '⚪'} ${row.name} ${row.code} ${row.price ?? '—'} ${fmtPct(row.pct)} · ${ACTION_LABEL[row.action] || '观望'}${row.delta !== null && row.delta !== undefined ? ` · 较上轮 ${signed(row.delta)}pp` : ''}${
          row.plan?.invalidation ? ` · 失效：${row.plan.invalidation}` : ''
        }`,
    )
    blocks.push({ id: 'stocks', heading: '自选播报', lines })
  }
  if (enabled.has('roles')) {
    const lines = []
    for (const line of data.roleLines || []) {
      lines.push(line)
      if (lines.length >= 8) break
    }
    if (data.synthesis) {
      const synth = data.synthesis
      lines.push(`综合：${ACTION_LABEL[synth.action] || '观望'}${synth.price ? ` @${synth.price}` : ''}${synth.invalidation ? `，失效 ${synth.invalidation}` : ''}`)
    }
    blocks.push({
      id: 'roles',
      heading: '多角色观点',
      lines: lines.length ? lines : ['本次运行没有启用多角色分析'],
    })
  }
  if (enabled.has('funnel')) {
    const lines = (data.funnelLines || []).length ? data.funnelLines : ['本轮没有漏斗数据']
    blocks.push({ id: 'funnel', heading: '筛选漏斗', lines })
  }
  if (enabled.has('picks')) {
    const rows = data.pickRows || []
    const lines = []
    for (const row of rows) {
      lines.push(
        `${row.rank}. ${row.name}(${row.code}) ${row.entryPrice ?? '—'} ${fmtPct(row.entryChangePct)} · ${row.presetName} · 分 ${row.score}`,
      )
      if ((row.reasons || []).length) lines.push(`    依据：${row.reasons.join('，')}`)
      if (row.pitch) lines.push(`    点评：${row.pitch}`)
    }
    blocks.push({ id: 'picks', heading: `入选标的（${rows.length}）`, lines: lines.length ? lines : ['本轮没有入选标的'] })
  }
  if (enabled.has('signals') && (data.signals || []).length) {
    blocks.push({
      id: 'signals',
      heading: '规则信号',
      lines: data.signals.map((signal) => `${signal.title}${signal.detail ? `：${signal.detail}` : ''}`),
    })
  }
  if (enabled.has('triggers') && (data.triggers || []).length) {
    blocks.push({ id: 'triggers', heading: `异动触发（${data.triggers.length}）`, lines: data.triggers })
  }
  if (enabled.has('notes') && (data.notes || []).length) {
    blocks.push({ id: 'notes', heading: '补充提示', lines: data.notes })
  }
  if (enabled.has('discipline')) {
    blocks.push({
      id: 'discipline',
      heading: '纪律',
      lines: [data.discipline || 'A股 T+1，港股与跨境 ETF 可 T+0；关键位放量失守先减仓，尾盘不追高。'],
    })
  }
  if (enabled.has('meta')) {
    blocks.push({
      id: 'meta',
      heading: '数据说明',
      lines: [data.meta || `时间 ${time} · 数据源 ${data.source || '东财/腾讯'} · 仅供参考，不构成投资建议`],
    })
  }
  return blocks
}

function renderText(blocks) {
  const lines = []
  for (const block of blocks) {
    lines.push(block.heading)
    for (const line of block.lines) {
      // 有序条目「1. …」不再加圆点；续行（以空格开头）保留缩进
      if (/^\s/.test(line)) lines.push(`    ${line.trim()}`)
      else if (/^\d+[.、]/.test(line)) lines.push(line)
      else lines.push(`· ${line}`)
    }
    lines.push('')
  }
  return lines.join('\n').trim()
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function renderHtml({ title, summary, blocks, at }) {
  const sections = blocks
    .map(
      (block) => `<section class="card"><h3>${escapeHtml(block.heading)}</h3>${block.lines
        .map((line) => `<div class="li">${escapeHtml(line)}</div>`)
        .join('')}</section>`,
    )
    .join('')
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>
body{margin:0;padding:20px;background:#11111f;color:#e8e8f0;font:14px/1.7 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
.wrap{max-width:880px;margin:0 auto}
h1{font-size:20px;margin:0 0 6px}
.banner{color:#9aa0b5;font-size:12px;margin-bottom:14px}
.card{background:#1a1a2e;border:1px solid #2a2a44;border-radius:12px;padding:12px 14px;margin:10px 0}
.card h3{margin:0 0 8px;font-size:13px;color:#9aa0b5;font-weight:600;letter-spacing:.08em}
.li{padding:3px 0;border-bottom:1px dashed #24243a}
.li:last-child{border-bottom:none}
footer{margin-top:16px;color:#6c7288;font-size:12px}
</style></head><body><div class="wrap"><h1>${escapeHtml(title)}</h1><div class="banner">${escapeHtml(summary)} · ${escapeHtml(at)}</div>${sections}<footer>数据来自公开行情接口，仅供研究参考，不构成投资建议。</footer></div></body></html>`
}

/**
 * Render a report with the given output template.
 * @returns {{title,summary,sections,output,pushText,html}}
 */
export function renderOutput(template, data) {
  const blocks = buildSections(template || { sections: DEFAULT_SECTIONS }, data)
  const title = data.title || '盘中播报'
  const summary = data.summary || data.call || ''
  const body = renderText(blocks)
  const pushBlocks = blocks.filter((block) => ['summary', 'sentiment', 'stocks', 'triggers', 'picks', 'discipline'].includes(block.id))
  // 续行（以空格开头，例如「依据：…」）不重复加列表符号，保持缩进即可
  const pushLine = (line) => (/^\s/.test(line) ? `  ${line.trim()}` : `- ${line}`)
  const pushText = `### ${title}\n${pushBlocks.map((block) => `${block.lines.map(pushLine).join('\n')}`).join('\n\n')}`
  return {
    title,
    summary,
    sections: blocks,
    output: body,
    pushText,
    html: renderHtml({ title, summary, blocks, at: data.time || '' }),
  }
}

export function previewTemplate(template) {
  return renderOutput(template, sampleData())
}

export function sampleData() {
  return {
    title: '示例播报 · 冷静分析 10:30',
    summary: '偏强 · 上证 +0.42% · 恒科 -0.85%',
    call: '大盘偏强，自选分化；持有为主，回踩关键位再考虑加仓。',
    time: '10:30',
    aOpen: true,
    hkOpen: true,
    market: { regime: '偏强', score: 62, aboveMa20: true, fiveDayPct: 1.2 },
    breadth: { up: 2810, down: 1930, total: 4740 },
    sectorLines: ['板块共振：高带宽内存 +9.44%（28 涨 0 跌）'],
    sentimentLines: ['情绪温度：偏暖 · 59% 上涨 · 涨停 86 家 · 20cm 12'],
  eventLines: ['北向资金：净买 12.3 亿（2026-12-08）', '龙虎榜：新疆火炬 净买 3932 万（+9.99%）'],
    indexes: [
      { name: '上证指数', price: 3421.5, pct: 0.42 },
      { name: '恒生科技', price: 5210.8, pct: -0.85 },
    ],
    rows: [
      { name: '贵州茅台', code: '600519', price: 1410.27, pct: 0.57, action: 'hold', delta: -0.2 },
      { name: '科创芯片ETF', code: '588200', price: 0.894, pct: 0.68, action: 'add', delta: 0.4 },
      { name: '阿里巴巴-W', code: '09988', price: 93.8, pct: -2.2, action: 'trim', delta: -1.1 },
    ],
    signals: [
      { title: '科创芯片ETF 放量 3.2×', detail: '当日 +0.68%' },
      { title: '阿里巴巴-W 跌破 MA20', detail: '现价 93.8 / 均线 96.1' },
    ],
    triggers: ['贵州茅台 较上轮 +1.63pp', '涨跌家数骤变（涨 2810 / 跌 1930）'],
    notes: ['领涨：科创芯片ETF +0.68%、贵州茅台 +0.57%'],
    discipline: 'A股 T+1，港股与跨境 ETF 可 T+0；关键位放量失守先减仓，尾盘不追高。',
    meta: '示例数据 · 时间 10:30 · 数据源 东财/腾讯',
  }
}
