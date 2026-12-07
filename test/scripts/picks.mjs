/**
 * Offline harness for lib/screen.js + lib/picks.js: fake sources, no network.
 */
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs/promises'
import { runScreen } from '../../lib/screen.js'
import { createPickStore, computeScorecard } from '../../lib/picks.js'
import { normalizeSelection, presetById } from '../../lib/presets.js'

const ok = (label, condition, extra = '') => {
  console.log(`${condition ? 'PASS' : 'FAIL'} ${label}${extra ? ` — ${extra}` : ''}`)
  if (!condition) process.exitCode = 1
}

let seq = 0
function row(over = {}) {
  seq += 1
  const base = {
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
    industry: seq % 2 ? '电子' : '机械',
    up: 30,
    down: 12,
    market: 'main',
  }
  return { ...base, ...over }
}

const universeRows = [
  row(), row({ changePct: 5.5 }), row({ changePct: 6.9, turnoverRate: 9 }),
  row({ changePct: 1.2 }), // fails change floor
  row({ changePct: 9.8 }), // fails ceiling
  row({ turnoverRate: 1.1 }), // fails turnover floor
  row({ volumeRatio: 1.0 }), // fails volRatio floor
  row({ amount: 4e7 }), // fails amount
  row({ marketCap: 6e8 }), // fails cap floor
  row({ name: 'ST样例' }), // ST gate
]

const fakeSources = {
  async rank({ fs, size = 100 }) {
    const rows = fs === 'm:90+t:3'
      ? [
          { code: 'BK0447', name: '半导体', changePct: 5.2, up: 48, down: 6 },
          { code: 'BK0475', name: '算力', changePct: 4.1, up: 30, down: 9 },
          { code: 'BK0910', name: '银行', changePct: 0.3, up: 12, down: 20 },
        ]
      : universeRows
    return { total: rows.length, rows: rows.slice(0, size) }
  },
  async boards(stock) {
    return {
      boards: [
        { code: 'BK0447', name: '半导体', changePct: 5.2, up: 48, down: 6, kind: 'industry' },
        { code: 'BK0447', name: '半导体', changePct: 5.2, up: 48, down: 6, kind: 'concept' },
        { code: 'BK0475', name: '算力', changePct: 4.1, up: 30, down: 9, kind: 'concept' },
      ],
      source: 'fake',
    }
  },
  async klineSecid(secid, limit) {
    const bars = Array.from({ length: Math.max(21, Math.min(limit, 40)) }, (_, index) => ({ close: 18 + index * 0.2 }))
    return { bars, source: 'fake' }
  },
}

const markets = [{ id: 'main', fs: 'm:0+t:6', limitPct: 10, name: '主板' }]
const presets = normalizeSelection({ presetIds: ['breakout'], markets: ['main'], limit: 3 }).presets

const result = await runScreen({
  sources: fakeSources,
  market: { label: 'A 股', regime: 'weak', score: -45 },
  presets,
  markets: [{ id: 'main', fs: 'm:0+t:6', limitPct: 10, name: '主板' }],
  limit: 3,
  options: { excludeBearish: true, conceptOnly: false },
  llm: null,
})

ok('runScreen ok', result.ok === true, result.error || '')
ok('universe size', result.poolSize === universeRows.length, `pool=${result.poolSize}`)
ok('members capped by limit', (result.members || []).length <= 3, `n=${(result.members || []).length}`)
ok('members ranked 1..n', (result.members || []).every((m, i) => m.rank === i + 1))
ok('members carry entry price', (result.members || []).every((m) => Number.isFinite(m.entryPrice)))
ok('review skipped without llm', result.review.status === 'skipped', result.review.reason)
ok('funnel reported', Array.isArray(result.funnel) && result.funnel.length > 0, JSON.stringify(result.funnel))
ok('funnel counted rejections', (result.funnel || []).reduce((sum, item) => sum + item.count, 0) === 6, JSON.stringify(result.funnel))
ok('candidates below pool size', result.candidateCount > 0 && result.candidateCount < result.poolSize, `${result.candidateCount}/${result.poolSize}`)
ok('hot concepts loaded', (result.hotConcepts || []).length > 0, `${(result.hotConcepts || []).length}`)
ok('bearish filter applied', (result.members || []).every((m) => m.metrics.mainPct > 0 && m.metrics.chg60 > 0))

/* ---- scoring determinism ------------------------------------------- */
const again = await runScreen({
  sources: fakeSources,
  market: { label: 'A 股', regime: 'weak', score: -45 },
  presets,
  markets: [{ id: 'main', fs: 'm:0+t:6', limitPct: 10, name: '主板' }],
  limit: 3,
  options: { excludeBearish: true, conceptOnly: false },
  llm: null,
})
ok('deterministic ranking', JSON.stringify(result.members.map((m) => m.code)) === JSON.stringify(again.members.map((m) => m.code)))

/* ---- scorecard ----------------------------------------------------- */
const batch = {
  id: 'pk-20261201-151000',
  at: Date.now(),
  tradeDate: '2026-12-01',
  status: 'tracking',
  evalWindow: 5,
  bench: { csi500: { name: '中证500', at: 7000 }, cni2000: { name: '国证2000', at: 9000 } },
  members: [
    { code: 'A', presetId: 'breakout', presetName: '强势突破', entryPrice: 10 },
    { code: 'B', presetId: 'breakout', presetName: '强势突破', entryPrice: 20 },
  ],
  daily: [
    { d: '2026-12-01', nav: 0, c500: 7000, c2000: 9000, closes: { A: 10, B: 20 } },
    { d: '2026-12-02', nav: 1.2, c500: 7010, c2000: 9010, closes: { A: 10.3, B: 20.1 } },
    { d: '2026-12-03', nav: 2.6, c500: 7020, c2000: 9020, closes: { A: 10.5, B: 20.3 } },
    { d: '2026-12-04', nav: 3.1, c500: 7030, c2000: 9030, closes: { A: 10.6, B: 20.4 } },
    { d: '2026-12-05', nav: 4.4, c500: 7040, c2000: 9040, closes: { A: 10.8, B: 20.6 } },
    { d: '2026-12-08', nav: 6.2, c500: 7050, c2000: 9050, closes: { A: 11.0, B: 21.0 } },
  ],
}
const card = computeScorecard(batch)
ok('card days', card.days === 5, String(card.days))
ok('card window return', Math.abs(card.windows[5].avgReturn - 7.5) < 0.3, String(card.windows[5].avgReturn))
ok('card net deducts cost', Math.abs(card.windows[5].net - (card.windows[5].avgReturn - 0.2)) < 0.01)
ok('card hitRate numeric', Number.isFinite(card.windows[5].hitRate))
ok('card score in range', card.score >= 0 && card.score <= 100, String(card.score))
ok('card byPreset', card.byPreset.breakout.members === 2)

/* ---- store round trip ---------------------------------------------- */
const dir = path.join(os.tmpdir(), `pick-test-${Date.now()}`)
const store = createPickStore({ dir })
const saved = await store.saveBatch({ ...batch, scorecard: card, scorecardAt: Date.now() })
ok('store save returns summary', saved.id === batch.id && saved.memberCount === 2)
const listed = await store.listBatches({ status: 'all' })
ok('store list', listed.length === 1 && listed[0].id === batch.id)
const latest = await store.latest()
ok('store latest', latest && latest.id === batch.id)
const tracked = await store.track({
  fetchBars: async () =>
    Array.from({ length: 6 }, (_, index) => ({ date: `2026-12-0${4 + index}`, close: 11 + index * 0.1 })),
  today: '2026-12-09',
})
ok('store track advanced', tracked.tracked >= 1, JSON.stringify(tracked).slice(0, 120))
const afterTrack = await store.readBatch(batch.id)
ok('track appended a point', (afterTrack.daily || []).length === 7, `n=${(afterTrack.daily || []).length}`)
ok('track kept one point per day', new Set((afterTrack.daily || []).map((point) => point.d)).size === (afterTrack.daily || []).length)
ok('track refreshed scorecard', Number.isFinite(afterTrack.scorecard?.days) && afterTrack.scorecard.days === 6, String(afterTrack.scorecard?.days))
const perf = await store.perf()
ok('perf groups by preset', perf.presets.length === 1 && perf.presets[0].presetId === 'breakout', JSON.stringify(perf.presets[0]))
const removed = await store.deleteBatch(batch.id)
ok('delete soft', removed.ok === true && (await store.listBatches({ status: 'all' })).length === 0)
ok('deleted batch still readable', Boolean(await store.readBatch(batch.id)))

await fs.rm(dir, { recursive: true, force: true })
console.log(process.exitCode ? 'FAILURES' : 'ALL PASS')
