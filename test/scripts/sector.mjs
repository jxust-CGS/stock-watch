import { buildUniverse, gateRow, runScreen } from '../../lib/screen.js'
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

function row(over = {}) {
  return {
    code: '600001',
    name: '示例股',
    price: 12.3,
    preClose: 12.0,
    changePct: 2.5,
    volume: 1.2e7,
    amount: 5.2e8,
    turnoverRate: 3.0,
    volumeRatio: 1.6,
    marketCap: 2e10,
    floatCap: 1.2e10,
    pe: 22,
    pb: 2.1,
    chg60: 12,
    mainPct: 4,
    net3: 1e7,
    high: 12.6,
    low: 12.1,
    industry: '示例行业',
    ...over,
  }
}

const marketRows = Array.from({ length: 320 }, (_, index) =>
  row({ code: String(600100 + index), name: `市场${index}`, amount: 3e8 - index * 1e6 }),
)

const sources = {
  async rank({ fs = '' } = {}) {
    if (fs === 'm:90+t:3') {
      return {
        rows: [
          { code: 'BK101', name: '算力', changePct: 6.2, up: 40, down: 5 },
          { code: 'BK102', name: '机器人', changePct: 3.1, up: 30, down: 12 },
          { code: 'BK103', name: '白酒', changePct: -1.2, up: 5, down: 30 },
        ],
        total: 3,
      }
    }
    if (fs.startsWith('b:')) {
      const code = fs.slice(2)
      if (code === 'BK101') {
        return {
          rows: [
            row({ code: '600201', name: '板块甲', board: '算力', boardChangePct: 6.2 }),
            row({ code: '600202', name: '板块乙', board: '算力', boardChangePct: 6.2 }),
          ],
          total: 2,
        }
      }
      if (code === 'BK102') {
        return {
          rows: [row({ code: '600301', name: '板块丙', board: '机器人', boardChangePct: 3.1 })],
          total: 1,
        }
      }
      return { rows: [], total: 0 }
    }
    return { rows: marketRows, total: marketRows.length }
  },
  async marketBoards() {
    return {
      boards: [
        { code: 'BK101', name: '算力', changePct: 6.2, up: 40, down: 5 },
        { code: 'BK102', name: '机器人', changePct: 3.1, up: 30, down: 12 },
        { code: 'BK103', name: '白酒', changePct: -1.2, up: 5, down: 30 },
      ],
    }
  },
  async boards() {
    return { boards: [] }
  },
  async klineSecid() {
    const bars = Array.from({ length: 40 }, (_, index) => ({
      date: `2026-10-${String((index % 28) + 1).padStart(2, '0')}`,
      close: 10 + index * 0.1,
    }))
    return { bars }
  },
  async news() {
    return { items: [] }
  },
}

const markets = [{ id: 'main', label: 'A 股主板', short: '主板', fs: 'm:0+t:6', limitPct: 10 }]
const hot = await import('../../lib/screen.js').then((mod) => mod.loadHotConcepts(sources))
const sectors = hot.list.slice(0, 3)
ok('hot concepts loaded', hot.list.length === 3, hot.list.map((item) => item.code).join(','))
ok('hot flags 算力', hot.hot.has('BK101'), [...hot.hot].join(','))

const universe = await buildUniverse({ sources, markets, sectors })
const codes = universe.rows.map((item) => item.code)
ok('market rows kept', codes.includes('600100') && codes.length > 300, codes.length)
ok('board constituents merged', codes.includes('600201') && codes.includes('600301'), codes.join(','))
const fromBoard = universe.rows.find((item) => item.code === '600201')
ok('board fields copied', fromBoard.board === '算力' && fromBoard.boardCode === 'BK101' && fromBoard.industry === '算力')
ok('board heat computed', Number.isFinite(fromBoard.boardHeat) && fromBoard.boardHeat > 0, fromBoard.boardHeat)
ok('no duplicate rows', new Set(codes).size === codes.length)

const sectorPreset = presetById('sector')
ok('sector preset exists', Boolean(sectorPreset) && sectorPreset.filter.sectorTop === 5)
ok('gate passes hot board stock', gateRow(fromBoard, sectorPreset, {}) === null)
ok(
  'gate rejects stock outside hot board',
  gateRow(fromBoard, sectorPreset, {}) === null && gateRow(row({ code: '600999' }), sectorPreset, {}) === 'sector',
)
const coldRow = { ...fromBoard, boardHeat: 0.1 }
ok('gate rejects low heat board', gateRow(coldRow, sectorPreset, {}) === 'sector')

const lowvol = presetById('lowvol')
ok('lowvol exists', Boolean(lowvol))
ok('amplitude gate rejects wide range', gateRow(row({ high: 14, low: 11, preClose: 12 }), lowvol, {}) === 'amplitude')
ok('amplitude gate passes tight range', gateRow(row({ high: 12.4, low: 12.1, preClose: 12 }), lowvol, {}) === null)

const result = await runScreen({
  sources,
  market: { score: 0, regime: 'neutral' },
  presets: [sectorPreset],
  markets: [{ id: 'main', label: 'A 股主板', short: '主板', fs: 'm:0+t:6', limitPct: 10 }],
  limit: 2,
  options: {},
  llm: null,
})
ok('screen returns ok', result.ok === true, result.error || result.warnings)
ok('screen found sector candidates', (result.members || []).length > 0, (result.members || []).length)
ok(
  'candidate carries board reason',
  result.members.every((item) => (item.reasons || []).some((text) => String(text).includes('板块'))),
  JSON.stringify(result.members.map((item) => item.reasons)),
)

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
