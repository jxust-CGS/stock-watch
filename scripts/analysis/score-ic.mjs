/**
 * 评分体系体检工具（只读，不改任何数据）。
 *
 * 用法：node scripts/analysis/score-ic.mjs [horizon]
 *   horizon 默认 3，表示用批次的 T+3 收盘价算收益；不足时自动退到最后一个点。
 *
 * 输出：
 *   1. 每个批次「成员评分 vs 实际收益」的 Spearman 相关（IC），以及 IC 均值与为正的批次数；
 *   2. 全部成员池化后的秩相关；
 *   3. 按评分高低分组的平均收益（看分组是否单调）；
 *   4. 按规则的 T+3 平均收益与胜率。
 *
 * 注意：批次每日建仓、持有 N 天 → 样本高度重叠，IC 的标准误被严重低估。
 * 这里只输出点估计，不要拿它当显著性检验的结论。
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const horizonArg = Number(process.argv[2])
const horizon = Number.isFinite(horizonArg) && horizonArg >= 1 ? Math.floor(horizonArg) : 3

const root = process.env.USERPROFILE || process.env.HOME || ''
const dir = path.join(root, '.dsh', 'stock-watch', 'picks')

const rank = (values) => {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value)
  const ranks = new Array(values.length)
  let i = 0
  while (i < order.length) {
    let j = i
    while (j + 1 < order.length && order[j + 1].value === order[i].value) j += 1
    const avg = (i + j) / 2 + 1
    for (let k = i; k <= j; k += 1) ranks[order[k].index] = avg
    i = j + 1
  }
  return ranks
}

const pearson = (xs, ys) => {
  const n = xs.length
  if (n < 3) return null
  const mx = xs.reduce((a, b) => a + b, 0) / n
  const my = ys.reduce((a, b) => a + b, 0) / n
  let num = 0
  let dx = 0
  let dy = 0
  for (let i = 0; i < n; i += 1) {
    num += (xs[i] - mx) * (ys[i] - my)
    dx += (xs[i] - mx) ** 2
    dy += (ys[i] - my) ** 2
  }
  return dx && dy ? num / Math.sqrt(dx * dy) : null
}

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length

let files = []
try {
  files = readdirSync(dir).filter((name) => /^pk-.*\.json$/.test(name))
} catch {
  console.log(`找不到批次目录：${dir}`)
  process.exit(0)
}

const perBatch = []
const rows = []
for (const file of files) {
  let batch
  try {
    batch = JSON.parse(readFileSync(path.join(dir, file), 'utf8'))
  } catch {
    continue
  }
  if (batch.deleted) continue
  const daily = Array.isArray(batch.daily) ? batch.daily : []
  const used = Math.min(horizon, daily.length - 1)
  if (used < 1) continue
  const point = daily[used]
  const points = []
  for (const member of batch.members || []) {
    const close = point?.closes?.[member.code]
    if (!Number.isFinite(close) || !Number.isFinite(member.entryPrice) || member.entryPrice <= 0) continue
    points.push({
      code: member.code,
      name: member.name || member.code,
      preset: member.presetName || member.presetId || '未知',
      score: Number(member.score),
      ret: (close / member.entryPrice - 1) * 100,
    })
  }
  if (points.length < 4) continue
  const ic = pearson(rank(points.map((p) => p.score)), rank(points.map((p) => p.ret)))
  perBatch.push({ file, used, n: points.length, ic, avg: mean(points.map((p) => p.ret)) })
  rows.push(...points)
}

perBatch.sort((a, b) => String(a.file).localeCompare(String(b.file)))
console.log(`批次总数 ${files.length}，可用于评估 ${perBatch.length}，成员记录 ${rows.length}（T+${horizon}）\n`)
for (const item of perBatch) {
  console.log(
    `  ${item.file.replace(/^pk-|\.json$/g, '').padEnd(20)} T+${item.used}  n=${String(item.n).padStart(2)}  IC=${
      item.ic == null ? 'n/a ' : item.ic.toFixed(2).padStart(5)
    }  均收 ${item.avg.toFixed(2).padStart(6)}%`,
  )
}

const ics = perBatch.map((item) => item.ic).filter((value) => value != null)
if (ics.length) {
  console.log(`\nIC 均值 ${mean(ics).toFixed(3)}；为正的批次 ${ics.filter((v) => v > 0).length}/${ics.length}`)
}

if (rows.length >= 20) {
  const pooled = pearson(rank(rows.map((r) => r.score)), rank(rows.map((r) => r.ret)))
  console.log(`池化秩相关 ${pooled == null ? 'n/a' : pooled.toFixed(3)}`)

  const sorted = [...rows].sort((a, b) => a.score - b.score)
  const size = Math.max(2, Math.ceil(sorted.length / 5))
  console.log('\n评分五分位（低→高）：')
  for (let i = 0; i < 5; i += 1) {
    const slice = sorted.slice(i * size, (i + 1) * size)
    if (!slice.length) continue
    console.log(
      `  Q${i + 1}  n=${String(slice.length).padStart(2)}  分数 ${slice[0].score.toFixed(0)}~${slice[slice.length - 1].score.toFixed(0)}  平均 ${mean(
        slice.map((s) => s.ret),
      ).toFixed(2)}%`,
    )
  }

  const byPreset = new Map()
  for (const row of rows) {
    if (!byPreset.has(row.preset)) byPreset.set(row.preset, [])
    byPreset.get(row.preset).push(row.ret)
  }
  console.log('\n按规则：')
  for (const [name, list] of [...byPreset.entries()].sort((a, b) => mean(b[1]) - mean(a[1]))) {
    console.log(
      `  ${name.padEnd(12)} n=${String(list.length).padStart(3)}  平均 ${mean(list).toFixed(2).padStart(6)}%  胜率 ${(
        (list.filter((v) => v > 0).length / list.length) *
        100
      ).toFixed(0)}%`,
    )
  }
}
