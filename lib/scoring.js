/**
 * Single source of truth for every score/threshold the plugin exposes.
 *
 * The numbers used to live inline at their use sites (screen.js, picks.js,
 * sources.js), which made the "how is this scored?" question impossible to
 * answer without reading three files. They now live here, are imported by the
 * code that computes them, and are served to the client through
 * `GET /scoring` so the settings dialog can never drift from the maths.
 */

/** 个股评分：满分基数与题材加成上限（合计 100）。 */
export const BASE_SCORE = 92
export const CONCEPT_BONUS_MAX = 8

/** 因子内部配比：同一因子由两个指标拼成时各自的权重。 */
export const FACTOR_BLEND = {
  trendChg20: 0.5,
  trendMa20: 0.5,
  volumeRatio: 0.6,
  turnover: 0.4,
  mainPct: 0.7,
  net3: 0.3,
}

/**
 * 缺字段的处理口径（P1-4）：
 * 过去缺一个因子就把权重重新归一，导致分数跨票不可比；现在缺字段按中性
 * （0.5 分位）计入，保留权重，缺 2 个及以上才不入选。
 */
export const MISSING_FACTORS = {
  neutral: 0.5,
  maxMissing: 2,
}

/** 概念热度：板块内热度 = 涨幅分位 × 0.65 + 上涨家数占比 × 0.35；≥0.85 记为热门。 */
export const CONCEPT_HEAT = {
  changeWeight: 0.65,
  breadthWeight: 0.35,
  hotThreshold: 0.85,
  primary: 0.7,
  secondary: 0.3,
}

/** 批次评分卡：主窗口四项的权重（和为 1）。 */
export const SCORECARD_WEIGHTS = {
  excess: 0.55,
  hitRate: 0.3,
  drawdown: 0.15,
  consistency: 0,
}

/** 评分卡口径：超额每 3pp 记满、回撤按 15% 归一、等级切点。 */
export const SCORECARD = {
  excessScale: 3,
  drawdownNorm: 15,
  gradeCuts: { A: 75, B: 60, C: 45 },
  /** 口径版本：权重或分界变更时 +1，历史批次跨版本不直接比较。 */
  version: 2,
}

/**
 * 大盘评分：指数平均涨跌 × 18（上限 ±45）+ 站上 MA20 ±18 + 5 日涨幅 × 4（上限 ±20）。
 * bands 按 score 从高到低匹配，最后一项为兜底。
 */
export const REGIME = {
  changeScale: 18,
  changeCap: 45,
  ma20Bonus: 18,
  fiveDayScale: 4,
  fiveDayCap: 20,
  bands: [
    { regime: 'strong', min: 30 },
    { regime: 'up', min: 8 },
    { regime: 'flat', min: -8 },
    { regime: 'down', min: -30 },
    { regime: 'weak', min: -Infinity },
  ],
}

/** 精筛配额：总名额下限、每条规则保底名额、请求间隔。 */
export const ENRICH = {
  limit: 60,
  minPerPreset: 8,
  politeDelayMs: 120,
}

/** 评分卡的术语表，供 UI 展示（顺序即展示顺序）。 */
export const SCORECARD_TERMS = ['excess', 'hitRate', 'drawdown', 'consistency']
