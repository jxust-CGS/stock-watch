import { computeScorecard } from '../../lib/picks.js'

const batch = {
  id: 'pk-test',
  tradeDate: '2026-12-01',
  status: 'tracking',
  evalWindow: 1,
  presetIds: ['breakout'],
  presetNames: ['强势突破'],
  bench: { csi500: { secid: '1.000905', at: 7000 }, cni2000: { secid: '0.399303', at: 8000 } },
  members: [
    { code: '600000', name: 'A', presetId: 'breakout', presetName: '强势突破', entryPrice: 10 },
    { code: '600001', name: 'B', presetId: 'breakout', presetName: '强势突破', entryPrice: 20 },
  ],
  daily: [
    { d: '2026-12-01', nav: 0, c500: 0, c2000: 0, closes: { '600000': 10, '600001': 20 } },
  ],
}

// 1) 基准正常：两只都进分母，其中一只跑赢
const withBench = computeScorecard({
  ...batch,
  daily: [
    ...batch.daily,
    { d: '2026-12-02', nav: 2, c500: 7014, c2000: 8008, closes: { '600000': 10.5, '600001': 19.4 } },
  ],
})
const w1 = withBench.windows[1]
const ok1 = w1.judged === 2 && w1.missingBench === 0 && w1.hit === 1 && w1.hitRate === 50
console.log('bench ok ->', JSON.stringify({ judged: w1.judged, hitRate: w1.hitRate, missing: w1.missingBench }), ok1 ? 'PASS' : 'FAIL')

// 2) 基准缺失（c500 = null）：分母应为 0，命中率 null，missingBench 记 2
const noBench = computeScorecard({
  ...batch,
  daily: [
    ...batch.daily,
    { d: '2026-12-02', nav: 2, c500: null, c2000: null, closes: { '600000': 10.5, '600001': 19.4 } },
  ],
})
const w2 = noBench.windows[1]
const ok2 = w2.judged === 0 && w2.hitRate === null && w2.missingBench === 2 && w2.samples === 2
console.log('bench missing ->', JSON.stringify({ judged: w2.judged, hitRate: w2.hitRate, missing: w2.missingBench, samples: w2.samples }), ok2 ? 'PASS' : 'FAIL')

// 3) 评分卡不应因命中率为 null 变成 NaN
const ok3 = Number.isFinite(noBench.score) && noBench.score >= 0
console.log('score ->', noBench.score, ok3 ? 'PASS' : 'FAIL')

// 4) 多规则归属：一只票命中两条规则时，两条规则各计一次
const multi = computeScorecard({
  ...batch,
  members: [
    { code: '600000', name: 'A', presetId: 'breakout', presetName: '强势突破', presetIds: ['breakout', 'rotation'], presetNames: ['强势突破', '行业轮动'], entryPrice: 10 },
  ],
  daily: [
    ...batch.daily,
    { d: '2026-12-02', nav: 2, c500: 7014, c2000: 8008, closes: { '600000': 10.5 } },
  ],
})
const ok4 =
  multi.byPreset.breakout.members === 1 &&
  multi.byPreset.rotation.members === 1 &&
  multi.byPreset.rotation.name === '行业轮动'
console.log('multi-rule ->', JSON.stringify(multi.byPreset), ok4 ? 'PASS' : 'FAIL')

process.exit(ok1 && ok2 && ok3 && ok4 ? 0 : 1)
