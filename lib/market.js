/**
 * Indicators and the deterministic suggestion model.
 *
 * Pure computation: no network, no storage. Quotes, bars, boards, peers and
 * news arrive already normalized from `lib/sources.js`.
 */

function round(value, digits = 2) {
  if (!Number.isFinite(value)) return null
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/* ------------------------------------------------------------------ */
/* Technical indicators                                                */
/* ------------------------------------------------------------------ */

function movingAverage(closes, period) {
  if (closes.length < period) return null
  const slice = closes.slice(-period)
  return slice.reduce((sum, value) => sum + value, 0) / period
}

function rsi(closes, period = 14) {
  if (closes.length < period + 1) return null
  let gain = 0
  let loss = 0
  for (let i = closes.length - period; i < closes.length; i += 1) {
    const delta = closes[i] - closes[i - 1]
    if (delta >= 0) gain += delta
    else loss -= delta
  }
  if (gain + loss === 0) return 50
  const rs = gain / period / (loss / period || 1e-9)
  return 100 - 100 / (1 + rs)
}

export function computeTrend(bars) {
  const rows = Array.isArray(bars) ? bars : []
  const closes = rows.map((bar) => bar.close).filter((value) => Number.isFinite(value))
  if (closes.length < 21) return null
  const last = closes[closes.length - 1]
  const ma5 = movingAverage(closes, 5)
  const ma10 = movingAverage(closes, 10)
  const ma20 = movingAverage(closes, 20)
  const ma60 = movingAverage(closes, 60)
  const prevMa20 = closes.length >= 25
    ? closes.slice(-25, -5).reduce((sum, value) => sum + value, 0) / 20
    : null
  const recent = rows.slice(-20)
  const low20 = Math.min(...recent.map((bar) => bar.low ?? bar.close))
  const high20 = Math.max(...recent.map((bar) => bar.high ?? bar.close))
  const vols = rows.slice(-6, -1).map((bar) => bar.volume ?? 0).filter((value) => value > 0)
  const avgVol = vols.length ? vols.reduce((sum, value) => sum + value, 0) / vols.length : null
  const todayVol = rows[rows.length - 1].volume ?? null

  return {
    ma5: round(ma5),
    ma10: round(ma10),
    ma20: round(ma20),
    ma60: round(ma60),
    ma20Slope: prevMa20 ? round(((ma20 - prevMa20) / prevMa20) * 100) : null,
    rsi14: round(rsi(closes), 1),
    volRatio: avgVol && todayVol ? round(todayVol / avgVol) : null,
    fiveDayPct: round((last / closes[closes.length - 6] - 1) * 100),
    twentyDayPct: round((last / closes[closes.length - 21] - 1) * 100),
    low20: round(low20),
    high20: round(high20),
    bars: closes.length,
  }
}

export function summarizeIndustry(bars) {
  if (!Array.isArray(bars) || bars.length < 6) return null
  const closes = bars.map((bar) => bar.close).filter((value) => Number.isFinite(value))
  if (closes.length < 6) return null
  return {
    fiveDayPct: round((closes[closes.length - 1] / closes[closes.length - 6] - 1) * 100),
    oneDayPct: bars[bars.length - 1].changePct,
  }
}

/* ------------------------------------------------------------------ */
/* Suggestion model                                                    */
/* ------------------------------------------------------------------ */

/**
 * 七档结论：分数是唯一口径（-100 ~ +100），档位只负责翻译成人话。
 * 分界刻意避开 0 附近：±29 以内信息量不足以支撑方向判断，统一给「平盘」。
 */
/**
 * 七档结论。模型的实际分值集中在 ±20 附近（各因子都有上限），
 * 所以「平盘」只留 ±5 的窄带，否则正常交易日会全变成平盘。
 */
export const SCORE_BANDS = [
  { id: 'strong-bull', min: 55, action: 'add', zh: '强烈看多', en: 'Strong bullish' },
  { id: 'bull', min: 30, action: 'hold', zh: '看多', en: 'Bullish' },
  { id: 'lean-bull', min: 6, action: 'watch', zh: '观望偏多', en: 'Lean bullish' },
  { id: 'flat', min: -5, action: 'flat', zh: '平盘', en: 'Flat' },
  { id: 'lean-bear', min: -29, action: 'watch', zh: '观望偏空', en: 'Lean bearish' },
  { id: 'bear', min: -54, action: 'trim', zh: '看空', en: 'Bearish' },
  { id: 'strong-bear', min: -Infinity, action: 'avoid', zh: '强烈看空', en: 'Strong bearish' },
]

export function scoreBand(score) {
  const value = Number(score)
  if (!Number.isFinite(value)) return SCORE_BANDS[3]
  const clamped = Math.max(-100, Math.min(100, value))
  return SCORE_BANDS.find((band) => clamped >= band.min) || SCORE_BANDS[SCORE_BANDS.length - 1]
}

export const ACTION_LABEL = { add: '加仓', hold: '持有', watch: '观望', flat: '平盘', trim: '减仓', avoid: '回避' }

const POSITION = {
  add: { zh: '6-8 成仓，回踩支撑分批', en: '60-80% position, add on support' },
  hold: { zh: '4-6 成仓，持有观察', en: '40-60% position, hold' },
  watch: { zh: '2-3 成仓或空仓等待', en: '20-30% or wait' },
  flat: { zh: '维持现有仓位，方向明朗前不追加', en: 'Keep position, wait for direction' },
  trim: { zh: '降至 2 成以下', en: 'Cut below 20%' },
  avoid: { zh: '空仓回避', en: 'Stay out' },
}

function pushReason(list, tone, zh, en) {
  list.push({ tone, zh, en })
}

/**
 * @param {object} input
 * @param {object|null} input.quote
 * @param {object|null} input.trend
 * @param {Array} input.boards
 * @param {Array} input.peers
 * @param {object|null} input.market       A-share regime, or `market.hk` for Hong Kong symbols.
 * @param {object|null} input.industryTrend
 * @param {{items:Array,score:number,label:string}|null} input.news
 */
export function analyze(input) {
  const { quote, trend, boards, peers, market, industryTrend, news } = input
  if (!quote || quote.price === null) {
    return {
      action: 'watch',
      score: 0,
      confidence: 'low',
      position: POSITION.watch.zh,
      summary: '暂无有效行情，无法给出建议。',
      reasons: [],
      risks: [],
    }
  }

  let score = 0
  const reasons = []
  const risks = []

  if (trend) {
    if (quote.price > trend.ma5) {
      score += 5
      pushReason(reasons, 'pos', '价格站上 5 日线', 'Above MA5')
    } else {
      score -= 5
      pushReason(reasons, 'neg', '价格跌破 5 日线', 'Below MA5')
    }
    if (trend.ma5 !== null && trend.ma10 !== null && trend.ma20 !== null) {
      if (trend.ma5 > trend.ma10 && trend.ma10 > trend.ma20) {
        score += 12
        pushReason(reasons, 'pos', '均线多头排列（5>10>20）', 'Bullish MA alignment')
      } else if (trend.ma5 < trend.ma10 && trend.ma10 < trend.ma20) {
        score -= 12
        pushReason(reasons, 'neg', '均线空头排列（5<10<20）', 'Bearish MA alignment')
      }
    }
    if (trend.ma20Slope !== null) {
      if (trend.ma20Slope > 0.3) {
        score += 6
        pushReason(reasons, 'pos', '20 日线向上', 'MA20 rising')
      } else if (trend.ma20Slope < -0.3) {
        score -= 6
        pushReason(reasons, 'neg', '20 日线向下', 'MA20 falling')
      }
    }
    if (trend.fiveDayPct !== null) {
      score += clamp(trend.fiveDayPct * 2, -12, 12)
      if (trend.fiveDayPct >= 3) pushReason(reasons, 'pos', `近 5 日上涨 ${trend.fiveDayPct}%`, `+${trend.fiveDayPct}% in 5 days`)
      else if (trend.fiveDayPct <= -3) pushReason(reasons, 'neg', `近 5 日下跌 ${Math.abs(trend.fiveDayPct)}%`, `-${Math.abs(trend.fiveDayPct)}% in 5 days`)
    }
    if (trend.twentyDayPct !== null) score += clamp(trend.twentyDayPct * 0.5, -8, 8)

    if (trend.volRatio !== null) {
      if (quote.changePct > 0 && trend.volRatio >= 1.2) {
        score += 8
        pushReason(reasons, 'pos', `放量上涨，量比 ${trend.volRatio}`, `Up on ${trend.volRatio}x volume`)
      } else if (quote.changePct < 0 && trend.volRatio >= 1.5) {
        score -= 8
        pushReason(reasons, 'neg', `放量下跌，量比 ${trend.volRatio}`, `Down on ${trend.volRatio}x volume`)
        risks.push({ zh: '放量下跌说明抛压较重', en: 'Heavy selling volume' })
      } else if (trend.volRatio < 0.7) {
        score -= 2
        pushReason(reasons, 'neutral', `缩量整理，量比 ${trend.volRatio}`, `Quiet volume, ${trend.volRatio}x`)
      }
    }

    if (trend.rsi14 !== null) {
      if (trend.rsi14 >= 78) {
        score -= 8
        risks.push({ zh: `RSI ${trend.rsi14} 已超买，短期注意回调`, en: `RSI ${trend.rsi14} overbought` })
      } else if (trend.rsi14 <= 30) {
        score += 4
        pushReason(reasons, 'pos', `RSI ${trend.rsi14} 进入超卖区，存在反弹机会`, `RSI ${trend.rsi14} oversold`)
        risks.push({ zh: '超卖不等于见底，需等企稳信号', en: 'Oversold is not a bottom' })
      } else if (trend.rsi14 >= 50 && trend.rsi14 < 70) {
        score += 4
        pushReason(reasons, 'pos', `RSI ${trend.rsi14} 处于强势区间`, `RSI ${trend.rsi14} constructive`)
      }
    }

    if (trend.ma20 !== null && quote.price < trend.ma20) {
      risks.push({ zh: `股价位于 20 日线（${trend.ma20}）下方`, en: `Below MA20 (${trend.ma20})` })
    }
  }

  if (market) {
    score += clamp(market.score * 0.18, -18, 18)
    if (market.score >= 30) {
      pushReason(reasons, 'pos', '大盘处于强势区间，环境配合', 'Strong market backdrop')
    } else if (market.score <= -30) {
      pushReason(reasons, 'neg', '大盘走弱，个股难独立走强', 'Weak market backdrop')
      risks.push({ zh: '系统性风险偏高，控制总仓位', en: 'Elevated market risk' })
    }
  }

  if (Array.isArray(boards) && boards.length) {
    const conceptBoards = boards.filter((board) => board.kind === 'concept' && board.changePct !== null)
    const best = conceptBoards.slice().sort((a, b) => b.changePct - a.changePct)[0]
    if (best) {
      score += clamp(best.changePct * 2.5, -9, 9)
      if (best.changePct >= 1.5) {
        pushReason(reasons, 'pos', `相关概念「${best.name}」涨 ${best.changePct}%`, `${best.name} +${best.changePct}%`)
      } else if (best.changePct <= -1.5) {
        pushReason(reasons, 'neg', `相关概念「${best.name}」跌 ${Math.abs(best.changePct)}%`, `${best.name} ${best.changePct}%`)
      }
    }
    if (industryTrend && industryTrend.fiveDayPct !== null) {
      score += clamp(industryTrend.fiveDayPct * 1.5, -6, 6)
      if (industryTrend.fiveDayPct >= 2.5) {
        pushReason(reasons, 'pos', `所属行业近 5 日涨 ${industryTrend.fiveDayPct}%`, `Industry +${industryTrend.fiveDayPct}% in 5 days`)
      } else if (industryTrend.fiveDayPct <= -2.5) {
        pushReason(reasons, 'neg', `所属行业近 5 日跌 ${Math.abs(industryTrend.fiveDayPct)}%`, `Industry ${industryTrend.fiveDayPct}% in 5 days`)
      }
    }
  }

  if (Array.isArray(peers) && peers.length) {
    const values = peers.map((peer) => peer.changePct).filter((value) => value !== null)
    if (values.length >= 3) {
      const sorted = values.slice().sort((a, b) => a - b)
      const median = sorted[Math.floor(sorted.length / 2)]
      const upRatio = values.filter((value) => value > 0).length / values.length
      const relative = (quote.changePct ?? 0) - median
      score += clamp(relative * 2, -5, 5)
      if (relative > 1 && upRatio > 0.5) {
        pushReason(reasons, 'pos', `强于同类中位数 ${round(median)}%`, `Beating peer median ${round(median)}%`)
      } else if (relative < -1 && upRatio < 0.5) {
        pushReason(reasons, 'neg', `弱于同类中位数 ${round(median)}%`, `Lagging peer median ${round(median)}%`)
      }
    }
  }

  if (news && Array.isArray(news.items) && news.items.length) {
    score += clamp(news.score * 2.5, -7, 7)
    if (news.score > 0) pushReason(reasons, 'pos', `近期资讯偏正面（${news.items.length} 条）`, 'News tone positive')
    else if (news.score < 0) {
      pushReason(reasons, 'neg', `近期资讯偏负面（${news.items.length} 条）`, 'News tone negative')
      risks.push({ zh: '留意公告与新闻中的风险事项', en: 'Watch disclosure risk' })
    }
  }

  score = Math.round(clamp(score, -100, 100))
  const band = scoreBand(score)
  const action = band.action

  const positive = reasons.filter((reason) => reason.tone === 'pos').length
  const negative = reasons.filter((reason) => reason.tone === 'neg').length
  const total = positive + negative
  const agreement = total === 0 ? 0 : Math.abs(positive - negative) / total
  const confidence = total >= 4 && agreement >= 0.5 ? 'high' : total >= 2 ? 'medium' : 'low'

  const headline = (score >= 0
    ? reasons.filter((reason) => reason.tone === 'pos').concat(reasons.filter((reason) => reason.tone !== 'pos'))
    : reasons.filter((reason) => reason.tone === 'neg').concat(reasons.filter((reason) => reason.tone !== 'neg'))
  )
    .slice(0, 2)
    .map((reason) => reason.zh)
    .join('，')

  const summaryMap = {
    add: `多项信号共振偏多：${headline || '趋势与量能配合'}。`,
    hold: `结构尚可但未形成合力：${headline || '维持现有仓位观察'}。`,
    watch: `多空信号交织：${headline || '等待方向选择'}。`,
    trim: `风险信号占优：${headline || '趋势转弱'}。`,
    avoid: `空头信号明显：${headline || '趋势与量能均不利'}。`,
  }

  let summary = summaryMap[action]
  if (quote.state === 'preopen') summary = `未开盘，基于昨收测算：${summary}`
  else if (quote.state === 'suspended') summary = `停牌中，基于最近收盘测算：${summary}`

  return {
    action,
    band: { id: band.id, zh: band.zh, en: band.en },
    score,
    confidence,
    position: POSITION[action].zh,
    summary,
    reasons,
    risks,
  }
}
