import { buildUniverse, applyGates } from '../../lib/screen.js'
import { PRESETS, MARKETS } from '../../lib/presets.js'

const main = MARKETS.find((item) => item.id === 'main')

function row(code, extra) {
  return { code, secid: '1.' + code, name: 'X', price: 10, changePct: 3, turnoverRate: 6, volumeRatio: 2, mainPct: 5, net3: 1e7, chg60: 12, floatCap: 5e9, amount: 3e8, volume: 1e6, pe: 20, pb: 2, industry: 'x', preClose: 9.7, ...extra }
}

// 1) 盘前：全部 amount=0、price=0，且混入北交所代码
const calls = []
const preOpen = {
  async rank({ fid, page }) {
    calls.push({ fid, page })
    if (fid === 'f6') {
      return { rows: [row('920000', { price: 0, amount: 0 }), row('920001', { price: 0, amount: 0 })], total: 2, source: 'eastmoney' }
    }
    return { rows: page === 1 ? [row('600000', { price: 0, amount: 0, preClose: 9.7 }), row('920002', { price: 0, amount: 0 })] : [], total: 2, source: 'eastmoney' }
  },
}
try {
  const uni = await buildUniverse({ sources: preOpen, markets: [main] })
  console.log('UNEXPECTED ok', uni.rows.length)
} catch (error) {
  console.log('pre-open error:', error.message)
}
console.log('calls:', JSON.stringify(calls))

// 2) 正常时段：f6 排序，含 100 只成交额足额股票 + 一只北交所
const normal = {
  async rank({ fid, page }) {
    if (page > 1) return { rows: [], total: 101 }
    const rows = []
    for (let i = 0; i < 100; i += 1) rows.push(row('60' + String(1000 + i).padStart(4, '0')))
    rows.push(row('920003', { amount: 9e9 }))
    return { rows, total: rows.length, source: 'eastmoney' }
  },
}
const uni2 = await buildUniverse({ sources: normal, markets: [main] })
console.log('normal pool', uni2.rows.length, 'has 920003', uni2.rows.some((r) => r.code === '920003'))
const gates = applyGates(uni2.rows, PRESETS)
console.log('survivors', gates.survivors.length, 'counts', JSON.stringify(gates.counts))
