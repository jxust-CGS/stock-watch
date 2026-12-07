import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPickStore } from '../../lib/picks.js'

const dir = mkdtempSync(join(tmpdir(), 'picks-'))
const store = createPickStore({ dir })

const batch = {
  id: 'pk-x',
  at: Date.now(),
  tradeDate: '2026-12-01',
  status: 'tracking',
  evalWindow: 5,
  presetIds: ['breakout'],
  presetNames: ['强势突破'],
  bench: { csi500: { at: 7000 }, cni2000: { at: 8000 } },
  members: [{ code: '600000', presetId: 'breakout', presetName: '强势突破', entryPrice: 10 }],
  daily: [
    { d: '2026-12-01', nav: 0, c500: 7000, c2000: 8000, closes: { '600000': 10 } },
    { d: '2026-12-02', nav: 3, c500: 7014, c2000: 8008, closes: { '600000': 10.3 } },
    { d: '2026-12-03', nav: 5, c500: 7021, c2000: 8016, closes: { '600000': 10.5 } },
  ],
}
batch.scorecard = store.computeScorecard(batch)
const summary = store.summaryOf(batch)

const currentExcess = batch.scorecard.current.excess
const windowExcess = batch.scorecard.windows[5]?.excess ?? null

console.log('current.excess', currentExcess, '| windows[5].excess', windowExcess)
console.log('summary.excess', summary.excess, '| summary.windowExcess', summary.windowExcess, '| days', summary.days)
const ok =
  summary.excess === currentExcess &&
  summary.windowExcess === windowExcess &&
  summary.hitRate === batch.scorecard.current.hitRate
console.log(ok ? 'PASS summary uses current window' : 'FAIL')
process.exit(ok ? 0 : 1)
