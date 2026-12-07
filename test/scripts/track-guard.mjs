import { readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const store = await import('file:///E:/harnessWorkSpace/default/stock-watch/lib/picks.js')

const { createPickStore, batchId, computeScorecard, TRACK_DAYS } = store
const dir = path.join(os.tmpdir(), `pick-no-new-bar-${Date.now()}`)
const pickStore = createPickStore({ dir })
console.log('temp store', dir)

const batch = {
  id: batchId(new Date('2026-12-01T15:10:00')),
  at: '2026-12-01T15:10:00',
  tradeDate: '2026-12-01',
  status: 'tracking',
  trigger: 'manual',
  presetIds: ['breakout'],
  presetNames: ['强势突破'],
  markets: ['main'],
  limit: 1,
  options: {},
  paramsHash: 'x',
  market: { score: -10, regime: 'weak' },
  bench: { csi500: { name: '中证500', secid: '1.000905', at: 6400 }, cni2000: { name: '国证2000', secid: '0.399303', at: 8100 } },
  members: [{ code: '600000', name: '浦发银行', secid: '1.600000', presetId: 'breakout', score: 70, entryPrice: 10, entryChangePct: 3 }],
  daily: [{ d: '2026-12-01', nav: null, c500: 6400, c2000: 8100, closes: { '600000': 10 }, stale: 0 }],
  poolSize: 10,
  funnel: [],
  warnings: [],
}
batch.scorecard = computeScorecard(batch)
await pickStore.saveBatch(batch)

const staleBars = async () => [
  { date: '2026-11-28', close: 10.2 },
  { date: '2026-12-01', close: 10.3 },
]

const first = await pickStore.track({ fetchBars: staleBars, today: '2026-12-05' })
console.log('stale day  ->', JSON.stringify(first))

const freshBars = async (secid) =>
  secid === '1.000905' || secid === '0.399303'
    ? [{ date: '2026-12-02', close: 6420 }]
    : [{ date: '2026-12-01', close: 10.3 }, { date: '2026-12-02', close: 10.6 }]

const second = await pickStore.track({ fetchBars: freshBars, today: '2026-12-02' })
console.log('fresh day  ->', JSON.stringify(second))

const again = await pickStore.track({ fetchBars: freshBars, today: '2026-12-02' })
console.log('same day   ->', JSON.stringify(again))

const byId = await pickStore.track({ fetchBars: freshBars, today: '2026-12-03', ids: [batch.id] })
console.log('by id      ->', JSON.stringify(byId))

const closed = await pickStore.readBatch(batch.id)
console.log('points', closed.daily.length, 'days', closed.scorecard.days, 'nav', JSON.stringify(closed.daily.map((p) => p.nav)))
