import { readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const { createPickStore, batchId, computeScorecard, missingDaysOf, completedTradingDate } = await import(
  'file:///E:/harnessWorkSpace/default/stock-watch/lib/picks.js'
)

console.log('completedTradingDate(now):', completedTradingDate(new Date()))
console.log('completedTradingDate(2026-12-02T10:00):', completedTradingDate(new Date('2026-12-02T10:00:00')))
console.log('completedTradingDate(2026-12-02T16:00):', completedTradingDate(new Date('2026-12-02T16:00:00')))
console.log('completedTradingDate(2026-12-05T16:00 sat):', completedTradingDate(new Date('2026-12-05T16:00:00')))

const dir = path.join(os.tmpdir(), `pick-gap-${Date.now()}`)
const pickStore = createPickStore({ dir })

const batch = {
  id: batchId(new Date('2026-11-25T15:10:00')),
  at: '2026-11-25T15:10:00',
  tradeDate: '2026-11-25',
  status: 'tracking',
  trigger: 'manual',
  presetIds: ['breakout'],
  presetNames: ['强势突破'],
  markets: ['main'],
  limit: 1,
  options: {},
  paramsHash: 'x',
  market: { score: -10, regime: 'weak' },
  bench: {},
  members: [{ code: '600000', name: '浦发银行', secid: '1.600000', presetId: 'breakout', score: 70, entryPrice: 10, entryChangePct: 3 }],
  daily: [{ d: '2026-11-25', nav: null, c500: 6400, c2000: 8100, closes: { '600000': 10 }, stale: 0 }],
  poolSize: 10,
  funnel: [],
  warnings: [],
}
batch.scorecard = computeScorecard(batch)
await pickStore.saveBatch(batch)

console.log('missingDaysOf (now):', missingDaysOf(batch, new Date('2026-11-27T16:00:00')))
console.log('missingDaysOf (before close):', missingDaysOf(batch, new Date('2026-11-27T10:00:00')))

const listBefore = await pickStore.listBatches({ status: 'all' })
console.log('summary before:', JSON.stringify(listBefore[0]).slice(0, 260))

const bars = (secid) =>
  secid.startsWith('1.0009') || secid.startsWith('0.3993')
    ? [
        { date: '2026-11-25', close: 6400 },
        { date: '2026-11-26', close: 6450 },
        { date: '2026-11-27', close: 6380 },
      ]
    : [
        { date: '2026-11-25', close: 10 },
        { date: '2026-11-26', close: 10.3 },
        { date: '2026-11-27', close: 10.2 },
      ]

const filled = await pickStore.track({ fetchBars: async (secid) => bars(secid), today: '2026-11-27' })
console.log('backfill:', JSON.stringify(filled))
const after = await pickStore.readBatch(batch.id)
console.log('points:', after.daily.map((p) => `${p.d}:${p.nav}`).join(' '))
console.log('days:', after.scorecard.days, 'missing now:', missingDaysOf(after, new Date('2026-11-27T16:00:00')))

const again = await pickStore.track({ fetchBars: async (secid) => bars(secid), today: '2026-11-27' })
console.log('idempotent:', JSON.stringify(again))
