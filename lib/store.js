/** Durable watchlist state for the stock radar plugin. */

import { appendFile, copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { inferKind } from './discovery.js'
import { builtinAgents, normalizeAgent } from './agents.js'
import { builtinOutputTemplates, normalizeOutputTemplate } from './render.js'
import { builtinRuleSets, normalizeRuleSet } from './rules.js'
import { normalizePortfolio } from './portfolio.js'
import { normalizeConditionRules } from './conditions.js'
import { normalizeTraders } from './traders.js'

export function dataDir() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(home, 'stock-watch')
}

export function stateFile() {
  return path.join(dataDir(), 'state.json')
}

export function backupsDir() {
  return path.join(dataDir(), 'backups')
}

/** Keep at most this many state snapshots. */
export const BACKUP_KEEP = 14

const BACKUP_NAME = /^state-[A-Za-z0-9._-]+\.json$/

function backupStamp(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-')
}

const BACKUP_REASONS = ['before-restore', 'daily', 'batch', 'manual', 'auto']

function backupReason(name) {
  const tail = name.replace(/^state-/, '').replace(/\.json$/, '')
  const hit = BACKUP_REASONS.find((reason) => tail.endsWith(`-${reason}`))
  return hit || 'auto'
}

/** Newest-first snapshot metadata, without leaking file paths. */
export async function listBackups() {
  try {
    const names = await readdir(backupsDir())
    const rows = []
    for (const name of names) {
      if (!BACKUP_NAME.test(name)) continue
      const info = await stat(path.join(backupsDir(), name)).catch(() => null)
      if (!info || !info.isFile()) continue
      rows.push({ name, at: info.mtimeMs, size: info.size, reason: backupReason(name) })
    }
    rows.sort((a, b) => b.at - a.at)
    return rows
  } catch {
    return []
  }
}

/** Write one snapshot of `state` and prune to BACKUP_KEEP files. */
export async function createBackup({ state, reason = 'manual' } = {}) {
  const snapshot = state || loadState()
  const name = `state-${backupStamp()}-${reason}.json`
  const dir = backupsDir()
  await mkdir(dir, { recursive: true })
  const file = path.join(dir, name)
  await writeFile(file, JSON.stringify(snapshot, null, 2), 'utf8')
  await pruneDir(dir, BACKUP_KEEP, '.json')
  const info = await stat(file).catch(() => null)
  return { name, at: info ? info.mtimeMs : Date.now(), size: info ? info.size : 0, reason }
}

/** A restore target must be a plain file name inside backupsDir(). */
export function isBackupName(name) {
  return typeof name === 'string' && BACKUP_NAME.test(name)
}

export async function readBackup(name) {
  if (!isBackupName(name)) throw new Error('备份文件名无效')
  const file = path.join(backupsDir(), name)
  const text = await readFile(file, 'utf8')
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('备份文件已损坏，无法解析')
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('备份文件内容无效')
  return { name, file, state: parsed }
}

/** Snapshot the live state first, then replace state.json atomically. */
export async function restoreBackup(name) {
  const { state: restored } = await readBackup(name)
  await createBackup({ reason: 'before-restore' })
  const file = stateFile()
  await mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.tmp`
  await writeFile(temp, JSON.stringify(restored, null, 2), 'utf8')
  await rename(temp, file)
  loadFailure = null
  return { name, state: restored }
}

function dayKey(at) {
  const date = new Date(at)
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`
}

/**
 * Daily snapshot plus one before a batch write. "Batch" means writes are at
 * least ten minutes apart, so a scanning loop cannot rotate all 14 slots in
 * a single minute.
 */
const BATCH_BACKUP_MS = 10 * 60_000

async function backupBeforeWrite() {
  try {
    const file = stateFile()
    if (!existsSync(file)) return
    const current = readFileSync(file, 'utf8')
    const backups = await listBackups()
    const today = dayKey(Date.now())
    const needDaily = !backups.some((item) => dayKey(item.at) === today)
    const needBatch = !backups.length || Date.now() - backups[0].at >= BATCH_BACKUP_MS
    if (!needDaily && !needBatch) return
    const parsed = JSON.parse(current)
    await createBackup({ state: parsed, reason: needDaily ? 'daily' : 'batch' })
  } catch {
    // A backup failure must never block the actual save.
  }
}

export function defaultState() {
  return {
    version: 2,
    createdAt: Date.now(),
    settings: {
      cron: '*/30 9-11,13-14 * * 1-5',
      scanEveryMin: 30,
      holdScanEveryMin: 60,
      watchScanEveryMin: 240,
      preMarketScan: true,
      preMarketAt: '09:15',
      autoScan: true,
      autoQuotes: true,
      autoQuoteMin: 10,
      news: {
        onSchedule: true,
        scheduleScope: 'all',
        onPreMarket: true,
        preMarketScope: 'all',
      },
      detailLayout: [],
      detailHidden: [],
      push: {
        enabled: false,
        channel: 'dingtalk',
        webhook: '',
        secret: '',
        maxPerDay: 20,
        channels: {
          dingtalk: { webhook: '', secret: '' },
          wecom: { webhook: '' },
          feishu: { webhook: '', secret: '' },
          bark: { endpoint: 'https://api.day.app', key: '' },
          serverchan: { key: '' },
          pushplus: { token: '' },
          telegram: { botToken: '', chatId: '' },
          webhook: { url: '' },
        },
      },
      sources: {
        primary: 'eastmoney',
        fallback: ['tencent'],
        enabled: { eastmoney: true, tencent: true },
      },
      vision: { enabled: true },
      cost: { monthlyBudget: 0, prices: {} },
      model: { provider: '', model: '' },
      eastmoney: { cookie: '', ut: '', linkedAt: 0, lastError: '' },
      anomaly: {
        enabled: true,
        intervalSec: 90,
        jumpPct: 1.5,
        volumeRatio: 3,
        cooldownMin: 30,
        push: true,
        includeMarket: true,
      },
    },
    sourceHealth: {},
    stocks: [],
    renames: [],
    trash: [],
    pushLog: [],
    tasks: [],
    taskRuns: [],
    taskReports: [],
    taskMemory: {},
    taskTemplates: { rules: [], prompts: [] },
    ruleSets: builtinRuleSets(),
    agents: builtinAgents(),
    outputTemplates: builtinOutputTemplates(),
    reportAnalysis: {},
    llmUsage: [],
    costAlertMonth: '',
    history: [],
    alerts: [],
    anomalyCooldowns: {},
    anomalyMemory: { day: '', keys: {} },
    conditionRules: [],
    conditionHits: { day: '', counts: {} },
    portfolio: { positions: {}, trades: [], updatedAt: 0 },
    traders: [],
    tradersSeeded: false,
    snapshots: {},
    market: null,
    lastScanAt: null,
    lastHoldScanAt: 0,
    lastWatchScanAt: 0,
    lastNewsAt: 0,
    preMarketDone: '',
    lastScanError: null,
  }
}

const PUSH_CHANNELS = {
  dingtalk: ['webhook', 'secret'],
  wecom: ['webhook'],
  feishu: ['webhook', 'secret'],
  bark: ['endpoint', 'key'],
  serverchan: ['key'],
  pushplus: ['token'],
  telegram: ['botToken', 'chatId'],
  webhook: ['url'],
}


/** Built-in entities stay available; user copies with the same id override them. */
function mergeEntities(builtin, saved, normalize) {
  const map = new Map(builtin.map((item) => [item.id, item]))
  if (Array.isArray(saved)) {
    for (const raw of saved) {
      if (!raw || typeof raw.id !== 'string') continue
      const item = normalize(raw)
      map.set(item.id, item)
    }
  }
  return [...map.values()].slice(0, 60)
}

function normalizePush(raw, base) {
  const push = raw && typeof raw === 'object' ? raw : {}
  const incoming = push.channels && typeof push.channels === 'object' ? push.channels : {}
  const channels = {}
  for (const [id, fields] of Object.entries(PUSH_CHANNELS)) {
    const source = incoming[id] && typeof incoming[id] === 'object' ? incoming[id] : {}
    const merged = { ...(base.channels[id] || {}) }
    for (const field of fields) {
      if (typeof source[field] === 'string') merged[field] = source[field].trim()
    }
    merged.verified = source.verified === true
    merged.testedAt = Number.isFinite(source.testedAt) ? source.testedAt : 0
    merged.testError = typeof source.testError === 'string' ? source.testError.slice(0, 200) : ''
    channels[id] = merged
  }
  // v2 stored a single webhook/secret pair; fold it into the selected channel
  // once so existing users keep working after the upgrade.
  const channel = typeof push.channel === 'string' && PUSH_CHANNELS[push.channel] ? push.channel : base.channel
  const webhook = typeof push.webhook === 'string' ? push.webhook.trim() : ''
  const secret = typeof push.secret === 'string' ? push.secret.trim() : ''
  if (webhook) {
    const target = channels[channel]
    const key = PUSH_CHANNELS[channel].find((field) => ['webhook', 'url', 'endpoint'].includes(field))
    if (key && !target[key]) target[key] = webhook
    if (secret && 'secret' in target && !target.secret) target.secret = secret
  }
  return {
    ...base,
    ...push,
    enabled: push.enabled === true,
    channel,
    webhook,
    secret,
    maxPerDay: Number.isFinite(push.maxPerDay) ? push.maxPerDay : base.maxPerDay,
    channels,
  }
}

function normalizeSettings(raw) {
  const base = defaultState().settings
  const settings = raw && typeof raw === 'object' ? raw : {}
  const { newsEnabled: _legacyNewsEnabled, newsEveryMin: _legacyNewsEveryMin, ...cleanSettings } = settings
  const push = settings.push && typeof settings.push === 'object' ? settings.push : {}
  const sources = settings.sources && typeof settings.sources === 'object' ? settings.sources : {}
  const enabled = sources.enabled && typeof sources.enabled === 'object' ? sources.enabled : {}
  const anomaly = settings.anomaly && typeof settings.anomaly === 'object' ? settings.anomaly : {}
  const clamp = (value, min, max, fallback) =>
    Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
  const clampInt = (value, min, max, fallback) => {
    const number = Number(value)
    if (!Number.isFinite(number) || number <= 0) return fallback
    return Math.min(max, Math.max(min, Math.round(number)))
  }
  const holdScanEveryMin = clampInt(settings.holdScanEveryMin, 5, 240, base.holdScanEveryMin)
  const watchScanEveryMin = clampInt(settings.watchScanEveryMin, 5, 480, base.watchScanEveryMin)
  // Upgrade the previous 30/60 default pair once; holdings should refresh less often than the watchlist.
  const holdLegacyPair = holdScanEveryMin === 30 && watchScanEveryMin === 60
  return {
    ...base,
    ...cleanSettings,
    cron: (() => {
      const text = typeof settings.cron === 'string' && settings.cron.trim() ? settings.cron.trim() : base.cron
      // One-time migration of the old 10-minute default: halve the full-scan load.
      return text === '*/10 9-11,13-14 * * 1-5' ? '*/30 9-11,13-14 * * 1-5' : text
    })(),
    autoScan: settings.autoScan !== false,
    scanEveryMin: (() => {
      const value = Number(settings.scanEveryMin)
      if (Number.isFinite(value) && value > 0) return Math.min(240, Math.max(5, Math.round(value)))
      // Migration: derive the interval from the legacy cron default (*/N ...).
      const legacy = typeof settings.cron === 'string' ? settings.cron.trim() : ''
      const hit = /^\*\/(\d+)\s/.exec(legacy)
      if (hit) return Math.min(240, Math.max(5, Number(hit[1])))
      return base.scanEveryMin
    })(),
    autoQuotes: settings.autoQuotes !== false,
    autoQuoteMin: (() => {
      const value = Number(settings.autoQuoteMin)
      return Number.isFinite(value) ? Math.min(120, Math.max(1, Math.round(value))) : base.autoQuoteMin
    })(),
    news: (() => {
      const legacy = settings.news && typeof settings.news === 'object' ? settings.news : {}
      const off = settings.newsEnabled === false
      const scope = (value) => (value === 'hold' || value === 'watch' ? value : 'all')
      // If the explicit news switches exist they win; legacy single-switch flags are only a fallback
      // for states saved before the per-switch settings were introduced.
      const hasSchedule = typeof legacy.onSchedule === 'boolean'
      const hasPreMarket = typeof legacy.onPreMarket === 'boolean'
      return {
        onSchedule: hasSchedule ? legacy.onSchedule : !off,
        scheduleScope: scope(legacy.scheduleScope),
        onPreMarket: hasPreMarket ? legacy.onPreMarket : !off && settings.preMarketScan !== false,
        preMarketScope: scope(legacy.preMarketScope),
      }
    })(),
    holdScanEveryMin: holdLegacyPair ? 60 : holdScanEveryMin,
    watchScanEveryMin: holdLegacyPair ? 240 : watchScanEveryMin,
    preMarketScan: settings.preMarketScan !== false,
    preMarketAt: (() => {
      const text = String(settings.preMarketAt || '').trim()
      const match = /^(\d{1,2}):(\d{2})$/.exec(text)
      if (!match) return base.preMarketAt
      const hour = Number(match[1])
      const minute = Number(match[2])
      if (hour > 23 || minute > 59) return base.preMarketAt
      return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
    })(),
    detailLayout: (Array.isArray(settings.detailLayout) ? settings.detailLayout : [])
      .filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 24)
      .slice(0, 20),
    detailHidden: (Array.isArray(settings.detailHidden) ? settings.detailHidden : [])
      .filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 24)
      .slice(0, 20),
    push: normalizePush(push, base.push),
    sources: {
      primary: sources.primary === 'tencent' ? 'tencent' : 'eastmoney',
      fallback: Array.isArray(sources.fallback)
        ? sources.fallback.filter((name) => typeof name === 'string')
        : ['tencent'],
      enabled: { eastmoney: enabled.eastmoney !== false, tencent: enabled.tencent !== false },
    },
    vision: { enabled: settings.vision?.enabled !== false },
    eastmoney: {
      cookie: typeof settings.eastmoney?.cookie === 'string' ? settings.eastmoney.cookie.slice(0, 8000) : '',
      ut: typeof settings.eastmoney?.ut === 'string' ? settings.eastmoney.ut.slice(0, 200) : '',
      browser: settings.eastmoney?.browser === true,
      linkedAt: Number(settings.eastmoney?.linkedAt) || 0,
      lastError:
        typeof settings.eastmoney?.lastError === 'string' ? settings.eastmoney.lastError.slice(0, 200) : '',
    },
    anomaly: {
      ...base.anomaly,
      ...anomaly,
      enabled: anomaly.enabled !== false,
      intervalSec: clamp(anomaly.intervalSec === 60 ? 90 : anomaly.intervalSec, 90, 600, base.anomaly.intervalSec),
      jumpPct: clamp(anomaly.jumpPct, 0.3, 10, base.anomaly.jumpPct),
      volumeRatio: clamp(anomaly.volumeRatio, 1, 20, base.anomaly.volumeRatio),
      cooldownMin: clamp(anomaly.cooldownMin, 1, 240, base.anomaly.cooldownMin),
      push: anomaly.push !== false,
      includeMarket: anomaly.includeMarket !== false,
    },
    cost: {
      monthlyBudget: clamp(Number(settings.cost?.monthlyBudget), 0, 1e6, 0),
      prices:
        settings.cost?.prices && typeof settings.cost.prices === 'object' ? settings.cost.prices : {},
    },
    model: {
      provider: typeof settings.model?.provider === 'string' ? settings.model.provider.slice(0, 60) : '',
      model: typeof settings.model?.model === 'string' ? settings.model.model.slice(0, 120) : '',
    },
  }
}

function normalizeReportAnalysis(raw) {
  if (!raw || typeof raw !== 'object') return {}
  const entries = Object.entries(raw)
    .filter(([id, value]) => typeof id === 'string' && value && typeof value === 'object' && value.analysis)
    .sort((a, b) => (Number(b[1].at) || 0) - (Number(a[1].at) || 0))
    .slice(0, 200)
  return Object.fromEntries(entries)
}

/** Daily dedupe memory for persistent anomaly rules (limit/volume/high/low). */
function normalizeAnomalyMemory(raw) {
  const day = raw && typeof raw.day === 'string' ? raw.day : ''
  const keys = raw && raw.keys && typeof raw.keys === 'object' ? raw.keys : {}
  const kept = {}
  for (const [key, value] of Object.entries(keys)) {
    if (value === true && typeof key === 'string') kept[key] = true
    if (Object.keys(kept).length >= 500) break
  }
  return { day, keys: kept }
}

/** Per-day send counters for conditional alerts. */
function normalizeConditionHits(raw) {
  const day = raw && typeof raw.day === 'string' ? raw.day : ''
  const counts = raw && raw.counts && typeof raw.counts === 'object' ? raw.counts : {}
  const kept = {}
  for (const [key, value] of Object.entries(counts)) {
    const parsed = Math.round(Number(value))
    if (typeof key === 'string' && Number.isFinite(parsed) && parsed > 0) {
      kept[key] = Math.min(999, parsed)
    }
    if (Object.keys(kept).length >= 100) break
  }
  return { day, counts: kept }
}

export function normalizeState(raw) {
  const base = defaultState()
  if (!raw || typeof raw !== 'object') return base
  const stocks = Array.isArray(raw.stocks)
    ? raw.stocks
        .filter((stock) => stock && typeof stock.code === 'string' && typeof stock.secid === 'string')
        .map((stock) => ({
          code: stock.code,
          name: String(stock.name || ''),
          aliases: Array.isArray(stock.aliases)
            ? stock.aliases.map((item) => String(item || '').trim()).filter(Boolean).slice(-6)
            : [],
          secid: stock.secid,
          market: Number(stock.market ?? String(stock.secid).split('.')[0]),
          kind: inferKind(stock),
          addedAt: stock.addedAt || Date.now(),
        }))
    : []
  const sourceHealth = raw.sourceHealth && typeof raw.sourceHealth === 'object' ? raw.sourceHealth : {}
  const trash = Array.isArray(raw.trash)
    ? raw.trash
        .filter((item) => item && typeof item.code === 'string' && typeof item.secid === 'string')
        .map((item) => ({
          code: item.code,
          name: String(item.name || ''),
          secid: item.secid,
          market: Number(item.market ?? String(item.secid).split('.')[0]),
          kind: inferKind(item),
          deletedAt: Number(item.deletedAt) || Date.now(),
        }))
        .slice(0, 100)
    : []
  return {
    ...base,
    ...raw,
    version: 2,
    settings: normalizeSettings(raw.settings),
    sourceHealth,
    stocks,
    renames: Array.isArray(raw.renames)
      ? raw.renames
          .filter((entry) => entry && typeof entry.code === 'string')
          .map((entry) => ({
            code: entry.code,
            from: String(entry.from || ''),
            to: String(entry.to || ''),
            at: Number(entry.at) || Date.now(),
          }))
          .slice(-30)
      : [],
    trash,
    pushLog: Array.isArray(raw.pushLog)
      ? raw.pushLog.filter((entry) => entry && typeof entry === 'object').slice(0, 30)
      : [],
    tasks: Array.isArray(raw.tasks)
      ? raw.tasks.filter((task) => task && typeof task.id === 'string' && typeof task.type === 'string').slice(0, 50)
      : [],
    taskRuns: Array.isArray(raw.taskRuns) ? raw.taskRuns.filter((run) => run && run.id).slice(0, 200) : [],
    taskReports: Array.isArray(raw.taskReports) ? raw.taskReports.filter((report) => report && report.id).slice(0, 30) : [],
    taskMemory: raw.taskMemory && typeof raw.taskMemory === 'object' ? raw.taskMemory : {},
    taskTemplates: {
      rules: Array.isArray(raw.taskTemplates?.rules)
        ? raw.taskTemplates.rules.filter((item) => item && typeof item.id === 'string').slice(0, 50)
        : [],
      prompts: Array.isArray(raw.taskTemplates?.prompts)
        ? raw.taskTemplates.prompts.filter((item) => item && typeof item.id === 'string').slice(0, 50)
        : [],
    },
    ruleSets: mergeEntities(builtinRuleSets(), raw.ruleSets, normalizeRuleSet),
    agents: mergeEntities(builtinAgents(), raw.agents, normalizeAgent),
    outputTemplates: mergeEntities(builtinOutputTemplates(), raw.outputTemplates, normalizeOutputTemplate),
    reportAnalysis: normalizeReportAnalysis(raw.reportAnalysis),
    llmUsage: Array.isArray(raw.llmUsage) ? raw.llmUsage.slice(0, 1000) : [],
    costAlertMonth: String(raw.costAlertMonth || ''),
    portfolio: normalizePortfolio(raw.portfolio),
    traders: normalizeTraders(raw.traders),
    tradersSeeded: raw.tradersSeeded === true,
    history: Array.isArray(raw.history) ? raw.history.filter((entry) => entry && entry.at).slice(0, 800) : [],
    alerts: Array.isArray(raw.alerts) ? raw.alerts.filter((alert) => alert && alert.id).slice(0, 100) : [],
    anomalyCooldowns:
      raw.anomalyCooldowns && typeof raw.anomalyCooldowns === 'object' ? raw.anomalyCooldowns : {},
    anomalyMemory: normalizeAnomalyMemory(raw.anomalyMemory),
    conditionRules: normalizeConditionRules(raw.conditionRules),
    conditionHits: normalizeConditionHits(raw.conditionHits),
    snapshots: raw.snapshots && typeof raw.snapshots === 'object' ? raw.snapshots : {},
  }
}

let loadFailure = null

/** Human-readable reason of the last failed load (null when the last load succeeded). */
export function loadStateFailure() {
  return loadFailure
}

export function loadState() {
  const file = stateFile()
  try {
    mkdirSync(path.dirname(file), { recursive: true })
    const state = normalizeState(JSON.parse(readFileSync(file, 'utf8')))
    loadFailure = null
    return state
  } catch (error) {
    // Never destroy an unreadable state file: keep a copy for manual repair
    // before the next save overwrites it with defaults.
    try {
      if (existsSync(file)) {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-')
        copyFileSync(file, path.join(dataDir(), `state.corrupt-${stamp}.json`))
      }
    } catch {
      // Best effort only.
    }
    if (error && error.code !== 'ENOENT') {
      loadFailure = error.message || String(error)
      console.warn('[stock-watch] state load failed:', error.message)
    } else {
      loadFailure = null
    }
    return defaultState()
  }
}

/** Append one JSON line to a sidecar ledger (history, runs, alerts). */
export async function appendLedger(name, record) {
  const file = path.join(dataDir(), `${name}.jsonl`)
  await mkdir(path.dirname(file), { recursive: true })
  await appendFile(file, `${JSON.stringify(record)}\n`, 'utf8')
  return file
}

/** Keep only the newest `keep` files in a directory (best effort). */
export async function pruneDir(dir, keep = 50, suffix = '') {
  try {
    const names = await readdir(dir)
    const entries = []
    for (const name of names) {
      if (suffix && !name.endsWith(suffix)) continue
      const info = await stat(path.join(dir, name)).catch(() => null)
      if (info && info.isFile()) entries.push({ name, mtime: info.mtimeMs })
    }
    entries.sort((a, b) => b.mtime - a.mtime)
    for (const entry of entries.slice(keep)) {
      await unlink(path.join(dir, entry.name)).catch(() => {})
    }
  } catch {
    // Retention is best effort; a locked file must not fail the operation.
  }
}

/** Debounced atomic writer shared by every mutation. */
export function createSaver(getState) {
  const file = stateFile()
  let timer = null

  async function writeNow() {
    const snapshot = JSON.stringify(getState(), null, 2)
    await mkdir(path.dirname(file), { recursive: true })
    await backupBeforeWrite()
    const temp = `${file}.${process.pid}.tmp`
    await writeFile(temp, snapshot, 'utf8')
    await rename(temp, file)
  }

  return {
    schedule() {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        writeNow().catch(() => {})
      }, 400)
    },
    async flush() {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
      try {
        await writeNow()
      } catch {
        // A failed write keeps the session usable; the next mutation retries.
      }
    },
    file,
  }
}
