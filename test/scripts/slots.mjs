import os from 'node:os'
import path from 'node:path'
process.env.DSH_HOME = path.join(os.tmpdir(), `dsh-test-home-${process.pid}`)

const { createIntradayType } = await import('../../lib/intraday.js')

const RealDate = Date
function at(iso) {
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(iso)
      else super(...args)
    }
    static now() {
      return new RealDate(iso).getTime()
    }
  }
}

const state = {
  stocks: [
    { code: '600519', name: '贵州茅台', secid: '1.600519', kind: 'astock' },
    { code: '09988', name: '阿里巴巴-W', secid: '116.09988', kind: 'hk' },
  ],
  snapshots: {
    '600519': { name: '贵州茅台', quote: { price: 1410.27, changePct: 0.57 }, advice: { action: 'hold', summary: '均线多头排列。' } },
    '09988': { name: '阿里巴巴-W', quote: { price: 93.8, changePct: -6.61 }, advice: { action: 'trim', summary: '跌破 20 日线。' } },
  },
  market: { regime: 'up', score: 22 },
  taskMemory: {},
}
let pctA = 0.57
let pctB = -6.61
const sources = {
  quotes: async (list) => ({
    quotes: new Map(
      list.map((stock) => [stock.code, { code: stock.code, name: stock.name, price: stock.code === '600519' ? 1410.27 : 93.8, changePct: stock.code === '600519' ? pctA : pctB }]),
    ),
    missing: [],
    errors: [],
  }),
  indices: async () => new Map([['1.000001', { name: '上证指数', price: 3120.5, changePct: 0.42 }]]),
  breadth: async () => ({ up: 2600, down: 2200, flat: 200, total: 5000 }),
}
const type = createIntradayType({ getState: () => state, persist: () => {}, sources, scanAll: async () => ({ ok: true }) })
const task = { id: 't', name: '盯盘助手', params: { times: '09:40,10:30,13:10,14:30,15:40', jumpPct: 1.5, indexPct: 1, scanOnKey: false }, outputs: ['panel'] }

at('2026-11-13T10:30:00+08:00')
const key = await type.run(task, {})
console.log('key:', key.quiet, '|', key.title, '|', key.trigger)

at('2026-11-13T10:40:00+08:00')
pctA = 2.2
const jump = await type.run(task, {})
console.log('jump:', jump.quiet, '|', jump.title, '|', jump.trigger)
console.log('triggers:', jump.sections.find((s) => s.heading === '触发')?.lines)

at('2026-11-13T10:50:00+08:00')
const flat = await type.run(task, {})
console.log('flat:', flat.quiet, '|', flat.output.slice(0, 60))

at('2026-11-13T15:05:00+08:00')
const afterA = await type.run(task, {})
console.log('afterA:', afterA.quiet, '|', afterA.summary, '|', afterA.output.slice(0, 60))

globalThis.Date = RealDate
