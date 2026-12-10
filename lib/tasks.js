/**
 * Task engine: typed, cron-scheduled jobs with pluggable output channels.
 *
 * A task is `{ name, type, cron, params, outputs, enabled }`. Types are
 * registered through one interface, so a third party can add a type without
 * touching the scheduler or the panel.
 */

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { minuteKey, parseCron } from './cron.js'
import { describeSchedule, normalizeSchedule, scheduleMatches, nextRunAt as scheduleNextRun } from './schedule.js'
import { normalizePipeline } from './flow.js'
import { dataDir, pruneDir } from './store.js'

const OUTPUTS = ['panel', 'push', 'file', 'webhook']
const NOTIFY_CHANNELS = ['', 'dingtalk', 'wecom', 'feishu', 'bark', 'serverchan', 'pushplus', 'telegram', 'webhook']
const MAX_RUNS = 200
const MAX_OUTPUT = 12000
const MAX_REPORTS = 30
const MAX_HISTORY = 800

const ACTION_LABEL = { add: '加仓', hold: '持有', watch: '观望', flat: '平盘', trim: '减仓', avoid: '回避' }
const REGIME_LABEL = { strong: '强势', up: '偏强', flat: '震荡', down: '偏弱', weak: '弱势' }

function fmt(value, digits = 2) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—'
  return Number(value).toFixed(digits)
}

function pct(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—'
  const n = Number(value)
  return `${n > 0 ? '+' : ''}${n.toFixed(2)}%`
}

function actionLabel(action) {
  return ACTION_LABEL[action] || '—'
}

function splitCodes(text) {
  return String(text || '')
    .split(/[\s,，、;；]+/)
    .map((token) => token.trim())
    .filter(Boolean)
}

function renderText(report) {
  const parts = [`**${report.title}**`]
  if (report.summary) parts.push(report.summary)
  for (const section of report.sections || []) {
    parts.push(`\n**${section.heading}**`)
    for (const line of section.lines || []) parts.push(line)
  }
  return parts.join('\n').slice(0, 4000)
}

function summarizeCounts(stocks) {
  const counts = { add: 0, hold: 0, watch: 0, trim: 0, avoid: 0 }
  for (const stock of stocks) if (stock.advice?.action) counts[stock.advice.action] += 1
  return `加仓 ${counts.add} · 持有 ${counts.hold} · 观望 ${counts.watch} · 减仓 ${counts.trim} · 回避 ${counts.avoid}`
}

/**
 * @param {object} deps
 * @param {() => any} deps.getState
 * @param {() => void} deps.persist
 * @param {object} deps.sources
 * @param {(reason: string, options?: {force?: boolean}) => Promise<any>} deps.scanAll
 * @param {() => any[]} deps.getStocks
 * @param {() => Promise<any>} deps.refreshMarket
 * @param {(message: {title: string, text: string}) => Promise<{ok: boolean, error?: string}>} deps.deliver
 */
export function createTaskEngine(deps) {
  const { getState, persist, sources, scanAll, getStocks, refreshMarket, deliver } = deps
  const review =
    deps.review ||
    (async () => ({ total: 0, windows: {}, actions: {}, records: [] }))
  const types = new Map()
  const running = new Set()
  const lastFired = new Map()

  function registerType(type) {
    if (!type || typeof type.id !== 'string' || typeof type.run !== 'function') {
      throw new Error('任务类型需要 id 与 run')
    }
    if (types.has(type.id)) throw new Error(`任务类型 ${type.id} 已存在`)
    types.set(type.id, {
      id: type.id,
      label: String(type.label || type.id),
      description: String(type.description || ''),
      // params 允许传函数：选项依赖运行时（比如可编辑的输出模板列表）
      params: typeof type.params === 'function' ? type.params : () => (Array.isArray(type.params) ? type.params : []),
      // 选股类任务的产出挂在批次上，没必要再进「盯盘报告中心」
      hideFromCenter: type.hideFromCenter === true,
      run: type.run,
    })
    return () => types.delete(type.id)
  }

  function listTypes() {
    return [...types.values()].map((type) => ({
      id: type.id,
      label: type.label,
      description: type.description,
      hideFromCenter: type.hideFromCenter,
      params: type.params(),
    }))
  }

  function defaultParams(type) {
    const params = {}
    for (const param of (typeof type?.params === 'function' ? type.params() : type?.params) || []) {
      if (param.default !== undefined) params[param.key] = param.default
    }
    return params
  }

  function normalizeTask(raw) {
    const base = raw && typeof raw === 'object' ? raw : {}
    const typeId = types.has(base.type) ? base.type : 'stock-analysis'
    const type = types.get(typeId)
    const legacyCron = typeof base.cron === 'string' && parseCron(base.cron) ? base.cron.trim() : '0 9 * * 1-5'
    const schedule = normalizeSchedule(base.schedule, legacyCron)
    const outputs = Array.isArray(base.outputs)
      ? base.outputs.filter((output) => OUTPUTS.includes(output))
      : ['panel']
    const params = { ...defaultParams(type), ...(base.params && typeof base.params === 'object' ? base.params : {}) }
    const channel = NOTIFY_CHANNELS.includes(base.notifyChannel) ? base.notifyChannel : ''
    return {
      id: typeof base.id === 'string' && base.id ? base.id : `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: String(base.name || '').trim().slice(0, 60) || `${type.label}任务`,
      type: typeId,
      cron: legacyCron,
      schedule,
      params,
      outputs: outputs.length > 0 ? outputs : ['panel'],
      webhookUrl: typeof base.webhookUrl === 'string' ? base.webhookUrl.trim() : '',
      notifyChannel: channel,
      pipeline: normalizePipeline(base.pipeline),
      provider: typeof base.provider === 'string' ? base.provider.trim() : '',
      model: typeof base.model === 'string' ? base.model.trim() : '',
      promptTemplate: typeof base.promptTemplate === 'string' ? base.promptTemplate : '',
      prompt: typeof base.prompt === 'string' ? base.prompt : '',
      system: typeof base.system === 'string' ? base.system : '',
      enabled: base.enabled !== false,
      createdAt: Number(base.createdAt) || Date.now(),
      lastRunAt: Number(base.lastRunAt) || null,
      lastStatus: ['error', 'quiet', 'ok'].includes(base.lastStatus) ? base.lastStatus : null,
      lastError: typeof base.lastError === 'string' ? base.lastError : null,
      lastSummary: typeof base.lastSummary === 'string' ? base.lastSummary : '',
      failStreak: Math.max(0, Number(base.failStreak) || 0),
      failAlerted: base.failAlerted === true,
    }
  }

  /** Accepts a task (preferred) or a legacy cron string. */
  function nextRunAt(task, from = Date.now()) {
    if (typeof task === 'string') {
      const parsed = parseCron(task)
      if (!parsed) return null
      return scheduleNextRun(normalizeSchedule({ mode: 'cron', cron: task }), from)
    }
    if (!task || typeof task !== 'object') return null
    return scheduleNextRun(normalizeSchedule(task.schedule, task.cron), from)
  }

  function describeTask(task) {
    return describeSchedule(normalizeSchedule(task?.schedule, task?.cron))
  }

  function pushHistory(entry) {
    const state = getState()
    state.history = [entry, ...(state.history || [])].slice(0, MAX_HISTORY)
  }

  function pushRun(run) {
    const state = getState()
    state.taskRuns = [run, ...(state.taskRuns || [])].slice(0, MAX_RUNS)
  }

  function pushReport(report) {
    const state = getState()
    const trimmed = {
      ...report,
      sections: (report.sections || []).slice(0, 10).map((section) => ({
        heading: String(section.heading || '').slice(0, 80),
        lines: (section.lines || []).slice(0, 15).map((line) => String(line).slice(0, 300)),
      })),
    }
    state.taskReports = [trimmed, ...(state.taskReports || [])].slice(0, MAX_REPORTS)
  }

  async function writeReport(task, report) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const dir = path.join(dataDir(), 'reports')
    await mkdir(dir, { recursive: true })
    const file = path.join(dir, `${task.id}-${stamp}.md`)
    const body = [
      `# ${report.title}`,
      '',
      report.summary || '',
      '',
      ...(report.fileSections || report.sections || []).flatMap((section) => [`## ${section.heading}`, '', ...(section.lines || []), '']),
    ]
    await writeFile(file, body.join('\n'), 'utf8')
    await pruneDir(dir, 50, '.md')
    return file
  }

  async function writeReportHtml(task, report) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const dir = path.join(dataDir(), 'reports')
    await mkdir(dir, { recursive: true })
    const file = path.join(dir, `${task.id}-${stamp}.html`)
    await writeFile(file, String(report.html), 'utf8')
    await pruneDir(dir, 50, '.html')
    return file
  }

  async function postWebhook(url, report) {
    if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'webhook 地址无效' }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 12_000)
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          source: 'stock-watch',
          task: report.title,
          summary: report.summary,
          sections: report.webhookSections || report.sections,
          at: new Date().toISOString(),
        }),
        signal: controller.signal,
      })
      return { ok: response.ok, status: response.status, error: response.ok ? null : `HTTP ${response.status}` }
    } catch (error) {
      return { ok: false, error: error.cause?.code || error.message }
    } finally {
      clearTimeout(timer)
    }
  }

  async function executeOutputs(task, report) {
    const outputs = Array.isArray(task.outputs) ? task.outputs : ['panel']
    const result = { panel: true, push: null, file: null, webhook: null }
    const text = report.pushText || renderText(report)
    if (outputs.includes('push')) {
      const sent = await deliver({ title: report.title, text, channel: task.notifyChannel || '' })
      result.push = sent.ok
      if (!sent.ok) result.pushError = sent.error
    }
    if (outputs.includes('file')) {
      try {
        result.file = await writeReport(task, report)
        if (report.html) result.html = await writeReportHtml(task, report)
      } catch (error) {
        result.fileError = error.message
      }
    }
    if (outputs.includes('webhook') && task.webhookUrl) {
      result.webhook = await postWebhook(task.webhookUrl, report)
    }
    return result
  }

  const RETRY_DELAY_MS = 2 * 60_000
  const FAIL_ALERT_STREAK = 3
  const retryTimers = new Map()

  /** Network-ish failures are worth retrying; a bad config is not. */
  function isRetryable(error) {
    if (error && error.retryable === false) return false
    const message = error instanceof Error ? error.message : String(error || '')
    return /fetch failed|other side closed|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|UND_ERR|socket|network|timeout|timed out|网络|连接|超时|暂时不可用|HTTP 5\d\d/i.test(
      message,
    )
  }

  async function executeOnce(task, type, options) {
    const started = Date.now()
    const report = await type.run(task, options)
    const quiet = report.quiet === true
    const outputs = quiet
      ? { panel: true, push: null, file: null, webhook: null }
      : await executeOutputs(task, report)
    return { started, report, quiet, outputs }
  }

  function finishSuccess(task, type, done, options) {
    const { started, report, quiet, outputs } = done
    task.lastRunAt = started
    task.lastStatus = 'ok'
    task.lastError = null
    task.lastSummary = report.summary || ''
    task.failStreak = 0
    task.failAlerted = false
    const output = String(report.output || renderText(report)).slice(0, MAX_OUTPUT)
    const run = {
      id: `run-${started}-${Math.random().toString(36).slice(2, 6)}`,
      taskId: task.id,
      taskName: task.name,
      type: task.type,
      at: started,
      ok: true,
      quiet,
      status: quiet ? 'quiet' : 'ok',
      ms: Date.now() - started,
      summary: report.summary || '',
      title: report.title || task.name,
      trigger: report.trigger || (options.retry ? '失败重试' : options.manual ? '手动触发' : '定时触发'),
      output,
      decisions: Array.isArray(report.decisions) ? report.decisions : [],
      outputs,
      failStreak: 0,
      // 选股类任务把批次号带回去，前端「查看批次」直接跳转
      batchId: report.batchId || null,
      batchDate: report.batchDate || null,
      // 编排快照：质量页签按版本聚合运行结果
      orchestration: report.orchestration || null,
      promptVersion: report.orchestration?.promptVersion || '',
      agentId: report.orchestration?.agentId || '',
      ruleSetId: report.orchestration?.ruleSetId || '',
      model: report.orchestration?.provider ? `${report.orchestration.provider}/${report.orchestration.model}` : '',
    }
    pushRun(run)
    if (!type.hideFromCenter && report.hideFromCenter !== true) {
      pushReport({ id: run.id, taskId: task.id, taskName: task.name, type: task.type, at: started, title: report.title, summary: report.summary, sections: report.sections })
    }
    persist()
    return { ok: true, run, report: { ...report, output } }
  }

  function scheduleRetry(task) {
    if (retryTimers.has(task.id)) return
    const timer = setTimeout(() => {
      retryTimers.delete(task.id)
      runTask(task, { scheduled: true, retry: true }).catch(() => {})
    }, RETRY_DELAY_MS)
    if (typeof timer.unref === 'function') timer.unref()
    retryTimers.set(task.id, timer)
  }

  async function recordFailure(task, error, started, options) {
    const reason = error instanceof Error ? error.message : String(error)
    const retryable = isRetryable(error)
    task.lastRunAt = started
    task.lastStatus = 'error'
    task.lastError = reason
    task.failStreak = (Number(task.failStreak) || 0) + 1
    const run = {
      id: `run-${started}-${Math.random().toString(36).slice(2, 6)}`,
      taskId: task.id,
      taskName: task.name,
      type: task.type,
      at: started,
      ok: false,
      quiet: false,
      status: 'error',
      ms: Date.now() - started,
      error: reason,
      retryable,
      retried: options.retry === true,
      trigger: options.retry ? '失败重试' : options.manual ? '手动触发' : '定时触发',
      failStreak: task.failStreak,
      output: `任务执行失败：${reason}`,
      outputs: null,
    }
    pushRun(run)
    if (retryable && !options.retry) scheduleRetry(task)
    if (task.failStreak >= FAIL_ALERT_STREAK && !task.failAlerted) {
      task.failAlerted = true
      const title = '任务连续失败'
      const text = `任务「${task.name}」已连续失败 ${task.failStreak} 次。\n最近错误：${reason}\n最近运行：${new Date(started).toLocaleString('zh-CN')}`
      Promise.resolve()
        .then(() => deliver({ title, text }))
        .catch(() => {})
    }
    persist()
    return { ok: false, error: reason, run }
  }

  async function runTask(task, options = {}) {
    if (!task) return { ok: false, error: '任务不存在' }
    if (running.has(task.id)) return { ok: false, error: '任务正在运行中' }
    const type = types.get(task.type)
    if (!type) return { ok: false, error: `未知任务类型 ${task.type}` }
    running.add(task.id)
    const started = Date.now()
    try {
      // 1 次立即重试：网络抖动或上游瞬时 5xx 往往一次就好。
      let lastError = null
      let retried = false
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const done = await executeOnce(task, type, retried ? { ...options, retry: true } : options)
          return finishSuccess(task, type, done, retried ? { ...options, retry: true } : options)
        } catch (error) {
          lastError = error
          if (attempt === 0 && isRetryable(error)) {
            retried = true
            continue
          }
          break
        }
      }
      return await recordFailure(task, lastError, started, options)
    } finally {
      running.delete(task.id)
    }
  }

  function tick(now = new Date()) {
    const state = getState()
    for (const task of state.tasks || []) {
      if (!task.enabled) continue
      const schedule = normalizeSchedule(task.schedule, task.cron)
      if (!scheduleMatches(schedule, now)) continue
      const key = `${minuteKey(now)}`
      if (lastFired.get(task.id) === key) continue
      lastFired.set(task.id, key)
      runTask(task, { scheduled: true })
    }
  }

  /* ---------------------------------------------------------------- */
  /* Built-in types                                                    */
  /* ---------------------------------------------------------------- */

  registerType({
    id: 'stock-analysis',
    label: '个股分析',
    description: '扫描自选并输出每只股票的操作建议',
    params: [
      { key: 'scope', label: '范围', type: 'select', options: [{ value: 'all', label: '全部自选' }, { value: 'codes', label: '指定代码' }], default: 'all' },
      { key: 'codes', label: '指定代码', type: 'text', placeholder: '600519, 588200', when: { key: 'scope', equals: 'codes' } },
      { key: 'depth', label: '刷新深度', type: 'select', options: [{ value: 'fast', label: '使用缓存' }, { value: 'full', label: '全量刷新' }], default: 'fast' },
    ],
    async run(task) {
      await scanAll('task', { force: task.params.depth === 'full' })
      let stocks = getStocks()
      if (task.params.scope === 'codes') {
        const wanted = new Set(splitCodes(task.params.codes))
        stocks = stocks.filter((stock) => wanted.has(stock.code))
      }
      if (stocks.length === 0) {
        return { title: task.name, summary: '没有可分析的标的', sections: [] }
      }
      const sections = stocks.map((stock) => {
        const advice = stock.advice || {}
        return {
          heading: `${stock.name} ${stock.code} · ${actionLabel(advice.action)} ${advice.score > 0 ? '+' : ''}${advice.score ?? 0}`,
          lines: [
            advice.summary || '暂无建议',
            `现价 ${fmt(stock.quote?.price)}（${pct(stock.quote?.changePct)}） · 仓位 ${advice.position || '—'}`,
            ...(advice.reasons || []).slice(0, 3).map((reason) => `· ${reason.zh}`),
            ...(advice.risks || []).slice(0, 2).map((risk) => `! ${risk.zh}`),
          ].filter(Boolean),
        }
      })
      return { title: task.name, summary: `分析 ${stocks.length} 只 · ${summarizeCounts(stocks)}`, sections }
    },
  })

  registerType({
    id: 'market-analysis',
    label: '大盘分析',
    description: '指数、情绪评分与领涨概念',
    params: [
      { key: 'includeBoards', label: '包含领涨概念', type: 'boolean', default: true },
    ],
    async run(task) {
      const market = await refreshMarket()
      if (!market) throw new Error('未获取到大盘数据')
      const sections = [
        {
          heading: '指数',
          lines: (market.indices || []).map((index) => `${index.name} ${fmt(index.price)} ${pct(index.changePct)}`),
        },
        {
          heading: '情绪',
          lines: [
            `${REGIME_LABEL[market.regime] || market.regime} · 评分 ${market.score > 0 ? '+' : ''}${market.score}`,
            `上证 ${market.aboveMa20 ? '位于' : '位于'} 20 日线${market.aboveMa20 ? '上方' : '下方'} · 5 日 ${pct(market.fiveDayPct)}`,
          ],
        },
        {
          heading: '港股',
          lines: [
            `${REGIME_LABEL[market.hk?.regime] || '—'} · 评分 ${market.hk?.score ?? '—'}`,
            `恒生科技 ${market.hk?.aboveMa20 ? '在' : '不在'} 20 日线上方 · 5 日 ${pct(market.hk?.fiveDayPct)}`,
          ],
        },
      ]
      if (task.params.includeBoards) {
        sections.push({
          heading: '领涨概念',
          lines: (market.topBoards || []).slice(0, 8).map((board) => `${board.name} ${pct(board.changePct)}`),
        })
      }
      return {
        title: task.name,
        summary: `${REGIME_LABEL[market.regime] || '—'} · 情绪 ${market.score > 0 ? '+' : ''}${market.score}`,
        sections,
      }
    },
  })

  registerType({
    id: 'smart-pick',
    label: '智能选股',
    description: '按涨幅、换手、量比过滤全市场，输出候选',
    params: [
      { key: 'limit', label: '数量', type: 'number', default: 10 },
      { key: 'minChange', label: '最小涨幅%', type: 'number', default: 2 },
      { key: 'maxChange', label: '最大涨幅%', type: 'number', default: 9 },
      { key: 'minTurnover', label: '最小换手%', type: 'number', default: 3 },
      { key: 'excludeSt', label: '排除 ST', type: 'boolean', default: true },
    ],
    async run(task) {
      const limit = Math.max(1, Math.min(30, Number(task.params.limit) || 10))
      const minChange = Number(task.params.minChange)
      const maxChange = Number(task.params.maxChange)
      const minTurnover = Number(task.params.minTurnover) || 0
      const excludeSt = task.params.excludeSt !== false
      const result = await sources.screen(200)
      if (!result.rows.length) throw new Error('选股数据为空')
      const rows = result.rows
        .filter((row) => row.changePct !== null && row.changePct >= minChange && row.changePct <= maxChange)
        .filter((row) => (row.turnoverRate ?? 0) >= minTurnover)
        .filter((row) => !excludeSt || !/ST|退/.test(row.name))
        .slice(0, limit)
      return {
        title: task.name,
        summary: rows.length ? `选出 ${rows.length} 只（涨幅 ${minChange}%~${maxChange}%，换手 ≥ ${minTurnover}%）` : '没有符合条件的标的',
        sections: [
          {
            heading: '候选',
            lines: rows.map(
              (row) => `${row.name} ${row.code} ${pct(row.changePct)} · 换手 ${fmt(row.turnoverRate)}% · 量比 ${fmt(row.volumeRatio)} · 额 ${fmt((row.amount ?? 0) / 1e8, 2)} 亿`,
            ),
          },
        ],
      }
    },
  })

  registerType({
    id: 'history-review',
    label: '历史推荐盘点',
    description: '按 T+1/T+3/T+5 超额收益统计历史建议命中率',
    params: [
      { key: 'days', label: '回看天数', type: 'number', default: 7 },
      { key: 'limit', label: '明细条数', type: 'number', default: 10 },
    ],
    async run(task) {
      const days = Math.max(1, Math.min(90, Number(task.params.days) || 7))
      const limit = Math.max(1, Math.min(30, Number(task.params.limit) || 10))
      const data = await review(days)
      if (!data.total) {
        return { title: task.name, summary: `近 ${days} 天暂无带价格的建议记录`, sections: [] }
      }
      const windows = [1, 3, 5].filter((window) => data.windows[window]?.judged)
      const t1 = data.windows[1]
      return {
        title: task.name,
        summary: `近 ${days} 天 ${data.total} 条记录 · T+1 命中 ${t1?.rate ?? 0}%（${t1?.hit ?? 0}/${t1?.judged ?? 0}）`,
        sections: [
          {
            heading: '分窗口（超额收益）',
            lines: windows.map((window) => {
              const stat = data.windows[window]
              return `T+${window}：${stat.hit}/${stat.judged}（${stat.rate}%）· 平均超额 ${stat.avgExcess ?? '—'}%`
            }),
          },
          {
            heading: '分动作（T+1）',
            lines: Object.values(data.actions).map(
              (bucket) =>
                `${actionLabel(bucket.action)}：${bucket.hit}/${bucket.judged}（${bucket.rate}%）· 平均超额 ${bucket.avgExcess ?? '—'}%`,
            ),
          },
          {
            heading: '明细',
            lines: data.records.slice(0, limit).map((record) => {
              const outcome = record.outcomes[1]
              return `${record.name} ${record.code} · ${actionLabel(record.action)} @${fmt(record.price)} · T+1 超额 ${
                outcome ? `${outcome.excess}% ${outcome.correct ? '✓' : '✗'}` : '待验证'
              }`
            }),
          },
        ],
      }
    },
  })

  registerType({
    id: 'watchlist-digest',
    label: '自选汇总',
    description: '一句话汇总自选涨跌与建议分布',
    params: [],
    async run(task) {
      await scanAll('task')
      const stocks = getStocks()
      if (stocks.length === 0) return { title: task.name, summary: '自选为空', sections: [] }
      const sorted = stocks.slice().sort((a, b) => (b.quote?.changePct ?? 0) - (a.quote?.changePct ?? 0))
      return {
        title: task.name,
        summary: `${stocks.length} 只 · ${summarizeCounts(stocks)}`,
        sections: [
          {
            heading: '涨跌',
            lines: sorted.map(
              (stock) => `${stock.name} ${stock.code} ${pct(stock.quote?.changePct)} · ${actionLabel(stock.advice?.action)}`,
            ),
          },
        ],
      }
    },
  })

  registerType({
    id: 'news-digest',
    label: '资讯摘要',
    description: '汇总自选股近期资讯标题',
    params: [{ key: 'perStock', label: '每只条数', type: 'number', default: 2 }],
    async run(task) {
      const per = Math.max(1, Math.min(5, Number(task.params.perStock) || 2))
      const stocks = getStocks()
      const sections = stocks
        .map((stock) => ({
          heading: `${stock.name} ${stock.code}`,
          lines: (stock.news?.items || []).slice(0, per).map((item) => `${item.title}（${item.source || ''} ${item.date || ''}）`),
        }))
        .filter((section) => section.lines.length > 0)
      return {
        title: task.name,
        summary: sections.length ? `覆盖 ${sections.length} 只标的` : '暂无资讯（可在扫描设置中开启新闻抓取）',
        sections,
      }
    },
  })

  registerType({
    id: 'custom',
    label: '自定义提醒',
    description: '输出一段自定义文字，可带 {date} {time} {count} {market} 占位符',
    params: [
      { key: 'title', label: '标题', type: 'text', default: '自定义提醒' },
      { key: 'text', label: '内容', type: 'text', placeholder: '支持 {date} {time} {count} {market}' },
    ],
    async run(task) {
      const state = getState()
      const market = state.market ? `${REGIME_LABEL[state.market.regime] || '—'} ${state.market.score}` : '暂无'
      const text = String(task.params.text || '')
        .replaceAll('{date}', new Date().toLocaleDateString())
        .replaceAll('{time}', new Date().toLocaleTimeString())
        .replaceAll('{count}', String((state.stocks || []).length))
        .replaceAll('{market}', market)
      return {
        title: String(task.params.title || task.name),
        summary: text.slice(0, 120),
        sections: text ? [{ heading: '内容', lines: text.split('\n') }] : [],
      }
    },
  })

  return {
    registerType,
    listTypes,
    normalizeTask,
    nextRunAt,
    describeTask,
    runTask,
    tick,
    pushHistory,
  }
}
