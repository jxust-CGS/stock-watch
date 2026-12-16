/**
 * Local daily-bar library.
 *
 * Daily OHLCV is the substrate for the portfolio backtester, the rule replay
 * and (after close) the evening review. Upstream APIs cap history by one
 * request and rate-limit aggressive polling, so every symbol's full daily
 * history is kept on disk under `dataDir()/bars/<secid>.json` and merged by
 * date on each fetch. A fetch only happens when the local series is older than
 * `maxAgeMs`, shorter than the requested limit, or `force` is set.
 */

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { dataDir } from './store.js'

export const BARS_DEFAULT_LIMIT = 520
export const BARS_MAX_LIMIT = 1500
export const BARS_MAX_AGE_MS = 6 * 60 * 60_000
const MAX_BARS = 1500
const MAX_FILES = 400

export function barsDir() {
  const dir = join(dataDir(), 'bars')
  mkdirSync(dir, { recursive: true })
  return dir
}

function fileName(secid) {
  const safe = String(secid || '').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 40)
  const hash = createHash('sha1').update(String(secid || '')).digest('hex').slice(0, 8)
  return `${safe}-${hash}.json`
}

function barFile(secid) {
  return join(barsDir(), fileName(secid))
}

function finite(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function normalizeDate(value) {
  const text = String(value || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return ''
  return text.slice(0, 10)
}

/** Keep only well-formed bars, sorted ascending and de-duplicated by date. */
export function normalizeBars(raw) {
  if (!Array.isArray(raw)) return []
  const byDate = new Map()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const date = normalizeDate(item.date)
    if (!date) continue
    const close = finite(item.close)
    if (!(close > 0)) continue
    const open = finite(item.open)
    byDate.set(date, {
      date,
      open: open > 0 ? open : close,
      close,
      high: finite(item.high) ?? close,
      low: finite(item.low) ?? close,
      volume: finite(item.volume) ?? 0,
      amount: finite(item.amount),
      changePct: finite(item.changePct),
      turnover: finite(item.turnover),
    })
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

/** Merge older local bars with a fresh fetch; fresh values win on same date. */
export function mergeBars(local, incoming) {
  const byDate = new Map()
  for (const bar of normalizeBars(local)) byDate.set(bar.date, bar)
  for (const bar of normalizeBars(incoming)) byDate.set(bar.date, bar)
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(-MAX_BARS)
}

export function readRecord(secid) {
  try {
    const file = barFile(secid)
    if (!existsSync(file)) return null
    const payload = JSON.parse(readFileSync(file, 'utf8'))
    if (!payload || typeof payload !== 'object') return null
    const bars = normalizeBars(payload.bars)
    if (!bars.length) return null
    return {
      secid: String(payload.secid || secid),
      code: payload.code || '',
      name: payload.name || '',
      kind: payload.kind || '',
      market: payload.market || '',
      updatedAt: Number(payload.updatedAt) || 0,
      fetchedAt: Number(payload.fetchedAt) || 0,
      source: payload.source || '',
      requestedLimit: Number(payload.requestedLimit) || 0,
      bars,
      firstDate: bars[0].date,
      lastDate: bars[bars.length - 1].date,
    }
  } catch {
    return null
  }
}

export function writeRecord(record) {
  const bars = normalizeBars(record.bars).slice(-MAX_BARS)
  if (!bars.length) return null
  const payload = {
    secid: record.secid,
    code: record.code || '',
    name: record.name || '',
    kind: record.kind || '',
    market: record.market || '',
    updatedAt: Number(record.updatedAt) || Date.now(),
    fetchedAt: Number(record.fetchedAt) || Date.now(),
    source: record.source || '',
    requestedLimit: Number(record.requestedLimit) || 0,
    bars,
  }
  try {
    const file = barFile(record.secid)
    const tmp = `${file}.${process.pid}.tmp`
    writeFileSync(tmp, JSON.stringify(payload), 'utf8')
    renameSync(tmp, file)
  } catch {
    return null
  }
  return payload
}

async function mapLimit(items, limit, worker) {
  const queue = items.slice()
  const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) {
      const item = queue.shift()
      try {
        await worker(item)
      } catch {
        // One symbol failing must not abort the batch.
      }
    }
  })
  await Promise.all(workers)
}

export function createBarStore({ sources }) {
  /**
   * Latest local bars, fetching/merging only when stale or too short.
   * Returns a record with `stale` / `error` flags instead of throwing so a
   * caller can still fall back to stale data during a provider outage.
   */
  async function ensure(secid, options = {}) {
    const id = String(secid || '').trim()
    if (!id) throw new Error('缺少 secid')
    const limit = Math.max(2, Math.min(BARS_MAX_LIMIT, Number(options.limit) || BARS_DEFAULT_LIMIT))
    const ageValue = Number(options.maxAgeMs)
    const maxAgeMs = Number.isFinite(ageValue) && options.maxAgeMs !== undefined ? Math.max(0, ageValue) : BARS_MAX_AGE_MS
    const meta = options.meta || {}
    const existing = readRecord(id)
    const fresh =
      existing &&
      Date.now() - existing.updatedAt < maxAgeMs &&
      existing.requestedLimit >= limit &&
      existing.bars.length >= Math.min(limit, 2)
    if (fresh && !options.force) {
      return { ...existing, ...pickMeta(meta, existing), cached: true, stale: false }
    }

    const fetchLimit = Math.min(BARS_MAX_LIMIT, Math.max(limit, BARS_DEFAULT_LIMIT, existing?.bars.length || 0))
    let incoming = []
    let source = ''
    let error = ''
    if (sources && typeof sources.klineSecid === 'function') {
      try {
        const result = await sources.klineSecid(id, fetchLimit)
        incoming = normalizeBars(result?.bars)
        source = result?.source || result?.sourceName || ''
      } catch (caught) {
        error = caught instanceof Error ? caught.message : String(caught)
      }
    } else {
      error = '未配置行情数据源'
    }

    if (!incoming.length) {
      if (existing) {
        return {
          ...existing,
          ...pickMeta(meta, existing),
          cached: true,
          stale: true,
          error: error || '未取到新的日线数据',
        }
      }
      return {
        secid: id,
        code: meta.code || '',
        name: meta.name || '',
        kind: meta.kind || '',
        market: meta.market || '',
        updatedAt: 0,
        fetchedAt: 0,
        source: '',
        requestedLimit: 0,
        bars: [],
        firstDate: null,
        lastDate: null,
        cached: false,
        stale: true,
        error: error || '未取到日线数据',
      }
    }

    const merged = mergeBars(existing?.bars || [], incoming)
    const now = Date.now()
    const saved = writeRecord({
      secid: id,
      ...pickMeta(meta, existing || {}),
      updatedAt: now,
      fetchedAt: now,
      source,
      requestedLimit: Math.max(fetchLimit, existing?.requestedLimit || 0),
      bars: merged,
    })
    const record = saved || {
      secid: id,
      ...pickMeta(meta, existing || {}),
      updatedAt: now,
      fetchedAt: now,
      source,
      requestedLimit: fetchLimit,
      bars: merged,
    }
    return {
      ...record,
      firstDate: merged[0]?.date || null,
      lastDate: merged[merged.length - 1]?.date || null,
      cached: false,
      stale: false,
      added: merged.length - (existing?.bars.length || 0),
    }
  }

  async function syncMany(items, options = {}) {
    const list = (Array.isArray(items) ? items : []).map((item) =>
      typeof item === 'string' ? { secid: item } : item && typeof item === 'object' ? item : null,
    ).filter((item) => item && item.secid)
    const results = new Array(list.length)
    let cursor = 0
    const workers = Array.from({ length: Math.min(options.concurrency || 3, list.length) }, async () => {
      for (;;) {
        const index = cursor
        cursor += 1
        if (index >= list.length) return
        const entry = list[index]
        try {
          const record = await ensure(entry.secid, { ...options, meta: entry })
          results[index] = {
            secid: entry.secid,
            code: record.code,
            name: record.name,
            bars: record.bars.length,
            lastDate: record.lastDate,
            stale: Boolean(record.stale),
            error: record.error || '',
          }
        } catch (error) {
          results[index] = { secid: entry.secid, bars: 0, stale: true, error: error instanceof Error ? error.message : String(error) }
        }
      }
    })
    await Promise.all(workers)
    return {
      total: list.length,
      ok: results.filter((item) => item && item.bars > 0 && !item.stale).length,
      failed: results.filter((item) => item && (item.error || !item.bars)).length,
      results,
    }
  }

  function list() {
    const dir = barsDir()
    let names = []
    try {
      names = readdirSync(dir).filter((name) => name.endsWith('.json'))
    } catch {
      names = []
    }
    const symbols = []
    let bytes = 0
    let newest = 0
    for (const name of names.slice(0, MAX_FILES)) {
      try {
        const file = join(dir, name)
        const info = statSync(file)
        bytes += info.size
        newest = Math.max(newest, info.mtimeMs)
        const payload = JSON.parse(readFileSync(file, 'utf8'))
        const bars = Array.isArray(payload.bars) ? payload.bars : []
        symbols.push({
          secid: payload.secid || '',
          code: payload.code || '',
          name: payload.name || '',
          kind: payload.kind || '',
          market: payload.market || '',
          updatedAt: Number(payload.updatedAt) || 0,
          fetchedAt: Number(payload.fetchedAt) || 0,
          source: payload.source || '',
          count: bars.length,
          firstDate: bars[0]?.date || null,
          lastDate: bars[bars.length - 1]?.date || null,
        })
      } catch {
        // A corrupt file is skipped; the next sync overwrites it.
      }
    }
    symbols.sort((a, b) => (a.secid < b.secid ? -1 : a.secid > b.secid ? 1 : 0))
    return { dir, files: names.length, bytes, newestAt: newest || null, symbols }
  }

  function status() {
    const info = list()
    const lastDate = info.symbols.reduce((latest, item) => (item.lastDate && item.lastDate > latest ? item.lastDate : latest), '')
    return {
      ...info,
      count: info.symbols.length,
      lastDate: lastDate || null,
      maxAgeHours: BARS_MAX_AGE_MS / 3_600_000,
      defaultLimit: BARS_DEFAULT_LIMIT,
      maxLimit: BARS_MAX_LIMIT,
    }
  }

  /** Drop records that are empty or unused for `maxAgeDays`. */
  function prune({ maxAgeDays = 400 } = {}) {
    const info = list()
    const cutoff = Date.now() - maxAgeDays * 86_400_000
    let removed = 0
    for (const symbol of info.symbols) {
      if (symbol.count > 0 && (symbol.updatedAt || 0) >= cutoff) continue
      try {
        unlinkSync(barFile(symbol.secid))
        removed += 1
      } catch {
        // best effort
      }
    }
    return removed
  }

  function readBars(secid) {
    return readRecord(secid)
  }

  return { ensure, syncMany, list, status, stats: status, prune, readBars }
}

function pickMeta(meta, fallback) {
  return {
    code: meta.code || fallback.code || '',
    name: meta.name || fallback.name || '',
    kind: meta.kind || fallback.kind || '',
    market: meta.market || fallback.market || '',
  }
}
