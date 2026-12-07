import { createAnomalyMonitor } from '../../lib/anomaly.js'

const code = '002425'
let pct = 10.1
const state = {
  stocks: [{ code, name: '凯撒文化', secid: '0.002425', kind: 'astock', market: 0 }],
  snapshots: { [code]: { trend: { volRatio: 3.5, high20: 5, low20: 1 } } },
  settings: {
    anomaly: { enabled: true, intervalSec: 60, jumpPct: 1.5, volumeRatio: 3, cooldownMin: 30, push: false, includeMarket: false },
    push: { enabled: false },
  },
  anomalyCooldowns: {},
  anomalyMemory: { day: '', keys: {} },
  alerts: [],
}
const pushed = []
const monitor = createAnomalyMonitor({
  getState: () => state,
  persist: () => {},
  deliver: async (message) => pushed.push(message),
  sources: {
    quotes: async () => ({ quotes: new Map([[code, { price: 10.1, changePct: pct, name: '凯撒文化', kind: 'astock' }]]) }),
  },
})

const rules = (alerts) => alerts.map((alert) => alert.rule)
const results = []

// Nine checks at the limit, each after the cooldown would have expired.
for (let i = 0; i < 9; i += 1) {
  state.anomalyCooldowns = {}
  results.push(rules((await monitor.check({ manual: true })).alerts))
}

// Open the limit, then seal it again.
pct = 8.5
state.anomalyCooldowns = {}
const open = rules((await monitor.check({ manual: true })).alerts)

pct = 10.1
state.anomalyCooldowns = {}
const reseal = await monitor.check({ manual: true })
const resealRules = rules(reseal.alerts)

const count = (list, rule) => list.filter((name) => name === rule).length

// A fresh monitor (plugin reload) must not repeat today's alert for the sealed limit.
state.anomalyMemory = { day: '', keys: {} }
state.anomalyCooldowns = {}
const reloaded = createAnomalyMonitor({
  getState: () => state,
  persist: () => {},
  deliver: async (message) => pushed.push(message),
  sources: {
    quotes: async () => ({ quotes: new Map([[code, { price: 10.1, changePct: pct, name: '凯撒文化', kind: 'astock' }]]) }),
  },
})
const afterReload = await reloaded.check({ manual: true })

const flat = results.flat()
const first = results[0]

const checks = [
  ['first check has limitUp', first.includes('limitUp')],
  ['first check has volume', first.includes('volume')],
  ['first check has high', first.includes('high')],
  ['nine checks raise limitUp exactly once', count(flat, 'limitUp') === 1],
  ['nine checks raise volume exactly once', count(flat, 'volume') === 1],
  ['nine checks raise high exactly once', count(flat, 'high') === 1],
  ['later checks are quiet', results.slice(1).every((list) => list.length === 0)],
  ['opening the limit raises limitOpen', open.includes('limitOpen') && !open.includes('limitUp')],
  ['resealing raises limitUp again', resealRules.includes('limitUp')],
  ['reseal is marked', reseal.alerts.find((alert) => alert.rule === 'limitUp')?.detail.includes('回封') === true],
  ['daily memory kept', state.anomalyMemory.keys[`${code}:volume`] === true],
  ['reload does not re-alert the sealed limit', !rules(afterReload.alerts).includes('limitUp')],
  ['push suppressed', pushed.length === 0],
]

let failed = 0
for (const [label, ok] of checks) {
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
}
console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)
