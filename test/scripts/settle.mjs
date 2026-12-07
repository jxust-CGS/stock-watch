import os from 'node:os'
import path from 'node:path'
const { createPickStore, batchId, computeScorecard, missingDaysOf } = await import('file:///E:/harnessWorkSpace/default/stock-watch/lib/picks.js')

/* --- same-day settlement of an intraday batch ------------------------- */
const dir2 = path.join(os.tmpdir(), `pick-settle-${Date.now()}`)
const store2 = createPickStore({ dir: dir2 })
const intraday = {
  id: batchId(new Date('2026-12-02T10:38:00')),
  at: '2026-12-02T10:38:00',
  tradeDate: '2026-12-02',
  status: 'tracking',
  trigger: 'manual',
  presetIds: ['breakout'],
  presetNames: ['强势突破'],
  markets: ['main'],
  limit: 1,
  options: {},
  paramsHash: 'x',
  market: { score: 10, regime: 'up' },
  bench: {},
  members: [{ code: '600000', name: '浦发银行', secid: '1.600000', presetId: 'breakout', score: 70, entryPrice: 10, entryChangePct: 1.2 }],
  daily: [{ d: '2026-12-02', nav: 0, c500: 6400, c2000: 8100, closes: { '600000': 10 }, stale: 0, settled: false }],
  poolSize: 10,
  funnel: [],
  warnings: [],
}
intraday.scorecard = computeScorecard(intraday)
await store2.saveBatch(intraday)
console.log('intraday missing (after close):', missingDaysOf(intraday, new Date('2026-12-02T16:00:00')))
console.log('intraday missing (before close):', missingDaysOf(intraday, new Date('2026-12-02T10:00:00')))
const settled = await store2.track({
  fetchBars: async (secid) =>
    secid.startsWith('1.0009') || secid.startsWith('0.3993')
      ? [{ date: '2026-12-02', close: 6450 }]
      : [{ date: '2026-12-02', close: 10.5 }],
  today: '2026-12-02',
})
console.log('settle run:', JSON.stringify(settled))
const settledBatch = await store2.readBatch(intraday.id)
console.log('daily0:', JSON.stringify(settledBatch.daily[0]))
console.log('missing after settle:', missingDaysOf(settledBatch, new Date('2026-12-02T16:00:00')))
const beforeClose = await store2.track({
  fetchBars: async () => [{ date: '2026-12-02', close: 10.5 }],
  today: '2026-12-02',
  closed: false,
})
console.log('repeat after settle:', JSON.stringify(beforeClose))

