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
import {
  DEFAULT_TIMEOUT_MS,
  ROLE_CATALOG,
  normalizeMulti,
  parseSynthesis,
  roleDef,
  runRoles,
  synthesisPrompt,
} from './multiagent.js'
import { evaluateRuleSet } from './rules.js'
import { renderOutput } from './render.js'
import { promptVersion, ruleSetVersion } from './versioning.js'

const ACTION_LABEL = { add: '加仓', hold: '持有', watch: '观望', flat: '平盘', trim: '减仓', avoid: '回避' }
const QUIET_WORDS = ['本轮无新进展', '无新进展', '没有新的变化', '暂无新变化', '无需操作']

export const DEFAULT_PIPELINE = {
  collect: { blocks: ['quotes', 'indices', 'breadth', 'market'] },
  analyze: {
    mode: 'rule',
    ruleSetId: 'rs-intraday',
    agentId: '',
    multi: { roles: ROLE_CATALOG.map((role) => role.id), budgetTokens: 16000, timeoutMs: DEFAULT_TIMEOUT_MS },
  },
  output: { templateId: 'ot-markdown', templates: { panel: '', push: '', file: '', webhook: '' }, html: true },
}

const OUTPUT_KEYS = ['panel', 'push', 'file', 'webhook']

export function normalizePipeline(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const blocks = Array.isArray(source.collect?.blocks)
    ? [...new Set(source.collect.blocks.filter((id) => typeof id === 'string'))].slice(0, 12)
    : [...DEFAULT_PIPELINE.collect.blocks]
  const mode = ['rule', 'agent', 'multi', 'both'].includes(source.analyze?.mode) ? source.analyze.mode : 'rule'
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
      multi: normalizeMulti(source.analyze?.multi),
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

function yi(value) {
  if (value === null || value === undefined) return null
  return Math.round((Number(value) / 1e8) * 100) / 100
}

function wan(value) {
  if (value === null || value === undefined) return null
  return Math.round((Number(value) / 1e4) * 100) / 100
}

export function eventLines(ctx) {
  const lines = []
  const north = ctx.northbound
  const last = north?.rows?.length ? north.rows[north.rows.length - 1] : null
  if (last) {
    if (!last.net && !last.buy && !last.sell) {
      lines.push(`北向资金：已停止披露实时净买额（最后记录 ${last.date || '—'}）`)
    } else {
      lines.push(`北向资金：净买 ${yi(last.net) ?? '—'} 亿（${last.date || '—'}）`)
    }
  } else if (north?.error) {
    lines.push(`北向资金：暂不可用（${String(north.error).slice(0, 40)}）`)
  }

  const dragon = ctx.dragon?.rows || []
  if (dragon.length) {
    const top = [...dragon]
      .filter((item) => Number.isFinite(Number(item.net)))
      .sort((a, b) => Math.abs(Number(b.net)) - Math.abs(Number(a.net)))
      .slice(0, 3)
    if (top.length) {
      lines.push(
        `龙虎榜：${top
          .map((item) => `${item.name} 净买 ${wan(item.net)} 万（${item.changePct === null ? '—' : `${item.changePct > 0 ? '+' : ''}${item.changePct}%`}）`)
          .join('；')}`,
      )
    }
  } else if (ctx.dragon?.error) {
    lines.push(`龙虎榜：暂不可用（${String(ctx.dragon.error).slice(0, 40)}）`)
  }

  for (const [code, chip] of Object.entries(ctx.chip || {}).slice(0, 4)) {
    const stock = (ctx.rows || []).find((item) => item.code === code)
    const pieces = []
    if (chip.profitRatio !== null && chip.profitRatio !== undefined) {
      pieces.push(`获利 ${Math.round(Number(chip.profitRatio) * 100)}%`)
    }
    if (chip.avgCost !== null && chip.avgCost !== undefined) pieces.push(`平均成本 ${chip.avgCost}`)
    if (chip.cost90Low !== null && chip.cost90Low !== undefined) {
      pieces.push(`90% 成本 ${chip.cost90Low}-${chip.cost90High}`)
    }
    if (pieces.length) lines.push(`筹码：${stock?.name || code} ${pieces.join(' ')}（${chip.date || '—'}）`)
  }

  const macro = ctx.macro?.items || []
  if (macro.length) {
    const text = macro
      .filter((item) => item.value)
      .slice(0, 3)
      .map((item) => `${item.name} ${item.date ? item.date + ' ' : ''}${item.value}`)
      .join('；')
    if (text) lines.push(`宏观：${text}`)
  }

  const funds = Object.values(ctx.funds || {})
  for (const fund of funds.slice(0, 4)) {
    if (fund.error || fund.nav === null || fund.nav === undefined) continue
    const stock = (ctx.stocks || []).find((item) => item.code === fund.code)
    lines.push(
      `基金净值：${stock?.name || fund.code} ${fund.nav}（${fund.date || '—'}${fund.changePct === null ? '' : `，${fund.changePct > 0 ? '+' : ''}${fund.changePct}%`}）`,
    )
  }

  return lines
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

function stocksText(ctx) {
  return ctx.rows
    .map(
      (row) =>
        `${row.name}(${row.code}) 现价${row.price ?? '—'} 涨跌${fmtPct(row.pct)} 动作${ACTION_LABEL[row.action] || '观望'} 较上轮${row.delta === null ? '—' : signed(row.delta)}pp${row.reason ? ` 依据:${row.reason}` : ''}`,
    )
    .join('\n')
}

function newsText(ctx) {
  const lines = []
  for (const [code, items] of Object.entries(ctx.news || {})) {
    const name = ctx.rows.find((row) => row.code === code)?.name || code
    for (const item of (items || []).slice(0, 3)) {
      lines.push(`${name}：${String(item.title || item.content || '').slice(0, 80)}`)
    }
  }
  return lines.join('\n') || '暂无资讯'
}

function chipText(ctx) {
  const entries = Object.entries(ctx.chip || {})
  if (!entries.length) return '暂无'
  return entries
    .map(([code, chip]) => {
      const name = (ctx.rows || []).find((row) => row.code === code)?.name || code
      const profit =
        chip.profitRatio === null || chip.profitRatio === undefined
          ? '—'
          : `${Math.round(Number(chip.profitRatio) * 100)}%`
      return `${name}(${code}) 获利比例${profit} 平均成本${chip.avgCost ?? '—'} 90%成本区间${chip.cost90Low ?? '—'}-${chip.cost90High ?? '—'} 集中度${chip.concentration90 ?? '—'}`
    })
    .join('\n')
}

function mcpSignalsText(ctx) {
  const lines = []
  for (const [code, list] of Object.entries(ctx.signals || {})) {
    const name = (ctx.rows || []).find((row) => row.code === code)?.name || code
    for (const item of (list || []).slice(0, 3)) {
      const price = item.close === null || item.close === undefined ? '' : ` 价${item.close}`
      lines.push(`${name}：${item.label}${item.date ? `（${item.date}）` : ''}${price}`)
    }
  }
  return lines.join('\n')
}

function boardsText(ctx) {
  return (ctx.boards || [])
    .slice(0, 6)
    .map((board) => `${board.name} ${signed(board.changePct)}%`)
    .join('、') || '暂无板块数据'
}

function portfolioText(ctx) {
  const held = ctx.rows.filter((row) => row.holding && Number(row.holding.qty) > 0)
  if (!held.length) return '当前没有持仓'
  return held
    .map(
      (row) =>
        `${row.name}(${row.code}) 持${row.holding.qty}股 成本${row.holding.cost} 浮盈${
          row.holding.pnlPct === null || row.holding.pnlPct === undefined ? '—' : fmtPct(row.holding.pnlPct)
        } 占比${row.holding.weight === undefined ? '—' : row.holding.weight.toFixed(1) + '%'}`,
    )
    .join('\n')
}

function fillPrompt(prompt, ctx, extra) {
  const stocks = stocksText(ctx)
  const indexes = ctx.indexes.map((index) => `${index.name} ${signed(index.price)} ${fmtPct(index.pct)}`).join('\n')
  const breadth = ctx.breadth ? `涨 ${ctx.breadth.up} / 跌 ${ctx.breadth.down}（共 ${ctx.breadth.total}）` : '暂不可用'
  const memory = ctx.previous ? JSON.stringify(ctx.previous).slice(0, 600) : '无'
  const signals = (extra?.signals || []).map((signal) => signal.title)
  const mcpSignals = mcpSignalsText(ctx)
  if (mcpSignals) signals.push(mcpSignals)
  return String(prompt || '')
    .replaceAll('{{date}}', ctx.now.toISOString().slice(0, 10))
    .replaceAll('{{time}}', ctx.time)
    .replaceAll('{{stocks}}', stocks)
    .replaceAll('{{indices}}', indexes)
    .replaceAll('{{breadth}}', breadth)
    .replaceAll('{{sector}}', (ctx.sectorLines || []).join('\n') || '无')
    .replaceAll('{{sentiment}}', (ctx.sentimentLines || []).join('\n') || '无')
  .replaceAll('{{events}}', (ctx.eventLines || []).join('\n') || '无')
    .replaceAll('{{market}}', ctx.market ? JSON.stringify(ctx.market).slice(0, 500) : '暂无')
    .replaceAll('{{news}}', newsText(ctx))
    .replaceAll('{{boards}}', boardsText(ctx))
    .replaceAll('{{fundflow}}', ctx.fundflow ? JSON.stringify(ctx.fundflow).slice(0, 400) : '暂无')
    .replaceAll('{{chip}}', chipText(ctx))
    .replaceAll('{{portfolio}}', portfolioText(ctx))
    .replaceAll('{{triggers}}', (extra?.triggers || []).join('\n') || '无')
    .replaceAll('{{signals}}', signals.join('\n') || '无')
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
    const multiCfg = pipeline.analyze.multi
    const multiRoles = mode === 'multi' ? multiCfg.roles.map((id) => roleDef(id)).filter(Boolean) : []
    const multiPromptText = multiRoles.map((role) => role.prompt).join('\n')
    const deps = resolveDependencies({
      pipeline,
      ruleSet,
      agent: mode === 'multi' ? { system: '', prompt: multiPromptText } : agent,
      mode: mode === 'multi' ? 'agent' : mode,
    })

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
  ctx.eventLines = eventLines(ctx)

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
        const provider = agent?.provider || state.settings?.model?.provider || llm.defaultSelection()?.provider || ''
        const model = agent?.model || state.settings?.model?.model || llm.defaultSelection()?.model || ''
        if (!provider || !model) throw new Error('智能体未绑定模型，请在设置或智能体里选择模型')
        usedProvider = provider
        usedModel = model
        modelUsed = `${provider}/${model}`
        const prompt = fillPrompt(agent?.prompt || '请基于以下数据输出盘中播报。', ctx, ruleResult)
        // 输出体量跟自选数量线性相关：13 只时实测要 5000~6000 token，固定 3200 必然截断。
        // 规则：至少给到 1200 + 300 * 自选数（上限 16000），智能体里配得更大就按配置走。
        const rowsCount = ctx.rows?.length || 0
        const neededCap = Math.min(16_000, 1_200 + 420 * rowsCount)
        const baseCap = Math.max(Number(agent?.maxTokens ?? 3200), neededCap)
        // 播报是一次性长文本输出，历史成功用时 36~63s，但行情日/模型繁忙时会翻倍。
        // 首次给 150s，重试再放大 1.5 倍（上限 300s），避免“aborted”其实是跑得太慢被掐断。
        // 实测 13 只、6000 token 上限的一次成功调用约 180s；给 240s 首档，
        // 避免“先跑到 150s 被掐断、再重试”白白多等一次。
        const baseTimeout = Math.max(240_000, Number(task.timeoutMs) || 0)
        const call = (cap, timeoutMs = baseTimeout, suffix = '') =>
          llm.complete({
            provider,
            model,
            system: agent?.system || '',
            prompt: suffix ? `${prompt}${suffix}` : prompt,
            temperature: Number(agent?.temperature ?? 0.4),
            maxTokens: cap,
            timeoutMs,
            purpose: `agent:${task.id}`,
          })
        try {
          agentText = await call(baseCap)
        } catch (firstError) {
          const retryable =
            firstError?.code === 'truncated' || /超时|aborted|截断/i.test(String(firstError?.message || ''))
          if (!retryable) throw firstError
          // 播报类输出会随自选数量增长，一次截断多半是 maxTokens 给低了，放大一档再试。
          const widened = Math.min(8000, Math.max(baseCap + 1200, Math.round(baseCap * 1.6)))
          const widerTimeout = Math.min(420_000, Math.round(baseTimeout * 1.5))
          try {
            agentText = await call(widened, widerTimeout)
          } catch (secondError) {
            if (!(secondError?.code === 'truncated' || /截断/.test(String(secondError?.message || '')))) {
              throw secondError
            }
            // 第二档还不够：末档直接把上限顶到 8000，并要求模型收敛篇幅，一次拿到完整播报。
            const brevity =
              '\n\n补充要求：输出请控制在 1200 字以内，逐票一行给结论与操作，不要重复上面已经给过的数据。'
            try {
              agentText = await call(8000, Math.min(480_000, Math.round(widerTimeout * 1.2)), brevity)
            } catch (thirdError) {
              const partial = String(thirdError?.text || '').trim()
              if (thirdError?.code === 'truncated' && partial.length >= 600) {
                // 已生成的正文基本可用（播报类输出），带上提示直接交付，避免整次任务判失败。
                agentText = `${partial}\n\n> 模型输出达到上限被截断，以上为已生成的部分。`
              } else if (thirdError?.code === 'truncated') {
                throw new Error(
                  `模型输出被截断：${baseCap} → ${widened} → 8000 三次都没写完，请到「智能体」里调大 maxTokens，或在提示词里限定篇幅`,
                )
              } else {
                throw thirdError
              }
            }
          }
        }
      } catch (error) {
        agentError = error.message
        if (mode === 'agent') throw error
      }
    }

    let multiResult = null
    let multiError = ''
    if (mode === 'multi') {
      try {
        if (!llm?.available?.()) throw new Error('当前环境未提供大模型服务（llm）')
        const provider = agent?.provider || state.settings?.model?.provider || llm.defaultSelection()?.provider || ''
        const model = agent?.model || state.settings?.model?.model || llm.defaultSelection()?.model || ''
        if (!provider || !model) throw new Error('智能体未绑定模型，请在设置或智能体里选择模型')
        usedProvider = provider
        usedModel = model
        modelUsed = `${provider}/${model}`
        const roles = multiRoles.map((role) => ({
          id: role.id,
          label: role.label,
          system: role.system,
          prompt: fillPrompt(role.prompt, ctx, ruleResult),
        }))
        let fanout
        try {
          fanout = await runRoles({
            llm,
            provider,
            model,
            roles,
            budgetTokens: multiCfg.budgetTokens,
            timeoutMs: multiCfg.timeoutMs,
            purpose: `multi:${task.id}`,
          })
        } catch (roleError) {
          throw new Error(`角色分析失败：${roleError.message}`)
        }
        if (!fanout.roles.some((item) => item.ok)) {
          throw new Error(fanout.roles.map((item) => `${item.label}：${item.error}`).join('；').slice(0, 300))
        }
        const promptScope = `${ctx.aOpen ? 'A' : ''}${ctx.hkOpen ? 'H' : ''}`
        const synth = synthesisPrompt({
          roleResults: fanout.roles,
          stocks: stocksText(ctx),
          indices: fillPrompt('{{indices}}', ctx, ruleResult),
          market: fillPrompt('{{market}}', ctx, ruleResult),
        })
        let raw
        const synthTokens = Math.min(6000, 2200 + 120 * (ctx.rows?.length || 0))
        // 合成要一口气输出完整 JSON（数千 token），40~50s 的“角色预算”对它太紧，
        // 之前连续失败就是在这里被 abort 掉的。合成单独给到至少 90s。
        const synthTimeoutMs = Math.max(90_000, Number(multiCfg.timeoutMs) || 0)
        const synthCall = (cap) =>
          llm.complete({
            provider,
            model,
            system: '你是首席交易员，负责把多位分析师的观点合并为一份可执行的 JSON 决策。只输出 JSON。',
            prompt: synth,
            temperature: 0.2,
            maxTokens: cap,
            timeoutMs: synthTimeoutMs,
            purpose: `multi-synth:${task.id}:${promptScope}`,
          })
        try {
          try {
            raw = await synthCall(synthTokens)
          } catch (synthError) {
            const retryable = synthError?.code === 'truncated' || /超时|aborted|截断/i.test(String(synthError?.message || ''))
            if (!retryable) throw synthError
            raw = await synthCall(Math.min(6000, synthTokens + 1200))
          }
        } catch (synthError) {
          throw new Error(`综合结论失败：${synthError.message}`)
        }
        let synthesis = null
        try {
          synthesis = parseSynthesis(raw)
        } catch (parseError) {
          multiError = parseError.message
        }
        multiResult = { roles: fanout.roles, synthesis, raw: String(raw).slice(0, 4000), ms: fanout.ms }
      } catch (error) {
        multiError = error.message
        throw error
      }
    }

    for (const row of ctx.rows) {
      const hint = ruleResult.hints[row.code]
      if (hint) row.action = hint
    }
    if (multiResult?.synthesis) {
      const byCode = new Map(multiResult.synthesis.stocks.map((item) => [item.code, item]))
      for (const row of ctx.rows) {
        const picked = byCode.get(row.code)
        if (!picked) continue
        row.action = picked.action || row.action
        row.plan = {
          price: picked.price,
          invalidation: picked.invalidation,
          reason: picked.reason,
        }
      }
    }
    ctx.triggers = ruleResult.triggers
    stages.push({
      id: 'analyze',
      ms: Date.now() - analyzeStart,
      ok: !agentError && !multiError,
      summary: `${mode}${modelUsed ? ` · ${modelUsed}` : ''}${multiResult ? ` · ${multiResult.roles.filter((item) => item.ok).length}/${multiResult.roles.length} 角色` : ''}${multiError ? ` · ${multiError}` : ''}${agentError ? ` · ${agentError}` : ''}${ruleResult.matched ? ` · 命中规则 ${ruleResult.matched}` : ''}`,
    })

    const time = ctx.time
    const orchestration = {
      mode,
      ruleSetId: pipeline.analyze.ruleSetId || '',
      ruleSetVersion: ruleSet ? ruleSetVersion(ruleSet) : '',
      agentId: pipeline.analyze.agentId || '',
      roles: mode === 'multi' ? multiCfg.roles : [],
      promptVersion:
        mode === 'multi'
          ? promptVersion({ provider: usedProvider, model: usedModel, system: multiPromptText, prompt: '' })
          : agent
            ? promptVersion({ provider: usedProvider, model: usedModel, system: agent.system, prompt: agent.prompt })
            : '',
      provider: usedProvider,
      model: usedModel,
      templateId: pipeline.output.templateId || '',
    }
    const slot = slotInfo(ruleSet, time)
    const lowAgent = agentText && QUIET_WORDS.some((word) => agentText.includes(word))
    const lowMulti =
      multiResult && !manual && QUIET_WORDS.some((word) => String(multiResult.synthesis?.reason || '').includes(word))
    const quiet =
      !manual && !slot && mode === 'rule' && ruleResult.triggers.length === 0 && ruleResult.signals.length === 0

    const title = `${task.name} · ${slot ? `关键时点 ${slot}` : time}`
    const call = agentText
      ? String(agentText).split('\n').map((line) => line.trim()).find(Boolean) || callText(ctx)
      : multiResult?.synthesis?.reason
        ? String(multiResult.synthesis.reason).slice(0, 120)
        : callText(ctx)
    const summary = agentText ? call.slice(0, 120) : multiResult?.synthesis?.reason ? String(multiResult.synthesis.reason).slice(0, 120) : callText(ctx)

    if (lowMulti || (lowAgent && !manual)) {
      return {
        quiet: true,
        title,
        summary: '本轮无新进展',
        trigger: 'quiet',
        orchestration,
        stages: [...stages, { id: 'render', ms: 0, ok: true, summary: '模型判定无新进展' }],
        output: `${time} 模型判定本轮无新进展。\n${agentText || multiResult?.raw || ''}`.slice(0, 4000),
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
    eventLines: ctx.eventLines,
      roleLines: multiResult
        ? multiResult.roles.map((item) =>
            item.ok ? `【${item.label}】${String(item.text).replace(/\s+/g, ' ').slice(0, 220)}` : `【${item.label}】不可用：${item.error}`,
          )
        : [],
      synthesis: multiResult?.synthesis || null,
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

    const multiAppendix = multiResult
      ? [
          '=== 多角色分析 ===',
          ...multiResult.roles.map((item) => `【${item.label}】${item.ok ? item.text : `不可用：${item.error}`}`),
          '=== 综合结论 ===',
          multiResult.synthesis
            ? JSON.stringify(multiResult.synthesis)
            : `解析失败：${multiError}；原文：${multiResult.raw}`,
        ].join('\n\n')
      : ''
    const output = agentText
      ? `${panelRender.report.output}\n\n=== 模型分析 ===\n${agentText}`.slice(0, 12000)
      : multiResult
        ? `${panelRender.report.output}\n\n${multiAppendix}`.slice(0, 12000)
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
      pushText:
        agentText || multiResult
          ? `${pushRender.report.pushText}\n\n${String(agentText || multiResult?.synthesis?.reason || '').slice(0, 800)}`
          : pushRender.report.pushText,
      html: fileRender.report.html,
      stages,
      orchestration,
      decisions: ctx.rows.map(({ code, name, kind, price, action, plan }) => ({ code, name, kind, price, action, priceTarget: plan?.price ?? null, invalidation: plan?.invalidation || '' })),
      meta: {
        mode,
        orchestration,
        model: modelUsed,
        agentError,
        multi: multiResult
          ? {
              roles: multiResult.roles.map((item) => ({ id: item.id, label: item.label, ok: item.ok, ms: item.ms, tokens: item.tokens, error: item.error || '' })),
              synthesis: multiResult.synthesis,
              parseError: multiError,
              ms: multiResult.ms,
              budget: multiCfg.budgetTokens,
              timeoutMs: multiCfg.timeoutMs,
            }
          : null,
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
