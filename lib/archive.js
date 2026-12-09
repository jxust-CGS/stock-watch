/**
 * On-disk cache / archive for slow-moving market data.
 *
 * Live quotes are never cached: they change every few seconds. Everything that
 * becomes immutable once the session closes (daily bars, fund NAV, dragon-tiger
 * lists, macro prints) is instead written to `dataDir()/cache` so that later
 * scans, restarts and the next morning's pre-open read the archive instead of
 * hammering the upstream APIs again.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isTradingDay } from './calendar.js'
import { dataDir } from './store.js'

const MAX_ENTRIES = 4000
const MAX_AGE_MS = 45 * 24 * 60 * 60_000
const HITS = { read: 0, hit: 0, writes: 0, skipped: 0 }

function cacheDir() {
  const dir = join(dataDir(), 'cache')
  mkdirSync(dir, { recursive: true })
  return dir
}

function fileName(key) {
  const safe = String(key).replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 60)
  const hash = createHash('sha1').update(String(key)).digest('hex').slice(0, 10)
  return `${safe}-${hash}.json`
}

/** Local market closed: weekend/holiday, or outside 09:15–16:10 on a trading day. */
export function marketClosed(now = new Date()) {
  if (!isTradingDay(now)) return true
  const minutes = now.getHours() * 60 + now.getMinutes()
  return minutes < 555 || minutes >= 970
}

/** Timestamp of the most recent A-share close (16:05 covers HK too). */
export function lastSessionClose(now = new Date()) {
  const cursor = new Date(now.getTime())
  for (let back = 0; back < 12; back += 1) {
    const day = new Date(cursor.getTime() - back * 24 * 60 * 60_000)
    if (!isTradingDay(day)) continue
    const close = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 16, 5, 0, 0).getTime()
    if (close <= now.getTime()) return close
  }
  return 0
}

export function read(key, { maxAgeMs = MAX_AGE_MS } = {}) {
  try {
    const file = join(cacheDir(), fileName(key))
    if (!existsSync(file)) return null
    const info = statSync(file)
    if (Date.now() - info.mtimeMs > MAX_AGE_MS) return null
    const payload = JSON.parse(readFileSync(file, 'utf8'))
    if (!payload || typeof payload.at !== 'number') return null
    if (Date.now() - payload.at > maxAgeMs) return { at: payload.at, value: payload.value, stale: true }
    HITS.read += 1
    HITS.hit += 1
    return { at: payload.at, value: payload.value, stale: false }
  } catch {
    return null
  }
}

export function write(key, value) {
  try {
    const file = join(cacheDir(), fileName(key))
    const tmp = `${file}.${process.pid}.tmp`
    writeFileSync(tmp, JSON.stringify({ key, at: Date.now(), value }), 'utf8')
    renameSync(tmp, file)
    HITS.writes += 1
    return true
  } catch {
    return false
  }
}

export function has(key) {
  return existsSync(join(cacheDir(), fileName(key)))
}

export function stats() {
  try {
    const dir = cacheDir()
    const names = readdirSync(dir).filter((name) => name.endsWith('.json'))
    let bytes = 0
    let newest = 0
    for (const name of names) {
      const info = statSync(join(dir, name))
      bytes += info.size
      newest = Math.max(newest, info.mtimeMs)
    }
    return {
      dir,
      files: names.length,
      bytes,
      newestAt: newest || null,
      reads: HITS.read,
      hits: HITS.hit,
      writes: HITS.writes,
      hitRate: HITS.read ? Math.round((HITS.hit / HITS.read) * 100) / 100 : null,
      maxEntries: MAX_ENTRIES,
      maxAgeDays: MAX_AGE_MS / 86_400_000,
    }
  } catch (error) {
    return { dir: '', files: 0, bytes: 0, error: error.message }
  }
}

/** Drop entries beyond the age/entry limits, oldest first. */
export function prune({ maxEntries = MAX_ENTRIES, maxAgeMs = MAX_AGE_MS } = {}) {
  try {
    const dir = cacheDir()
    const entries = readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => {
        const info = statSync(join(dir, name))
        return { name, at: info.mtimeMs }
      })
      .sort((a, b) => b.at - a.at)
    let removed = 0
    entries.forEach((entry, index) => {
      if (index < maxEntries && Date.now() - entry.at <= maxAgeMs) return
      try {
        unlinkSync(join(dir, entry.name))
        removed += 1
      } catch {
        // best effort
      }
    })
    return removed
  } catch {
    return 0
  }
}

export function clear() {
  try {
    const dir = cacheDir()
    let removed = 0
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.json')) continue
      try {
        unlinkSync(join(dir, name))
        removed += 1
      } catch {
        // best effort
      }
    }
    return removed
  } catch {
    return 0
  }
}
