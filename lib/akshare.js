/**
 * akshare bridge (third data source).
 *
 * akshare is a Python library, so the plugin shells out to a local Python
 * interpreter and exchanges JSON on stdio. Results are cached, and failures
 * return { error } instead of throwing: the report degrades to "暂不可用"
 * rather than losing the whole run.
 */
import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import * as Archive from './archive.js'

const PY_TIMEOUT_MS = 25_000
const CACHE = new Map()
let pythonPromise = null

const SCRIPT = String.raw`
import json, math, sys
import akshare as ak

kind = sys.argv[1] if len(sys.argv) > 1 else ""

def clean(value):
    if hasattr(value, "isoformat"):
        return value.isoformat()
    if isinstance(value, float) and math.isnan(value):
        return None
    if hasattr(value, "item"):
        return value.item()
    return value

def rows(df, limit):
    out = []
    for record in df.tail(limit).to_dict(orient="records"):
        out.append({str(key): clean(value) for key, value in record.items()})
    return out

try:
    if kind == "north":
        df = ak.stock_hsgt_hist_em(symbol="北向资金")
        print(json.dumps({"rows": rows(df, 10)}, ensure_ascii=False, default=str))
    elif kind == "lhb":
        import datetime as dt
        day = dt.date.today()
        df = None
        for back in range(0, 8):
            try:
                current = day - dt.timedelta(days=back)
                frame = ak.stock_lhb_detail_em(start_date=current.strftime("%Y%m%d"), end_date=current.strftime("%Y%m%d"))
                if frame is not None and len(frame):
                    df = frame
                    break
            except Exception:
                continue
        if df is None:
            raise RuntimeError("最近 7 天没有龙虎榜数据")
        print(json.dumps({"rows": rows(df, 20)}, ensure_ascii=False, default=str))
    elif kind == "macro":
        items = []
        probes = [("CPI 月率", ak.macro_china_cpi_monthly), ("LPR", ak.macro_china_lpr), ("PMI", ak.macro_china_pmi_yearly)]
        for name, fn in probes:
            try:
                frame = fn()
                if frame is not None and len(frame):
                    items.append({"name": name, "rows": rows(frame, 2)})
            except Exception as exc:
                items.append({"name": name, "error": str(exc)[:120]})
        print(json.dumps({"items": items}, ensure_ascii=False, default=str))
    else:
        print(json.dumps({"error": "unknown kind"}, ensure_ascii=False))
except Exception as exc:
    print(json.dumps({"error": type(exc).__name__ + ": " + str(exc)[:200]}, ensure_ascii=False))
`

function candidates() {
  const list = []
  if (process.env.AKSHARE_PYTHON) list.push(process.env.AKSHARE_PYTHON)
  if (process.env.PYTHON) list.push(process.env.PYTHON)
  list.push('python3', 'python')
  const roots = [join(homedir(), '.pyenv', 'pyenv-win', 'versions'), join(homedir(), 'AppData', 'Local', 'Programs', 'Python')]
  for (const root of roots) {
    try {
      if (!existsSync(root)) continue
      for (const name of readdirSync(root)) {
        const bin = join(root, name, 'python.exe')
        if (existsSync(bin)) list.push(bin)
      }
    } catch {
      // Unreadable directory: skip it.
    }
  }
  return [...new Set(list)]
}

function probe(bin) {
  return new Promise((resolve) => {
    let out = ''
    let done = false
    const child = spawn(bin, ['-c', 'import sys, akshare; print(sys.executable)'], { stdio: ['ignore', 'pipe', 'ignore'] })
    const timer = setTimeout(() => {
      done = true
      try {
        child.kill()
      } catch {
        // ignore
      }
      resolve('')
    }, 8_000)
    child.on('error', () => {
      clearTimeout(timer)
      if (!done) resolve('')
    })
    child.stdout.on('data', (chunk) => {
      out += chunk.toString('utf8')
    })
    child.on('close', () => {
      clearTimeout(timer)
      if (!done) resolve(out.trim())
    })
  })
}

/** Find the interpreter that can `import akshare`; probed once per process. */
function resolvePython() {
  if (!pythonPromise) {
    pythonPromise = (async () => {
      for (const bin of candidates()) {
        const found = await probe(bin)
        if (found) return found
      }
      return ''
    })()
  }
  return pythonPromise
}

function runPython(kind) {
  return resolvePython().then(
    (bin) =>
      new Promise((resolve) => {
        if (!bin) {
          resolve({ error: '未找到可用的 Python（需要安装 akshare）' })
          return
        }
        let output = ''
        let error = ''
        let settled = false
        const child = spawn(bin, ['-', kind], {
          env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONWARNINGS: 'ignore' },
          stdio: ['pipe', 'pipe', 'pipe'],
        })
        const finish = (value) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          try {
            child.kill()
          } catch {
            // already gone
          }
          resolve(value)
        }
        const timer = setTimeout(() => finish({ error: `Python 超时（${PY_TIMEOUT_MS / 1000}s）` }), PY_TIMEOUT_MS)
        child.on('error', (err) => finish({ error: `无法启动 Python：${err.message}` }))
        child.stdout.on('data', (chunk) => {
          output += chunk.toString('utf8')
        })
        child.stderr.on('data', (chunk) => {
          error += chunk.toString('utf8')
        })
        child.on('close', () => {
          const text = output.trim().split('\n').filter(Boolean).pop() || ''
          if (!text) return finish({ error: (error.trim() || 'akshare 没有输出').slice(0, 200) })
          try {
            finish(JSON.parse(text))
          } catch {
            finish({ error: `akshare 输出无法解析：${text.slice(0, 120)}` })
          }
        })
        child.stdin.write(SCRIPT)
        child.stdin.end()
      }),
  )
}

async function cached(key, ttlMs, load) {
  const hit = CACHE.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return hit.value
  const stored = Archive.read(`akshare:${key}`, { maxAgeMs: 7 * 24 * 60 * 60_000 })
  if (stored && !stored.stale) {
    if (Archive.marketClosed() && stored.at >= Archive.lastSessionClose()) {
      CACHE.set(key, { at: stored.at, value: stored.value })
      return stored.value
    }
  }
  const value = await load()
  CACHE.set(key, { at: Date.now(), value })
  if (value && !value.error) Archive.write(`akshare:${key}`, value)
  return value
}

function number(value) {
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

export async function akshareNorthbound() {
  return cached('north', 30 * 60_000, async () => {
    const result = await runPython('north')
    if (result.error) return { error: result.error, rows: [], source: 'akshare' }
    const rows = (result.rows || []).map((row) => ({
      date: String(row['日期'] || '').slice(0, 10),
      net: number(row['当日成交净买额'] ?? row['当日资金流入']),
      buy: number(row['买入成交额']),
      sell: number(row['卖出成交额']),
      total: number(row['历史累计净买额']),
      leader: String(row['领涨股'] || ''),
    }))
    return { rows: rows.filter((row) => row.date), source: 'akshare' }
  })
}

export async function akshareDragonTiger() {
  return cached('lhb', 10 * 60_000, async () => {
    const result = await runPython('lhb')
    if (result.error) return { error: result.error, rows: [], source: 'akshare' }
    const rows = (result.rows || []).map((row) => ({
      code: String(row['代码'] || ''),
      name: String(row['名称'] || ''),
      close: number(row['收盘价']),
      changePct: number(row['涨跌幅']),
      net: number(row['龙虎榜净买额']),
      buy: number(row['龙虎榜买入额']),
      sell: number(row['龙虎榜卖出额']),
      turnover: number(row['龙虎榜成交额']),
      reason: String(row['上榜原因'] || '').slice(0, 60),
      date: String(row['上榜日'] || '').slice(0, 10),
    }))
    return { rows: rows.filter((row) => row.code), source: 'akshare' }
  })
}

export async function akshareMacro() {
  return cached('macro', 60 * 60_000, async () => {
    const result = await runPython('macro')
    if (result.error) return { error: result.error, items: [], source: 'akshare' }
    const items = (result.items || []).map((item) => {
      const row = (item.rows || [])[0] || {}
      const date = String(row['日期'] || row['TRADE_DATE'] || row['date'] || row['月份'] || '').slice(0, 10)
      let value = ''
      if (row['LPR1Y'] !== undefined) {
        value = `1Y ${row['LPR1Y']}% / 5Y ${row['LPR5Y']}%`
      } else if (row['今值'] !== undefined) {
        const predicted = row['预测值'] === undefined || row['预测值'] === null ? '' : `，预测 ${row['预测值']}`
        const previous = row['前值'] === undefined || row['前值'] === null ? '' : `，前值 ${row['前值']}`
        value = `${row['今值']}${predicted}${previous}`
      } else {
        value = Object.entries(row)
          .filter(([key]) => key !== '日期' && key !== 'date' && key !== 'TRADE_DATE')
          .slice(0, 3)
          .map(([key, raw]) => `${key} ${raw}`)
          .join(' / ')
      }
      return { name: item.name, date, value: value.slice(0, 70), error: item.error || '' }
    })
    return { items, source: 'akshare' }
  })
}

export function resetAkshareCache() {
  CACHE.clear()
}
