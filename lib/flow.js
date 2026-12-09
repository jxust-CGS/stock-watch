/**
 * The `flow` task type: collect -> analyze (rule set / agent) -> render -> output.
 *
 * Task shape:
 *   pipeline: {
 *     collect: { blocks: string[] },
 *     analyze: { mode: 'rule'|'agent'|'both', ruleSetId, agentId },
 *     output:  { templateId, templates?: {panel,push,file,webhook}, html?: boolean },
 *   }
 */
import { blockSummary, collect, hhmm } from './collect.js'
import { DEPS_REV, resolveDependencies } from './deps.js'
import { evaluateRuleSet } from './rules.js'
import { renderOutput } from './render.js'
import { promptVersion, ruleSetVersion } from './versioning.js'

const ACTION_LABEL = { add: '加仓', hold: '持有', watch: '观望', trim: '减仓', avoid: '回避' }
const QUIET_WORDS = ['本轮无新进展', '无新进展', '没有新的变化', '暂无新变化', '无需操作']

export const DEFAULT_PIPELINE = {
  collect: { blocks: ['quotes', 'indices', 'breadth', 'market'] },
  analyze: { mode: 'rule', ruleSetId: 'rs-intraday', agentId: '' },
  output: { templateId: 'ot-markdown', templates: { panel: '', push: '', file: '', webhook: '' }, html: true },
}

const OUTPUT_KEYS = ['panel', 'push', 'file', 'webhook']

export function normalizePipeline(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const blocks = Array.isArray(source.collect?.blocks)
    ? [...new Set(source.collect.blocks.filter((id) => typeof id === 'string'))].slice(0, 12)
    : [...DEFAULT_PIPELINE.collect.blocks]
  const mode = ['rule', 'agent', 'both'].includes(source.analyze?.mode) ? source.analyze.mode : 'rule'
  const templates = {}
  for (const key of OUTPUT_KEYS) {
    templates[key] = String(source.output?.templates?.[key] || '')
  }
  return {
    collect: { blocks: blocks.length ? blocks : [...DEFAULT_PIPELINE.collect.blocks] },
    analyze: {
      mode,
      ruleSetId: String(source.analyze?.ruleSetId || ''),
      agentId: String(source.analyze?.agentId || ''),
    },
    output: {
      templateId: String(source.output?.templateId || ''),
      templates,
      html: source.output?.html !== false,
    },
  }
}

function findRuleSet(state, id) {
  return (state.ruleSets || []).find((item) => item.id === id) || null
}
function findAgent(state, id) {
  return (state.agents || []).find((item) => item.id === id) || null
}
function findTemplate(state, id) {
  return (state.outputTemplates || []).find((item) => item.id === id) || null
}

export function needsBars(ruleSet) {
  return (ruleSet?.rules || []).some((rule) => rule.enabled !== false && ['ma-break', 'volume-spike'].includes(rule.kind))
}

const fmtPct = (value) => (value === null || value === undefined ? '—' : `${value > 0 ? '+' : ''}${Number(value).toFixed(2)}%`)
const signed = (value) => (value === null || value === undefined ? '—' : `${value > 0 ? '+' : ''}${Number(value).toFixed(2)}`)

const REGIME_TEXT = {
  bull: '偏强',
  strong: '强势',
  up: '偏强',
  neutral: '震荡',
  flat: '震荡',
  down: '偏弱',
  weak: '弱势',
  bear: '偏弱',
}
const SENTIMENT_LEVELS = [
  [0.85, '过热'],
  [0.7, '高温'],
  [0.55, '偏暖'],
  [0.45, '中性'],
  [0.25, '偏冷'],
]

/** Boards where almost every constituent is up: money is chasing a direction. */
function sectorOf(ctx) {
  return (ctx.boards || [])
    .filter((board) => {
      if (board.changePct === null || board.changePct === undefined) return false
      const total = (board.up || 0) + (board.down || 0)
      return total >= 10 && (board.up || 0) / total >= 0.9 && board.changePct >= 3
    })
    .sort((a, b) => b.changePct - a.changePct)
    .slice(0, 3)
}

function sectorLines(ctx) {
  const boards = sectorOf(ctx)
  if (!boards.length) return ['暂无 9 成以上个股上涨的高热度板块']
  return boards.map((board) => `板块共振：${board.name} ${fmtPct(board.changePct)}（${board.up} 涨 ${board.down} 跌）`)
}

function sentimentOf(ctx) {
  const breadth = ctx.breadth
  if (!breadth || !breadth.total) return null
  const ratio = breadth.up / breadth.total
  const level = SENTIMENT_LEVELS.find(([threshold]) => ratio >= threshold)?.[1] || '冰点'
  return { ratio, level, limits: ctx.limits }
}

function sentimentLines(ctx) {
  const sentiment = sentimentOf(ctx)
  const limits = ctx.limits
  const pieces = []
  if (sentiment) {
    pieces.push(`情绪温度：${sentiment.level}`)
    pieces.push(`${Math.round(sentiment.ratio * 100)}% 上涨`)
  }
  if (limits) {
    pieces.push(`涨停 ${limits.up} 家`)
    if (limits.twenty) pieces.push(`20cm ${limits.twenty}`)
    if (limits.streak) pieces.push(`最高 ${limits.streak} 板`)
  }
  if (!pieces.length) return ['涨跌家数与涨停数据暂不可用']
  return [pieces.join(' · ')]
}

function callText(ctx, extra = '') {
  const pieces = []
  if (ctx.market?.regime) pieces.push(REGIME_TEXT[ctx.market.regime] || String(ctx.market.regime))
  const sh = ctx.indexes.find((index) => index.secid === '1.000001')
  const hk = ctx.indexes.find((index) => index.secid === '124.HSTECH')
  const us = ctx.indexes.find((index) => index.secid === '100.IXIC')
  if (sh) pieces.push(`上证 ${fmtPct(sh.pct)}`)
  if (hk) pieces.push(`恒科 ${fmtPct(hk.pct)}`)
  if (us && (ctx.usOpen || (ctx.rows || []).some((row) => row.kind === 'us'))) pieces.push(`纳指 ${fmtPct(us.pct)}`)
  if (ctx.limits?.up) pieces.push(`涨停 ${ctx.limits.up} 家`)
  if (ctx.triggers?.length) pieces.push(`异动 ${ctx.triggers.length} 项`)
  const text = pieces.join(' · ')
  return extra ? `${text}${text ? ' · ' : ''}${extra}` : text
}

function slotInfo(ruleSet, time) {
  const slot = (ruleSet?.rules || []).find(
    (rule) => rule.enabled !== false && rule.kind === 'key-slot' && String(rule.params?.times || '').split(/[\s,，;；]+/).includes(time),
  )
  return slot ? time : ''
}

function fillPrompt(prompt, ctx, extra) {
  const stocks = ctx.rows
    .map(
      (row) =>
        `${row.name}(${row.code}) 现价${row.price ?? '—'} 涨跌${fmtPct(row.pct)} 动作${ACTION_LABEL[row.action] || '观望'} 较上轮${row.delta === null ? '—' : signed(row.delta)}pp${row.reason ? ` 依据:${row.reason}` : ''}`,
    )
    .join('\n')
  const indexes = ctx.indexes.map((index) => `${index.name} ${signed(index.price)} ${fmtPct(index.pct)}`).join('\n')
  const breadth = ctx.breadth ? `涨 ${ctx.breadth.up} / 跌 ${ctx.breadth.down}（共 ${ctx.breadth.total}）` : '暂不可用'
  const memory = ctx.previous ? JSON.stringify(ctx.previous).slice(0, 600) : '无'
  return String(prompt || '')
    .replaceAll('{{date}}', ctx.now.toISOString().slice(0, 10))
    .replaceAll('{{time}}', ctx.time)
    .replaceAll('{{stocks}}', stocks)
    .replaceAll('{{indices}}', indexes)
    .replaceAll('{{breadth}}', breadth)
    .replaceAll('{{sector}}', (ctx.sectorLines || []).join('\n') || '无')
    .replaceAll('{{sentiment}}', (ctx.sentimentLines || []).join('\n') || '无')
    .replaceAll('{{market}}', ctx.market ? JSON.stringify(ctx.market).slice(0, 500) : '暂无')
    .replaceAll('{{triggers}}', (extra?.triggers || []).join('\n') || '无')
    .replaceAll('{{signals}}', (extra?.signals || []).map((signal) => signal.title).join('\n') || '无')
    .replaceAll('{{memory}}', memory)
}

export function createFlowType({ getState, persist, sources, scanAll, llm, refreshMarket }) {
  const run = async (task, options = {}) => {
    const state = getState()
    const manual = options.manual === true
    const pipeline = normalizePipeline(task.pipeline)
    const ruleSet = findRuleSet(state, pipeline.analyze.ruleSetId)
    const agent = findAgent(state, pipeline.analyze.agentId)
    const baseTemplate = findTemplate(state, pipeline.output.templateId) || findTemplate(state, 'ot-markdown')
    const mode = pipeline.analyze.mode
    const stages = []

    // Rules and prompt variables imply data requirements; each rule carries its
    // own `data` binding, prompt variables map through PROMPT_BLOCKS. Union
    // them with the manual selection so analysis never runs on missing inputs.
    const deps = resolveDependencies({ pipeline, ruleSet, agent, mode })

    const collected = await collect({
      state,
      sources,
      scanAll,
      refreshMarket,
      blocks: deps.blocks,
      manual,
      needBars: needsBars(ruleSet),
      taskId: task.id,
    })

    if (collected.empty) {
      const time = hhmm()
      return {
        quiet: true,
        title: `${task.name} ${time}`,
        summary: collected.reason,
        trigger: collected.empty,
        stages: [{ id: 'collect', ms: 0, ok: true, summary: collected.reason }],
        output: `${time} ${collected.reason}，本轮无新进展。`,
        decisions: [],
      }
    }

    const ctx = collected.ctx
    stages.push({
      id: 'collect',
      ms: ctx.collectMs || 0,
      ok: true,
      summary: `${blockSummary(ctx).stocks} 只 · ${ctx.timings.map((item) => item.id).join('/')}${deps.added.length ? ` · 自动补全 ${deps.added.length}` : ''}`,
    })
    ctx.sectorLines = sectorLines(ctx)
    ctx.sentimentLines = sentimentLines(ctx)

    // Analysis stage -------------------------------------------------------
    const analyzeStart = Date.now()
    let ruleResult = { triggers: [], signals: [], notes: [], hints: {}, matched: 0 }
    let agentText = ''
    let agentError = ''
    let modelUsed = ''
    let usedProvider = ''
    let usedModel = ''

    if (mode === 'rule' || mode === 'both') {
      ruleResult = evaluateRuleSet(ruleSet, ctx)
    }
    if (mode === 'agent' || mode === 'both') {
      try {
        if (!llm?.available?.()) throw new Error('当前环境未提供大模型服务（llm）')
        const provider = agent?.provider || llm.defaultSelection()?.provider || ''
        const model = agent?.model || llm.defaultSelection()?.model || ''
        if (!provider || !model) throw new Error('智能体未绑定模型')
        usedProvider = provider
        usedModel = model
        modelUsed = `${provider}/${model}`
        const prompt = fillPrompt(agent?.prompt || '请基于以下数据输出盘中播报。', ctx, ruleResult)
        agentText = await llm.complete({
          provider,
          model,
          system: agent?.system || '',
          prompt,
          temperature: Number(agent?.temperature ?? 0.4),
          maxTokens: Number(agent?.maxTokens ?? 1600),
        })
      } catch (error) {
        agentError = error.message
        if (mode === 'agent') throw error
      }
    }

    for (const row of ctx.rows) {
      const hint = ruleResult.hints[row.code]
      if (hint) row.action = hint
    }
    ctx.triggers = ruleResult.triggers
    stages.push({
      id: 'analyze',
      ms: Date.now() - analyzeStart,
      ok: !agentError,
      summary: `${mode}${modelUsed ? ` · ${modelUsed}` : ''}${agentError ? ` · ${agentError}` : ''}${ruleResult.matched ? ` · 命中规则 ${ruleResult.matched}` : ''}`,
    })

    const time = ctx.time
    const orchestration = {
      mode,
      ruleSetId: pipeline.analyze.ruleSetId || '',
      ruleSetVersion: ruleSet ? ruleSetVersion(ruleSet) : '',
      agentId: pipeline.analyze.agentId || '',
      promptVersion: agent
        ? promptVersion({ provider: usedProvider, model: usedModel, system: agent.system, prompt: agent.prompt })
        : '',
      provider: usedProvider,
      model: usedModel,
      templateId: pipeline.output.templateId || '',
    }
    const slot = slotInfo(ruleSet, time)
    const lowAgent = agentText && QUIET_WORDS.some((word) => agentText.includes(word))
    const quiet =
      !manual && !slot && mode === 'rule' && ruleResult.triggers.length === 0 && ruleResult.signals.length === 0

    const title = `${task.name} · ${slot ? `关键时点 ${slot}` : time}`
    const call = agentText
      ? String(agentText).split('\n').map((line) => line.trim()).find(Boolean) || callText(ctx)
      : callText(ctx)
    const summary = agentText ? call.slice(0, 120) : callText(ctx)

    if (lowAgent && !manual) {
      return {
        quiet: true,
        title,
        summary: '本轮无新进展',
        trigger: 'quiet',
        orchestration,
        stages: [...stages, { id: 'render', ms: 0, ok: true, summary: '模型判定无新进展' }],
        output: `${time} 模型判定本轮无新进展。\n${agentText}`.slice(0, 4000),
        decisions: ctx.rows.map(({ code, name, kind, price, action }) => ({ code, name, kind, price, action })),
      }
    }

    if (quiet) {
      return {
        quiet: true,
        title,
        summary: '本轮无新进展',
        trigger: 'quiet',
        orchestration,
        stages: [...stages, { id: 'render', ms: 0, ok: true, summary: '规则未触发' }],
        output: `${time} 规则集没有触发任何信号，本轮无新进展。`,
        decisions: [],
      }
    }

    // Render stage ---------------------------------------------------------
    const renderStart = Date.now()
    const renderData = {
      title,
      summary,
      call,
      time,
      aOpen: ctx.aOpen,
      hkOpen: ctx.hkOpen,
      usOpen: ctx.usOpen,
      market: ctx.market,
      breadth: ctx.breadth,
      indexes: ctx.indexes,
      rows: ctx.rows,
      signals: ruleResult.signals,
      triggers: ruleResult.triggers,
      notes: [...ruleResult.notes],
      sectorLines: ctx.sectorLines,
      sentimentLines: ctx.sentimentLines,
      discipline: agent?.discipline || '',
      meta: `时间 ${time}${modelUsed ? ` · 模型 ${modelUsed}` : ''} · 数据源 东财/腾讯`,
    }
    const selectedOutputs = Array.isArray(task.outputs) ? task.outputs : ['panel']
    const rendered = new Map()
    const renderFor = (key) => {
      const custom = pipeline.output.templates[key]
      const template = (custom && findTemplate(state, custom)) || baseTemplate
      const cacheKey = template?.id || 'default'
      if (!rendered.has(cacheKey)) rendered.set(cacheKey, renderOutput(template, renderData))
      return { template, report: rendered.get(cacheKey) }
    }
    const panelRender = renderFor('panel')
    const fileRender = selectedOutputs.includes('file') ? renderFor('file') : panelRender
    const pushRender = selectedOutputs.includes('push') ? renderFor('push') : panelRender
    const webhookRender = selectedOutputs.includes('webhook') ? renderFor('webhook') : panelRender

    const output = agentText
      ? `${panelRender.report.output}\n\n=== 模型分析 ===\n${agentText}`.slice(0, 12000)
      : panelRender.report.output
    stages.push({
      id: 'render',
      ms: Date.now() - renderStart,
      ok: true,
      summary: `${panelRender.report.sections.length} 个章节 · ${panelRender.template?.format || 'markdown'}`,
    })

    const memory = {
      at: ctx.now.getTime(),
      hhmm: time,
      quotes: Object.fromEntries(ctx.rows.filter((row) => row.pct !== null).map((row) => [row.code, { pct: row.pct, price: row.price }])),
      indices: Object.fromEntries(ctx.indexes.map((index) => [index.secid, index.pct])),
      breadth: ctx.breadth ? { up: ctx.breadth.up, down: ctx.breadth.down, total: ctx.breadth.total } : null,
      amount: ctx.amount || null,
      limits: ctx.limits
        ? { up: ctx.limits.up, twenty: ctx.limits.twenty, multi: ctx.limits.multi, streak: ctx.limits.streak }
        : null,
    }
    if (ctx.rows.some((row) => row.pct !== null)) {
      state.taskMemory = state.taskMemory || {}
      state.taskMemory[task.id] = memory
      persist()
    }

    return {
      title: panelRender.report.title,
      summary,
      trigger: manual ? '手动触发' : slot ? `关键时点 ${slot}` : ruleResult.triggers.length ? '异动触发' : '定时',
      sections: panelRender.report.sections,
      output,
      fileSections: fileRender.report.sections,
      webhookSections: webhookRender.report.sections,
      pushText: agentText ? `${pushRender.report.pushText}\n\n${String(agentText).slice(0, 800)}` : pushRender.report.pushText,
      html: fileRender.report.html,
      stages,
      orchestration,
      decisions: ctx.rows.map(({ code, name, kind, price, action }) => ({ code, name, kind, price, action })),
      meta: {
        mode,
        orchestration,
        model: modelUsed,
        agentError,
        collect: { requested: pipeline.collect.blocks, effective: deps.blocks, added: deps.added, auto: deps.auto, depsRev: DEPS_REV },
        template: baseTemplate?.id || '',
        templates: {
          panel: panelRender.template?.id || '',
          push: pushRender.template?.id || '',
          file: fileRender.template?.id || '',
          webhook: webhookRender.template?.id || '',
        },
      },
    }
  }

  return {
    id: 'flow',
    label: '编排流水线',
    description: '获取数据 → 分析数据（规则集/智能体）→ 汇总输出',
    params: [],
    run,
  }
}

