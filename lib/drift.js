/**
 * 数据漂移检测（P2）：用 PSI（Population Stability Index）衡量两次筛选之间
 * 候选池分布的变化。PSI <0.1 稳定，0.1~0.25 需要留意，>0.25 说明口径或行情
 * 结构已经变了，此时分数、评级的可比性下降。
 *
 * 为了让不同批次「可比」，分桶切点必须是固定的（不能每次按当期分位数切，
 * 否则整体平移后计数照样均匀、PSI 恒为 0）。所以这里用一组覆盖实际取值范围的
 * 硬切点，全部是纯函数。
 */

const EDGES = {
  // 60 日涨幅 %
  chg60: [-50, -30, -20, -10, -5, 0, 5, 10, 20, 30, 50],
  // 换手率 %
  turnoverRate: [0, 1, 2, 3, 5, 8, 12, 20, 30, 50, 100],
  // 成交额（元）
  amount: [1e7, 3e7, 1e8, 3e8, 1e9, 3e9, 1e10, 3e10, 1e11],
}

export const DRIFT_METRICS = Object.keys(EDGES)

/** 按固定切点分桶，返回计数数组（长度 = edges.length + 1）。 */
export function histogram(values, edges) {
  const counts = new Array(edges.length + 1).fill(0)
  for (const value of values) {
    if (!Number.isFinite(value)) continue
    let index = 0
    while (index < edges.length && value > edges[index]) index += 1
    counts[index] += 1
  }
  return counts
}

/**
 * PSI = Σ (实际占比 − 基准占比) × ln(实际占比 / 基准占比)。
 * 空桶用 0.5 个样本平滑，避免除零与无穷大。
 */
export function psi(baseline, current) {
  if (!Array.isArray(baseline) || !Array.isArray(current) || baseline.length !== current.length) return null
  const sum = (list) => list.reduce((total, value) => total + (Number(value) || 0), 0)
  const baseTotal = sum(baseline)
  const currTotal = sum(current)
  if (!baseTotal || !currTotal) return null
  let total = 0
  for (let i = 0; i < baseline.length; i += 1) {
    const baseShare = Math.max(baseline[i] / baseTotal, 0.5 / baseTotal)
    const currShare = Math.max(current[i] / currTotal, 0.5 / currTotal)
    total += (currShare - baseShare) * Math.log(currShare / baseShare)
  }
  return Math.round(total * 1000) / 1000
}

/** 一次筛选的候选池分布：每个指标固定切点下的计数，足够事后与任意一期比较。 */
export function distributionOf(rows, metrics = DRIFT_METRICS) {
  const out = {}
  for (const key of metrics) {
    const edges = EDGES[key]
    if (!edges) continue
    const values = rows.map((row) => Number(row[key]))
    const samples = values.filter(Number.isFinite).length
    if (!samples) continue
    out[key] = { edges: edges.slice(), counts: histogram(values, edges), samples }
  }
  return out
}

/** 用基准分布量当前分布，返回每个指标的 PSI 与最大值。 */
export function driftBetween(baseline, current) {
  if (!baseline || !current) return null
  const result = {}
  for (const key of Object.keys(current)) {
    const base = baseline[key]
    if (!base || !Array.isArray(base.counts)) continue
    const value = psi(base.counts, current[key].counts)
    if (value != null) result[key] = value
  }
  const values = Object.values(result)
  if (!values.length) return null
  const max = Math.max(...values)
  return { ...result, max, level: levelOf(max) }
}

export function levelOf(value) {
  if (!Number.isFinite(value)) return 'unknown'
  if (value > 0.25) return 'alert'
  if (value > 0.1) return 'watch'
  return 'stable'
}
