/**
 * Offline check for the preview flow: candidates must carry BOTH rule reasons
 * and an LLM pitch, and members keep the pitch for the batch record.
 */
import { runScreen } from '../../lib/screen.js'
import { normalizeSelection } from '../../lib/presets.js'

const ok = (label, condition, extra = '') => {
  console.log(`${condition ? 'PASS' : 'FAIL'} ${label}${extra ? ` — ${extra}` : ''}`)
  if (!condition) process.exitCode = 1
}

let seq = 0
function row(over = {}) {
  seq += 1
  return {
    code: String(600000 + seq),
    secid: `1.${600000 + seq}`,
    name: `样例${seq}`,
    price: 20 + seq,
    changePct: 3.2,
    amount: 5e8,
    volume: 1.2e6,
    turnoverRate: 6.5,
    volumeRatio: 2.1,
    marketCap: 8e9,
    floatCap: 6e9,
    pe: 24,
    pb: 2.1,
    chg60: 14,
    chgYtd: 9,
    mainPct: 7.5,
    net3: 4e7,
    industry: '电子',
    up: 30,
    down: 12,
    market: 'main',
    ...over,
  }
}

const universeRows = [row(), row(), row(), row(), row()]

const fakeSources = {
  async rank({ fs, size = 100 }) {
    const rows =
      fs === 'm:90+t:3'
        ? [{ code: 'BK0447', name: '半导体', changePct: 5.2, up: 48, down: 6 }]
        : universeRows
    return { total: rows.length, rows: rows.slice(0, size) }
  },
  async boards() {
    return {
      boards: [{ code: 'BK0447', name: '半导体', changePct: 5.2, up: 48, down: 6, kind: 'concept' }],
      source: 'fake',
    }
  },
  async klineSecid(secid, limit) {
    const bars = Array.from({ length: Math.max(21, Math.min(limit, 40)) }, (_, index) => ({ close: 18 + index * 0.2 }))
    return { bars, source: 'fake' }
  },
  async news(keyword) {
    return {
      news: {
        items: [{ title: `${keyword}获大额订单`, sentiment: 'pos', date: '2026-12-02' }],
        label: 'pos',
        score: 2,
      },
      source: 'fake',
    }
  },
}

const llm = {
  defaultSelection: () => ({ provider: 'fake', model: 'fake-1' }),
  async complete() {
    return JSON.stringify({
      keep: [
        {
          code: '600001',
          reason: '放量突破平台',
          pitch: '量比 2.1、主力净占比 7.5%，属于资金推动型突破，可跟一段。',
        },
        {
          code: '600002',
          reason: '概念热度靠前',
          pitch: '所属半导体概念今日涨幅 5.2%，换手 6.5% 说明分歧充分。',
        },
      ],
      drop: [{ code: '600003', reason: '涨幅偏高，追高风险大' }],
      notes: '整体偏强',
    })
  },
}

const selection = normalizeSelection({ presetIds: ['breakout'], markets: ['main'], limit: 2 })

const result = await runScreen({
  sources: fakeSources,
  market: { label: 'A 股', regime: 'neutral', score: 5 },
  presets: selection.presets,
  markets: selection.markets,
  limit: 2,
  options: {},
  llm,
})

ok('screen ok', result.ok === true, result.error || '')
ok('candidates exposed', Array.isArray(result.candidates) && result.candidates.length > 0, `n=${(result.candidates || []).length}`)

const first = (result.candidates || []).find((item) => item.code === '600001') || {}
ok('kept candidate flagged', first.keep === true)
ok('rule reasons present', Array.isArray(first.reasons) && first.reasons.length > 0, JSON.stringify(first.reasons))
ok('rule reasons are factual', (first.reasons || []).some((line) => line.includes('量比') || line.includes('主力')), JSON.stringify(first.reasons))
ok('pitch present', typeof first.pitch === 'string' && first.pitch.length > 10, first.pitch)
ok('pitch cites data', /量比|主力|换手|概念/.test(first.pitch || ''), first.pitch)
ok('news attached', Array.isArray(first.news) && first.news.length > 0, JSON.stringify(first.news))

const dropped = (result.candidates || []).find((item) => item.code === '600003') || {}
ok('dropped candidate flagged', dropped.keep === false)
ok('drop reason present', typeof dropped.dropReason === 'string' && dropped.dropReason.length > 0, dropped.dropReason)
ok('dropped candidate not in members', !(result.members || []).some((member) => member.code === '600003'))

ok('members keep pitch', (result.members || []).every((member) => typeof member.pitch === 'string'), JSON.stringify((result.members || []).map((member) => member.pitch)))
ok('members capped', (result.members || []).length === 2, `n=${(result.members || []).length}`)

// Degraded model (empty keep) must still leave a sensible default selection.
const weakLlm = {
  defaultSelection: () => ({ provider: 'fake', model: 'fake-1' }),
  async complete() {
    return JSON.stringify({ keep: [], drop: [], notes: '' })
  },
}
const degraded = await runScreen({
  sources: fakeSources,
  market: { label: 'A 股', regime: 'neutral', score: 5 },
  presets: selection.presets,
  markets: selection.markets,
  limit: 2,
  options: {},
  llm: weakLlm,
})
ok('degraded review reported', degraded.review.status === 'degraded', degraded.review.reason)
ok(
  'degraded defaults pick top-N',
  (degraded.candidates || []).filter((item) => item.keep).length === 2,
  JSON.stringify((degraded.candidates || []).map((item) => `${item.code}:${item.keep}`)),
)

// Suffixed codes from the model must still match rows.
const suffixLlm = {
  defaultSelection: () => ({ provider: 'fake', model: 'fake-1' }),
  async complete() {
    return JSON.stringify({
      keep: [
        { code: '600001.SH', reason: 'a', pitch: '量比 2.1 与主力 7.5% 共振，短线可跟。' },
        { code: 600002, reason: 'b', pitch: '概念涨幅 5.2%，换手 6.5% 分歧充分。' },
      ],
      drop: [{ code: 'SH600003', reason: '追高' }],
      notes: 'ok',
    })
  },
}
const suffixed = await runScreen({
  sources: fakeSources,
  market: { label: 'A 股', regime: 'neutral', score: 5 },
  presets: selection.presets,
  markets: selection.markets,
  limit: 2,
  options: {},
  llm: suffixLlm,
})
ok('suffixed codes matched', suffixed.review.status === 'ok', suffixed.review.reason)
ok(
  'suffixed keep has pitch',
  (suffixed.candidates || []).filter((item) => item.keep).every((item) => item.pitch.length > 0),
)

