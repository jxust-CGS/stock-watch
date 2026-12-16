/**
 * 个股雷达 / Stock Radar — Host half.
 *
 * Owns the durable watchlist, the multi-source scan pipeline, the rule-based
 * suggestion model, a cron scanner, a loopback JSON API consumed by the Client
 * half, and one agent tool that shares the same operations.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import * as Market from './lib/market.js'
import * as Archive from './lib/archive.js'
import { createBarStore } from './lib/bars.js'
import { computeForecast } from './lib/forecast.js'
import { createSources, loadMarket } from './lib/sources.js'
import { createMcpBridge } from './lib/mcp.js'
import { resolveStock, searchStocks } from './lib/discovery.js'
import { extractCodes, extractNames, normalizeJson, previewEntries, splitTokens } from './lib/importer.js'
import { readImageText, saveImage, hasVisionBridge } from './lib/vision.js'
import { CHANNEL_LABEL, PUSH_CHANNELS, sendPush } from './lib/notify.js'
import { createTaskEngine } from './lib/tasks.js'
import { createIntradayType } from './lib/intraday.js'
import { createLlmRunner } from './lib/llm.js'
import { createLlmTaskType } from './lib/llm-task.js'
import { createTraderEngine, seedBuiltinTraders } from './lib/traders.js'
import { createFlowType, normalizePipeline } from './lib/flow.js'
import { DEFAULT_ROLES, ROLE_CATALOG } from './lib/multiagent.js'
import { evaluateRuleSet, normalizeRuleSet, builtinRuleSets, ruleCatalog } from './lib/rules.js'
import { COLLECT_BLOCKS, blockSummary, collect } from './lib/collect.js'
import { PROMPT_BLOCKS } from './lib/deps.js'
import { PROMPT_VARIABLES, normalizeAgent, builtinAgents } from './lib/agents.js'
import { SECTION_CATALOG, normalizeOutputTemplate, previewTemplate, builtinOutputTemplates, renderOutput, templateFitsTask } from './lib/render.js'
import { allTemplates, saveTemplate, deleteTemplate, TEMPLATE_KINDS } from './lib/templates.js'
import { buildSchedule, normalizeSchedule } from './lib/schedule.js'
import { createAnomalyMonitor } from './lib/anomaly.js'
import { localDate, reviewRecords } from './lib/review.js'
import {
  COST_PCT,
  MARKETS,
  DEFAULT_LIMIT,
  PRESETS,
  TRACK_DAYS,
  WINDOWS,
  cloneRule,
  createRule,
  describeConditions,
  editRule,
  normalizeSelection,
  paramsHash,
  presetList,
  restoreRuleVersion,
  ruleConflicts,
  ruleList,
  seedRules,
  setRuleEnabled,
} from './lib/presets.js'
import { runScreen } from './lib/screen.js'
import {
  BASE_SCORE,
  CONCEPT_BONUS_MAX,
  CONCEPT_HEAT,
  ENRICH,
  FACTOR_BLEND,
  REGIME,
  SCORECARD,
  SCORECARD_WEIGHTS,
} from './lib/scoring.js'
import { BENCHMARKS, NOISE_BAND, batchId, computeScorecard, createPickStore } from './lib/picks.js'
import { driftBetween } from './lib/drift.js'
import {
  BACKTEST_DAYS,
  BACKTEST_WINDOWS,
  PORTFOLIO_DEFAULTS,
  judgeLiveDecisions,
  listPortfolioStrategies,
  loadSeries,
  normalizePortfolioSettings,
  replayRuleSet,
  runPortfolioBacktest,
} from './lib/backtest.js'
import { buildLedger, ledgerCsv } from './lib/ledger.js'
import { analyzeRun, summarizeReports } from './lib/report.js'
import { decorateStocks, planFor, computeRisk, applyTrade, tradeStats, normalizePortfolio } from './lib/portfolio.js'
import {
  INDICATORS,
  COMPARATORS,
  evaluateTree,
  conditionTreeText,
  normalizeConditionRule,
  normalizeConditionRules,
} from './lib/conditions.js'
import { buildProposal } from './lib/audit.js'
import { buildTips, evaluateTipLog } from './lib/tips.js'
import { promptVersion } from './lib/versioning.js'
import { isCnTradingDay, isUsMarketOpen } from './lib/calendar.js'
import { boardMarketClosed, boardSessionStart } from './lib/marketwindow.js'
import { parseCron } from './lib/cron.js'
import { createSaver, dataDir, loadState, loadStateFailure, normalizeState } from './lib/store.js'
import { backupsDir, createBackup, listBackups, restoreBackup } from './lib/store.js'
import { fetchEastmoneyAccount } from './lib/eastmoney-account.js'
import { createEastmoneyBrowser } from './lib/eastmoney-browser.js'
import { isLoopback, readBody, sendJSON } from './lib/http.js'

export const inject = ['webServer']

const API_PREFIX = '/stock-watch/api'
const MAX_STOCKS = 200
const KLINE_TTL = 20 * 60_000
const BOARD_TTL = 20 * 60_000
const NEWS_TTL = 60 * 60_000
const QUOTE_TTL = 25_000
// 手动「计算评分」时，只有刚扫描过的快照才复用；旧的快照必须重新取行情计算
const TEMP_SCORE_FRESH_MS = 60_000
const TICK_MS = 30_000

export const SOURCE_LABELS = { eastmoney: '东方财富', tencent: '腾讯行情' }

// 手动「计算评分」只复用一分钟内刚扫过的快照；更旧的一律重新取行情重算，
// 否则点了按钮拿到的还是旧快照里的建议，分数不会变。
export function scoreSnapshotUsable(snapshot, now = Date.now()) {
  if (!snapshot || !snapshot.advice || !snapshot.quote) return false
  if (!Number.isFinite(snapshot.scannedAt)) return false
  return now - snapshot.scannedAt < TEMP_SCORE_FRESH_MS
}

function inSession(kind, date) {
  if (kind === 'us') return isUsMarketOpen(date, { bufferMinutes: 10 })
  const day = date.getDay()
  if (day === 0 || day === 6) return false
  const minutes = date.getHours() * 60 + date.getMinutes()
  if (kind === 'hk') {
    return (minutes >= 9 * 60 + 15 && minutes <= 12 * 60) || (minutes >= 13 * 60 && minutes <= 16 * 60 + 10)
  }
  return (minutes >= 9 * 60 + 15 && minutes <= 11 * 60 + 30) || (minutes >= 13 * 60 && minutes <= 15 * 60 + 5)
}

/**
 * A quote with no price is either pre-open or suspended. Both keep the last
 * close as the working price so suggestions and the panel stay meaningful.
 */
export function normalizeQuote(raw, kind, now = new Date()) {
  if (!raw) return null
  const quote = { ...raw, kind }
  if (raw.price !== null && raw.price !== undefined) {
    quote.state = 'live'
    return quote
  }
  if (!raw.prevClose) {
    quote.state = 'unknown'
    return quote
  }
  quote.price = raw.prevClose
  quote.change = 0
  quote.changePct = 0
  quote.state = inSession(kind, now) ? 'suspended' : 'preopen'
  return quote
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length)
  let cursor = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = cursor
      cursor += 1
      if (index >= items.length) return
      try {
        results[index] = await worker(items[index], index)
      } catch (error) {
        results[index] = { error: error instanceof Error ? error.message : String(error) }
      }
    }
  })
  await Promise.all(runners)
  return results
}

export function apply(ctx) {
  const state = loadState()
  const saver = createSaver(() => state)
  // 选股产出已迁到批次里，之前误存进「盯盘报告中心」的记录一次性清掉
  if (Array.isArray(state.taskReports)) {
    const kept = state.taskReports.filter((entry) => !/^task-pick-/.test(String(entry?.taskId || '')))
    if (kept.length !== state.taskReports.length) {
      state.taskReports = kept
      saver.schedule()
    }
  }
  const mcp = createMcpBridge(() => ctx.get('tools'))
  const sources = createSources(() => state, () => saver.schedule(), { mcp })
  const barStore = createBarStore({ sources })
  const pickStore = createPickStore()
  let scanning = false
  let lastQuoteFetch = 0
  let lastAutoQuoteAt = 0
  const cache = new Map()
  const pendingImports = new Map()

  const persist = () => saver.schedule()

  const taskEngine = createTaskEngine({
    getState: () => state,
    persist,
    sources,
    scanAll,
    getStocks: () => publicPayload().stocks,
    refreshMarket,
    deliver,
    review: reviewHistory,
  })

  function llmMonthKey(at = Date.now()) {
    const date = new Date(at)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
  }

  function llmUsageSummary() {
    const month = llmMonthKey()
    const entries = (state.llmUsage || []).filter((entry) => entry && llmMonthKey(entry.at) === month)
    const models = new Map()
    let calls = 0
    let failed = 0
    let inputTokens = 0
    let outputTokens = 0
    let cost = 0
    let priced = 0
    let ms = 0
    for (const entry of entries) {
      calls += 1
      if (entry.ok === false) failed += 1
      inputTokens += Number(entry.usage?.inputTokens) || 0
      outputTokens += Number(entry.usage?.outputTokens) || 0
      ms += Number(entry.ms) || 0
      if (typeof entry.cost === 'number') {
        cost += entry.cost
        priced += 1
      }
      const key = `${entry.provider || ''}/${entry.model || ''}`
      const row = models.get(key) || {
        provider: entry.provider || '',
        model: entry.model || '',
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
        cost: 0,
      }
      row.calls += 1
      row.inputTokens += Number(entry.usage?.inputTokens) || 0
      row.outputTokens += Number(entry.usage?.outputTokens) || 0
      row.cost += typeof entry.cost === 'number' ? entry.cost : 0
      models.set(key, row)
    }
    const budget = Number(state.settings?.cost?.monthlyBudget) || 0
    const rounded = Math.round(cost * 100) / 100
    return {
      month,
      calls,
      failed,
      priced,
      inputTokens,
      outputTokens,
      cost: rounded,
      avgMs: calls ? Math.round(ms / calls) : 0,
      budget,
      exceeded: budget > 0 && rounded > budget,
      remaining: budget > 0 ? Math.round((budget - rounded) * 100) / 100 : null,
      currency: 'CNY',
      prices: state.settings?.cost?.prices || {},
      byModel: [...models.values()]
        .map((row) => ({ ...row, cost: Math.round(row.cost * 100) / 100 }))
        .sort((a, b) => b.cost - a.cost || b.calls - a.calls),
      recent: entries.slice(0, 20).map((entry) => ({
        at: entry.at,
        provider: entry.provider,
        model: entry.model,
        purpose: entry.purpose || '',
        ms: entry.ms || 0,
        ok: entry.ok !== false,
        inputTokens: entry.usage?.inputTokens || 0,
        outputTokens: entry.usage?.outputTokens || 0,
        cost: typeof entry.cost === 'number' ? entry.cost : null,
        error: entry.error || '',
      })),
    }
  }

  function recordLlmUsage(entry) {
    if (!Array.isArray(state.llmUsage)) state.llmUsage = []
    state.llmUsage.unshift({ ...entry, at: Number(entry.at) || Date.now() })
    if (state.llmUsage.length > 1000) state.llmUsage.length = 1000
    persist()
    const summary = llmUsageSummary()
    if (!summary.exceeded) return
    if (state.costAlertMonth === summary.month) return
    state.costAlertMonth = summary.month
    persist()
    deliver({
      title: '模型成本超出预算',
      text: `本月累计 ¥${summary.cost.toFixed(2)}，已超过预算 ¥${summary.budget.toFixed(2)}。可在「设置 → 模型成本」里调整预算或单价。`,
    }).catch(() => {})
  }

  const llm = createLlmRunner(ctx, {
    record: recordLlmUsage,
    prices: () => state.settings?.cost?.prices || {},
  })

  taskEngine.registerType(
    createFlowType({
      getState: () => state,
      persist,
      sources,
      scanAll,
      llm,
      refreshMarket,
    }),
  )

  taskEngine.registerType(
    createIntradayType({
      getState: () => state,
      persist,
      sources,
      scanAll,
    }),
  )

  taskEngine.registerType(
    createLlmTaskType({
      getState: () => state,
      persist,
      sources,
      scanAll,
      llm,
      refreshMarket,
    }),
  )

  const traderEngine = createTraderEngine({
    getState: () => state,
    persist,
    sources,
    llm,
    refreshMarket,
  })

  /**
   * 选股模块的两个定时任务类型。旧实现是插件里自己起一个 60 秒心跳判断 15:10 /
   * 15:25，问题是看不见、改不了、失败后只能靠 lastFailAt 冷却。改成任务后：
   * 出现在「任务」页，能改时间、能停用、能手动跑一次，失败记录也走任务历史。
   */
  const PICK_TASK_TYPES = new Set(['pick-screen', 'pick-track'])

  /** 选股报告可用的输出模板（排除只给盯盘用的）。 */
  function pickTemplates() {
    const list = (state.outputTemplates || []).filter((item) => item.enabled !== false && templateFitsTask(item, 'pick-screen'))
    if (list.some((item) => item.id === 'ot-pick')) return list
    const fallback = builtinOutputTemplates().find((item) => item.id === 'ot-pick')
    return fallback ? [normalizeOutputTemplate({ ...fallback, updatedAt: 0 }), ...list] : list
  }

  function pickTemplate(id) {
    const wanted = String(id || 'ot-pick')
    const found = (state.outputTemplates || []).find((item) => item.id === wanted) || builtinOutputTemplates().find((item) => item.id === wanted)
    const fallback = { id: 'ot-pick', name: '选股报告', scope: 'pick', taskTypes: ['pick-screen'] }
    if (!found) return normalizeOutputTemplate(fallback)
    return normalizeOutputTemplate(templateFitsTask(found, 'pick-screen') ? found : fallback)
  }

  /** 把一批结果整理成输出模板需要的数据形状。 */
  function pickRenderData(batch) {
    const funnel = Array.isArray(batch.funnel) ? batch.funnel : []
    const funnelLines = [
      `池 ${batch.poolSize} → 通过门槛 ${batch.candidateCount} → 精筛 ${batch.enrichedCount} → 入选 ${batch.members.length}`,
    ]
    const killed = funnel
      .filter((item) => Number(item.count) > 0)
      .sort((a, b) => Number(b.count) - Number(a.count))
      .slice(0, 5)
      .map((item) => `${item.label} ${item.count}`)
    if (killed.length) funnelLines.push(`主要淘汰：${killed.join(' · ')}`)
    const rawNotes = [...(batch.warnings || [])]
    if (batch.review && batch.review.status === 'degraded') rawNotes.push(`模型复核降级：${batch.review.reason}`)
    if (batch.review && batch.review.notes) rawNotes.push(batch.review.notes)
    // 同一条兜底提示可能在漏斗、复核、警告里各来一次，去重后只留一行
    const notes = [...new Set(rawNotes.map((line) => String(line).trim()).filter(Boolean))]
    return {
      title: `盘后选股 · ${batch.tradeDate}`,
      summary: `${batch.presetNames.join(' / ')} · 入选 ${batch.members.length} 只 · 市场 ${(batch.marketIds || []).join('/')}`,
      time: new Date(batch.at).toLocaleString('zh-CN', { hour12: false }),
      source: '东财/新浪行情',
      funnelLines,
      pickRows: batch.members.map((member) => ({
        rank: member.rank,
        name: member.name,
        code: member.code,
        entryPrice: member.entryPrice,
        entryChangePct: member.entryChangePct,
        presetName: member.presetName,
        score: member.score,
        reasons: member.reasons || [],
        pitch: member.pitch || member.llmReason || '',
      })),
      notes,
      meta: `批次 ${batch.id} · 规则 ${batch.presetNames.join('/')} · 数据来自公开行情接口，仅供研究参考`,
    }
  }

  taskEngine.registerType({
    id: 'pick-screen',
    label: '盘后选股',
    description: '按启用的选股规则跑一批，结果写入批次列表',
    // 产出挂在批次上，不再重复进「盯盘报告中心」
    hideFromCenter: true,
    params: () => {
      const rules = pickRules()
      const cfg = picksSettings()
      return [
        {
          key: 'presetIds',
          label: '选股规则',
          type: 'multiselect',
          options: rules.map((rule) => ({ value: rule.id, label: `${rule.name} v${rule.version}` })),
          default: rules.filter((rule) => rule.enabled !== false).map((rule) => rule.id),
          hint: '只在「选股 · 规则」页启用的规则里挑，停用的不会出现在这里',
        },
        {
          key: 'markets',
          label: '市场范围',
          type: 'multiselect',
          options: MARKETS.map((item) => ({ value: item.id, label: `${item.short || item.label} ±${item.limitPct}%` })),
          default: Array.isArray(cfg.markets) && cfg.markets.length ? cfg.markets : MARKETS.map((item) => item.id),
        },
        { key: 'limit', label: '入选数量', type: 'number', default: cfg.limit || DEFAULT_LIMIT, hint: '1~30 只' },
        { key: 'conceptOnly', label: '只看热门概念', type: 'boolean', default: cfg.conceptOnly === true },
        { key: 'excludeBearish', label: '弱势行情只留抗跌', type: 'boolean', default: cfg.excludeBearish !== false },
        {
          key: 'templateId',
          label: '报告模板',
          type: 'select',
          options: pickTemplates().map((item) => ({ value: item.id, label: item.name })),
          default: cfg.templateId || 'ot-pick',
        },
      ]
    },
    async run(task) {
      const cfg = picksSettings()
      if (cfg.lastRunDay === localDate(new Date())) {
        return { quiet: true, title: '盘后选股', summary: '今天已经跑过一批，跳过' }
      }
      const params = task.params || {}
      const result = await runPicks({
        trigger: 'auto',
        presetIds: Array.isArray(params.presetIds) ? params.presetIds : undefined,
        markets: Array.isArray(params.markets) ? params.markets : undefined,
        limit: Number(params.limit) || undefined,
        conceptOnly: params.conceptOnly === undefined ? undefined : params.conceptOnly === true,
        excludeBearish: params.excludeBearish === undefined ? undefined : params.excludeBearish !== false,
        templateId: params.templateId,
      })
      const batch = result.batch
      if (!batch) {
        // Nothing picked: keep the day's slot open and stay quiet instead of
        // reporting an empty batch; the later fallback slots will retry.
        const reason = (result.warnings || [])[0] || ''
        return {
          quiet: true,
          title: '盘后选股',
          summary: reason ? `本批 0 只入选（${reason}），稍后时段会重试` : '本批 0 只入选，稍后时段会重试',
        }
      }
      // 报告在 saveBatch 里按任务绑定的模板渲染并挂在批次上，这里只取回来交给任务引擎
      const report = batch.report || {}
      return {
        batchId: batch.id,
        batchDate: batch.tradeDate,
        title: report.title || `盘后选股 · ${batch.tradeDate}`,
        summary: report.summary || `入选 ${batch.members.length} 只`,
        sections: report.sections || [],
        output: report.output || '',
        pushText: report.pushText || pickPushText(batch, batch.members.filter((member) => member.isNew)),
      }
    },
  })

  taskEngine.registerType({
    id: 'pick-track',
    label: '批次跟踪',
    description: '把在建批次的收盘价补齐并重算评分',
    hideFromCenter: true,
    params: [],
    async run() {
      const result = await trackPicks()
      const batches = result.batches || []
      const tracked = Number(result.tracked) || 0
      const settled = batches.filter((item) => item.settled).length
      if (!tracked && !settled) {
        const why = batches.map((item) => item.skipped).filter(Boolean)[0] || 'already-tracked'
        let summary = '没有需要更新的批次'
        if (why === 'no-new-bar') summary = '今天收盘价还没发布，等下一轮'
        else if (why === 'closed') summary = '没有在建批次'
        else if (why === 'missing') summary = '批次不存在'
        return { quiet: true, title: '批次跟踪', summary }
      }
      const lines = batches
        .filter((item) => item.tracked > 0 || item.settled)
        .map((item) => {
          const bits = [`D+${item.days}`]
          if (item.tracked > 0) bits.push(`补记 ${item.tracked} 天`)
          if (item.settled) bits.push('结算当日收盘')
          return `${bits.join(' · ')} · ${item.id}`
        })
      const summary = [tracked ? `补记 ${tracked} 天` : '', settled ? `结算 ${settled} 个批次` : ''].filter(Boolean).join(' · ')
      return {
        title: `批次跟踪 · ${summary}`,
        summary,
        sections: [{ heading: '明细', lines }],
      }
    },
  })

  /**
   * Built-in rule sets, agents and output templates live in code; persisted
   * copies only carry user edits. When a release adds rule kinds or output
   * sections, merge them into the persisted built-in records so existing tasks
   * pick the additions up without a manual reset.
   */
  function upgradeBuiltinEntities() {
    let changed = false
    const sets = new Map(builtinRuleSets().map((item) => [item.id, item]))
    for (const set of state.ruleSets || []) {
      if (!set.builtin) continue
      const fresh = sets.get(set.id)
      if (!fresh) continue
      const kinds = new Set((set.rules || []).map((rule) => rule.kind))
      const missing = (fresh.rules || []).filter((rule) => !kinds.has(rule.kind))
      if (missing.length) {
        set.rules = [...(set.rules || []), ...missing]
        changed = true
      }
    }

    const agents = new Map(builtinAgents().map((item) => [item.id, item]))
    for (const agent of state.agents || []) {
      if (!agent.builtin) continue
      const fresh = agents.get(agent.id)
      if (!fresh) continue
      if (String(agent.prompt || '').includes('{{sector}}')) continue
      agent.prompt = fresh.prompt
      agent.system = fresh.system
      agent.discipline = fresh.discipline
      changed = true
    }

    // Older releases shipped 1600-token budgets for the built-in agents, which
    // truncate long intraday prompts on reasoning models. Raise only records that
    // still sit at the old defaults so manual tuning is preserved.
    for (const agent of state.agents || []) {
      if (!agent.builtin) continue
      const fresh = agents.get(agent.id)
      if (!fresh) continue
      const current = Number(agent.maxTokens)
      const legacyBudget = current === 1600 || current === 2000 || current === 700
      if (legacyBudget && fresh.maxTokens > current) {
        agent.maxTokens = fresh.maxTokens
        changed = true
      }
    }

    const templates = new Map(builtinOutputTemplates().map((item) => [item.id, item]))
    for (const template of state.outputTemplates || []) {
      if (!template.builtin) continue
      const fresh = templates.get(template.id)
      if (!fresh) continue
      const sections = Array.isArray(template.sections) ? [...template.sections] : []
      const added = fresh.sections.filter((id) => !sections.includes(id))
      if (!added.length) continue
      for (const id of added) {
        const at = fresh.sections.indexOf(id)
        const next = fresh.sections.slice(at + 1).find((candidate) => sections.includes(candidate))
        sections.splice(next ? sections.indexOf(next) : sections.length, 0, id)
      }
      template.sections = sections
      changed = true
    }

    return changed
  }

  /**
   * WorkBuddy「盯盘助手」is two tasks now: the deterministic rule engine and
   * the model-driven one. Both start from the same five key slots and can be
   * edited independently (schedule, thresholds, prompt, model).
   */
  function ensureDefaultTasks() {
    // A failed load falls back to defaultState(); writing that back would wipe
    // the user's real file. Leave the file untouched so the corrupt-copy can be
    // repaired manually instead.
    if (loadStateFailure()) {
      console.warn('[stock-watch] skip default task seeding because state load failed:', loadStateFailure())
      return
    }
    state.tasks = state.tasks || []
    let touched = upgradeBuiltinEntities()

    // Migrate pre-pipeline tasks: rule tasks run the built-in rule set, model
    // tasks run the built-in trader agent.
    for (const task of state.tasks) {
      if (!task.schedule || typeof task.schedule !== 'object') {
        task.schedule = normalizeSchedule(null, task.cron)
        touched = true
      }
      if (task.id === 'task-intraday-watch' && task.name === '盯盘助手') {
        task.name = '盯盘助手 · 规则'
        touched = true
      }
      if (!PICK_TASK_TYPES.has(task.type) && !task.pipeline) {
        const agentMode = task.type === 'llm-watch' || Boolean(task.prompt)
        task.pipeline = normalizePipeline({
          analyze: { mode: agentMode ? 'agent' : 'rule', agentId: agentMode ? 'agent-trader' : '', ruleSetId: agentMode ? '' : 'rs-intraday' },
          output: { templateId: agentMode ? 'ot-html' : 'ot-markdown', html: true },
        })
        task.type = 'flow'
        touched = true
      } else if (task.type !== 'flow' && !PICK_TASK_TYPES.has(task.type)) {
        task.type = 'flow'
        touched = true
      }
    }

    // 播报类输出随自选数量增长，3200 的 maxTokens 在 13 只自选时必然截断。
    // 只对「交易员」智能体做一次性抬升（用户手动调到更大的值不会被改小）。
    {
      const trader = (state.agents || []).find((agent) => agent.id === 'agent-trader')
      if (trader && Number(trader.maxTokens || 0) < 6000) {
        trader.maxTokens = 6000
        touched = true
      }
    }

    // 老版本的「盯盘助手 · 大模型」把多角色超时设成了 45s，合成结论要输出数千 token
    // 的 JSON，必然被 abort。这里把它的多角色/合成预算抬到 120s（只迁移旧值，不覆盖用户手动调大过的）。
    {
      const llmTask = state.tasks.find((task) => task.id === 'task-llm-watch')
      const multi = llmTask?.pipeline?.analyze?.multi
      if (multi) {
        const timeout = Number(multi.timeoutMs) || 0
        if (timeout < 90_000) {
          multi.timeoutMs = 120_000
          touched = true
        }
        const budget = Number(multi.budgetTokens) || 0
        if (budget < 6_000) {
          multi.budgetTokens = 6_000
          touched = true
        }
      }
    }

    if (!state.tasks.some((task) => task.id === 'task-intraday-watch')) {
      state.tasks.push(
        taskEngine.normalizeTask({
          id: 'task-intraday-watch',
          name: '盯盘助手 · 规则',
          type: 'flow',
          cron: '*/10 9-15 * * 1-5',
          schedule: { mode: 'times', times: ['09:40', '10:30', '13:10', '14:30', '15:40'], days: 'trading' },
          pipeline: {
            collect: { blocks: ['quotes', 'indices', 'breadth', 'market', 'technical'] },
            analyze: { mode: 'rule', ruleSetId: 'rs-intraday', agentId: '' },
            output: { templateId: 'ot-markdown', html: true },
          },
          outputs: ['panel', 'push', 'file'],
          enabled: true,
        }),
      )
      touched = true
    }
    if (!state.tasks.some((task) => task.id === 'task-llm-watch')) {
      const fallback = llm.defaultSelection()
      state.tasks.push(
        taskEngine.normalizeTask({
          id: 'task-llm-watch',
          name: '盯盘助手 · 大模型',
          type: 'flow',
          cron: '0 9 * * 1-5',
          schedule: { mode: 'times', times: ['09:40', '10:30', '13:10', '14:30', '15:40'], days: 'trading' },
          pipeline: {
            collect: { blocks: ['quotes', 'indices', 'breadth', 'market'] },
            analyze: { mode: 'agent', agentId: 'agent-trader', ruleSetId: '' },
            output: { templateId: 'ot-html', html: true },
          },
          provider: fallback?.provider || '',
          model: fallback?.model || '',
          outputs: ['panel', 'push', 'file'],
          enabled: false,
        }),
      )
      touched = true
    }
    if (!state.tasks.some((task) => task.id === 'task-pick-screen')) {
      state.tasks.push(
        taskEngine.normalizeTask({
          id: 'task-pick-screen',
          name: '盘后选股',
          type: 'pick-screen',
          cron: '10 15 * * 1-5',
          schedule: { mode: 'times', times: ['15:10', '16:00', '17:30'], days: 'trading' },
          outputs: ['panel', 'push'],
          enabled: picksSettings().auto !== false,
        }),
      )
      touched = true
    }
    if (!state.tasks.some((task) => task.id === 'task-pick-track')) {
      state.tasks.push(
        taskEngine.normalizeTask({
          id: 'task-pick-track',
          name: '批次跟踪',
          type: 'pick-track',
          cron: '25 15 * * 1-5',
          schedule: { mode: 'times', times: ['15:25', '16:05', '17:35'], days: 'trading' },
          outputs: ['panel'],
          enabled: true,
        }),
      )
      touched = true
    }
    // 一次性的时段扩写：15:10 这种单点任务错过就没了，补 16:00 / 17:30 两个
    // 兜底时段（任务内部按 lastRunDay 去重，跑过就静默跳过，不重复出票）。
    if (!picksSettings().tasksExpanded) {
      const expand = (id, times) => {
        const task = state.tasks.find((item) => item.id === id)
        if (!task) return false
        task.schedule = normalizeSchedule({ mode: 'times', times, days: 'trading' }, task.cron)
        return true
      }
      expand('task-pick-screen', ['15:10', '16:00', '17:30'])
      expand('task-pick-track', ['15:25', '16:05', '17:35'])
      picksSettings().tasksExpanded = true
      touched = true
    }
    if (touched) {
      state.tasks = state.tasks.map((task) => taskEngine.normalizeTask(task))
      persist()
    }
  }
  ensureDefaultTasks()

  // Built-in virtual traders are seeded once; deleting one keeps it deleted.
  function ensureDefaultTraders() {
    if (loadStateFailure()) return
    if (seedBuiltinTraders(state, llm.defaultSelection())) persist()
  }
  ensureDefaultTraders()

  const anomalyMonitor = createAnomalyMonitor({
    getState: () => state,
    persist,
    sources,
    deliver,
  })

  function withBoards(previous, market) {
    if (!market) return previous
    const boards = Array.isArray(market.topBoards) ? market.topBoards : []
    const prev = previous && Array.isArray(previous.topBoards) ? previous.topBoards : []
    const closed = boardMarketClosed()
    if (boards.length === 0 && prev.length > 0) {
      const at = (previous && previous.topBoardsAt) || (previous && previous.updatedAt) || 0
      return {
        ...market,
        topBoards: prev,
        topBoardsStale: closed || !at || at < boardSessionStart(),
        topBoardsAt: at || Date.now(),
      }
    }
    return {
      ...market,
      topBoardsStale: boards.length ? closed : false,
      topBoardsAt: boards.length ? Date.now() : (previous && previous.topBoardsAt) || null,
    }
  }

  /** Recompute the "closed data" label without touching the fetch timestamp. */
  function relabelBoards(previous) {
    if (!previous || !Array.isArray(previous.topBoards) || previous.topBoards.length === 0) return previous
    const at = previous.topBoardsAt || previous.updatedAt || 0
    return {
      ...previous,
      topBoardsStale: boardMarketClosed() || !at || at < boardSessionStart(),
    }
  }

  async function refreshMarket() {
    const market = await loadMarket(sources).catch(() => null)
    const merged = withBoards(state.market, market)
    if (merged) {
      state.market = merged
      persist()
    }
    return merged || state.market
  }

  function marketFor(kind) {
    if (kind === 'us') return state.market?.us
    if (kind === 'hk') return state.market?.hk
    return state.market
  }

  function benchmarkFor(kind) {
    if (!state.market) return null
    const targetSecid = kind === 'us' ? '100.IXIC' : kind === 'hk' ? '124.HSTECH' : '1.000001'
    const index = (state.market.indices || []).find((entry) => entry.secid === targetSecid)
    return index ? index.price : null
  }

  async function reviewHistory(days = 7) {
    const windowDays = Math.max(1, Math.min(90, Number(days) || 7))
    const cutoff = Date.now() - windowDays * 86_400_000
    const records = (state.history || [])
      .filter((entry) => entry.at >= cutoff && entry.price && entry.bench)
      .map((entry) => ({
        ...entry,
        secid: entry.secid || findStock(entry.code)?.secid || null,
        date: entry.date || localDate(new Date(entry.at)),
      }))
      .filter((entry) => entry.secid)
    if (records.length === 0) return { total: 0, windows: {}, actions: {}, records: [] }

    const codes = [...new Set(records.map((entry) => entry.secid))]
    const barsByCode = new Map()
    await mapLimit(codes, 3, async (secid) => {
      const kind = records.find((entry) => entry.secid === secid)?.kind || 'astock'
      const result = await cached(`review:kline:${secid}`, 30 * 60_000, () =>
        sources.kline({ secid, kind }, 120),
      ).catch(() => ({ bars: [] }))
      barsByCode.set(secid, result.bars || [])
    })
    const [aBars, hkBars, usBars] = await Promise.all([
      cached('review:bench:astock', 30 * 60_000, () => sources.klineSecid('1.000001', 120)).catch(() => ({ bars: [] })),
      cached('review:bench:hk', 30 * 60_000, () => sources.klineSecid('124.HSTECH', 120)).catch(() => ({ bars: [] })),
      cached('review:bench:us', 30 * 60_000, () => sources.klineSecid('100.IXIC', 120)).catch(() => ({ bars: [] })),
    ])
    return reviewRecords({
      records,
      barsByCode,
      bench: { astock: aBars.bars || [], hk: hkBars.bars || [], us: usBars.bars || [] },
      windows: [1, 3, 5],
    })
  }

  async function reportForRun(runId, force = false) {
    const run = (state.taskRuns || []).find((entry) => entry.id === runId)
    if (!run) throw new Error('运行记录不存在')
    if (run.status === 'error') throw new Error('该次运行失败，没有可复盘的结论')
    const saved = state.reportAnalysis?.[runId]
    if (saved && !force && Date.now() - (Number(saved.at) || 0) < 30 * 60_000) return saved.analysis
    const analysis = await analyzeRun(run, { state, sources })
    state.reportAnalysis = state.reportAnalysis || {}
    state.reportAnalysis[runId] = { at: Date.now(), analysis }
    persist()
    return analysis
  }

  async function reportStats({ days = 30, taskId = '', limit = 40, force = false } = {}) {
    const windowDays = Math.max(1, Math.min(90, Number(days) || 30))
    const cutoff = Date.now() - windowDays * 86_400_000
    const runs = (state.taskRuns || [])
      .filter((run) => Number(run.at) >= cutoff && (!taskId || run.taskId === taskId))
      .filter((run) => run.status === 'ok' || (run.status == null && run.ok === true))
      .filter((run) => (Array.isArray(run.decisions) && run.decisions.length > 0) || looksLikeDecisions(run.output))
      .slice(0, Math.max(1, Math.min(60, Number(limit) || 40)))
    const analyses = []
    const shared = new Map()
    let skipped = 0
    for (const run of runs) {
      try {
        const saved = state.reportAnalysis?.[run.id]
        const analysis =
          saved && !force && Date.now() - (Number(saved.at) || 0) < 30 * 60_000
            ? saved.analysis
            : await analyzeRun(run, { state, sources, cache: shared })
        analyses.push(analysis)
      } catch {
        skipped += 1
      }
    }
    return {
      stats: summarizeReports(analyses),
      runs: runs.map((run) => ({
        id: run.id,
        taskId: run.taskId,
        taskName: run.taskName,
        at: run.at,
        title: run.title,
        summary: run.summary,
        trigger: run.trigger,
        status: run.status,
      })),
      scanned: runs.length,
      analyzed: analyses.length,
      skipped,
      days: windowDays,
      execution: tradeStats(state.portfolio),
      analyzedAt: Date.now(),
    }
  }

  const backtestCache = new Map()

  async function backtestFor(ruleSetId, days) {
    const id = String(ruleSetId || '').trim() || 'rs-intraday'
    const ruleSet = (state.ruleSets || []).find((item) => item.id === id)
    if (!ruleSet) throw new Error('找不到该规则集')
    const span = Math.max(30, Math.min(Number(days) || BACKTEST_DAYS, 400))
    const key = [id, span, (state.stocks || []).length].join('|')
    const cached = backtestCache.get(key)
    if (cached && Date.now() - cached.at < 10 * 60_000) return cached.value
    const started = Date.now()
    const series = await loadSeries({ state, sources, days: span, bars: barStore })
    const result = replayRuleSet({
      ruleSet,
      stocks: series.stocks,
      barsByCode: series.barsByCode,
      benchBars: series.benchBars,
      days: span,
    })
    const value = {
      ...result,
      benchSecid: series.benchSecid,
      requested: series.stocks.length,
      loaded: Object.keys(series.barsByCode).length,
      ms: Date.now() - started,
    }
    backtestCache.set(key, { at: Date.now(), value })
    return value
  }

  const backtestReports = () => path.join(dataDir(), 'backtests')

  function saveBacktestReport(meta, report) {
    const dir = backtestReports()
    mkdirSync(dir, { recursive: true })
    writeFileSync(path.join(dir, meta.id + '.json'), JSON.stringify({ meta, report }), 'utf8')
    const files = readdirSync(dir).filter((name) => name.endsWith('.json')).sort().reverse()
    for (const name of files.slice(20)) rmSync(path.join(dir, name), { force: true })
    return meta
  }

  function listBacktestReports() {
    const dir = backtestReports()
    if (!existsSync(dir)) return []
    const runs = []
    for (const name of readdirSync(dir).filter((item) => item.endsWith('.json')).sort().reverse().slice(0, 20)) {
      try {
        const parsed = JSON.parse(readFileSync(path.join(dir, name), 'utf8'))
        if (parsed && parsed.meta) runs.push(parsed.meta)
      } catch {
        // ignore a broken report file
      }
    }
    return runs
  }

  function readBacktestReport(id) {
    const safe = String(id || '').trim()
    if (!/^bt-[a-z0-9-]+$/i.test(safe)) throw new Error('回测记录标识无效')
    const file = path.join(backtestReports(), safe + '.json')
    if (!existsSync(file)) throw new Error('找不到该回测记录')
    return JSON.parse(readFileSync(file, 'utf8'))
  }

  async function portfolioBacktest(body) {
    const options = body && typeof body === 'object' ? body : {}
    const stockPool = (state.stocks || []).filter((stock) => stock && stock.code && stock.secid)
    const codes = Array.isArray(options.codes) ? options.codes.map(String).filter(Boolean) : []
    const selected = codes.length ? stockPool.filter((stock) => codes.includes(stock.code)) : stockPool
    if (!selected.length) throw new Error('自选股为空，先在自选页添加标的')
    const strategyDef = listPortfolioStrategies().find((item) => item.id === options.strategyId)
    if (!strategyDef) throw new Error('找不到该回测策略')
    const cfg = normalizePortfolioSettings(options.settings)
    let ruleSet = null
    if (strategyDef.id === 'rule-set') {
      const wanted = String(options.ruleSetId || '').trim()
      ruleSet = (state.ruleSets || []).find((item) => item.id === wanted)
        || (state.ruleSets || []).find((item) => item.id === 'rs-intraday')
        || (state.ruleSets || [])[0]
        || null
      if (!ruleSet) throw new Error('没有可用的规则集，请先在规则集页面创建')
    }
    const span = Math.max(30, Math.min(Number(options.days) || BACKTEST_DAYS, 400))
    const started = Date.now()
    const series = await loadSeries({ state, sources, days: span, bars: barStore, stocks: selected })
    const dateSet = new Set()
    for (const bar of series.benchBars || []) dateSet.add(bar.date)
    for (const list of Object.values(series.barsByCode || {})) {
      for (const bar of list || []) dateSet.add(bar.date)
    }
    const allDates = [...dateSet].sort()
    const windowDates = allDates.slice(-span)
    const fromDate = String(options.from || '').trim() || windowDates[0] || ''
    const toDate = String(options.to || '').trim() || windowDates[windowDates.length - 1] || ''
    const result = runPortfolioBacktest({
      stocks: series.stocks,
      barsByCode: series.barsByCode,
      benchBars: series.benchBars,
      strategyId: strategyDef.id,
      params: options.params,
      settings: cfg,
      ruleSet,
      from: fromDate,
      to: toDate,
    })
    if (result && result.empty) throw new Error(result.reason || '回测数据不足')
    const meta = {
      id: 'bt-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      at: Date.now(),
      strategyId: strategyDef.id,
      strategyName: strategyDef.name,
      params: result?.strategy?.params || {},
      settings: cfg,
      days: span,
      from: fromDate,
      to: toDate,
      codes: selected.map((stock) => stock.code),
      benchSecid: series.benchSecid || '1.000001',
      benchName: result?.benchmark?.name || '',
      requested: series.stocks.length,
      loaded: Object.keys(series.barsByCode || {}).length,
      trades: Array.isArray(result?.trades) ? result.trades.length : 0,
      metrics: result?.metrics || {},
      ms: Date.now() - started,
      warnings: Array.isArray(result?.warnings) ? result.warnings.slice(0, 8) : [],
    }
    saveBacktestReport(meta, result)
    return { meta, report: result }
  }

  async function syncBars(body) {
    const options = body && typeof body === 'object' ? body : {}
    const limit = Math.max(60, Math.min(Number(options.limit) || 520, 520))
    const force = options.force === true
    const pool = (state.stocks || []).filter((stock) => stock && stock.secid)
    const codes = Array.isArray(options.codes) ? options.codes.map(String) : []
    const selected = codes.length ? pool.filter((stock) => codes.includes(stock.code)) : pool
    const results = []
    for (const stock of selected) {
      try {
        const record = await barStore.ensure(stock.secid, {
          limit,
          force,
          meta: { code: stock.code, name: stock.name, kind: stock.kind, market: stock.market },
        })
        results.push({
          code: stock.code,
          bars: record.bars.length,
          updatedAt: record.updatedAt,
          cached: Boolean(record.cached),
          stale: Boolean(record.stale),
          error: record.error || '',
        })
      } catch (error) {
        results.push({ code: stock.code, bars: 0, error: error instanceof Error ? error.message : String(error) })
      }
    }
    return { results, status: barStore.status() }
  }

  async function liveStatsFor(ruleSetId, taskId) {
    const cutoff = Date.now() - 120 * 864e5
    const runs = (state.taskRuns || [])
      .filter((run) => run && run.status === 'ok' && Number(run.at) >= cutoff)
      .filter((run) => (taskId ? run.taskId === taskId : true))
      .filter((run) => {
        const used = run.ruleSetId || run.orchestration?.ruleSetId || ''
        return ruleSetId ? used === ruleSetId : true
      })
      .filter((run) => Array.isArray(run.decisions) && run.decisions.length)
      .slice(0, 80)
    if (!runs.length) return { runs: 0, judged: 0, windows: {}, byAction: [] }
    const series = await loadSeries({ state, sources, days: 160, bars: barStore })
    const judgedRuns = runs.map((run) =>
      judgeLiveDecisions({
        at: run.at,
        decisions: run.decisions,
        barsByCode: series.barsByCode,
        benchBars: series.benchBars,
      }),
    )
    const windows = {}
    for (const window of BACKTEST_WINDOWS) windows[window] = { judged: 0, hit: 0, excess: 0 }
    const actions = new Map()
    for (const judged of judgedRuns) {
      for (const row of judged.rows) {
        for (const window of BACKTEST_WINDOWS) {
          const cell = row.windows[window]
          if (!cell) continue
          windows[window].judged += 1
          if (cell.hit) windows[window].hit += 1
          windows[window].excess += cell.excess || 0
        }
        const cell = row.windows[1]
        if (!cell) continue
        const entry = actions.get(row.action) || { action: row.action, judged: 0, hit: 0, excess: 0 }
        entry.judged += 1
        if (cell.hit) entry.hit += 1
        entry.excess += cell.excess || 0
        actions.set(row.action, entry)
      }
    }
    const shape = (entry) => ({
      judged: entry.judged,
      hit: entry.hit,
      rate: entry.judged ? Math.round((entry.hit / entry.judged) * 1000) / 10 : null,
      avgExcess: entry.judged ? Math.round((entry.excess / entry.judged) * 100) / 100 : null,
    })
    return {
      runs: runs.length,
      judged: windows[1].judged,
      from: runs.length ? Math.min(...runs.map((run) => Number(run.at))) : null,
      windows: Object.fromEntries(BACKTEST_WINDOWS.map((window) => [window, shape(windows[window])])),
      byAction: [...actions.values()].map((entry) => ({ action: entry.action, ...shape(entry) })),
    }
  }

  async function picksOutOfSample() {
    const list = await pickStore.listBatches({ status: 'all', limit: 40 })
    const totals = new Map([5, 10].map((window) => [window, { batches: 0, judged: 0, hit: 0, excess: 0 }]))
    let used = 0
    for (const summary of list) {
      const batch = await pickStore.readBatch(summary.id).catch(() => null)
      const windows = batch?.scorecard?.windows || {}
      let touched = false
      for (const window of [5, 10]) {
        const cell = windows[window]
        if (!cell || !cell.judged) continue
        const entry = totals.get(window)
        entry.batches += 1
        entry.judged += cell.judged
        entry.hit += cell.hit
        entry.excess += (cell.excess || 0) * cell.judged
        touched = true
      }
      if (touched) used += 1
    }
    return {
      batches: used,
      stored: list.length,
      tracking: list.filter((item) => item.status === 'tracking').length,
      windows: Object.fromEntries(
        [5, 10].map((window) => {
          const entry = totals.get(window)
          return [
            window,
            {
              batches: entry.batches,
              judged: entry.judged,
              hit: entry.hit,
              rate: entry.judged ? Math.round((entry.hit / entry.judged) * 1000) / 10 : null,
              avgExcess: entry.judged ? Math.round((entry.excess / entry.judged) * 100) / 100 : null,
            },
          ]
        }),
      ),
    }
  }

  function promptCandidates(entry) {
    const system = String(entry.system || '')
    const seen = new Map()
    const push = (prompt, at, note, score, preferred) => {
      const version = promptVersion({ provider: entry.provider, model: entry.model, system, prompt })
      if (!prompt || seen.has(version)) return
      seen.set(version, {
        version,
        prompt,
        at: Number(at) || 0,
        note: String(note || ''),
        score: typeof score === 'number' ? score : null,
        preferred: preferred === true,
      })
    }
    for (const item of entry.promptHistory || []) {
      if (item.version) {
        if (!seen.has(item.version)) {
          seen.set(item.version, {
            version: item.version,
            prompt: String(item.after || ''),
            at: Number(item.at) || 0,
            note: String(item.note || ''),
            score: typeof item.score === 'number' ? item.score : null,
            preferred: entry.preferredPromptVersion === item.version,
            before: String(item.before || ''),
          })
        }
      } else {
        push(item.after, item.at, item.note, item.score, entry.preferredPromptVersion)
      }
      // The "before" text is the previous version and must stay addressable so
      // a manual edit can be rolled back as well.
      if (item.before) push(item.before, item.at - 1, item.note ? item.note + '（前）' : '', item.score, false)
    }
    push(
      entry.prompt,
      entry.updatedAt,
      '当前版本',
      null,
      entry.preferredPromptVersion === promptVersion({ provider: entry.provider, model: entry.model, system, prompt: entry.prompt }),
    )
    return [...seen.values()].sort((a, b) => b.at - a.at)
  }

  async function promptStatsFor({ days = 90, agentId = '' } = {}) {
    const span = Math.max(1, Math.min(Number(days) || 90, 365))
    const cutoff = Date.now() - span * 864e5
    const runs = (state.taskRuns || [])
      .filter((run) => run && run.status === 'ok' && run.promptVersion && Number(run.at) >= cutoff)
      .filter((run) => (agentId ? run.agentId === agentId : true))
      .slice(0, 200)

    const versions = new Map()
    for (const agent of state.agents || []) {
      for (const item of promptCandidates(agent)) {
        const entry = versions.get(item.version) || {
          version: item.version,
          score: null,
          at: item.at,
          sources: [],
          runs: 0,
          quiet: 0,
          judged: 0,
          hit: 0,
          excess: 0,
        }
        if (item.score !== null && (entry.score === null || item.at >= entry.at)) entry.score = item.score
        entry.at = Math.max(entry.at, item.at)
        if (!entry.sources.includes(agent.name)) entry.sources.push(agent.name)
        if (!entry.agents) entry.agents = []
        if (!entry.agents.some((ref) => ref.id === agent.id)) {
          entry.agents.push({ id: agent.id, name: agent.name, preferred: agent.preferredPromptVersion === item.version })
        }
        versions.set(item.version, entry)
      }
    }

    if (runs.length) {
      const series = await loadSeries({ state, sources, days: 160, bars: barStore })
      for (const run of runs) {
        const key = run.promptVersion
        const entry = versions.get(key) || {
          version: key,
          score: null,
          at: run.at,
          sources: [],
          runs: 0,
          quiet: 0,
          judged: 0,
          hit: 0,
          excess: 0,
        }
        entry.runs += 1
        if (run.quiet) entry.quiet += 1
        entry.at = Math.max(entry.at, Number(run.at) || 0)
        const judged = judgeLiveDecisions({
          at: run.at,
          decisions: run.decisions || [],
          barsByCode: series.barsByCode,
          benchBars: series.benchBars,
        })
        for (const row of judged.rows) {
          const cell = row.windows[1]
          if (!cell) continue
          entry.judged += 1
          if (cell.hit) entry.hit += 1
          entry.excess += cell.excess || 0
        }
        versions.set(key, entry)
      }
    }

    const list = [...versions.values()]
      .map((entry) => ({
        version: entry.version,
        label: 'v' + entry.version,
        at: entry.at || null,
        score: entry.score,
        sources: entry.sources,
        runs: entry.runs,
        quiet: entry.quiet,
        judged: entry.judged,
        hit: entry.hit,
        hitRate: entry.judged ? Math.round((entry.hit / entry.judged) * 1000) / 10 : null,
        avgExcess: entry.judged ? Math.round((entry.excess / entry.judged) * 100) / 100 : null,
        agents: entry.agents || [],
      }))
      .sort((a, b) => (b.at || 0) - (a.at || 0))

    return {
      days: span,
      runs: runs.length,
      judged: list.reduce((sum, item) => sum + item.judged, 0),
      versions: list,
      agents: (state.agents || []).map((agent) => ({
        id: agent.id,
        name: agent.name,
        version: promptVersion({
          provider: agent.provider,
          model: agent.model,
          system: agent.system,
          prompt: agent.prompt,
        }),
        preferred: agent.preferredPromptVersion || '',
      })),
      preferred: (state.agents || [])
        .filter((agent) => agent.preferredPromptVersion)
        .map((agent) => ({ id: agent.id, name: agent.name, version: agent.preferredPromptVersion })),
    }
  }

  function promptTarget(kind, id) {
    const list = kind === 'task' ? state.tasks || [] : state.agents || []
    const entry = list.find((item) => item.id === id)
    if (!entry) throw new Error('找不到要修改的提示词对象')
    return { list, entry }
  }

  function keepPromptVersion(body) {
    const kind = body?.kind === 'task' ? 'task' : 'agent'
    const { list, entry } = promptTarget(kind, String(body?.id || ''))
    const version = String(body?.version || '')
    if (!version) throw new Error('缺少版本号')
    entry.preferredPromptVersion = version
    entry.updatedAt = Date.now()
    if (kind === 'task') state.tasks = list.map((item) => (item.id === entry.id ? entry : item))
    else state.agents = list.map((item) => (item.id === entry.id ? entry : item))
    persist()
    return { id: entry.id, name: entry.name, version }
  }

  function rollbackPromptVersion(body) {
    const kind = body?.kind === 'task' ? 'task' : 'agent'
    const { list, entry } = promptTarget(kind, String(body?.id || ''))
    const version = String(body?.version || '')
    const target = promptCandidates(entry).find((item) => item.version === version)
    if (!target) throw new Error('找不到该版本，可能已被清理')
    const current = promptCandidates(entry).find((item) => item.prompt === entry.prompt)
    if (current && current.version === version) return { id: entry.id, name: entry.name, version, unchanged: true }
    const history = Array.isArray(entry.promptHistory) ? entry.promptHistory : []
    entry.prompt = target.prompt
    entry.promptHistory = [
      {
        at: Date.now(),
        note: '回滚到 v' + version,
        score: target.score,
        before: String(entry.prompt || ''),
        beforeSystem: String(entry.system || ''),
        after: entry.prompt,
        version,
      },
      ...history,
    ].slice(0, 8)
    entry.updatedAt = Date.now()
    if (kind === 'task') state.tasks = list.map((item) => (item.id === entry.id ? entry : item))
    else state.agents = list.map((item) => (item.id === entry.id ? entry : item))
    persist()
    return { id: entry.id, name: entry.name, version, applied: true }
  }

  async function ledgerPicks() {
    const list = await pickStore.listBatches({ status: 'all', limit: 40 }).catch(() => [])
    const out = []
    for (const item of list) {
      const batch = await pickStore.readBatch(item.id).catch(() => null)
      const cell = batch?.scorecard?.windows?.[5]
      out.push({
        at: Number(item.at) || 0,
        count: Number(item.memberCount) || 0,
        judged: Number(cell?.judged) || 0,
        hits: Number(cell?.hit) || 0,
      })
    }
    return out
  }

  async function ledgerFor(days) {
    return buildLedger({
      runs: state.taskRuns || [],
      trades: state.portfolio?.trades || [],
      picks: await ledgerPicks(),
      days,
    })
  }

  function auditTargetFor(task) {
    const analyze = task?.pipeline?.analyze || {}
    if (analyze.mode === 'agent' && analyze.agentId) {
      const agent = (state.agents || []).find((item) => item.id === analyze.agentId)
      if (agent) return { task, agent }
    }
    return { task, agent: null }
  }

  /**
   * Apply one reviewed prompt patch. The client sends the exact "before" it
   * showed the user; a mismatch means something else edited the prompt first,
   * so the write is rejected instead of silently overwriting.
   */
  function applyPromptPatch(body) {
    const kind = body?.target?.kind === 'agent' ? 'agent' : 'task'
    const id = String(body?.target?.id || '')
    const list = kind === 'agent' ? state.agents || [] : state.tasks || []
    const entry = list.find((item) => item.id === id)
    if (!entry) throw new Error('找不到要修改的提示词对象')

    if (body?.undo === true) {
      const history = Array.isArray(entry.promptHistory) ? entry.promptHistory : []
      const last = history[0]
      if (!last) throw new Error('没有可撤销的修改')
      entry.prompt = String(last.before || '')
      entry.system = String(last.beforeSystem ?? entry.system ?? '')
      entry.promptHistory = history.slice(1)
      entry.updatedAt = Date.now()
      if (kind === 'agent') state.agents = list.map((item) => (item.id === entry.id ? entry : item))
      else state.tasks = list.map((item) => (item.id === entry.id ? entry : item))
      persist()
      return { target: { kind, id, name: entry.name }, undone: true }
    }

    const before = body?.before || {}
    const after = body?.after || {}
    if (String(entry.prompt || '') !== String(before.prompt || '') || String(entry.system || '') !== String(before.system || '')) {
      const conflict = new Error('提示词已在别处修改，请重新生成对比')
      conflict.status = 409
      throw conflict
    }
    if (String(after.prompt || '').length > 8000) throw new Error('提示词超过 8000 字上限')
    const history = Array.isArray(entry.promptHistory) ? entry.promptHistory : []
    entry.prompt = String(after.prompt || '')
    entry.system = String(after.system || entry.system || '')
    entry.promptHistory = [
      {
        at: Date.now(),
        note: String(body?.note || '审计建议'),
        score: typeof body?.score === 'number' ? body.score : null,
        before: String(before.prompt || ''),
        beforeSystem: String(before.system || ''),
        after: entry.prompt,
        version: promptVersion({
          provider: entry.provider,
          model: entry.model,
          system: entry.system,
          prompt: entry.prompt,
        }),
      },
      ...history,
    ].slice(0, 8)
    entry.updatedAt = Date.now()
    if (kind === 'agent') state.agents = list.map((item) => (item.id === entry.id ? entry : item))
    else state.tasks = list.map((item) => (item.id === entry.id ? entry : item))
    persist()
    return { target: { kind, id, name: entry.name }, applied: true, historyCount: entry.promptHistory.length }
  }

  function looksLikeDecisions(text) {
    return /(?<!\d)\d{5,6}(?!\d)/.test(String(text || '')) && /持有|加仓|减仓|回避|观望/.test(String(text || ''))
  }

  function cached(key, ttl, load) {
    const hit = cache.get(key)
    if (hit && Date.now() - hit.at < ttl) return hit.value
    const value = load()
      .then((result) => {
        if (cache.size > 400) cache.clear()
        cache.set(key, { at: Date.now(), value: Promise.resolve(result) })
        return result
      })
      .catch((error) => {
        if (cache.get(key)?.value === value) cache.delete(key)
        throw error
      })
    cache.set(key, { at: Date.now(), value })
    return value
  }

  function findStock(code) {
    return state.stocks.find((stock) => stock.code === code)
  }

  /** Health rows the Client can render: rate, latency, last error, failover. */
  function healthySources(raw) {
    const out = {}
    for (const [name, value] of Object.entries(raw || {})) {
      const health = value && typeof value === 'object' ? value : {}
      const attempts = Number(health.attempts) || 0
      const successes = Number(health.successes) || 0
      const samples = Number(health.latencySamples) || 0
      const total = Number(health.latencyTotal) || 0
      out[name] = {
        attempts,
        successes,
        failures: Math.max(0, attempts - successes),
        successRate: attempts > 0 ? Math.round((successes / attempts) * 1000) / 1000 : null,
        avgLatencyMs: samples > 0 ? Math.round(total / samples) : health.latencyMs || null,
        lastLatencyMs: Number(health.latencyMs) || null,
        consecutiveFailures: Number(health.consecutiveFailures) || 0,
        recent: Array.isArray(health.recent) ? health.recent : [],
        lastOkAt: health.lastOkAt || null,
        lastFailAt: health.lastFailAt || null,
        lastError: health.lastError || null,
        switchedTo: health.switchedTo || null,
        switchReason: health.switchReason || null,
        switchedAt: health.switchedAt || null,
      }
    }
    return out
  }

  function sourceStatus() {
    return {
      primary: state.settings.sources.primary,
      fallback: state.settings.sources.fallback,
      enabled: state.settings.sources.enabled,
      labels: SOURCE_LABELS,
      health: healthySources(state.sourceHealth),
    }
  }

  /** Settings the Client may read: the push secret never leaves the Host. */
  const SENSITIVE_FIELDS = ['secret', 'key', 'token', 'botToken']

  function maskChannel(config) {
    const out = { ...(config || {}) }
    const has = {}
    for (const field of SENSITIVE_FIELDS) {
      if (field in out) {
        has[field] = Boolean(out[field])
        out[field] = ''
      }
    }
    return { ...out, has }
  }

  /* ---------------------------------------------------------------- */
  /* Pick module                                                       */
  /* ---------------------------------------------------------------- */

  // 用函数而不是 const：ensureDefaultTasks() 在 apply() 里先于本段执行，
  // 首次安装时 state.settings.picks 还不存在，会走到默认值分支——
  // 若这里用 const 声明就会踩 TDZ（ReferenceError: Cannot access
  // 'PICK_DEFAULTS' before initialization），整个插件启动失败。
  function pickDefaults() {
    return {
      auto: true,
      conceptOnly: false,
      excludeBearish: true,
      limit: DEFAULT_LIMIT,
      markets: MARKETS.map((item) => item.id),
      presetIds: PRESETS.map((item) => item.id),
      templateId: 'ot-pick',
      exitPolicy: 'hold',
      lastRunDay: '',
      lastTrackDay: '',
    }
  }

  function picksSettings() {
    if (!state.settings.picks) state.settings.picks = pickDefaults()
    return state.settings.picks
  }

  function pickPresets() {
    return ruleList(pickRules())
  }

  /**
   * The editable rule registry. Seeded from the built-in presets on first use;
   * every edit bumps `version` and keeps the previous snapshot in `history`, so
   * a batch can always be traced back to the exact thresholds it was screened
   * with (see `batch.ruleVersions`).
   */
  function pickRules() {
    if (!Array.isArray(state.picksRules) || !state.picksRules.length) {
      state.picksRules = seedRules()
      saver.schedule()
    }
    // 内置规则会随版本增加；已存在的、或用户主动删掉的（记在 picksRuleRemoved）
    // 都不再自动补种，否则删掉的规则每次重启都会复活。
    const list = state.picksRules
    const removed = new Set(Array.isArray(state.picksRuleRemoved) ? state.picksRuleRemoved : [])
    const now = Date.now()
    let added = false
    for (const preset of PRESETS) {
      if (removed.has(preset.id)) continue
      if (list.some((rule) => String(rule.id) === String(preset.id))) continue
      list.push({ ...cloneRule(preset), version: 1, enabled: true, createdAt: now, updatedAt: now, history: [] })
      added = true
    }
    // 老规则是在新字段（amplitude / sectorTop / sectorHeatMin）之前落库的，
    // 用同一 id 的内置默认值补齐缺失的 filter 键；用户自己改过的值不动。
    let patched = false
    for (const rule of list) {
      const preset = PRESETS.find((item) => item.id === rule.id)
      if (!preset) continue
      const base = preset.filter || {}
      const merged = { ...base, ...(rule.filter || {}) }
      if (JSON.stringify(merged) !== JSON.stringify(rule.filter || {})) {
        rule.filter = merged
        patched = true
      }
    }
    if (added || patched) saver.schedule()
    return list
  }

  function enabledRules() {
    return pickRules().filter((rule) => rule.enabled !== false)
  }

  function findRule(id) {
    return pickRules().find((rule) => String(rule.id) === String(id)) || null
  }

  function replaceRule(next) {
    const list = pickRules()
    const index = list.findIndex((rule) => String(rule.id) === String(next.id))
    if (index === -1) list.push(next)
    else list[index] = next
    saver.schedule()
    return next
  }

  async function resolveBenchmark() {
    const secids = BENCHMARKS.map((item) => item.secid)
    const quotes = await sources.indices(secids).catch(() => new Map())
    const bench = {}
    for (const item of BENCHMARKS) {
      const quote = quotes.get(item.secid)
      let at = Number.isFinite(quote?.price) ? quote.price : null
      if (!Number.isFinite(at)) {
        const result = await sources.klineSecid(item.secid, 5).catch(() => ({ bars: [] }))
        const bars = result.bars || []
        at = bars.length ? bars[bars.length - 1].close : null
      }
      bench[item.id] = { name: item.name, secid: item.secid, at: Number.isFinite(at) ? at : null }
    }
    return bench
  }

  let pickRun = null
  let pickTrack = null
  const pickPreviews = new Map()

  function resolveSelection(params = {}) {
    const cfg = picksSettings()
    const rules = enabledRules()
    const wanted = Array.isArray(params.presetIds) ? params.presetIds : cfg.presetIds
  // 任务里显式清空规则时不要偷偷回退成全选
  if (Array.isArray(params.presetIds) && !params.presetIds.length) throw new Error('请至少选择一个选股规则')
    // A rule that was disabled (or deleted) simply drops out of the selection;
    // the自动 path falls back to every enabled rule when nothing is left.
    const usable = Array.isArray(wanted) && wanted.length
      ? wanted.filter((id) => rules.some((rule) => String(rule.id) === String(id)))
      : []
    const presetIds = usable.length ? usable : rules.map((rule) => rule.id)
    const wantMarkets = params.markets || cfg.markets
    if (Array.isArray(params.markets) && !params.markets.length) throw new Error('请至少选择一个市场')
    if (Array.isArray(wantMarkets) && !wantMarkets.length) throw new Error('请至少选择一个市场')
    if (!presetIds.length) throw new Error('没有启用的规则，请先到「规则」页启用至少一条')
    return normalizeSelection({
      presetIds,
      markets: wantMarkets,
      limit: params.limit || cfg.limit,
      options: {
        conceptOnly: params.conceptOnly ?? cfg.conceptOnly,
        excludeBearish: params.excludeBearish ?? cfg.excludeBearish,
        auto: params.trigger === 'auto',
      },
    }, rules)
  }

  async function screenNow(params = {}) {
    const selection = resolveSelection(params)
    const market = state.market || {}
    // 规则之间按定义就选不出票的组合（例如「超跌反弹」+「弱势只留抗跌」）直接拦掉，
    // 不要让用户等一次几十秒的空跑。自动批次不拦，改为剔除冲突规则后照常出票。
    const conflicts = ruleConflicts({
      presets: selection.presets,
      limit: selection.limit,
      options: selection.options,
      market: { score: market.score },
    })
    const blocked = conflicts.filter((item) => item.level === 'error')
    if (blocked.length) {
      if (params.trigger !== 'auto') throw new Error(blocked.map((item) => item.text).join('\n'))
      const dropIds = new Set()
      if (selection.presets.some((preset) => preset.id === 'oversold')) dropIds.add('oversold')
      selection.presets = selection.presets.filter((preset) => !dropIds.has(preset.id))
      selection.warnings = [
        ...(selection.warnings || []),
        ...blocked.map((item) => `${item.text}（自动批次已跳过该规则）`),
      ]
      if (!selection.presets.length) throw new Error(blocked[0].text)
    }
    const started = Date.now()
    const result = await runScreen({
      sources,
      market: {
        label: market.hk ? 'A 股（含港股情绪）' : 'A 股',
        regime: market.regime,
        score: market.score,
      },
      presets: selection.presets,
      markets: selection.markets,
      limit: selection.limit,
      options: selection.options,
      llm,
    })
    if (!result.ok) throw new Error(result.error)
    if (selection.warnings?.length) {
      result.warnings = [...(result.warnings || []), ...selection.warnings]
    }
    return { selection, result, market, started }
  }

  /** Screen only: nothing is persisted, the caller decides what to keep. */
  // 空结果的原因可能有多个（数据源兜底、概念门槛、行情降级），优先把「真正
  // 把票筛没了」的那条摆到前面，而不是笼统地报第一条数据源告警。
  function pickEmptyReason(warnings) {
    const list = (warnings || []).filter(Boolean)
    const key = list.find((item) => /只看热门概念|剔除|板块榜不可用|没有标的|放宽/.test(item))
    return key || list[0] || '可放宽规则或稍后重试'
  }

  // 预览结果的存活时间：超过它就不再允许确认跟踪。
  const PREVIEW_TTL_MS = 30 * 60_000

  async function previewPicks(params = {}) {
    if (pickRun) throw new Error('已有选股任务在运行，请稍候再试')
    pickRun = (async () => {
      const { selection, result, market, started } = await screenNow(params)
      if (!(result.candidates || []).length) {
        throw new Error(`本次没有可跟踪的标的：${pickEmptyReason(result.warnings)}`)
      }
      const token = `pv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
      const now = Date.now()
      // 预览只保留 30 分钟：筛选价离真实成交价越远，跟踪收益越失真。
      for (const [key, entry] of pickPreviews) {
        if (now - (entry.at || 0) > PREVIEW_TTL_MS) pickPreviews.delete(key)
      }
      pickPreviews.set(token, { token, at: now, selection, result, market })
      while (pickPreviews.size > 4) pickPreviews.delete(pickPreviews.keys().next().value)
      return {
        token,
        candidates: result.candidates,
        funnel: result.funnel || [],
        poolSize: result.poolSize,
        candidateCount: result.candidateCount,
        enrichedCount: result.enrichedCount,
        hotConcepts: result.hotConcepts || [],
        review: result.review,
        warnings: result.warnings || [],
        market: { regime: market.regime ?? null, score: market.score ?? null },
        elapsedMs: Date.now() - started,
      }
    })()
    try {
      return await pickRun
    } finally {
      pickRun = null
    }
  }

  /**
   * 用输出模板把一批结果渲染成报告，并挂到批次上（报告跟着批次走，
   * 批次详情直接可看，不依赖任务历史的轮换）。
   */
  function attachPickReport(batch, templateId) {
    const template = pickTemplate(templateId || picksSettings().templateId || 'ot-pick')
    const rendered = renderOutput(template, pickRenderData(batch))
    batch.report = {
      at: Date.now(),
      templateId: template.id,
      templateName: template.name,
      title: rendered.title,
      summary: rendered.summary,
      sections: rendered.sections,
      output: String(rendered.output || '').slice(0, 20000),
      pushText: String(rendered.pushText || '').slice(0, 4000),
    }
    return batch.report
  }

  async function saveBatch({ selection, result, market, members, trigger = 'manual', templateId }) {
    const bench = await resolveBenchmark()
    const now = Date.now()
    const presetNames = new Map(selection.presets.map((preset) => [preset.id, preset.name]))
    const presetVersions = new Map(selection.presets.map((preset) => [preset.id, Number(preset.version) || 1]))
    const previous = await pickStore.latest().catch(() => null)
    const seen = new Set((previous?.members || []).map((member) => member.code))
    const enriched = members.map((member, index) => ({
      ...member,
      rank: index + 1,
      // techScore 缺失时用旧口径回推：有档位且 score 有效说明 score 就是当年那份 ±100 技术面分
      techScore: Number.isFinite(member.techScore)
        ? member.techScore
        : member.band && Number.isFinite(member.score)
          ? member.score
          : null,
      presetName: presetNames.get(member.presetId) || member.presetId,
      presetNames: (member.presetIds || [member.presetId]).map(
        (id) => presetNames.get(id) || id,
      ),
      presetVersion: presetVersions.get(member.presetId) ?? null,
      isNew: !seen.has(member.code),
    }))
    const tradeDate = localDate(new Date(now))
    const batch = {
      id: batchId(now),
      at: now,
      tradeDate,
      status: 'tracking',
      trigger,
      presetIds: selection.presets.map((preset) => preset.id),
      presetNames: selection.presets.map((preset) => preset.name),
      // Exact rule versions used for this batch: the screening basis stays
      // reproducible even after the rule is edited later.
      ruleVersions: Object.fromEntries(selection.presets.map((preset) => [preset.id, Number(preset.version) || 1])),
      markets: selection.markets.map((item) => item.id),
      marketIds: selection.markets.map((item) => item.id),
      limit: selection.limit,
      options: selection.options,
      paramsHash: selection.presets.map((preset) => paramsHash(preset)).join(','),
      market: { regime: market.regime ?? null, score: market.score ?? null },
      bench,
      members: enriched,
      // 同池等权基准：把候选池全部标的的建仓价记下来，之后按同一口径跟踪，
      // 用来区分「选出了好票」还是「当天整个池子都在涨」。
      poolCodes: (result.candidates || [])
        .filter((item) => item.code && Number(item.price) > 0)
        .slice(0, 80)
        .map((item) => ({ code: item.code, secid: item.secid, close: Number(item.price) })),
      // P2 漂移：固定切点下的候选池分布 + 与上一批的 PSI，用来判断分数是否还可比。
      poolDistribution: result.poolDistribution || null,
      drift: driftBetween(previous?.poolDistribution, result.poolDistribution),
      poolSize: result.poolSize,
      candidateCount: result.candidateCount,
      enrichedCount: result.enrichedCount,
      funnel: result.funnel || [],
      hotConcepts: result.hotConcepts || [],
      review: result.review,
      warnings: result.warnings || [],
      evalWindow: Math.max(...selection.presets.map((preset) => preset.window)),
      daily: [
        {
          d: tradeDate,
          nav: 0,
          c500: bench.csi500?.at ?? null,
          c2000: bench.cni2000?.at ?? null,
          closes: Object.fromEntries(enriched.map((member) => [member.code, member.entryPrice])),
          stale: 0,
          settled: false,
        },
      ],
    }
    batch.scorecard = pickStore.computeScorecard(batch, { costPct: picksSettings().costPct, exitPolicy: picksSettings().exitPolicy })
    attachPickReport(batch, templateId)
    await pickStore.saveBatch(batch).catch(() => null)
    await pickStore.prune().catch(() => {})
    // Only a scheduled run that actually picked something consumes the day's
    // slot: an empty batch must stay retryable by the later fallback slots,
    // and a manual click must never block tonight's automatic batch.
    if (trigger === 'auto' && enriched.length > 0) {
      picksSettings().lastRunDay = tradeDate
      persist()
    }
    return batch
  }

  /** Confirm a preview: only the codes the user ticked enter the batch. */
  async function confirmPicks({ token, codes, push = false } = {}) {
    const preview = pickPreviews.get(token)
    if (!preview) throw new Error('选股结果已过期，请重新筛选')
    if (Date.now() - (preview.at || 0) > PREVIEW_TTL_MS) {
      pickPreviews.delete(token)
      throw new Error('选股结果已超过 30 分钟，为避免用过期价格建仓，请重新筛选')
    }
    const wanted = new Set((Array.isArray(codes) ? codes : []).map((code) => String(code)))
    const chosen = (preview.result.candidates || []).filter((item) => wanted.has(item.code))
    if (!chosen.length) throw new Error('请至少选择一只股票')
    const { selection, result, market } = preview
    // 建仓价必须取「确认这一刻」的现价：预览可能已经放了一会儿，用筛选价会把
    // 中间这段涨跌算成用户的收益。拉不到现价时才退回筛选价。
    const quoteResult = await sources
      .quotes(chosen.map((item) => ({ code: item.code, secid: item.secid, kind: 'astock' })))
      .catch(() => null)
    const quoted = quoteResult?.quotes instanceof Map ? quoteResult.quotes : new Map()
    const priceOf = (item) => {
      const quote = quoted.get(item.code)
      return Number.isFinite(quote?.price) && quote.price > 0 ? quote.price : null
    }
    const members = chosen.map((item) => ({
      code: item.code,
      secid: item.secid,
      name: item.name,
      kind: 'astock',
      market: item.market,
      industry: item.industry,
      presetId: item.presetId,
      presetIds: item.presetIds || [item.presetId],
      presetNames: item.presetNames || [],
      rank: item.rank,
      // score 保留历史语义（技术面分优先）；新增 ruleScore / techScore 供前端分列展示，避免两种刻度混在一列
      score: item.score,
      ruleScore: Number.isFinite(item.ruleScore) ? item.ruleScore : item.score,
      techScore: Number.isFinite(item.techScore) ? item.techScore : null,
      band: item.band || null,
      // 筛选时的价格留档，便于核对「筛选价 → 确认价」的偏离。
      screenPrice: item.price,
      screenChangePct: item.changePct,
      entryPrice: priceOf(item) ?? item.price,
      entryChangePct: quoted.get(item.code)?.changePct ?? item.changePct,
      entryAt: Date.now(),
      factors: item.factors,
      partial: item.partial,
      metrics: item.metrics,
      concepts: item.concepts,
      reasons: item.reasons,
      pitch: item.pitch,
      llmReason: item.llmReason,
      status: 'tracking',
    }))
    const batch = await saveBatch({ selection, result, market, members, trigger: 'manual', templateId: picksSettings().templateId })
    pickPreviews.delete(token)
    const fresh = batch.members.filter((member) => member.isNew)
    if (push && fresh.length) {
      await deliver({ title: `个股雷达 · ${batch.tradeDate} 选股 ${batch.members.length} 只`, text: pickPushText(batch, fresh) }).catch(() => null)
    }
    return { batch, summary: pickStore.summaryOf(batch) }
  }

  async function runPicks(params = {}) {
    if (pickRun) throw new Error('已有选股任务在运行，请稍候再试')
    const trigger = params.trigger === 'auto' ? 'auto' : 'manual'

    pickRun = (async () => {
      const { selection, result, market, started } = await screenNow(params)
      if (trigger === 'auto' && !(result.members || []).length) {
        // Nothing passed the gates: keep the day free so the 16:00 / 17:30
        // fallback slots can retry instead of locking the schedule out.
        return {
          batch: null,
          summary: null,
          empty: true,
          warnings: result.warnings || [],
          elapsedMs: Date.now() - started,
        }
      }
      const batch = await saveBatch({ selection, result, market, members: result.members, trigger, templateId: params.templateId })
      const fresh = batch.members.filter((member) => member.isNew)
      if (fresh.length && params.push === true) {
        await deliver({ title: `个股雷达 · ${batch.tradeDate} 选股 ${batch.members.length} 只`, text: pickPushText(batch, fresh) }).catch(() => null)
      }
      return {
        batch,
        summary: pickStore.summaryOf(batch),
        elapsedMs: Date.now() - started,
      }
    })()

    try {
      return await pickRun
    } finally {
      pickRun = null
    }
  }

  function pickPushText(batch, fresh) {
    const lines = [`**${batch.tradeDate} 选股 · ${batch.presetNames.join('/')}**`, '']
    for (const member of batch.members) {
      const tag = member.isNew ? '🆕 ' : ''
      lines.push(`${tag}${member.rank}. ${member.name}(${member.code}) ${member.entryChangePct ?? '--'}%`)
      lines.push(`   ${member.presetName} · 分 ${member.score} · ${(member.reasons || []).slice(0, 2).join('，')}`)
    }
    if (fresh.length < batch.members.length) {
      lines.push('', `其中新增 ${fresh.length} 只，其余为上一批延续。`)
    }
    if (batch.review?.status === 'degraded') lines.push('', `模型复核降级：${batch.review.reason}`)
    lines.push('', '仅供研究参考，不构成投资建议。')
    return lines.join('\n')
  }

  async function trackPicks(ids) {
    if (pickTrack) return pickTrack
    pickTrack = (async () => {
      const result = await pickStore.track({
        ids: Array.isArray(ids) && ids.length ? ids : null,
        fetchBars: async (secid, limit) => {
          const value = await sources.klineSecid(secid, limit).catch(() => ({ bars: [] }))
          return value.bars || []
        },
      })
      // Stamp the day only when the run actually did something (or found every
      // batch already up to date); a failed run must stay retryable.
      if (!Array.isArray(ids) || !ids.length) {
        const done = result.tracked > 0 || (result.batches || []).every((item) => item.skipped === 'already-tracked')
        if (done) {
          picksSettings().lastTrackDay = localDate()
          persist()
        }
      }
      return result
    })().finally(() => {
      pickTrack = null
    })
    return pickTrack
  }

  async function pickOverview() {
    const [items, latest] = await Promise.all([
      pickStore.listBatches({ status: 'all', limit: 40 }).catch(() => []),
      pickStore.latest().catch(() => null),
    ])
    return {
      items,
      latestId: latest?.id || '',
      tracking: items.filter((item) => item.status === 'tracking').length,
    }
  }

  function savePortfolioPosition(body) {
    const code = String(body?.code || '').trim().toUpperCase()
    const stock = state.stocks.find((item) => item.code === code)
    if (!stock) throw new Error('请先把该股票加入自选，再维护持仓')
    const qty = Math.round(Number(body?.qty))
    const cost = Number(body?.cost)
    if (!Number.isFinite(qty) || qty < 0) throw new Error('持仓数量无效')
    if (qty > 0 && (!Number.isFinite(cost) || cost <= 0)) throw new Error('持仓成本无效')
    const portfolio = normalizePortfolio(state.portfolio)
    if (qty === 0) delete portfolio.positions[code]
    else {
      portfolio.positions[code] = {
        code,
        qty,
        cost: Math.round(cost * 1000) / 1000,
        note: String(body?.note || '').slice(0, 200),
        updatedAt: Date.now(),
      }
    }
    portfolio.updatedAt = Date.now()
    state.portfolio = portfolio
    persist()
    return publicPayload()
  }

  function removePortfolioPosition(code) {
    const key = String(code || '').trim().toUpperCase()
    if (!key) throw new Error('请选择要移除的持仓')
    const portfolio = normalizePortfolio(state.portfolio)
    delete portfolio.positions[key]
    portfolio.updatedAt = Date.now()
    state.portfolio = portfolio
    persist()
    return publicPayload()
  }

  function recordPortfolioTrade(body) {
    const { trade } = applyTrade(state, body)
    persist()
    return { trade, ...publicPayload() }
  }

  function removePortfolioTrade(id) {
    const key = String(id || '').trim()
    if (!key) throw new Error('请选择要删除的成交记录')
    const portfolio = normalizePortfolio(state.portfolio)
    portfolio.trades = portfolio.trades.filter((trade) => trade.id !== key)
    portfolio.updatedAt = Date.now()
    state.portfolio = portfolio
    persist()
    return publicPayload()
  }

  async function portfolioPlan(code) {
    const payload = publicPayload()
    const stock = payload.stocks.find((item) => item.code === String(code || '').trim().toUpperCase())
    if (!stock) throw new Error('未找到该股票')
    return { plan: stock.plan, holding: stock.holding, summary: payload.portfolio.summary }
  }

  /* ---------------------------------------------------------------- */
  /* Conditional alerts                                                */
  /* ---------------------------------------------------------------- */

  const pad2 = (value) => String(value).padStart(2, '0')
  const conditionDayKey = (now) => {
    const date = new Date(now)
    return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`
  }
  const conditionDateKey = (now) => {
    const date = new Date(now)
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
  }

  const tipPitchCache = new Map()
  let tipStatsCache = { at: 0, value: null }

  async function tipPitch(stock, decorated, tips, evidence) {
    const day = conditionDateKey(Date.now())
    const configured = state.settings?.model
    const sel = configured && configured.provider && configured.model ? configured : llm.defaultSelection()
    if (!sel || !sel.provider || !sel.model) return ''
    const key = `${stock.code}|${day}|${tips.kind}|${tips.title}|${(tips.levels || []).map((l) => l.price).join(',')}`
    const hit = tipPitchCache.get(key)
    if (hit && Date.now() - hit.at < 10 * 60_000) return hit.text
    const quote = decorated.quote || {}
    const facts = {
      stock: `${stock.name || ''}(${stock.code})`,
      kind: decorated.kind || stock.kind || 'astock',
      price: quote.price ?? null,
      changePct: quote.changePct ?? null,
      volRatio: quote.volRatio ?? null,
      turnover: quote.turnover ?? null,
      ma5: decorated.trend?.ma5 ?? null,
      ma20: decorated.trend?.ma20 ?? null,
      rsi14: decorated.trend?.rsi14 ?? null,
      market: marketFor(decorated.kind || stock.kind),
      boards: (decorated.boards || []).slice(0, 4).map((b) => `${b.name} ${b.changePct}%`),
      holding: decorated.holding
        ? { qty: decorated.holding.qty, cost: decorated.holding.cost, weight: decorated.holding.weight, pnlPct: decorated.holding.pnlPct }
        : null,
      fundflow: (evidence.fundflow || []).slice(-3),
      news: evidence.news && Array.isArray(evidence.news.items)
        ? evidence.news.items.slice(0, 4).map((item) => item.title || item)
        : [],
      ruleTitle: tips.title,
      levels: tips.levels,
      reasoning: tips.reasoning,
      invalidation: tips.invalidation,
    }
    try {
      const text = await llm.complete({
        provider: sel.provider,
        model: sel.model,
        system:
          '你是 A 股短线交易助理。只输出一句中文推荐语，不超过 60 字，口语化、像销售向客户推荐；必须基于给到的事实，不得编造；不要输出任何价格、数量、点位数字（这些由规则给出）；不要 Markdown、不要换行。',
        prompt: `基于以下事实写一句话推荐语：\n${JSON.stringify(facts)}`,
        maxTokens: 220,
        temperature: 0.6,
        purpose: 'tip-pitch',
      })
      const out = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 120)
      tipPitchCache.set(key, { at: Date.now(), text: out })
      return out
    } catch {
      return ''
    }
  }

  function recordTip(stock, decorated, tips) {
    if (!tips || tips.kind === 'watch') return
    const price = Number(decorated.quote?.price)
    if (!Number.isFinite(price) || price <= 0) return
    const day = conditionDateKey(Date.now())
    const log = Array.isArray(state.tipLog) ? state.tipLog : []
    const entry = {
      id: `tip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      at: Date.now(),
      day,
      code: stock.code,
      name: stock.name || '',
      kind: tips.kind,
      title: tips.title,
      price,
      side: tips.order?.side || '',
      qty: tips.order?.qty || 0,
      levels: tips.levels || [],
      condition: tips.condition || null,
      pitch: tips.pitch || '',
    }
    const at = log.findIndex((item) => item.code === stock.code && item.day === day && item.kind === tips.kind)
    if (at >= 0) {
      entry.id = log[at].id
      entry.at = log[at].at
      log[at] = entry
    } else {
      log.unshift(entry)
    }
    state.tipLog = log.slice(0, 300)
    persist()
  }

  async function computeTipStats(force = false) {
    if (!force && tipStatsCache.value && Date.now() - tipStatsCache.at < 5 * 60_000) return tipStatsCache.value
    const log = (Array.isArray(state.tipLog) ? state.tipLog : []).filter((item) => item && item.price > 0 && item.kind && item.kind !== 'watch')
    const today = conditionDateKey(Date.now())
    const barMap = {}
    for (const rec of log) {
      if (rec.day >= today || barMap[rec.code]) continue
      const stock = findStock(rec.code)
      if (!stock || !stock.secid) continue
      barMap[rec.code] = await cached(`tipbars:${stock.secid}`, 30 * 60_000, () => sources.kline(stock.secid, 60).then((res) => res?.bars || []).catch(() => [])).catch(() => [])
    }
    const value = evaluateTipLog(log, barMap, { noiseBand: 0.3 })
    tipStatsCache = { at: Date.now(), value }
    return value
  }

  function conditionBook() {
    return { rules: normalizeConditionRules(state.conditionRules), indicators: INDICATORS, comparators: COMPARATORS }
  }

  function saveConditionRule(body) {
    const rule = normalizeConditionRule(body?.rule || body)
    const list = normalizeConditionRules(state.conditionRules)
    const at = list.findIndex((item) => item.id === rule.id)
    if (at >= 0) list[at] = rule
    else list.unshift(rule)
    state.conditionRules = list.slice(0, 50)
    persist()
    return conditionBook()
  }

  function deleteConditionRule(id) {
    const key = String(id || '').trim()
    if (!key) throw new Error('请选择要删除的条件规则')
    state.conditionRules = normalizeConditionRules(state.conditionRules).filter((rule) => rule.id !== key)
    persist()
    return conditionBook()
  }

  function toggleConditionRule(body) {
    const key = String(body?.id || '').trim()
    const enabled = body?.enabled !== false
    if (!key) throw new Error('请选择条件规则')
    state.conditionRules = normalizeConditionRules(state.conditionRules).map((rule) => (rule.id === key ? { ...rule, enabled } : rule))
    persist()
    return conditionBook()
  }

  function testConditionRule(body) {
    const rule = normalizeConditionRule(body?.rule || body)
    const payload = publicPayload()
    const targets = (rule.scope === 'market' ? [{ code: '', name: '大盘', kind: 'market' }] : payload.stocks).filter((item) => !Array.isArray(rule.codes) || !rule.codes.length || rule.codes.includes(item.code))
    const matched = []
    for (const stock of targets) {
      const result = evaluateTree(rule.tree, { stock: rule.scope === 'market' ? null : stock, market: state.market })
      if (result.matched) matched.push({ code: stock.code, name: stock.name, hits: result.hits })
    }
    return { rule, matched, total: targets.length, text: conditionTreeText(rule.tree) }
  }

  let lastConditionAt = 0

  function evaluateConditionRules(now = Date.now()) {
    const rules = normalizeConditionRules(state.conditionRules).filter((rule) => rule.enabled)
    if (!rules.length) return []
    if (now - lastConditionAt < 60_000) return []
    lastConditionAt = now
    const day = conditionDayKey(now)
    const today = conditionDateKey(now)
    const bucket = state.conditionHits && state.conditionHits.day === day ? state.conditionHits : { day, counts: {} }
    const cooldowns = state.anomalyCooldowns && typeof state.anomalyCooldowns === 'object' ? state.anomalyCooldowns : {}
    const payload = publicPayload()
    const fired = []
    for (const rule of rules) {
      if (rule.validFrom && today < rule.validFrom) continue
      if (rule.validTo && today > rule.validTo) continue
      if ((bucket.counts[rule.id] || 0) >= rule.dailyLimit) continue
      const targets = (rule.scope === 'market' ? [{ code: '', name: '大盘', kind: 'market' }] : payload.stocks).filter((item) => !Array.isArray(rule.codes) || !rule.codes.length || rule.codes.includes(item.code))
      for (const stock of targets) {
        const cooldownKey = `cond:${rule.id}:${stock.code || '*'}`
        if ((cooldowns[cooldownKey] || 0) > now) continue
        const result = evaluateTree(rule.tree, { stock: rule.scope === 'market' ? null : stock, market: state.market })
        if (!result.matched) continue
        const alert = {
          id: `alert-${now}-${Math.random().toString(36).slice(2, 7)}`,
          at: now,
          code: stock.code || '',
          name: stock.name || '',
          kind: stock.kind || 'market',
          rule: 'condition',
          ruleId: rule.id,
          ruleName: rule.name,
          title: rule.name,
          detail: result.hits.join('；') || conditionTreeText(rule.tree),
          channel: rule.channel || '',
          fresh: true,
        }
        fired.push(alert)
        cooldowns[cooldownKey] = now + rule.cooldownMin * 60_000
        bucket.counts[rule.id] = (bucket.counts[rule.id] || 0) + 1
        if (bucket.counts[rule.id] >= rule.dailyLimit) break
      }
    }
    if (!fired.length) return []
    state.anomalyCooldowns = cooldowns
    state.conditionHits = bucket
    state.alerts = [...fired, ...(Array.isArray(state.alerts) ? state.alerts : [])].slice(0, 100)
    persist()
    if (state.settings.push?.enabled) {
      const groups = new Map()
      for (const alert of fired) {
        const channel = alert.channel || ''
        if (!groups.has(channel)) groups.set(channel, [])
        groups.get(channel).push(alert)
      }
      for (const [channel, list] of groups) {
        const text = `**条件告警 · ${list.length} 条**\n\n${list
          .map((alert) => `· **${alert.name || '大盘'}**：${alert.detail}`)
          .join('\n')}`
        Promise.resolve()
          .then(() => deliver({ title: `条件告警 · ${list.length} 条`, text, channel }))
          .catch(() => {})
      }
    }
    return fired
  }

  async function portfolioRisk(force = false) {
    const payload = publicPayload()
    const held = payload.stocks.filter((stock) => stock.holding)
    const barsByCode = {}
    // 单只最多等 6s：上游 k 线慢或挂住时，组合风险宁可先出权重/行业/相关性（无数据如下降），
    // 也不能让整个弹窗等到请求超时。
    const timeout = (ms) => new Promise((resolve) => setTimeout(() => resolve([]), ms))
    await Promise.all(
      held.map(async (stock) => {
        const key = `risk:${stock.secid}`
        if (force) cache.delete(key)
        const load = cached(key, KLINE_TTL, async () => {
          const result = await sources.klineSecid(stock.secid, 70).catch(() => ({ bars: [] }))
          return Array.isArray(result?.bars) ? result.bars : []
        }).catch(() => [])
        const bars = await Promise.race([load, timeout(6000)])
        barsByCode[stock.code] = Array.isArray(bars) ? bars : []
      }),
    )
    const book = normalizePortfolio(state.portfolio)
    const risk = computeRisk({ stocks: payload.stocks, portfolio: book, barsByCode })
    return { ...risk, stats: tradeStats(book), summary: payload.portfolio.summary }
  }

  function publicSettings() {
    const push = state.settings.push
    const channels = {}
    for (const id of PUSH_CHANNELS) channels[id] = maskChannel(push.channels?.[id])
    const eastmoney = state.settings.eastmoney || {}
    const { cookie: _cookie, ...eastmoneyRest } = eastmoney
    const linked = Boolean(eastmoney.cookie || eastmoney.browser)
    return {
      ...state.settings,
      eastmoney: {
        ...eastmoneyRest,
        linked,
        browser: Boolean(eastmoney.browser),
        cookie: '',
        cookieHint: eastmoney.cookie ? `${String(eastmoney.cookie).slice(0, 16)}…` : '',
        has: linked,
      },
      push: {
        enabled: push.enabled === true,
        channel: push.channel,
        webhook: push.webhook,
        secretSet: Boolean(push.secret),
        secret: '',
        maxPerDay: push.maxPerDay,
        channels,
        labels: CHANNEL_LABEL,
      },
    }
  }

  function publicPayload() {
    const rawStocks = state.stocks.map((stock) => {
      const snapshot = state.snapshots[stock.code] || {}
      return {
        code: stock.code,
        name: snapshot.name || stock.name,
        secid: stock.secid,
        kind: stock.kind,
        addedAt: stock.addedAt,
        scannedAt: snapshot.scannedAt || null,
        quoteAt: snapshot.quoteAt || snapshot.scannedAt || null,
        error: snapshot.error || null,
        quote: snapshot.quote || null,
        trend: snapshot.trend || null,
        boards: snapshot.boards || [],
        peers: snapshot.peers || [],
        industryTrend: snapshot.industryTrend || null,
        news: snapshot.news || null,
        newsAt: snapshot.newsAt || null,
        advice: snapshot.advice || null,
        forecast: snapshot.forecast || null,
        source: snapshot.source || null,
      }
    })
    const book = decorateStocks(rawStocks, state.portfolio)
    const stocks = book.stocks.map((stock) => ({
      ...stock,
      holding: stock.holding || null,
      plan: planFor(stock, state.portfolio, book.summary),
    }))
    return {
      updatedAt: Date.now(),
      version: state.version,
      scanning,
      lastScanAt: state.lastScanAt,
      lastQuoteAt: state.lastQuoteAt || null,
      lastNewsAt: state.lastNewsAt || null,
      lastScanError: state.lastScanError,
      settings: publicSettings(),
      sources: sourceStatus(),
      vision: { available: hasVisionBridge(ctx.get('tools')) },
      trash: state.trash,
      pushLog: state.pushLog,
      tasks: (state.tasks || []).map((task) => ({
        ...task,
        nextRunAt: taskEngine.nextRunAt(task),
        scheduleText: taskEngine.describeTask(task),
      })),
      taskTypes: taskEngine.listTypes(),
      ruleSets: state.ruleSets || [],
      agents: (state.agents || []).map((agent) => {
        if (!agent.promptHistory?.length) return agent
        const { promptHistory, ...rest } = agent
        return { ...rest, promptHistoryCount: promptHistory.length }
      }),
      outputTemplates: state.outputTemplates || [],
      ruleCatalog: ruleCatalog(),
      multiRoles: ROLE_CATALOG.map((role) => ({ id: role.id, label: role.label, description: role.description, data: role.data })),
      multiDefaults: { roles: DEFAULT_ROLES, budgetTokens: 16000, timeoutMs: 150000 },
      collectBlocks: COLLECT_BLOCKS,
      sectionCatalog: SECTION_CATALOG,
      promptVariables: PROMPT_VARIABLES,
      collectDeps: { prompts: PROMPT_BLOCKS },
      taskRuns: (state.taskRuns || []).slice(0, 20).map(({ output, ...rest }) => rest),
      taskRunCount: (state.taskRuns || []).length,
      taskReports: (state.taskReports || []).slice(0, 5),
      traders: traderEngine.list(),
      alerts: (state.alerts || []).slice(0, 50),
      market: relabelBoards(state.market),
      pickPresets: pickPresets(),
      pickRules: pickPresets(),
      pickMarkets: MARKETS,
      pickDefaults: { limit: DEFAULT_LIMIT, trackDays: TRACK_DAYS, benchmarks: BENCHMARKS },
      pickTask: (() => {
        const screenTask = (state.tasks || []).find((item) => item.id === 'task-pick-screen')
        const trackTask = (state.tasks || []).find((item) => item.id === 'task-pick-track')
        return {
          screen: screenTask
            ? { id: screenTask.id, enabled: screenTask.enabled !== false, scheduleText: taskEngine.describeTask(screenTask), nextRunAt: taskEngine.nextRunAt(screenTask) }
            : null,
          track: trackTask
            ? { id: trackTask.id, enabled: trackTask.enabled !== false, scheduleText: taskEngine.describeTask(trackTask), nextRunAt: taskEngine.nextRunAt(trackTask) }
            : null,
        }
      })(),
      stocks,
      portfolio: {
        summary: book.summary,
        stats: tradeStats(state.portfolio),
        trades: (state.portfolio.trades || []).slice(0, 20),
      },
      conditionRules: state.conditionRules || [],
      conditionIndicators: INDICATORS,
      conditionComparators: COMPARATORS,
    }
  }

  function recomputeAdvice(stock) {
    const snapshot = state.snapshots[stock.code]
    if (!snapshot || !snapshot.quote) return
    snapshot.advice = Market.analyze({
      quote: snapshot.quote,
      trend: snapshot.trend,
      boards: snapshot.boards,
      peers: snapshot.peers,
      market: marketFor(stock.kind),
      industryTrend: snapshot.industryTrend,
      news: snapshot.news,
    })
  }

  async function refreshQuotes(force = false) {
    if (scanning || state.stocks.length === 0) return
    if (!force && Date.now() - lastQuoteFetch < QUOTE_TTL) return
    lastQuoteFetch = Date.now()
    try {
      const result = await sources.quotes(state.stocks)
      let touched = false
      for (const stock of state.stocks) {
        const raw = result.quotes.get(stock.code)
        const snapshot = state.snapshots[stock.code]
        if (!raw || !snapshot) continue
        snapshot.quote = normalizeQuote(raw, stock.kind)
        if (raw.name) snapshot.name = raw.name
        snapshot.source = raw.source || snapshot.source
        snapshot.quoteAt = Date.now()
        recomputeAdvice(stock)
        touched = true
      }
      if (touched) {
        state.lastQuoteAt = Date.now()
        persist()
      }
    } catch {
      // Live refresh is best effort; the last scan still serves the panel.
    }
  }

  /**
   * News for a stock is looked up by current name, former names and the code.
   * After a rename the provider usually indexes articles under the old name,
   * so a single-name query silently returns nothing.
   */
  function newsKeywords(stock, quote) {
    const list = [quote && quote.name, stock && stock.name, ...((stock && stock.aliases) || []), stock && stock.code]
      .map((item) => String(item || '').trim())
      .filter(Boolean)
    return [...new Set(list)]
  }

  /** Keeps the watchlist name in sync with the quote and remembers former names. */
  function trackRename(stock, quote) {
    if (!stock || !quote) return false
    const from = String(stock.name || '').trim()
    const to = String(quote.name || '').trim()
    if (!from || !to || from === to) return false
    stock.aliases = [...new Set([...(stock.aliases || []), from])].slice(-6)
    stock.name = to
    state.renames = [...(state.renames || []), { code: stock.code, from, to, at: Date.now() }].slice(-30)
    cache.delete(`news:${stock.code}`)
    return true
  }

  /**
   * Manual news refresh: bypasses the fetch cache so the button always talks to
   * the provider. `codes` narrows it to one stock (detail view), otherwise the
   * whole watchlist is refreshed.
   */
  async function refreshNews(codes = null) {
    const list = state.stocks.slice()
    if (list.length === 0) return { ok: true, updated: 0, errors: [], targeted: 0 }
    const wanted = Array.isArray(codes) && codes.length ? new Set(codes) : null
    const targets = wanted ? list.filter((stock) => wanted.has(stock.code)) : list
    if (targets.length === 0) return { ok: true, updated: 0, errors: [], targeted: 0 }
    const errors = []
    let updated = 0
    await mapLimit(targets, 3, async (stock) => {
      const snapshot = state.snapshots[stock.code] || {}
      try {
        const result = await sources.news(newsKeywords(stock, snapshot.quote), 6)
        if (result?.news) {
          const next = { ...snapshot, news: result.news, newsAt: Date.now() }
          state.snapshots[stock.code] = next
          updated += 1
        } else {
          errors.push(`${stock.code} 资讯源未返回数据`)
        }
      } catch (error) {
        errors.push(`${stock.code} ${error instanceof Error ? error.message : String(error)}`)
      }
    })
    state.lastNewsAt = Date.now()
    if (updated) persist()
    return { ok: true, updated, targeted: targets.length, errors }
  }

  /** Auto quote refresh window: A-share, HK, and (when watched) US sessions. */
  function inQuoteWindow(now = new Date()) {
    if (state.stocks.some((stock) => stock.kind === 'us') && isUsMarketOpen(now, { bufferMinutes: 15 })) {
      return true
    }
    const day = now.getDay()
    if (day === 0 || day === 6) return false
    const minutes = now.getHours() * 60 + now.getMinutes()
    return (minutes >= 555 && minutes <= 695) || (minutes >= 775 && minutes <= 975)
  }

  /** Codes currently held (position quantity above zero). */
  function heldStockCodes() {
    const positions = (state.portfolio && state.portfolio.positions) || {}
    return new Set(
      Object.keys(positions).filter((code) => {
        const position = positions[code]
        return position && Number(position.qty) > 0
      }),
    )
  }

  function dayKey(now = new Date()) {
    const pad = (value) => String(value).padStart(2, '0')
    return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
  }

  /** Codes in a news scope: all watchlist stocks, holdings only, or non-holding watchlist. */
  function newsScopeCodes(scope = 'all') {
    const codes = state.stocks.map((stock) => stock.code)
    if (scope === 'hold') {
      const held = heldStockCodes()
      return codes.filter((code) => held.has(code))
    }
    if (scope === 'watch') {
      const held = heldStockCodes()
      return codes.filter((code) => !held.has(code))
    }
    return codes
  }

  // Temporary scoring for codes that are not in the watchlist (pick batch rows).
  // Nothing is persisted: quotes/kline are only read, the advice is thrown away.
  async function tempScore(codes) {
    const list = (Array.isArray(codes) ? codes : [])
      .map((code) => String(code || '').trim())
      .filter((code) => /^\d{5,6}$/.test(code))
    if (list.length === 0) throw new Error('请提供要计算评分的股票代码')
    const target = list.slice(0, 50)
    if (!state.market) await refreshMarket().catch(() => null)
    const rows = []
    await mapLimit(target, 2, async (code) => {
      await new Promise((resolve) => setTimeout(resolve, 120))
      const known = state.stocks.find((stock) => stock.code === code) || null
      const secid = known ? known.secid : /^(5|6|9)/.test(code) ? `1.${code}` : `0.${code}`
      const kind = known ? known.kind : /^5/.test(code) ? 'etf' : 'astock'
      const stock = known || { code, secid, kind, name: code }
      try {
        const fresh = state.snapshots[code]
        if (scoreSnapshotUsable(fresh)) {
          rows.push({
            code,
            name: fresh.name || stock.name || code,
            price: fresh.quote.price,
            changePct: fresh.quote.changePct,
            score: fresh.advice.score,
            action: fresh.advice.action,
            band: fresh.advice.band || null,
            summary: fresh.advice.summary,
            reasons: (fresh.advice.reasons || []).slice(0, 2),
            fromSnapshot: true,
          })
          return
        }
        const quoteResult = await sources.quotes([stock]).catch(() => ({ quotes: new Map() }))
        const raw = (quoteResult.quotes && quoteResult.quotes.get(code)) || state.snapshots[code]?.quote || null
        const quote = normalizeQuote(raw, kind)
        if (!quote) {
          rows.push({ code, error: '未获取到行情' })
          return
        }
        const klineResult = await cached(`kline:${secid}`, KLINE_TTL, () => sources.kline(stock, 70)).catch(
          () => ({ bars: [] }),
        )
        const trend = Market.computeTrend(klineResult.bars || [])
        const boardResult = await cached(`boards:${secid}`, BOARD_TTL, () => sources.boards(stock)).catch(
          () => ({ boards: [] }),
        )
        const boards = Array.isArray(boardResult.boards) ? boardResult.boards : []
        const industry = boards.find((board) => board.kind === 'industry') || boards[0] || null
        const [industryBars, peerResult, newsResult] = await Promise.all([
          industry
            ? cached(`bkline:${industry.code}`, BOARD_TTL, () => sources.klineSecid(`90.${industry.code}`, 8)).catch(
                () => ({ bars: [] }),
              )
            : Promise.resolve({ bars: [] }),
          industry && kind !== 'hk' && kind !== 'us'
            ? cached(`peers:${industry.code}`, BOARD_TTL, () => sources.peers(industry.code, 16)).catch(() => ({
                peers: [],
              }))
            : Promise.resolve({ peers: [] }),
          cached(`news:${code}`, NEWS_TTL, () => sources.news(newsKeywords(stock, quote), 6)).catch(() => ({
            news: null,
          })),
        ])
        const peers = (peerResult.peers || []).filter((peer) => peer.code !== code).slice(0, 6)
        const advice = Market.analyze({
          quote,
          trend,
          boards,
          peers,
          market: marketFor(kind),
          industryTrend: Market.summarizeIndustry(industryBars.bars || []),
          news: newsResult.news || state.snapshots[code]?.news || null,
        })
        rows.push({
          code,
          name: quote.name || stock.name || code,
          price: quote.price,
          changePct: quote.changePct,
          score: advice.score,
          action: advice.action,
          band: advice.band || null,
          summary: advice.summary,
          reasons: (advice.reasons || []).slice(0, 2),
        })
      } catch (error) {
        rows.push({ code, error: error.message })
      }
    })
    return { rows, at: Date.now() }
  }

  async function scanAll(reason = 'manual', options = {}) {
    if (scanning) return { ok: false, error: '扫描正在进行中' }
    if (options.force === true) cache.clear()
    scanning = true
    state.lastScanError = null
    const errors = []
    try {
      const market = withBoards(
        state.market,
        await loadMarket(sources).catch((error) => {
          errors.push(`大盘数据：${error.message}`)
          return state.market
        }),
      )
      if (market) state.market = market

      const scopeSet = Array.isArray(options.codes) ? new Set(options.codes) : null
      const list = scopeSet ? state.stocks.filter((stock) => scopeSet.has(stock.code)) : state.stocks.slice()
      if (list.length === 0) {
        state.lastScanAt = Date.now()
        if (options.scope === 'hold') state.lastHoldScanAt = state.lastScanAt
        if (options.scope === 'watch') state.lastWatchScanAt = state.lastScanAt
        persist()
        return { ok: true, scannedAt: state.lastScanAt, count: 0, errors }
      }

      const newsAgenda =
        options.news === true ? new Set(newsScopeCodes(options.newsScope || 'all')) : null
      const quoteResult = await sources.quotes(list)
      if (quoteResult.missing.length) {
        // Only surface provider errors when the fallback could not fill the gap;
        // a successful failover is not a scan failure.
        errors.push(...quoteResult.errors)
        errors.push(`未获取行情：${quoteResult.missing.join('、')}`)
      }

      await mapLimit(list, 2, async (stock) => {
        // Pace requests so a full scan never bursts the public endpoints.
        await new Promise((resolve) => setTimeout(resolve, 120))
        const raw = quoteResult.quotes.get(stock.code) || state.snapshots[stock.code]?.quote || null
        const quote = normalizeQuote(raw, stock.kind)
        trackRename(stock, quote)
        const klineResult = await cached(`kline:${stock.secid}`, KLINE_TTL, () => sources.kline(stock, 70)).catch(
          () => ({ bars: [], source: null }),
        )
        const trend = Market.computeTrend(klineResult.bars)

        const boardResult = await cached(`boards:${stock.secid}`, BOARD_TTL, () => sources.boards(stock)).catch(
          () => ({ boards: [], source: null }),
        )
        const boards = Array.isArray(boardResult.boards) ? boardResult.boards : []
        const industry = boards.find((board) => board.kind === 'industry') || boards[0] || null

        const [industryBars, peerResult, newsResult] = await Promise.all([
          industry
            ? cached(`bkline:${industry.code}`, BOARD_TTL, () => sources.klineSecid(`90.${industry.code}`, 8)).catch(
                () => ({ bars: [], source: null }),
              )
            : Promise.resolve({ bars: [], source: null }),
          industry && stock.kind !== 'hk' && stock.kind !== 'us'
            ? cached(`peers:${industry.code}`, BOARD_TTL, () => sources.peers(industry.code, 16)).catch(() => ({
                peers: [],
                source: null,
              }))
            : Promise.resolve({ peers: [], source: null }),
          newsAgenda && newsAgenda.has(stock.code) && quote
            ? cached(`news:${stock.code}`, NEWS_TTL, () => sources.news(newsKeywords(stock, quote), 6)).catch(() => ({
                news: null,
                source: null,
              }))
            : Promise.resolve({ news: null, source: null }),
        ])

        const peers = (peerResult.peers || []).filter((peer) => peer.code !== stock.code).slice(0, 6)
        const industryTrend = Market.summarizeIndustry(industryBars.bars)
        const previous = state.snapshots[stock.code] || {}
        const name = quote?.name || previous.name || stock.name

        const snapshot = {
          code: stock.code,
          name,
          secid: stock.secid,
          kind: stock.kind,
          scannedAt: Date.now(),
          quoteAt: quote ? Date.now() : previous.quoteAt || null,
          error: quote ? null : '未获取到行情',
          quote,
          trend,
          boards,
          peers,
          industryTrend,
          news: newsResult.news || previous.news || null,
          newsAt: newsResult.news ? Date.now() : previous.newsAt || null,
          source: quote?.source || klineResult.source || null,
        }
        snapshot.advice = Market.analyze({
          quote,
          trend,
          boards,
          peers,
          market: marketFor(stock.kind),
          industryTrend,
          news: snapshot.news,
        })
        snapshot.forecast = computeForecast({
          bars: klineResult.bars,
          quote,
          trend,
          boards,
          news: snapshot.news,
          market: marketFor(stock.kind),
          advice: snapshot.advice,
        })

        const action = snapshot.advice?.action || null
        if (quote && action && previous.lastAction !== action) {
          taskEngine.pushHistory({
            at: Date.now(),
            date: localDate(),
            code: stock.code,
            secid: stock.secid,
            name,
            kind: stock.kind,
            action,
            score: snapshot.advice.score,
            price: quote.price,
            bench: benchmarkFor(stock.kind),
          })
        }
        snapshot.lastAction = action
        state.snapshots[stock.code] = snapshot
      })

      state.lastScanAt = Date.now()
      if (options.scope === 'hold') state.lastHoldScanAt = state.lastScanAt
      if (options.scope === 'watch') state.lastWatchScanAt = state.lastScanAt
      state.lastScanError = errors.length ? errors.join('；') : null
      persist()
      return { ok: true, scannedAt: state.lastScanAt, count: list.length, errors, reason }
    } catch (error) {
      state.lastScanError = error instanceof Error ? error.message : String(error)
      persist()
      return { ok: false, error: state.lastScanError }
    } finally {
      scanning = false
    }
  }

  async function addStock(query) {
    const text = String(query || '').trim()
    if (!text) throw new Error('请输入股票代码或名称')
    const resolved = await resolveStock(text)
    if (findStock(resolved.code)) {
      throw new Error(`${resolved.name}（${resolved.code}）已在自选列表中`)
    }
    if (state.stocks.length >= MAX_STOCKS) throw new Error(`自选股最多 ${MAX_STOCKS} 只`)
    const stock = {
      code: resolved.code,
      name: resolved.name,
      secid: resolved.secid,
      market: resolved.market,
      kind: resolved.kind,
      addedAt: Date.now(),
    }
    state.stocks.push(stock)
    persist()
    scanAll('add')
    return { stock, scanning: true }
  }

  let eastmoneyCache = { at: 0, data: null }
  const emBrowser = createEastmoneyBrowser({ dir: dataDir() })

  const publicBook = (book) => ({
    groups: book.groups || [],
    self: book.self || [],
    positions: book.positions || [],
    warning: book.warning || '',
    counts: book.counts || { self: 0, positions: 0 },
    fetchedAt: book.fetchedAt || Date.now(),
  })

  async function enrichNames(book) {
    const all = [...(book.self || []), ...(book.positions || [])]
    const missing = all.filter((item) => !item.name || item.name === item.code)
    if (!missing.length) return book
    const unique = new Map()
    for (const item of missing) unique.set(item.code, item)
    try {
      const result = await sources.quotes(
        [...unique.values()].map((item) => ({
          code: item.code,
          name: item.code,
          secid: item.secid,
          market: item.market,
          kind: item.kind,
        })),
      )
      const names = new Map()
      for (const code of unique.keys()) {
        const raw = result.quotes.get(code)
        if (raw?.name) names.set(code, raw.name)
      }
      if (!names.size) return book
      const patch = (item) => (names.has(item.code) ? { ...item, name: names.get(item.code) } : item)
      return { ...book, self: (book.self || []).map(patch), positions: (book.positions || []).map(patch) }
    } catch {
      return book
    }
  }

  async function browserLoginStart() {
    const started = await emBrowser.start()
    return { ...started, browser: true }
  }

  async function browserSync() {
    const result = await emBrowser.sync()
    if (!result.loggedIn) {
      return { loggedIn: false, message: result.message, browser: emBrowser.status() }
    }
    const book = await enrichNames(result.book)
    eastmoneyCache = { at: Date.now(), data: book }
    state.settings.eastmoney = {
      cookie: '',
      ut: '',
      browser: true,
      linkedAt: Date.now(),
      lastError: book.warning || '',
    }
    persist()
    return {
      loggedIn: true,
      linked: true,
      ...publicBook(book),
      browser: emBrowser.status(),
    }
  }

  async function linkEastmoney(cookieText) {
    const result = await enrichNames(await fetchEastmoneyAccount(cookieText))
    state.settings.eastmoney = {
      cookie: result.cookie,
      ut: result.ut,
      linkedAt: Date.now(),
      lastError: result.warning || '',
    }
    persist()
    eastmoneyCache = { at: Date.now(), data: result }
    return {
      linked: true,
      ...publicBook(result),
    }
  }

  function unlinkEastmoney() {
    state.settings.eastmoney = { cookie: '', ut: '', linkedAt: 0, lastError: '' }
    eastmoneyCache = { at: 0, data: null }
    emBrowser.stop()
    persist()
    return { linked: false }
  }

  async function eastmoneyLists(force = false) {
    const account = state.settings.eastmoney || {}
    if (!account.cookie && !account.browser) throw new Error('尚未关联东财账号，请先扫码登录或粘贴 Cookie')
    if (account.browser && !account.cookie) {
      if (!force && eastmoneyCache.data && Date.now() - eastmoneyCache.at < 60_000) {
        return { ...publicBook(eastmoneyCache.data), cached: true }
      }
      const stateNow = await browserSync()
      if (!stateNow.loggedIn) throw new Error(`浏览器里还没有登录东财（${stateNow.message || '未登录'}）`)
      return { ...publicBook(eastmoneyCache.data), cached: false }
    }
    if (!force && eastmoneyCache.data && Date.now() - eastmoneyCache.at < 60_000) {
      return { ...eastmoneyCache.data, cached: true }
    }
    const result = await enrichNames(await fetchEastmoneyAccount(account.cookie))
    eastmoneyCache = { at: Date.now(), data: result }
    if (result.warning) {
      state.settings.eastmoney.lastError = result.warning
      persist()
    }
    return { ...publicBook(result), cached: false }
  }

  async function importEastmoney(codes) {
    const wanted = [...new Set((Array.isArray(codes) ? codes : []).map((code) => String(code).trim()))].filter(
      Boolean,
    )
    if (!wanted.length) throw new Error('请先勾选要添加的股票')
    const added = []
    const skipped = []
    const failed = []
    for (const code of wanted) {
      if (findStock(code)) {
        skipped.push({ code, reason: '已在自选列表中' })
        continue
      }
      if (state.stocks.length >= MAX_STOCKS) {
        failed.push({ code, reason: `自选股最多 ${MAX_STOCKS} 只` })
        continue
      }
      try {
        const resolved = await resolveStock(code)
        if (findStock(resolved.code)) {
          skipped.push({ code: resolved.code, reason: '已在自选列表中' })
          continue
        }
        state.stocks.push({
          code: resolved.code,
          name: resolved.name,
          secid: resolved.secid,
          market: resolved.market,
          kind: resolved.kind,
          addedAt: Date.now(),
        })
        added.push({ code: resolved.code, name: resolved.name })
      } catch (error) {
        failed.push({ code, reason: error instanceof Error ? error.message : String(error) })
      }
    }
    if (added.length) {
      persist()
      scanAll('import')
    }
    return { added, skipped, failed }
  }

  function removeStock(code) {
    const target = String(code || '').trim()
    const index = state.stocks.findIndex((stock) => stock.code === target)
    if (index < 0) throw new Error('该股票不在自选列表中')
    const held = state.portfolio && state.portfolio.positions ? state.portfolio.positions[target] : null
    if (held && Number(held.qty) > 0) throw new Error('持仓中的股票不能删除，请先退回自选列表')
    const [stock] = state.stocks.splice(index, 1)
    const snapshot = state.snapshots[target]
    delete state.snapshots[target]
    state.trash = [
      {
        code: stock.code,
        name: snapshot?.name || stock.name,
        secid: stock.secid,
        market: stock.market,
        kind: stock.kind,
        deletedAt: Date.now(),
      },
      ...state.trash.filter((item) => item.code !== target),
    ].slice(0, 100)
    persist()
    return { code: target }
  }

  function restoreStocks(codes) {
    const wanted = Array.isArray(codes) && codes.length > 0 ? new Set(codes.map(String)) : null
    const restored = []
    let warning = null
    for (const item of [...state.trash]) {
      if (wanted && !wanted.has(item.code)) continue
      if (findStock(item.code)) {
        state.trash = state.trash.filter((entry) => entry.code !== item.code)
        continue
      }
      if (state.stocks.length >= MAX_STOCKS) {
        warning = `已达到自选上限 ${MAX_STOCKS} 只`
        break
      }
      state.stocks.push({
        code: item.code,
        name: item.name,
        secid: item.secid,
        market: item.market,
        kind: item.kind,
        addedAt: Date.now(),
      })
      state.trash = state.trash.filter((entry) => entry.code !== item.code)
      restored.push(item.code)
    }
    persist()
    if (restored.length > 0) scanAll('restore')
    return { restored, warning }
  }

  function clearTrash() {
    const cleared = state.trash.length
    state.trash = []
    persist()
    return { cleared }
  }

  function updateSettings(patch) {
    if (!patch || typeof patch !== 'object') throw new Error('设置格式无效')
    if (typeof patch.cron === 'string') {
      const expression = patch.cron.trim()
      if (!parseCron(expression)) throw new Error('cron 表达式无效，请使用五段格式，例如 */10 9-11,13-14 * * 1-5')
      state.settings.cron = expression
    }
    if (typeof patch.autoScan === 'boolean') state.settings.autoScan = patch.autoScan
    if (Number.isFinite(patch.scanEveryMin)) {
      state.settings.scanEveryMin = Math.min(240, Math.max(5, Math.round(patch.scanEveryMin)))
    }
    if (Number.isFinite(patch.holdScanEveryMin)) {
      state.settings.holdScanEveryMin = Math.min(240, Math.max(5, Math.round(patch.holdScanEveryMin)))
    }
    if (Number.isFinite(patch.watchScanEveryMin)) {
      state.settings.watchScanEveryMin = Math.min(480, Math.max(5, Math.round(patch.watchScanEveryMin)))
    }
    if (typeof patch.preMarketScan === 'boolean') {
      // Legacy switch kept in sync so older clients do not resurrect the pre-market pass.
      state.settings.preMarketScan = patch.preMarketScan
      state.settings.news = { ...state.settings.news, onPreMarket: patch.preMarketScan }
    }
    if (typeof patch.preMarketAt === 'string') {
      const match = /^(\d{1,2}):(\d{2})$/.exec(patch.preMarketAt.trim())
      if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
        throw new Error('盘前刷新时间无效，请使用 HH:MM，例如 09:15')
      }
      state.settings.preMarketAt = `${String(Number(match[1])).padStart(2, '0')}:${match[2]}`
    }
    if (typeof patch.autoQuotes === 'boolean') state.settings.autoQuotes = patch.autoQuotes
    if (Number.isFinite(patch.autoQuoteMin)) {
      state.settings.autoQuoteMin = Math.min(120, Math.max(1, Math.round(patch.autoQuoteMin)))
    }
    if (patch.news && typeof patch.news === 'object') {
      const next = { ...state.settings.news }
      if (typeof patch.news.onSchedule === 'boolean') next.onSchedule = patch.news.onSchedule
      if (typeof patch.news.onPreMarket === 'boolean') next.onPreMarket = patch.news.onPreMarket
      if (patch.news.scheduleScope === 'hold' || patch.news.scheduleScope === 'watch' || patch.news.scheduleScope === 'all') {
        next.scheduleScope = patch.news.scheduleScope
      }
      if (patch.news.preMarketScope === 'hold' || patch.news.preMarketScope === 'watch' || patch.news.preMarketScope === 'all') {
        next.preMarketScope = patch.news.preMarketScope
      }
      state.settings.news = next
      state.settings.preMarketScan = next.onPreMarket
      delete state.settings.newsEnabled
      delete state.settings.newsEveryMin
    }
    if (typeof patch.newsEnabled === 'boolean') {
      // Legacy single switch: propagate to the scheduled and pre-market switches.
      state.settings.news = {
        ...state.settings.news,
        onSchedule: patch.newsEnabled,
        onPreMarket: patch.newsEnabled,
      }
      state.settings.preMarketScan = patch.newsEnabled
      delete state.settings.newsEnabled
      delete state.settings.newsEveryMin
    }
    if (Array.isArray(patch.detailLayout)) {
      state.settings.detailLayout = patch.detailLayout
        .filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 24)
        .slice(0, 20)
    }
    if (Array.isArray(patch.detailHidden)) {
      state.settings.detailHidden = patch.detailHidden
        .filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 24)
        .slice(0, 20)
    }
    if (patch.model && typeof patch.model === 'object') {
      const provider = typeof patch.model.provider === 'string' ? patch.model.provider.trim() : ''
      const model = typeof patch.model.model === 'string' ? patch.model.model.trim() : ''
      if (provider && !model) throw new Error('请选择模型，或把服务商一并留空以跟随 DSH 默认模型')
      state.settings.model = { provider: provider.slice(0, 60), model: model.slice(0, 120) }
    }
    persist()
    return { settings: publicSettings() }
  }

  function updateAnomaly(patch) {
    if (!patch || typeof patch !== 'object') throw new Error('异动设置无效')
    const cfg = state.settings.anomaly
    if (typeof patch.enabled === 'boolean') cfg.enabled = patch.enabled
    if (typeof patch.push === 'boolean') cfg.push = patch.push
    if (typeof patch.includeMarket === 'boolean') cfg.includeMarket = patch.includeMarket
    const clamp = (value, min, max) =>
      Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : null
    for (const [key, min, max] of [
      ['jumpPct', 0.3, 10],
      ['volumeRatio', 1, 20],
      ['cooldownMin', 1, 240],
      ['intervalSec', 30, 600],
    ]) {
      const value = clamp(patch[key], min, max)
      if (value !== null) cfg[key] = value
    }
    persist()
    return { anomaly: cfg }
  }

  function updatePush(patch) {
    if (!patch || typeof patch !== 'object') throw new Error('推送设置无效')
    const push = state.settings.push
    push.channels = push.channels && typeof push.channels === 'object' ? push.channels : {}
    if (typeof patch.enabled === 'boolean') push.enabled = patch.enabled
    if (PUSH_CHANNELS.includes(patch.channel)) push.channel = patch.channel
    if (typeof patch.webhook === 'string') push.webhook = patch.webhook.trim()
    if (patch.secret === null) push.secret = ''
    else if (typeof patch.secret === 'string' && patch.secret.trim() !== '') push.secret = patch.secret.trim()
    if (Number.isFinite(patch.maxPerDay)) push.maxPerDay = Math.max(1, Math.min(200, patch.maxPerDay))
    if (patch.channels && typeof patch.channels === 'object') {
      for (const [id, incoming] of Object.entries(patch.channels)) {
        if (!PUSH_CHANNELS.includes(id) || !incoming || typeof incoming !== 'object') continue
        const target = { ...(push.channels[id] || {}) }
        let changed = false
        for (const [field, value] of Object.entries(incoming)) {
          if (value === null) {
            if (target[field]) changed = true
            target[field] = ''
          } else if (typeof value === 'string' && value.trim() !== '') {
            const next = value.trim()
            if (target[field] !== next) changed = true
            target[field] = next
          }
        }
        // Any configuration change invalidates the previous test result.
        if (changed) {
          target.verified = false
          target.testedAt = 0
          target.testError = ''
        }
        push.channels[id] = target
      }
    }
    persist()
    return { push: publicSettings().push }
  }

  function logPush(entry) {
    state.pushLog = [entry, ...state.pushLog].slice(0, 30)
    persist()
  }

  async function deliver(message) {
    const started = Date.now()
    const requested = PUSH_CHANNELS.includes(message?.channel) ? message.channel : ''
    const channel = requested || state.settings.push.channel
    if (state.settings.push.enabled) {
      const config = state.settings.push.channels?.[channel]
      if (!config || config.verified !== true) {
        const reason = `通道「${CHANNEL_LABEL[channel] || channel}」未通过测试，请先在设置里测试通过`
        logPush({ at: Date.now(), ok: false, channel, title: message?.title, error: reason })
        return { ok: false, error: reason }
      }
    }
    try {
      const result = await sendPush(state.settings.push, message, channel)
      logPush({
        at: Date.now(),
        ok: true,
        channel: result.channel,
        title: message.title,
        ms: Date.now() - started,
      })
      return { ok: true, ...result, ms: Date.now() - started }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      logPush({ at: Date.now(), ok: false, channel, title: message.title, error: reason })
      return { ok: false, error: reason }
    }
  }

  async function testPush(channel = '') {
    const target = PUSH_CHANNELS.includes(channel) ? channel : state.settings.push.channel
    const started = Date.now()
    const message = {
      title: '个股雷达 · 测试推送',
      text: `**个股雷达测试消息**\n\n- 时间：${new Date().toLocaleString()}\n- 自选：${state.stocks.length} 只\n- 通道：${CHANNEL_LABEL[target] || target}`,
    }
    let result
    try {
      const sent = await sendPush(state.settings.push, message, target)
      result = { ok: true, ...sent, ms: Date.now() - started }
      logPush({ at: Date.now(), ok: true, channel: sent.channel, title: message.title, ms: result.ms })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      result = { ok: false, error: reason, ms: Date.now() - started }
      logPush({ at: Date.now(), ok: false, channel: target, title: message.title, error: reason })
    }
    const push = state.settings.push
    push.channels = push.channels && typeof push.channels === 'object' ? push.channels : {}
    const config = { ...(push.channels[target] || {}) }
    config.verified = result.ok === true
    config.testedAt = Date.now()
    config.testError = result.ok ? '' : String(result.error || '测试失败').slice(0, 200)
    push.channels[target] = config
    persist()
    return { ...result, verified: config.verified, testedAt: config.testedAt, testError: config.testError }
  }

  function updateSources(patch) {
    if (!patch || typeof patch !== 'object') throw new Error('数据源设置无效')
    const enabled = { ...state.settings.sources.enabled }
    if (patch.enabled && typeof patch.enabled === 'object') {
      for (const name of ['eastmoney', 'tencent']) {
        if (typeof patch.enabled[name] === 'boolean') enabled[name] = patch.enabled[name]
      }
    }
    let primary = state.settings.sources.primary
    if (patch.primary === 'eastmoney' || patch.primary === 'tencent') primary = patch.primary
    if (!enabled[primary]) {
      const alternative = primary === 'eastmoney' ? 'tencent' : 'eastmoney'
      if (!enabled[alternative]) throw new Error('至少需要启用一个数据源')
      primary = alternative
    }
    state.settings.sources = { ...state.settings.sources, primary, enabled }
    cache.clear()
    persist()
    return { sources: sourceStatus() }
  }

  /* ---------------------------------------------------------------- */
  /* Import / export                                                   */
  /* ---------------------------------------------------------------- */

  function storePreview(preview, source) {
    const token =
      globalThis.crypto?.randomUUID?.() || `imp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    pendingImports.set(token, { ...preview, source, at: Date.now() })
    for (const [key, value] of pendingImports) {
      if (Date.now() - value.at > 10 * 60_000) pendingImports.delete(key)
    }
    return token
  }

  async function buildPreview(body) {
    const existing = new Set(state.stocks.map((stock) => stock.code))

    if (body?.image) {
      const saved = await saveImage(body.image, body.imageName)
      const { text } = await readImageText(ctx.get('tools'), saved.file)
      const codes = extractCodes(text)
      const entries = codes.length > 0 ? codes : extractNames(text.split(/\r?\n/))
      if (entries.length === 0) throw new Error('截图里没有识别到股票代码或名称')
      const preview = await previewEntries(entries, existing, { strict: codes.length === 0 })
      return {
        ...preview,
        source: 'image',
        image: { path: saved.file, bytes: saved.bytes },
        ocr: text.slice(0, 6000),
      }
    }

    if (body?.json !== undefined) {
      let parsed
      try {
        parsed = typeof body.json === 'string' ? JSON.parse(body.json) : body.json
      } catch {
        throw new Error('JSON 解析失败，请检查文件内容')
      }
      const entries = normalizeJson(parsed)
      if (entries.length === 0) throw new Error('JSON 里没有可识别的自选股')
      return { ...(await previewEntries(entries, existing)), source: 'json' }
    }

    const entries = splitTokens(body?.text)
    if (entries.length === 0) throw new Error('请输入股票代码或名称')
    return { ...(await previewEntries(entries, existing)), source: 'text' }
  }

  function applyPreview(token, codes) {
    const entry = pendingImports.get(token)
    if (!entry) throw new Error('预览已过期，请重新解析')
    const wanted =
      Array.isArray(codes) && codes.length > 0
        ? new Set(codes)
        : new Set(entry.items.filter((item) => item.status === 'new').map((item) => item.code))
    const added = []
    let full = false
    for (const item of entry.items) {
      if (item.status !== 'new' || !wanted.has(item.code)) continue
      if (findStock(item.code)) continue
      if (state.stocks.length >= MAX_STOCKS) {
        full = true
        break
      }
      state.stocks.push({
        code: item.code,
        name: item.name,
        secid: item.secid,
        market: Number(String(item.secid).split('.')[0]),
        kind: item.kind,
        addedAt: Date.now(),
      })
      added.push(item.code)
    }
    pendingImports.delete(token)
    persist()
    if (added.length > 0) scanAll('import')
    return {
      added,
      skipped: entry.items.filter((item) => item.status !== 'new').length,
      warning: full ? `已达到自选上限 ${MAX_STOCKS} 只` : null,
    }
  }

  function exportWatchlist() {
    const watchlist = {}
    for (const stock of state.stocks) watchlist[stock.code] = stock.name
    return { version: 1, exportedAt: new Date().toISOString(), watchlist }
  }

  function findTask(id) {
    return (state.tasks || []).find((task) => task.id === id)
  }

  function saveTask(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('任务配置无效')
    const type = taskEngine.listTypes().find((entry) => entry.id === raw.type)
    if (!type) throw new Error('未知任务类型')
    const schedule = buildSchedule(raw.schedule, raw.cron)
    const task = taskEngine.normalizeTask({ ...raw, cron: schedule.cron, schedule })
    if (task.type === 'flow') {
      const pipeline = task.pipeline
      if (pipeline.analyze.mode !== 'agent' && pipeline.analyze.ruleSetId) {
        if (!(state.ruleSets || []).some((item) => item.id === pipeline.analyze.ruleSetId)) throw new Error('规则集不存在')
      }
      if (pipeline.analyze.mode !== 'rule' && pipeline.analyze.agentId) {
        if (!(state.agents || []).some((item) => item.id === pipeline.analyze.agentId)) throw new Error('智能体不存在')
      }
      if (pipeline.output.templateId && !(state.outputTemplates || []).some((item) => item.id === pipeline.output.templateId)) {
        throw new Error('输出模板不存在')
      }
      for (const [key, id] of Object.entries(pipeline.output.templates || {})) {
        if (id && !(state.outputTemplates || []).some((item) => item.id === id)) throw new Error(`输出模板不存在（${key}）`)
      }
    }
    const templateIds = []
    if (task.type === 'flow' && task.pipeline) {
      if (task.pipeline.output?.templateId) templateIds.push(task.pipeline.output.templateId)
      for (const id of Object.values(task.pipeline.output?.templates || {})) if (id) templateIds.push(String(id))
    }
    if (task.params?.templateId) templateIds.push(String(task.params.templateId))
    for (const id of templateIds) {
      const found =
        (state.outputTemplates || []).find((item) => item.id === id) ||
        builtinOutputTemplates().find((item) => item.id === id)
      if (!found) throw new Error(`输出模板不存在（${id}）`)
      if (!templateFitsTask(found, task.type)) {
        throw new Error(`输出模板「${found.name}」不适用于${type.label || task.type}，请换一个或调整模板的适用任务`)
      }
    }
    if (task.notifyChannel) {
      const config = state.settings.push?.channels?.[task.notifyChannel]
      if (!config || config.verified !== true) {
        throw new Error(`通道「${CHANNEL_LABEL[task.notifyChannel] || task.notifyChannel}」未通过测试，请先在设置里测试通过`)
      }
    }
    const index = (state.tasks || []).findIndex((entry) => entry.id === task.id)
    if (index >= 0) state.tasks[index] = task
    else {
      if ((state.tasks || []).length >= 30) throw new Error('任务最多 30 个')
      state.tasks.push(task)
    }
    persist()
    return task
  }

  function deleteTask(id) {
    const index = (state.tasks || []).findIndex((task) => task.id === id)
    if (index < 0) throw new Error('任务不存在')
    state.tasks.splice(index, 1)
    persist()
    return { id }
  }

  function toggleTask(id, enabled) {
    const task = findTask(id)
    if (!task) throw new Error('任务不存在')
    task.enabled = enabled !== false
    persist()
    return { id, enabled: task.enabled }
  }


  /* ------------------------------ orchestration entities ------------------------------ */

  const ENTITY_KINDS = {
    rules: { key: 'ruleSets', normalize: normalizeRuleSet, label: '规则集' },
    agents: { key: 'agents', normalize: normalizeAgent, label: '智能体' },
    output: { key: 'outputTemplates', normalize: normalizeOutputTemplate, label: '输出模板' },
  }

  function saveEntity(kind, raw) {
    const spec = ENTITY_KINDS[kind]
    if (!spec) throw new Error('未知对象类型')
    const existing = (state[spec.key] || []).find((item) => item.id === raw?.id)
    const entity = spec.normalize({
      ...raw,
      builtin: false,
      updatedAt: Date.now(),
      promptHistory: raw?.promptHistory ?? existing?.promptHistory,
    })
    if (!entity.name) throw new Error('名称不能为空')
    // Manual edits become a comparable version too, so "roll back" works for
    // prompts changed through the agent editor and not only for audit patches.
    if (
      existing &&
      kind === 'agents' &&
      (String(existing.prompt || '') !== String(entity.prompt || '') ||
        String(existing.system || '') !== String(entity.system || ''))
    ) {
      entity.promptHistory = [
        {
          at: Date.now(),
          note: '手动编辑',
          score: null,
          before: String(existing.prompt || ''),
          beforeSystem: String(existing.system || ''),
          after: String(entity.prompt || ''),
          version: promptVersion({
            provider: entity.provider,
            model: entity.model,
            system: entity.system,
            prompt: entity.prompt,
          }),
        },
        ...(existing.promptHistory || []),
      ].slice(0, 8)
    }
    const list = (state[spec.key] || []).filter((item) => item.id !== entity.id)
    list.push(entity)
    state[spec.key] = list
    persist()
    return entity
  }

  function deleteEntity(kind, id) {
    const spec = ENTITY_KINDS[kind]
    if (!spec) throw new Error('未知对象类型')
    const item = (state[spec.key] || []).find((entry) => entry.id === id)
    if (!item) throw new Error(`${spec.label}不存在`)
    if (item.builtin) throw new Error(`内置${spec.label}不可删除，可另存副本后修改`)
    const used = (state.tasks || []).find((task) => {
      const pipeline = task.pipeline || {}
      return pipeline.analyze?.ruleSetId === id || pipeline.analyze?.agentId === id || pipeline.output?.templateId === id
    })
    if (used) throw new Error(`${spec.label}正被任务「${used.name}」使用，先改任务再删除`)
    state[spec.key] = (state[spec.key] || []).filter((entry) => entry.id !== id)
    persist()
    return { id }
  }

  function parseDraftJson(text) {
    const cleaned = String(text || '').replace(/```json/gi, '```').replace(/```/g, '')
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start < 0 || end <= start) throw new Error('模型没有返回 JSON 草稿')
    return JSON.parse(cleaned.slice(start, end + 1))
  }

  function contextForPrompt() {
    const stockLines = (state.stocks || []).map((stock) => {
      const snapshot = state.snapshots[stock.code] || {}
      const quote = snapshot.quote || {}
      const pct = typeof quote.changePct === 'number' ? `${quote.changePct > 0 ? '+' : ''}${quote.changePct.toFixed(2)}%` : '-'
      return `${stock.name || stock.code} ${stock.code} 现价${quote.price ?? '-'} ${pct} 建议${snapshot.advice?.action || '-'}`
    })
    const indices = (state.market?.indices || [])
      .map((index) => `${index.name || index.secid || ''} ${typeof index.changePct === 'number' ? index.changePct.toFixed(2) : '?'}%`)
      .join(' / ')
    return {
      date: new Date().toLocaleDateString('zh-CN'),
      time: new Date().toTimeString().slice(0, 5),
      stocks: stockLines.join('\n') || '（自选为空）',
      indices: indices || '（暂无指数数据）',
      breadth: state.market?.breadth ? `上涨 ${state.market.breadth.up} / 下跌 ${state.market.breadth.down}` : '（暂无）',
      market: state.market ? `趋势 ${state.market.regime || '-'}、评分 ${state.market.score ?? '-'}` : '（暂无）',
      triggers: '（测试环境无触发）',
      signals: '（测试环境无信号）',
      memory: '',
    }
  }

  function fillPrompt(text, data) {
    return String(text || '').replace(/\{\{(\w+)\}\}/g, (match, key) => (key in data ? String(data[key]) : match))
  }

  async function generateDraft(kind, prompt) {
    if (!prompt || !String(prompt).trim()) throw new Error('请先描述需求')
    const catalog = ruleCatalog()
      .map((item) => `- ${item.id}（${item.name}）：参数 ${(item.params || []).map((p) => `${p.key}:${p.type}`).join('、') || '无'}`)
      .join('\n')
    const sections = SECTION_CATALOG.map((item) => `- ${item.id}（${item.name}）`).join('\n')
    const specs = {
      rules: `请生成一个规则集，输出 JSON：{"name":"名称","description":"一句话说明","rules":[{"kind":"规则ID","label":"显示名","params":{...},"enabled":true}]}。\n可用规则ID：\n${catalog}\n规则按数组顺序执行。至少 3 条规则，参数取合理默认值。`,
      agent: `请生成一个智能体，输出 JSON：{"name":"名称","description":"一句话说明","system":"系统提示词","prompt":"用户提示词，可用占位符 {{date}} {{time}} {{stocks}} {{indices}} {{breadth}} {{market}} {{triggers}} {{signals}} {{memory}}","temperature":0.4,"maxTokens":1600}。\n要求：只分析不取数，先结论后依据，动作只能从 加仓/持有/观望/减仓/回避 中选。`,
      output: `请生成一个输出模板，输出 JSON：{"name":"名称","description":"一句话说明","format":"markdown|html|text","sections":["节ID"],"style":"风格说明"}。\n可用节ID：\n${sections}\n至少 3 节，按展示顺序排列。`,
    }
    if (!specs[kind]) throw new Error('未知生成类型')
    const fallback = llm.defaultSelection()
    if (!fallback || !fallback.provider || !fallback.model) {
      throw new Error('当前没有可用的大模型，请先在 DSH 里登录或选择默认模型')
    }
    const text = await llm.complete({
      provider: fallback.provider,
      model: fallback.model,
      system: '你是编排配置生成器，只输出 JSON，不要解释，不要 Markdown 代码块以外的文字。',
      prompt: `${specs[kind]}\n\n用户需求：${prompt}`,
      maxTokens: 1800,
      temperature: 0.5,
    })
    const raw = parseDraftJson(text)
    if (kind === 'rules') return { draft: normalizeRuleSet({ ...raw, id: '', builtin: false }) }
    if (kind === 'agent') return { draft: normalizeAgent({ ...raw, id: '', builtin: false }) }
    return { draft: normalizeOutputTemplate({ ...raw, id: '', builtin: false }) }
  }

  async function testRuleSet(id) {
    const ruleSet = (state.ruleSets || []).find((item) => item.id === id)
    if (!ruleSet) throw new Error('规则集不存在')
    const { empty, ctx: context, reason } = await collect({
      state,
      sources,
      scanAll,
      refreshMarket,
      blocks: ['quotes', 'indices', 'breadth', 'market', 'technical'],
      manual: true,
      needBars: true,
      taskId: 'preview-rules',
    })
    if (empty) return { empty, reason, triggers: [], signals: [], hints: [] }
    const result = evaluateRuleSet(ruleSet, context)
    return {
      at: Date.now(),
      stocks: context.rows.length,
      triggers: result.triggers,
      signals: result.signals,
      hints: result.hints,
      notes: result.notes,
      matched: result.matched,
      summary: blockSummary(context),
    }
  }

  async function testAgent(id) {
    const agent = (state.agents || []).find((item) => item.id === id)
    if (!agent) throw new Error('智能体不存在')
    const data = contextForPrompt()
    const fallback = llm.defaultSelection()
    const text = await llm.complete({
      provider: agent.provider || fallback?.provider,
      model: agent.model || fallback?.model,
      system: fillPrompt(agent.system, data),
      prompt: fillPrompt(agent.prompt, data),
      maxTokens: Math.min(600, agent.maxTokens || 600),
      temperature: agent.temperature,
    })
    return { at: Date.now(), text, provider: agent.provider || fallback?.provider || '', model: agent.model || fallback?.model || '' }
  }

  // Public extension point: another plugin can add a task type with

  // ctx.stockTasks.registerType({ id, label, params, run }).
  if (typeof ctx.provide === 'function') {
    const disposer = ctx.provide('stockTasks', {
      registerType: (type) => taskEngine.registerType(type),
      listTypes: () => taskEngine.listTypes(),
      runTask: (id) => {
        const task = findTask(id)
        return task ? taskEngine.runTask(task, { manual: true }) : Promise.resolve({ ok: false, error: '任务不存在' })
      },
    })
    if (typeof disposer === 'function') ctx.effect(() => disposer, 'stock-watch: task service')
  }

  /* ---------------------------------------------------------------- */
  /* HTTP surface                                                      */
  /* ---------------------------------------------------------------- */

  const boardConstituents = new Map()
  const BOARD_CACHE_MS = 3 * 60_000
  const extrasCache = new Map()
  const EXTRAS_CACHE_MS = 2 * 60_000

  /** Per-stock funds / chips / signals for the detail panel; empty values never block others. */
  async function extrasFor(stock) {
    const cached = extrasCache.get(stock.code)
    if (cached && Date.now() - cached.at < EXTRAS_CACHE_MS) return cached.data
    const empty = { chip: null, source: null }
    const [chipResult, flowResult, signalResult] = await Promise.all([
      typeof sources.chip === 'function'
        ? sources.chip(stock.code).catch(() => empty)
        : Promise.resolve(empty),
      typeof sources.fundFlow === 'function'
        ? sources.fundFlow(stock.secid || stock.code, 5).catch(() => ({ flow: [], source: null }))
        : Promise.resolve({ flow: [], source: null }),
      typeof sources.klineSignals === 'function'
        ? sources.klineSignals(stock.code, 35).catch(() => ({ signals: [], source: null }))
        : Promise.resolve({ signals: [], source: null }),
    ])
    const data = {
      code: stock.code,
      name: stock.name,
      kind: stock.kind,
      chip: chipResult.chip || null,
      chipSource: chipResult.source || null,
      fundFlow: Array.isArray(flowResult.flow) ? flowResult.flow.slice(-5) : [],
      fundFlowSource: flowResult.source || null,
      signals: Array.isArray(signalResult.signals) ? signalResult.signals.slice(0, 8) : [],
      signalsSource: signalResult.source || null,
      updatedAt: Date.now(),
    }
    extrasCache.set(stock.code, { at: Date.now(), data })
    return data
  }

  async function handleAPI(request, response) {
    if (!isLoopback(request) || request.headers['x-stock-watch'] !== '1') {
      sendJSON(response, 403, { ok: false, error: '仅允许本机页面访问' })
      return
    }
    const url = new URL(request.url || '/', 'http://127.0.0.1')
    if (!url.pathname.startsWith(API_PREFIX)) {
      sendJSON(response, 404, { ok: false, error: '未知接口' })
      return
    }
    const route = url.pathname.slice(API_PREFIX.length) || '/'

    try {
      if (route === '/cache' && request.method === 'GET') {
        sendJSON(response, 200, { ok: true, data: Archive.stats() })
        return
      }
      if (route === '/cache/clear' && request.method === 'POST') {
        sendJSON(response, 200, { ok: true, data: { removed: Archive.clear() } })
        return
      }
      if (route === '/mcp' && request.method === 'GET') {
        const tools = ctx.get('tools')
        const names = [
          'get_industry_list',
          'get_northbound_flow_summary',
          'get_individual_fund_flow',
          'get_chip_distribution',
          'get_zt_pool',
          'get_dragon_tiger_detail',
          'get_kline_signals',
        ]
        sendJSON(response, 200, {
          ok: true,
          data: {
            server: 'stock-sdk',
            hostTools: Boolean(tools),
            tools: names.map((name) => ({
              name,
              registered: Boolean(tools && typeof tools.get === 'function' && tools.get(`mcp__stock-sdk__${name}`)),
            })),
            stats: mcp.status(),
            updatedAt: Date.now(),
          },
        })
        return
      }
      if (route === '/extras' && request.method === 'GET') {
        const code = String(url.searchParams.get('code') || '').trim()
        const stock = state.stocks.find((item) => item.code === code)
        if (!stock) {
          sendJSON(response, 404, { ok: false, error: '自选里没有这只标的' })
          return
        }
        sendJSON(response, 200, { ok: true, data: await extrasFor(stock) })
        return
      }
      if (route === '/health' && request.method === 'GET') {
        sendJSON(response, 200, {
          ok: true,
          data: {
            plugin: 'stock-watch',
            stateVersion: state.version,
            stocks: state.stocks.length,
            tasks: (state.tasks || []).length,
            tasksHealth: (state.tasks || []).map((task) => ({
              id: task.id,
              name: task.name,
              type: task.type,
              enabled: task.enabled !== false,
              lastStatus: task.lastStatus || null,
              lastError: task.lastError || null,
              lastRunAt: task.lastRunAt || null,
              failStreak: Number(task.failStreak) || 0,
            })),
            alerts: (state.alerts || []).length,
            traders: (state.traders || []).map((trader) => ({
              id: trader.id,
              name: trader.name,
              enabled: trader.enabled !== false,
              lastStatus: trader.lastStatus || null,
              lastRunAt: trader.lastRunAt || null,
              lastError: trader.lastError || null,
            })),
            history: (state.history || []).length,
            lastScanAt: state.lastScanAt,
            lastScanError: state.lastScanError,
            sources: {
              primary: state.settings.sources.primary,
              enabled: state.settings.sources.enabled,
              health: healthySources(state.sourceHealth),
            },
            vision: { available: hasVisionBridge(ctx.get('tools')) },
            dataDir: dataDir(),
            cache: Archive.stats(),
            uptimeSec: Math.round(process.uptime()),
          },
        })
        return
      }
      if (route === '/traders' && request.method === 'GET') {
        sendJSON(response, 200, { ok: true, data: { traders: traderEngine.list() } })
        return
      }
      if (route === '/traders/detail' && request.method === 'GET') {
        const id = String(url.searchParams.get('id') || '')
        sendJSON(response, 200, { ok: true, data: traderEngine.detail(id) })
        return
      }
      if (route === '/traders/save' && request.method === 'POST') {
        const body = await readBody(request)
        const trader = traderEngine.saveTrader(body?.trader || body)
        sendJSON(response, 200, { ok: true, data: { ...publicPayload(), trader } })
        return
      }
      if (route === '/traders/delete' && request.method === 'POST') {
        const body = await readBody(request)
        traderEngine.deleteTrader(String(body?.id || ''))
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/traders/toggle' && request.method === 'POST') {
        const body = await readBody(request)
        traderEngine.toggleTrader(String(body?.id || ''), body?.enabled !== false)
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/traders/reset' && request.method === 'POST') {
        const body = await readBody(request)
        traderEngine.resetTrader(String(body?.id || ''))
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/traders/run' && request.method === 'POST') {
        const body = await readBody(request)
        const result = await traderEngine.runTrader(String(body?.id || ''), { manual: true, trigger: 'manual' })
        sendJSON(response, 200, { ok: true, data: { ...publicPayload(), run: result?.run || null } })
        return
      }
      if (route === '/traders/order/save' && request.method === 'POST') {
        const body = await readBody(request)
        const order = await traderEngine.saveOrder(String(body?.traderId || body?.id || ''), body?.order || body)
        sendJSON(response, 200, { ok: true, data: { ...publicPayload(), order } })
        return
      }
      if (route === '/traders/order/cancel' && request.method === 'POST') {
        const body = await readBody(request)
        const order = traderEngine.cancelOrder(String(body?.traderId || body?.id || ''), String(body?.orderId || ''))
        sendJSON(response, 200, { ok: true, data: { ...publicPayload(), order } })
        return
      }
      if (route === '/portfolio/position' && request.method === 'POST') {
        const body = await readBody(request)
        sendJSON(response, 200, { ok: true, data: savePortfolioPosition(body) })
        return
      }
      if (route === '/portfolio/position/remove' && request.method === 'POST') {
        const body = await readBody(request)
        sendJSON(response, 200, { ok: true, data: removePortfolioPosition(body?.code) })
        return
      }
      if (route === '/portfolio/trade' && request.method === 'POST') {
        const body = await readBody(request)
        sendJSON(response, 200, { ok: true, data: recordPortfolioTrade(body) })
        return
      }
      if (route === '/portfolio/trade/remove' && request.method === 'POST') {
        const body = await readBody(request)
        sendJSON(response, 200, { ok: true, data: removePortfolioTrade(body?.id) })
        return
      }
      if (route === '/portfolio/trades' && request.method === 'GET') {
        const url = new URL(request.url || '/', 'http://loopback')
        const code = String(url.searchParams.get('code') || '').trim().toUpperCase()
        const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 50, 1), 500)
        const book = normalizePortfolio(state.portfolio)
        const trades = (code ? book.trades.filter((trade) => trade.code === code) : book.trades).slice(0, limit)
        sendJSON(response, 200, { ok: true, data: { trades, stats: tradeStats(book), totals: tradeStats(book).count } })
        return
      }
      if (route === '/portfolio/plan' && request.method === 'GET') {
        const url = new URL(request.url || '/', 'http://loopback')
        const data = await portfolioPlan(url.searchParams.get('code'))
        sendJSON(response, 200, { ok: true, data })
        return
      }
      if (route === '/portfolio/risk' && request.method === 'GET') {
        const url = new URL(request.url || '/', 'http://loopback')
        const data = await portfolioRisk(url.searchParams.get('force') === '1')
        sendJSON(response, 200, { ok: true, data })
        return
      }
      if (route === '/tips' && request.method === 'GET') {
        const code = String(url.searchParams.get('code') || '').trim().toUpperCase()
        const stock = (state.stocks || []).find((item) => item.code === code)
        if (!stock) throw new Error('未找到该股票')
        const snapshot = state.snapshots[code] || {}
        const secid = stock.secid || snapshot.secid || ''
        let fundflow = []
        if (secid) {
          fundflow = await cached(`tipfund:${secid}`, 30 * 60_000, () => sources.fundFlow(secid, 5)).catch(() => [])
          if (!Array.isArray(fundflow)) fundflow = []
        }
        const news = snapshot.news || null
        const book = decorateStocks([
          {
            ...stock,
            quote: snapshot.quote || null,
            trend: snapshot.trend || null,
            advice: snapshot.advice || null,
            boards: snapshot.boards || [],
            news,
          },
        ], state.portfolio)
        const decorated = book.stocks[0] || stock
        const plan = planFor(decorated, state.portfolio, book.summary)
        const tips = buildTips({
          quote: decorated.quote || snapshot.quote || null,
          trend: decorated.trend || snapshot.trend || null,
          holding: decorated.holding || null,
          plan,
          market: marketFor(decorated.kind || stock.kind),
          boards: snapshot.boards || [],
          kind: decorated.kind || stock.kind,
          fundflow,
          news,
        })
        const pitch = await tipPitch(stock, decorated, tips, { fundflow, news })
        if (pitch) tips.pitch = pitch
        recordTip(stock, decorated, tips)
        const stats = await computeTipStats()
        sendJSON(response, 200, { ok: true, data: { tips, quoteAt: snapshot.quoteAt || null, stats } })
        return
      }
      if (route === '/tips/stats' && request.method === 'GET') {
        const stats = await computeTipStats(true)
        sendJSON(response, 200, { ok: true, data: stats })
        return
      }
      if (route === '/conditions' && request.method === 'GET') {
        sendJSON(response, 200, { ok: true, data: conditionBook() })
        return
      }
      if (route === '/conditions/save' && request.method === 'POST') {
        const body = await readBody(request)
        sendJSON(response, 200, { ok: true, data: saveConditionRule(body) })
        return
      }
      if (route === '/conditions/delete' && request.method === 'POST') {
        const body = await readBody(request)
        sendJSON(response, 200, { ok: true, data: deleteConditionRule(body?.id) })
        return
      }
      if (route === '/conditions/toggle' && request.method === 'POST') {
        const body = await readBody(request)
        sendJSON(response, 200, { ok: true, data: toggleConditionRule(body) })
        return
      }
      if (route === '/conditions/test' && request.method === 'POST') {
        const body = await readBody(request)
        sendJSON(response, 200, { ok: true, data: testConditionRule(body) })
        return
      }
      if (route === '/backup/list' && request.method === 'GET') {
        const backups = await listBackups()
        sendJSON(response, 200, { ok: true, data: { dir: backupsDir(), keep: 14, backups } })
        return
      }
      if (route === '/backup/create' && request.method === 'POST') {
        const backup = await createBackup({ state, reason: 'manual' })
        sendJSON(response, 200, { ok: true, data: { backup, backups: await listBackups() } })
        return
      }
      if (route === '/backup/restore' && request.method === 'POST') {
        const body = await readBody(request)
        const name = String(body?.name || '').trim()
        const { state: restored } = await restoreBackup(name)
        const next = normalizeState(restored)
        for (const key of Object.keys(state)) delete state[key]
        Object.assign(state, next)
        cache.clear()
        saver.schedule()
        await saver.flush()
        sendJSON(response, 200, {
          ok: true,
          data: { restored: name, stocks: state.stocks.length, tasks: (state.tasks || []).length },
        })
        return
      }
      if (route === '/state' && request.method === 'GET') {
        await refreshQuotes()
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/boards/constituents' && request.method === 'GET') {
        const code = String(url.searchParams.get('code') || '').trim()
        const size = Math.max(3, Math.min(12, Number(url.searchParams.get('size')) || 6))
        if (!/^[A-Za-z0-9]{2,12}$/.test(code)) {
          sendJSON(response, 409, { ok: false, error: '板块代码无效' })
          return
        }
        const cached = boardConstituents.get(code)
        if (cached && Date.now() - cached.at < BOARD_CACHE_MS) {
          sendJSON(response, 200, { ok: true, data: { code, items: cached.items, cached: true } })
          return
        }
        const pick = (rows) =>
          (Array.isArray(rows) ? rows : [])
            .slice(0, size)
            .map((row) => ({ code: row.code, name: row.name, price: row.price, changePct: row.changePct }))
        let items = pick(await sources.peers(code, size).catch(() => []))
        if (!items.length) {
          const fallback = await sources.rank({ fs: `b:${code}`, fid: 'f3', size }).catch(() => null)
          items = pick(fallback?.rows || [])
        }
        if (items.length) boardConstituents.set(code, { at: Date.now(), items })
        sendJSON(response, 200, { ok: true, data: { code, items, cached: false } })
        return
      }
      if (route === '/search' && request.method === 'GET') {
        const query = url.searchParams.get('q') || ''
        const items = await searchStocks(query)
        sendJSON(response, 200, { ok: true, data: items })
        return
      }
      if (route === '/scan' && request.method === 'POST') {
        const body = await readBody(request).catch(() => null)
        const result = await scanAll('manual', {
          force: body?.force === true,
          news: true,
          newsScope: 'all',
        })
        if (!result.ok) {
          sendJSON(response, 409, { ok: false, error: result.error })
          return
        }
        sendJSON(response, 200, {
          ok: true,
          data: {
            ...publicPayload(),
            scan: { count: result.count, errors: result.errors, forced: body?.force === true },
          },
        })
        return
      }
      if (route === '/refresh' && request.method === 'POST') {
        await refreshQuotes(true)
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/quotes/refresh' && request.method === 'POST') {
        await refreshQuotes(true)
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/news/refresh' && request.method === 'POST') {
        const body = await readBody(request).catch(() => null)
        const code = typeof body?.code === 'string' && body.code ? body.code : null
        const result = await refreshNews(code ? [code] : null)
        sendJSON(response, 200, { ok: true, data: { news: result, ...publicPayload() } })
        return
      }
      if (route === '/add' && request.method === 'POST') {
        const body = await readBody(request)
        const result = await addStock(body?.query)
        sendJSON(response, 200, { ok: true, data: { ...publicPayload(), added: result.stock } })
        return
      }
      if (route === '/remove' && request.method === 'POST') {
        const body = await readBody(request)
        removeStock(body?.code)
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/settings' && request.method === 'POST') {
        const body = await readBody(request)
        updateSettings(body)
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/push' && request.method === 'POST') {
        const body = await readBody(request)
        updatePush(body)
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/push/test' && request.method === 'POST') {
        const body = await readBody(request).catch(() => null)
        const result = await testPush(body?.channel)
        sendJSON(response, 200, { ok: true, data: { result, ...publicPayload() } })
        return
      }
      if (route === '/review' && request.method === 'GET') {
        const days = Number(url.searchParams.get('days') || 7)
        const data = await reviewHistory(days)
        sendJSON(response, 200, { ok: true, data })
        return
      }
      if (route === '/chart' && request.method === 'GET') {
        const code = String(url.searchParams.get('code') || '').trim()
        const limit = Math.min(480, Math.max(20, Number(url.searchParams.get('limit') || 240)))
        const stock = state.stocks.find((item) => item.code === code)
        if (!stock) {
          sendJSON(response, 404, { ok: false, error: '未找到该自选股' })
          return
        }
        const result = await cached(`intraday:${stock.secid}`, 60_000, () => sources.intraday(stock, limit)).catch(
          () => ({ bars: [], source: null }),
        )
        const snapshot = state.snapshots[stock.code] || {}
        sendJSON(response, 200, {
          ok: true,
          data: {
            code: stock.code,
            name: snapshot.name || stock.name,
            secid: stock.secid,
            source: result.source,
            prevClose: snapshot.quote?.prevClose ?? null,
            price: snapshot.quote?.price ?? null,
            bars: result.bars || [],
            chartAt: Date.now(),
          },
        })
        return
      }
      if (route === '/report/run' && request.method === 'GET') {
        const runId = url.searchParams.get('runId') || ''
        const analysis = await reportForRun(runId, url.searchParams.get('force') === '1')
        sendJSON(response, 200, { ok: true, data: { analysis } })
        return
      }
      if (route === '/report/proposal' && request.method === 'GET') {
        const runId = url.searchParams.get('runId') || ''
        const run = (state.taskRuns || []).find((item) => item.id === runId)
        if (!run) throw new Error('运行记录不存在')
        const task = (state.tasks || []).find((item) => item.id === run.taskId) || null
        const { agent } = auditTargetFor(task)
        const analysis = await reportForRun(runId, url.searchParams.get('force') === '1')
        const proposal = buildProposal({ run, task, agent, analysis })
        sendJSON(response, 200, { ok: true, data: { proposal } })
        return
      }
      if (route === '/report/apply-prompt' && request.method === 'POST') {
        const body = await readBody(request)
        const applied = applyPromptPatch(body || {})
        sendJSON(response, 200, { ok: true, data: { ...publicPayload(), applied } })
        return
      }
      if (route === '/report/stats' && request.method === 'GET') {
        const data = await reportStats({
          days: url.searchParams.get('days'),
          taskId: url.searchParams.get('taskId') || '',
          limit: url.searchParams.get('limit'),
          force: url.searchParams.get('force') === '1',
        })
        sendJSON(response, 200, { ok: true, data })
        return
      }
      if (route === '/report/prompt-stats' && request.method === 'GET') {
        const data = await promptStatsFor({
          days: url.searchParams.get('days'),
          agentId: url.searchParams.get('agentId') || '',
        })
        sendJSON(response, 200, { ok: true, data })
        return
      }
      if (route === '/report/keep-prompt' && request.method === 'POST') {
        const body = await readBody(request)
        const kept = keepPromptVersion(body || {})
        sendJSON(response, 200, { ok: true, data: { ...publicPayload(), kept } })
        return
      }
      if (route === '/report/rollback-prompt' && request.method === 'POST') {
        const body = await readBody(request)
        const rolled = rollbackPromptVersion(body || {})
        sendJSON(response, 200, { ok: true, data: { ...publicPayload(), rolled } })
        return
      }
      if (route === '/backtest/strategies' && request.method === 'GET') {
        sendJSON(response, 200, {
          ok: true,
          data: { strategies: listPortfolioStrategies(), defaults: PORTFOLIO_DEFAULTS },
        })
        return
      }
      if (route === '/backtest/runs' && request.method === 'GET') {
        sendJSON(response, 200, { ok: true, data: { runs: listBacktestReports() } })
        return
      }
      if (route === '/backtest/report' && request.method === 'GET') {
        const data = readBacktestReport(url.searchParams.get('id'))
        sendJSON(response, 200, { ok: true, data })
        return
      }
      if (route === '/backtest/run' && request.method === 'POST') {
        const body = await readBody(request)
        const data = await portfolioBacktest(body || {})
        sendJSON(response, 200, { ok: true, data })
        return
      }
      if (route === '/bars/status' && request.method === 'GET') {
        sendJSON(response, 200, { ok: true, data: barStore.status() })
        return
      }
      if (route === '/bars/sync' && request.method === 'POST') {
        const body = (await readBody(request).catch(() => null)) || {}
        const data = await syncBars(body)
        sendJSON(response, 200, { ok: true, data })
        return
      }
      if (route === '/backtest' && request.method === 'GET') {
        const data = await backtestFor(url.searchParams.get('ruleSetId'), url.searchParams.get('days'))
        sendJSON(response, 200, { ok: true, data })
        return
      }
      if (route === '/backtest/compare' && request.method === 'GET') {
        const ruleSetId = url.searchParams.get('ruleSetId') || ''
        const taskId = url.searchParams.get('taskId') || ''
        const [backtest, live, outOfSample] = await Promise.all([
          backtestFor(ruleSetId, url.searchParams.get('days')),
          liveStatsFor(ruleSetId, taskId),
          picksOutOfSample(),
        ])
        sendJSON(response, 200, { ok: true, data: { backtest, live, outOfSample } })
        return
      }
      if (route === '/llm/usage' && request.method === 'GET') {
        sendJSON(response, 200, { ok: true, data: llmUsageSummary() })
        return
      }
      if (route === '/llm/budget' && request.method === 'POST') {
        const body = await readBody(request)
        const budget = Number(body?.monthlyBudget)
        const prices = body?.prices && typeof body.prices === 'object' ? body.prices : null
        state.settings.cost = {
          ...(state.settings.cost || {}),
          monthlyBudget: Number.isFinite(budget) ? Math.max(0, Math.min(1e6, budget)) : 0,
          prices: prices || state.settings.cost?.prices || {},
        }
        persist()
        sendJSON(response, 200, { ok: true, data: { ...llmUsageSummary(), settings: publicSettings() } })
        return
      }
      if (route === '/ledger' && request.method === 'GET') {
        const data = await ledgerFor(url.searchParams.get('days'))
        sendJSON(response, 200, { ok: true, data })
        return
      }
      if (route === '/ledger/export' && request.method === 'GET') {
        const format = (url.searchParams.get('format') || 'csv').toLowerCase()
        const data = await ledgerFor(url.searchParams.get('days'))
        if (format === 'json') {
          sendJSON(response, 200, { ok: true, data })
          return
        }
        const csv = ledgerCsv(data)
        response.writeHead(200, {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="stock-watch-ledger-${data.days}d.csv"`,
          'cache-control': 'no-store',
        })
        response.end('\uFEFF' + csv)
        return
      }
      if (route === '/anomaly' && request.method === 'GET') {
        sendJSON(response, 200, {
          ok: true,
          data: { settings: state.settings.anomaly, alerts: (state.alerts || []).slice(0, 50) },
        })
        return
      }
      if (route === '/anomaly/settings' && request.method === 'POST') {
        const body = await readBody(request)
        updateAnomaly(body)
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/anomaly/check' && request.method === 'POST') {
        const result = await anomalyMonitor.check({ manual: true })
        sendJSON(response, 200, { ok: true, data: { result, ...publicPayload() } })
        return
      }
      if (route === '/anomaly/clear' && request.method === 'POST') {
        state.alerts = []
        state.anomalyCooldowns = {}
        persist()
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/score' && request.method === 'POST') {
        const body = await readBody(request)
        const result = await tempScore(body.codes)
        return sendJSON(response, 200, { ok: true, data: result })
      }
      if (route === '/picks/overview' && request.method === 'GET') {
        sendJSON(response, 200, { ok: true, data: await pickOverview() })
        return
      }
      if (route === '/picks/rules' && request.method === 'GET') {
        sendJSON(response, 200, { ok: true, data: { rules: pickPresets() } })
        return
      }
      if (route === '/picks/rules' && request.method === 'POST') {
        const body = (await readBody(request).catch(() => null)) || {}
        try {
          const order = pickRules().length + 1
          const created = createRule(body, { order })
          replaceRule(created)
          sendJSON(response, 200, { ok: true, data: { rule: ruleList([created])[0], rules: pickPresets() } })
        } catch (error) {
          sendJSON(response, 409, { ok: false, error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      const pickRuleRoute = route.match(/^\/picks\/rules\/([A-Za-z0-9-]+)(?:\/(restore|delete))?$/)
      if (pickRuleRoute && request.method === 'POST') {
        const [, id, action] = pickRuleRoute
        const body = (await readBody(request).catch(() => null)) || {}
        const current = findRule(id)
        if (!current) {
          sendJSON(response, 404, { ok: false, error: '规则不存在' })
          return
        }
        if (action === 'delete') {
          // Deleting a rule never rewrites past batches: they keep presetName and
          // ruleVersions, so the screening basis stays traceable.
          state.picksRules = pickRules().filter((item) => String(item.id) !== String(id))
          // 记下来，避免内置规则在下次启动时被重新播种
          const removed = new Set(Array.isArray(state.picksRuleRemoved) ? state.picksRuleRemoved : [])
          removed.add(String(id))
          state.picksRuleRemoved = [...removed]
          state.settings.picks.presetIds = (picksSettings().presetIds || []).filter((item) => String(item) !== String(id))
          saver.schedule()
          sendJSON(response, 200, { ok: true, data: { rules: pickPresets() } })
          return
        }
        if (action === 'restore') {
          const result = restoreRuleVersion(current, body.version)
          if (!result.changed) {
            sendJSON(response, 409, { ok: false, error: '该版本不存在' })
            return
          }
          replaceRule(result.rule)
          sendJSON(response, 200, { ok: true, data: { rule: ruleList([result.rule])[0], rules: pickPresets() } })
          return
        }
        // A pure enable/disable toggle is not a筛选口径 change, so it must not
        // bump the version.
        if (body.toggle === true) {
          replaceRule(setRuleEnabled(current, body.enabled))
        } else {
          const result = editRule(current, body, { note: body.note })
          replaceRule(result.rule)
        }
        sendJSON(response, 200, { ok: true, data: { rule: ruleList([pickRules().find((item) => String(item.id) === String(id))])[0], rules: pickPresets() } })
        return
      }
      if (route === '/picks/settings' && request.method === 'POST') {
        const body = (await readBody(request).catch(() => null)) || {}
        const cfg = picksSettings()
        if (typeof body.auto === 'boolean') {
          cfg.auto = body.auto
          // 「每个交易日盘后自动跑」直接对应任务开关，避免两套状态打架
          const task = (state.tasks || []).find((item) => item.id === 'task-pick-screen')
          if (task) task.enabled = body.auto
        }
        if (typeof body.conceptOnly === 'boolean') cfg.conceptOnly = body.conceptOnly
        if (typeof body.excludeBearish === 'boolean') cfg.excludeBearish = body.excludeBearish
        if (typeof body.exitPolicy === 'string' && ['hold', 'tp', 'sl', 'both'].includes(body.exitPolicy)) {
          cfg.exitPolicy = body.exitPolicy
        }
        if (Array.isArray(body.markets)) {
          cfg.markets = body.markets.filter((id) => MARKETS.some((item) => item.id === id))
        }
        if (Array.isArray(body.presetIds)) cfg.presetIds = body.presetIds.filter((id) => pickRules().some((item) => String(item.id) === String(id)))
        if (Number.isFinite(Number(body.limit))) cfg.limit = Math.max(1, Math.min(30, Number(body.limit)))
        if (Number.isFinite(Number(body.costPct))) cfg.costPct = Math.max(0, Math.min(2, Number(body.costPct)))
        persist()
        sendJSON(response, 200, { ok: true, data: { picks: cfg } })
        return
      }
      if (route === '/picks/check' && request.method === 'POST') {
        const body = (await readBody(request).catch(() => null)) || {}
        try {
          const selection = resolveSelection(body)
          const conflicts = ruleConflicts({
            presets: selection.presets,
            limit: selection.limit,
            options: selection.options,
            market: { score: (state.market || {}).score },
          })
          sendJSON(response, 200, { ok: true, data: { conflicts, ok: !conflicts.some((item) => item.level === 'error') } })
        } catch (error) {
          sendJSON(response, 409, { ok: false, error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      if (route === '/picks/screen' && request.method === 'POST') {
        const body = (await readBody(request).catch(() => null)) || {}
        try {
          const result = await previewPicks(body)
          sendJSON(response, 200, { ok: true, data: result })
        } catch (error) {
          sendJSON(response, 409, { ok: false, error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      if (route === '/picks/confirm' && request.method === 'POST') {
        const body = (await readBody(request).catch(() => null)) || {}
        try {
          const result = await confirmPicks(body)
          sendJSON(response, 200, { ok: true, data: { ...result, overview: await pickOverview() } })
        } catch (error) {
          sendJSON(response, 409, { ok: false, error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      if (route === '/picks/run' && request.method === 'POST') {
        const body = (await readBody(request).catch(() => null)) || {}
        const wantedPresets = Array.isArray(body.presetIds) ? body.presetIds : picksSettings().presetIds
        const wantedMarkets = Array.isArray(body.markets) ? body.markets : picksSettings().markets
        if (!wantedPresets || !wantedPresets.length) {
          sendJSON(response, 409, { ok: false, error: '请至少选择一个规则' })
          return
        }
        if (!wantedMarkets || !wantedMarkets.length) {
          sendJSON(response, 409, { ok: false, error: '请至少选择一个市场' })
          return
        }
        try {
          const result = await runPicks(body)
          sendJSON(response, 200, { ok: true, data: result })
        } catch (error) {
          sendJSON(response, 409, { ok: false, error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      if (route === '/picks/track' && request.method === 'POST') {
        const now = new Date()
        const minutes = now.getHours() * 60 + now.getMinutes()
        if (isCnTradingDay(now) && minutes < 15 * 60 + 5) {
          sendJSON(response, 409, {
            ok: false,
            error: '收盘后才能刷新：现在记录会用到盘中价，且当天不会再自动更新',
          })
          return
        }
        try {
          const result = await trackPicks()
          sendJSON(response, 200, { ok: true, data: { result, overview: await pickOverview() } })
        } catch (error) {
          sendJSON(response, 409, { ok: false, error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      if (route === '/picks/batches' && request.method === 'GET') {
        const status = url.searchParams.get('status') || 'all'
        sendJSON(response, 200, { ok: true, data: { items: await pickStore.listBatches({ status, limit: 60 }) } })
        return
      }
      if (route === '/picks/perf' && request.method === 'GET') {
        const data = await pickStore.perf()
        let tipStats = null
        try {
          tipStats = await computeTipStats()
        } catch {
          tipStats = null
        }
        sendJSON(response, 200, { ok: true, data: { ...data, tipStats } })
        return
      }
      const pickBatchRoute = route.match(/^\/picks\/batches\/([A-Za-z0-9-]+)(?:\/(recalc|delete|track))?$/)
      if (pickBatchRoute) {
        const [, id, action] = pickBatchRoute
        if (action === 'track' && request.method === 'POST') {
          const now = new Date()
          const minutes = now.getHours() * 60 + now.getMinutes()
          if (isCnTradingDay(now) && minutes < 15 * 60 + 5) {
            sendJSON(response, 409, {
              ok: false,
              error: '收盘后才能刷新：现在记录会用到盘中价，且当天不会再自动更新',
            })
            return
          }
          // 批次不存在时不能回 200：前端会以为刷新成功（实际什么都没记）
          if (!(await pickStore.readBatch(id))) {
            sendJSON(response, 404, { ok: false, error: '批次不存在' })
            return
          }
          try {
            const result = await trackPicks([id])
            sendJSON(response, 200, { ok: true, data: { result, overview: await pickOverview() } })
          } catch (error) {
            sendJSON(response, 409, { ok: false, error: error instanceof Error ? error.message : String(error) })
          }
          return
        }
        if (action === 'recalc' && request.method === 'POST') {
          const result = await pickStore.recalc(id)
          if (!result.ok) sendJSON(response, 404, { ok: false, error: result.error })
          else sendJSON(response, 200, { ok: true, data: result })
          return
        }
        if (action === 'delete' && request.method === 'POST') {
          const result = await pickStore.deleteBatch(id)
          if (!result.ok) sendJSON(response, 404, { ok: false, error: result.error })
          else sendJSON(response, 200, { ok: true, data: { ...result, overview: await pickOverview() } })
          return
        }
        if (!action && request.method === 'GET') {
          const batch = await pickStore.readBatch(id)
          if (!batch) {
            sendJSON(response, 404, { ok: false, error: '批次不存在' })
          } else {
            // Recompute on read: the stored scorecard is a snapshot from the
            // last tracking run and would hide new windows (e.g. `current`).
            const scorecard = computeScorecard(batch, { costPct: picksSettings().costPct, exitPolicy: picksSettings().exitPolicy })
            sendJSON(response, 200, { ok: true, data: { batch: { ...batch, scorecard }, summary: pickStore.summaryOf(batch) } })
          }
          return
        }
      }
      if (route === '/scoring' && request.method === 'GET') {
        // 评分口径的唯一来源：数字来自 lib/scoring.js，规则权重实时读用户注册表，
        // 这样设置页的「查看评分标准」不会与代码脱节。
        const presets = pickRules()
          .slice()
          .sort((a, b) => (a.order || 0) - (b.order || 0))
          .map((rule) => ({
            id: rule.id,
            name: rule.name,
            enabled: rule.enabled !== false,
            version: rule.version || 1,
            weight: rule.weight,
            holdDays: rule.holdDays,
            window: rule.window,
            invert: rule.invert || [],
            conditions: describeConditions(rule),
          }))
        sendJSON(response, 200, {
          ok: true,
          data: {
            baseScore: BASE_SCORE,
            conceptBonusMax: CONCEPT_BONUS_MAX,
            factorBlend: FACTOR_BLEND,
            conceptHeat: CONCEPT_HEAT,
            scorecardWeights: SCORECARD_WEIGHTS,
            scorecard: SCORECARD,
            regime: REGIME,
            enrich: ENRICH,
            windows: WINDOWS,
            costPct: picksSettings().costPct,
            noiseBand: NOISE_BAND,
            trackDays: TRACK_DAYS,
            presets,
          },
        })
        return
      }
      if (route === '/tasks' && request.method === 'GET') {
        sendJSON(response, 200, {
          ok: true,
          data: {
            tasks: (state.tasks || []).map((task) => ({
              ...task,
              nextRunAt: taskEngine.nextRunAt(task),
              scheduleText: taskEngine.describeTask(task),
            })),
            types: taskEngine.listTypes(),
            runs: (state.taskRuns || []).slice(0, 20),
            reports: (state.taskReports || []).slice(0, 5),
          },
        })
        return
      }
      if (route === '/tasks/save' && request.method === 'POST') {
        const body = await readBody(request)
        const task = saveTask(body?.task)
        sendJSON(response, 200, { ok: true, data: { ...publicPayload(), saved: task } })
        return
      }
      if (route === '/tasks/delete' && request.method === 'POST') {
        const body = await readBody(request)
        deleteTask(body?.id)
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/tasks/toggle' && request.method === 'POST') {
        const body = await readBody(request)
        toggleTask(body?.id, body?.enabled)
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/tasks/run' && request.method === 'POST') {
        const body = await readBody(request)
        const task = findTask(body?.id)
        if (!task) throw new Error('任务不存在')
        const result = await taskEngine.runTask(task, { manual: true })
        sendJSON(response, 200, { ok: true, data: { ...publicPayload(), taskResult: result } })
        return
      }
      if (route === '/tasks/report' && request.method === 'GET') {
        const id = url.searchParams.get('id') || ''
        const report = (state.taskReports || []).find((entry) => entry.id === id) || null
        sendJSON(response, 200, { ok: true, data: { report } })
        return
      }
      if (route === '/tasks/runs' && request.method === 'GET') {
        const taskId = url.searchParams.get('taskId') || ''
        const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit')) || 50))
        const runs = (state.taskRuns || [])
          .filter((run) => !taskId || run.taskId === taskId)
          .slice(0, limit)
        sendJSON(response, 200, { ok: true, data: { runs, total: (state.taskRuns || []).length } })
        return
      }
      if (route === '/tasks/run' && request.method === 'GET') {
        const id = url.searchParams.get('id') || ''
        const run = (state.taskRuns || []).find((entry) => entry.id === id) || null
        sendJSON(response, 200, { ok: true, data: { run } })
        return
      }
      if (route === '/templates' && request.method === 'GET') {
        sendJSON(response, 200, { ok: true, data: allTemplates(state) })
        return
      }
      if (route === '/templates/save' && request.method === 'POST') {
        const body = await readBody(request)
        const template = saveTemplate(state, body?.key, body?.template)
        persist()
        sendJSON(response, 200, { ok: true, data: { template, ...allTemplates(state) } })
        return
      }
      if (route === '/templates/delete' && request.method === 'POST') {
        const body = await readBody(request)
        deleteTemplate(state, body?.key, body?.id)
        persist()
        sendJSON(response, 200, { ok: true, data: allTemplates(state) })
        return
      }
      if (route === '/llm/models' && request.method === 'GET') {
        try {
          const data = await llm.listModels(url.searchParams.get('force') === '1')
          sendJSON(response, 200, { ok: true, data: { ...data, available: true } })
        } catch (error) {
          sendJSON(response, 200, {
            ok: true,
            data: { available: false, error: error instanceof Error ? error.message : String(error), providers: [] },
          })
        }
        return
      }

      if (route === '/rule-sets' && request.method === 'GET') {
        sendJSON(response, 200, { ok: true, data: { ruleSets: state.ruleSets || [], catalog: ruleCatalog() } })
        return
      }
      if (route === '/rule-sets/save' && request.method === 'POST') {
        const body = await readBody(request)
        const ruleSet = saveEntity('rules', body?.ruleSet)
        sendJSON(response, 200, { ok: true, data: { ruleSet, ruleSets: state.ruleSets || [] } })
        return
      }
      if (route === '/rule-sets/delete' && request.method === 'POST') {
        const body = await readBody(request)
        deleteEntity('rules', body?.id)
        sendJSON(response, 200, { ok: true, data: { ruleSets: state.ruleSets || [] } })
        return
      }
      if (route === '/rule-sets/test' && request.method === 'POST') {
        const body = await readBody(request)
        const result = await testRuleSet(body?.id)
        sendJSON(response, 200, { ok: true, data: result })
        return
      }
      if (route === '/agents' && request.method === 'GET') {
        sendJSON(response, 200, { ok: true, data: { agents: state.agents || [], variables: PROMPT_VARIABLES } })
        return
      }
      if (route === '/agents/save' && request.method === 'POST') {
        const body = await readBody(request)
        const agent = saveEntity('agents', body?.agent)
        sendJSON(response, 200, { ok: true, data: { agent, agents: state.agents || [] } })
        return
      }
      if (route === '/agents/delete' && request.method === 'POST') {
        const body = await readBody(request)
        deleteEntity('agents', body?.id)
        sendJSON(response, 200, { ok: true, data: { agents: state.agents || [] } })
        return
      }
      if (route === '/agents/test' && request.method === 'POST') {
        const body = await readBody(request)
        const result = await testAgent(body?.id)
        sendJSON(response, 200, { ok: true, data: result })
        return
      }
      if (route === '/output-templates' && request.method === 'GET') {
        sendJSON(response, 200, { ok: true, data: { templates: state.outputTemplates || [], sections: SECTION_CATALOG } })
        return
      }
      if (route === '/output-templates/save' && request.method === 'POST') {
        const body = await readBody(request)
        const template = saveEntity('output', body?.template)
        sendJSON(response, 200, { ok: true, data: { template, templates: state.outputTemplates || [] } })
        return
      }
      if (route === '/output-templates/delete' && request.method === 'POST') {
        const body = await readBody(request)
        deleteEntity('output', body?.id)
        sendJSON(response, 200, { ok: true, data: { templates: state.outputTemplates || [] } })
        return
      }
      if (route === '/output-templates/preview' && request.method === 'POST') {
        const body = await readBody(request)
        const template = body?.id ? (state.outputTemplates || []).find((item) => item.id === body.id) : body?.template
        if (!template) throw new Error('输出模板不存在')
        const normalized = normalizeOutputTemplate(template)
        sendJSON(response, 200, { ok: true, data: { preview: previewTemplate(normalized), template: normalized } })
        return
      }
      if (route === '/orchestrate/generate' && request.method === 'POST') {
        const body = await readBody(request)
        const result = await generateDraft(body?.kind, body?.prompt)
        sendJSON(response, 200, { ok: true, data: result })
        return
      }

      if (route === '/sources' && request.method === 'GET') {
        sendJSON(response, 200, { ok: true, data: sourceStatus() })
        return
      }
      if (route === '/sources' && request.method === 'POST') {
        const body = await readBody(request)
        updateSources(body)
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/sources/test' && request.method === 'POST') {
        const body = await readBody(request)
        const id = String(body?.id || '')
        if (!SOURCE_LABELS[id]) throw new Error('未知数据源')
        const result = await sources.test(id)
        sendJSON(response, 200, { ok: true, data: { ...result, id, health: state.sourceHealth } })
        return
      }
      if (route === '/import/preview' && request.method === 'POST') {
        const body = await readBody(request, 16 * 1024 * 1024)
        const preview = await buildPreview(body)
        const token = storePreview(preview, preview.source)
        sendJSON(response, 200, { ok: true, data: { ...preview, token } })
        return
      }
      if (route === '/import/apply' && request.method === 'POST') {
        const body = await readBody(request)
        const result = applyPreview(body?.token, body?.codes)
        sendJSON(response, 200, { ok: true, data: { ...publicPayload(), import: result } })
        return
      }
      if (route === '/eastmoney/browser/open' && request.method === 'POST') {
        const started = await browserLoginStart()
        sendJSON(response, 200, { ok: true, data: { ...started, settings: publicSettings().eastmoney } })
        return
      }
      if (route === '/eastmoney/browser/sync' && request.method === 'POST') {
        const result = await browserSync()
        sendJSON(response, 200, {
          ok: true,
          data: {
            ...result,
            ...(result.loggedIn ? { ...publicPayload(), eastmoney: { ...result } } : {}),
          },
        })
        return
      }
      if (route === '/eastmoney/browser/close' && request.method === 'POST') {
        emBrowser.stop()
        sendJSON(response, 200, { ok: true, data: { running: false } })
        return
      }
      if (route === '/eastmoney/link' && request.method === 'POST') {
        const body = await readBody(request)
        const result = await linkEastmoney(body?.cookie)
        sendJSON(response, 200, { ok: true, data: { ...publicPayload(), eastmoney: result } })
        return
      }
      if (route === '/eastmoney/unlink' && request.method === 'POST') {
        unlinkEastmoney()
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      if (route === '/eastmoney/lists' && request.method === 'GET') {
        const result = await eastmoneyLists(/force=1/.test(url.search || ''))
        sendJSON(response, 200, { ok: true, data: result })
        return
      }
      if (route === '/eastmoney/import' && request.method === 'POST') {
        const body = await readBody(request)
        const result = await importEastmoney(body?.codes)
        sendJSON(response, 200, { ok: true, data: { ...publicPayload(), eastmoneyImport: result } })
        return
      }
      if (route === '/export' && request.method === 'GET') {
        sendJSON(response, 200, { ok: true, data: exportWatchlist() })
        return
      }
      if (route === '/trash/restore' && request.method === 'POST') {
        const body = await readBody(request)
        const result = restoreStocks(body?.codes)
        sendJSON(response, 200, { ok: true, data: { ...publicPayload(), restore: result } })
        return
      }
      if (route === '/trash/clear' && request.method === 'POST') {
        clearTrash()
        sendJSON(response, 200, { ok: true, data: publicPayload() })
        return
      }
      sendJSON(response, 404, { ok: false, error: '未知接口' })
    } catch (error) {
      const status = Number(error?.status) >= 400 ? Number(error.status) : 400
      sendJSON(response, status, { ok: false, error: error instanceof Error ? error.message : String(error) })
    }
  }

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'prefix',
        path: API_PREFIX,
        handler: (request, response) => {
          handleAPI(request, response)
        },
      }),
    'stock-watch: http api',
  )

  /* ---------------------------------------------------------------- */
  /* Cron scanner                                                      */
  /* ---------------------------------------------------------------- */

  ctx.effect(() => {
    const tick = () => {
      if (state.stocks.length === 0) return
      const now = new Date()
      const open = inQuoteWindow(now)
      const settings = state.settings
      const news = settings.news || {}
      if (news.onPreMarket !== false && isCnTradingDay(now)) {
        const key = dayKey(now)
        if (state.preMarketDone !== key) {
          const match = /^(\d{1,2}):(\d{2})$/.exec(String(settings.preMarketAt || '09:15'))
          const target = match ? Number(match[1]) * 60 + Number(match[2]) : 555
          const minutes = now.getHours() * 60 + now.getMinutes()
          if (minutes >= target && minutes < 570) {
            state.preMarketDone = key
            persist()
            // Pre-market pass: refresh news for the selected scope only,
            // without recomputing quotes or advice before the open.
            refreshNews(newsScopeCodes(news.preMarketScope || 'all'))
            return
          }
          if (minutes >= 570) {
            // The plugin started after the open; skip today's pre-market pass instead of scanning now.
            state.preMarketDone = key
            persist()
          }
        }
      }
      if (settings.autoScan) {
        const held = heldStockCodes()
        const holdCodes = state.stocks.filter((stock) => held.has(stock.code)).map((stock) => stock.code)
        const watchCodes = state.stocks.filter((stock) => !held.has(stock.code)).map((stock) => stock.code)
        const holdMin = Math.min(240, Math.max(5, Number(settings.holdScanEveryMin) || 60))
        const watchMin = Math.min(480, Math.max(5, Number(settings.watchScanEveryMin) || 240))
        const withNews = news.onSchedule !== false && open
        const newsScope = withNews ? news.scheduleScope || 'all' : 'all'
        if (open && holdCodes.length && Date.now() - (state.lastHoldScanAt || 0) >= holdMin * 60_000) {
          scanAll('cron-hold', { scope: 'hold', codes: holdCodes, news: withNews, newsScope })
          return
        }
        if (open && watchCodes.length && Date.now() - (state.lastWatchScanAt || 0) >= watchMin * 60_000) {
          scanAll('cron-watch', { scope: 'watch', codes: watchCodes, news: withNews, newsScope })
          return
        }
      }
    }
    const timer = setInterval(tick, TICK_MS)
    const startup = setTimeout(() => {
      if (state.stocks.length === 0) return
      if (Date.now() - (state.lastScanAt || 0) < 10 * 60_000) return
      scanAll('startup')
    }, 6000)
    return () => {
      clearInterval(timer)
      clearTimeout(startup)
    }
  }, 'stock-watch: cron')

  /* Auto quote refresh: every 10 minutes during trading sessions, prices only. */
  ctx.effect(() => {
    const tick = () => {
      if (state.settings.autoQuotes === false) return
      if (state.stocks.length === 0) return
      if (!inQuoteWindow(new Date())) return
      const intervalMin = Math.max(1, Number(state.settings.autoQuoteMin) || 10)
      if (Date.now() - lastAutoQuoteAt < intervalMin * 60_000) return
      lastAutoQuoteAt = Date.now()
      refreshQuotes(true)
    }
    const timer = setInterval(tick, 60_000)
    const warm = setTimeout(tick, 12_000)
    return () => {
      clearInterval(timer)
      clearTimeout(warm)
    }
  }, 'stock-watch: quotes')

  /* Cache archive: prune once an hour so the folder stays bounded. */
  ctx.effect(() => {
    Archive.prune()
    const timer = setInterval(() => Archive.prune(), 60 * 60_000)
    if (typeof timer.unref === 'function') timer.unref()
    return () => clearInterval(timer)
  }, 'stock-watch: cache prune')

  ctx.effect(() => {
    const tick = () => {
      try {
        taskEngine.tick()
      } catch {
        // A failing type must not stop the scheduler for other tasks.
      }
    }
    const timer = setInterval(tick, TICK_MS)
    const warm = setTimeout(tick, 8000)
    return () => {
      clearInterval(timer)
      clearTimeout(warm)
    }
  }, 'stock-watch: tasks')

  /* Simulated traders: each trader has its own interval; tick only inside A-share hours. */
  ctx.effect(() => {
    const tick = () => {
      traderEngine.tick().catch(() => {
        // Individual trader failures are recorded in their own run history.
      })
    }
    const timer = setInterval(tick, TICK_MS)
    const warm = setTimeout(tick, 12_000)
    return () => {
      clearInterval(timer)
      clearTimeout(warm)
    }
  }, 'stock-watch: traders')

  ctx.effect(() => {
    const keyMinutes = [580, 630, 790, 870, 940] // 09:40 10:30 13:10 14:30 15:40
    const timer = setInterval(() => {
      const cfg = state.settings.anomaly
      if (!cfg || cfg.enabled === false) {
        try {
          evaluateConditionRules()
        } catch {
          // Conditional alerts run even when the built-in anomaly monitor is off.
        }
        return
      }
      const now = new Date()
      const minutes = now.getHours() * 60 + now.getMinutes()
      const nearKey = keyMinutes.some((mark) => Math.abs(minutes - mark) <= 10)
      // Poll faster around the key slots, slower (>= 120s) for the rest of the session.
      const interval = (nearKey ? 60 : Math.max(120, cfg.intervalSec || 90)) * 1000
      if (Date.now() - anomalyMonitor.lastCheckAt() < interval) {
        try {
          evaluateConditionRules()
        } catch {
          // A single broken rule must not stop the anomaly scheduler.
        }
        return
      }
      anomalyMonitor.check().catch(() => {})
      try {
        evaluateConditionRules()
      } catch {
        // A single broken rule must not stop the anomaly scheduler.
      }
    }, 15_000)
    return () => clearInterval(timer)
  }, 'stock-watch: anomaly')

  // 选股与跟踪已改为任务类型（pick-screen / pick-track），由任务引擎按
  // schedule 触发，见 ensureDefaultTasks；不要再在这里加心跳。

  // Keep the browser window alive across plugin hot reloads: the login session
  // lives in its profile, and re-adopting the CDP port is cheaper than another
  // QR scan. The window is closed explicitly via /eastmoney/browser/close.

  /* ---------------------------------------------------------------- */
  /* Agent tool                                                        */
  /* ---------------------------------------------------------------- */

  const describe = () => {
    const payload = publicPayload()
    return {
      watchlist: payload.stocks.map((stock) => ({
        code: stock.code,
        name: stock.name,
        kind: stock.kind,
        price: stock.quote?.price ?? null,
        changePct: stock.quote?.changePct ?? null,
        action: stock.advice?.action ?? null,
        score: stock.advice?.score ?? null,
        summary: stock.advice?.summary ?? null,
      })),
      market: payload.market
        ? { regime: payload.market.regime, score: payload.market.score, indices: payload.market.indices }
        : null,
      sources: payload.sources,
      pushLog: payload.pushLog.slice(0, 3),
      trash: payload.trash.map((item) => ({
        code: item.code,
        name: item.name,
        kind: item.kind,
        deletedAt: item.deletedAt,
      })),
      settings: payload.settings,
      lastScanAt: payload.lastScanAt,
      lastScanError: payload.lastScanError,
    }
  }

  const toolDefinition = {
    name: 'stock_watch',
    description:
      '管理「个股雷达」：list 查看自选/回收站/任务与最近建议；add 录入代码或名称；import 批量导入；remove 移入回收站；restore 恢复；scan 扫描（force=true 全量刷新）；push 推送一段文字；tasks 列出任务与类型；run-task 按任务 id 立即执行；report 输出完整建议。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'add', 'import', 'remove', 'restore', 'scan', 'push', 'tasks', 'run-task', 'anomaly', 'report'],
          description: '操作类型',
        },
        query: { type: 'string', description: 'add 时传代码/名称；run-task 时传任务 id' },
        text: { type: 'string', description: 'import 时传多行代码/名称；push 时传要推送的文字' },
        force: { type: 'boolean', description: 'scan 时是否清空缓存做全量刷新' },
        code: { type: 'string', description: 'remove/restore 时传代码；restore 省略则恢复全部' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [
        { type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) },
      ],
    },
    async execute(args) {
      const action = args && typeof args === 'object' ? args.action : undefined
      try {
        if (action === 'list') return { ok: true, ...describe() }
        if (action === 'add') {
          const result = await addStock(args.query)
          return { ok: true, added: result.stock, message: '已加入自选并开始扫描' }
        }
        if (action === 'import') {
          const entries = splitTokens(args.text)
          if (entries.length === 0) return { ok: false, error: '请提供要导入的代码或名称' }
          const preview = await previewEntries(entries, new Set(state.stocks.map((stock) => stock.code)))
          const token = storePreview(preview, 'tool')
          const result = applyPreview(token, preview.items.filter((item) => item.status === 'new').map((item) => item.code))
          return { ok: true, ...result, items: preview.items }
        }
        if (action === 'remove') {
          const result = removeStock(args.code)
          return { ok: true, removed: result.code, message: '已移入回收站，可用 restore 恢复' }
        }
        if (action === 'restore') {
          const result = restoreStocks(args.code ? [args.code] : [])
          return { ok: true, ...result }
        }
        if (action === 'push') {
          const text = String(args.text || '').trim()
          if (!text) return { ok: false, error: '请提供要推送的内容' }
          const result = await deliver({ title: '个股雷达', text })
          return result.ok ? { ok: true, ...result } : { ok: false, error: result.error }
        }
        if (action === 'tasks') {
          return {
            ok: true,
            types: taskEngine.listTypes().map((type) => ({ id: type.id, label: type.label })),
            tasks: (state.tasks || []).map((task) => ({
              id: task.id,
              name: task.name,
              type: task.type,
              cron: task.cron,
              enabled: task.enabled,
              nextRunAt: taskEngine.nextRunAt(task.cron),
              lastRunAt: task.lastRunAt,
              lastStatus: task.lastStatus,
              lastSummary: task.lastSummary,
            })),
          }
        }
        if (action === 'anomaly') {
          const check = args.force === true ? await anomalyMonitor.check({ manual: true, force: true }) : null
          return {
            ok: true,
            settings: state.settings.anomaly,
            alerts: (state.alerts || []).slice(0, 20),
            check,
          }
        }
        if (action === 'run-task') {
          const task = findTask(String(args.query || ''))
          if (!task) return { ok: false, error: '任务不存在，先用 tasks 查看' }
          const result = await taskEngine.runTask(task, { manual: true })
          return result.ok
            ? { ok: true, run: result.run, report: result.report }
            : { ok: false, error: result.error }
        }
        if (action === 'scan') {
          const result = await scanAll('tool', {
            force: args.force === true,
            news: true,
            newsScope: 'all',
          })
          if (!result.ok) return { ok: false, error: result.error }
          return { ok: true, ...describe(), scan: { count: result.count, errors: result.errors, forced: args.force === true } }
        }
        if (action === 'report') {
          const payload = publicPayload()
          return {
            ok: true,
            generatedAt: new Date(payload.lastScanAt || Date.now()).toISOString(),
            market: payload.market,
            stocks: payload.stocks.map((stock) => ({
              code: stock.code,
              name: stock.name,
              kind: stock.kind,
              quote: stock.quote,
              trend: stock.trend,
              boards: stock.boards.slice(0, 6),
              peers: stock.peers,
              news: stock.news ? stock.news.items : [],
              advice: stock.advice,
            })),
            disclaimer: '以上为基于公开行情与规则模型的量化提示，不构成投资建议。',
          }
        }
        return { ok: false, error: 'action 必须是 list、add、import、remove、restore、scan、push、tasks、run-task、anomaly 或 report' }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) }
      }
    },
  }

  const registerTool = (registry) => {
    ctx.effect(() => registry.register(toolDefinition), 'stock-watch: agent tool')
  }
  const readyTools = ctx.get('tools')
  if (readyTools) registerTool(readyTools)
  else if (typeof ctx.inject === 'function') ctx.inject(['tools'], (scope) => registerTool(scope.tools))
  else
    setTimeout(() => {
      const late = ctx.get('tools')
      if (late) registerTool(late)
    }, 3000)

  ctx.logger?.info?.(`stock-watch ready (${state.stocks.length} symbols, data: ${dataDir()})`)

  return async () => {
    await saver.flush()
  }
}


// reload-probe 1796025395399
