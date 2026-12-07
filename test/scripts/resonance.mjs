import { runScreen } from '../../lib/screen.js'
import { presetById } from '../../lib/presets.js'

let passed = 0
let failed = 0
function ok(name, cond, extra) {
  if (cond) {
    passed += 1
    console.log(`  PASS ${name}`)
  } else {
    failed += 1
    console.log(`  FAIL ${name}`, extra === undefined ? '' : extra)
  }
}

const HOT = 'BK101' // 当日最强板块
const HOT2 = 'BK102' // 次强板块（热度同样过线）
const COLD = 'BK110'

const BOARDS = Array.from({ length: 12 }, (_, index) => ({
  code: `BK${101 + index}`,
  name: `概念${index + 1}`,
  changePct: 10 - index,
  up: 45,
  down: 5,
}))

function row(over = {}) {
  return {
    code: '600001',
    name: '样例股',
    price: 12.3,
    preClose: 12.0,
    changePct: 3.2,
    volume: 1.2e7,
    amount: 5.2e8,
    turnoverRate: 5.0,
    volumeRatio: 1.8,
    marketCap: 2e10,
    floatCap: 1.2e10,
    pe: 22,
    pb: 2.1,
    chg60: 12,
    mainPct: 4,
    net3: 1e7,
    high: 12.6,
    low: 12.1,
    industry: '样例行业',
    ...over,
  }
}

const targets = [
  row({ code: '603001', secid: '1.603001', name: '双热门', amount: 9e8 }),
  row({ code: '603002', secid: '1.603002', name: '单热门', amount: 8.8e8 }),
  row({ code: '603003', secid: '1.603003', name: '冷门概念', amount: 8.6e8 }),
  row({ code: '603004', secid: '1.603004', name: '概念缺失', amount: 8.4e8 }),
]
const filler = Array.from({ length: 300 }, (_, index) =>
  row({ code: String(600100 + index), name: `市场${index}`, changePct: -4, amount: 3e8 - index * 1e6 }),
)

const conceptsByCode = {
  '603001': [HOT, HOT2],
  '603002': [HOT],
  '603003': [COLD],
}

const sources = {
  async rank({ fs = '' } = {}) {
    if (fs === 'm:90+t:3') return { rows: BOARDS, total: BOARDS.length }
    if (fs.startsWith('b:')) return { rows: [], total: 0 }
    return { rows: [...targets, ...filler], total: targets.length + filler.length }
  },
  async marketBoards() {
    return { boards: BOARDS }
  },
  async boards({ secid }) {
    const code = String(secid || '').split('.')[1] || ''
    if (code === '603004') throw new Error('upstream timeout')
    const list = conceptsByCode[code] || []
    return {
      boards: list.map((boardCode) => {
        const board = BOARDS.find((item) => item.code === boardCode)
        return { code: board.code, name: board.name, changePct: board.changePct, kind: 'concept' }
      }),
    }
  },
  async klineSecid() {
    const bars = Array.from({ length: 40 }, (_, index) => ({ date: `2026-11-${String((index % 28) + 1).padStart(2, '0')}`, close: 10 + index * 0.1 }))
    return { bars }
  },
  async news() {
    return { items: [] }
  },
}

const preset = presetById('resonance')
ok('resonance preset exists', Boolean(preset), preset)
ok('resonanceMin default is 2', preset.filter.resonanceMin === 2, preset.filter.resonanceMin)

const result = await runScreen({
  sources,
  market: { score: 0, regime: 'neutral' },
  presets: [preset],
  markets: [{ id: 'main', label: 'A 股主板', short: '主板', fs: 'm:0+t:6', limitPct: 10 }],
  limit: 5,
  options: { withNews: false },
  llm: null,
})

ok('screen ok', result.ok === true, result.error || result.warnings)

const candidates = result.candidates || []
const codes = candidates.map((item) => item.code)
ok(
  'double-hot + unknown-concept stock survive',
  codes.includes('603001') && codes.includes('603004') && !codes.includes('603002') && !codes.includes('603003'),
  codes.join(','),
)
const unknown = candidates.find((item) => item.code === '603004')
ok('unknown concept stock is fail-open', Boolean(unknown) && unknown.hotCount === 0, unknown && unknown.hotCount)
ok('candidate carries hotCount 2', (candidates[0] || {}).hotCount === 2, candidates[0] && candidates[0].hotCount)
ok(
  'reason mentions resonance',
  Boolean(candidates[0]) && (candidates[0].reasons || []).some((text) => String(text).includes('同时属于 2 个热门概念')),
  JSON.stringify(candidates[0] && candidates[0].reasons),
)
ok(
  'reason cites the hottest board',
  Boolean(candidates[0]) && (candidates[0].reasons || []).some((text) => String(text).includes('概念1')),
  JSON.stringify(candidates[0] && candidates[0].reasons),
)
ok(
  'warning explains the drop',
  (result.warnings || []).some((text) => String(text).includes('热门概念共振')),
  JSON.stringify(result.warnings),
)

// 低门槛时单热门也应通过：把共振数改成 1 再跑一遍
const loose = { ...preset, filter: { ...preset.filter, resonanceMin: 1 } }
const looseResult = await runScreen({
  sources,
  market: { score: 0, regime: 'neutral' },
  presets: [loose],
  markets: [{ id: 'main', label: 'A 股主板', short: '主板', fs: 'm:0+t:6', limitPct: 10 }],
  limit: 5,
  options: { withNews: false },
  llm: null,
})
const looseCodes = (looseResult.candidates || []).map((item) => item.code).sort()
ok(
  'resonanceMin 1 keeps single-hot stock too',
  looseCodes.join(',') === '603001,603002,603004',
  looseCodes.join(','),
)

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
