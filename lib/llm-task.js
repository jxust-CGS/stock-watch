/**
 * `llm-watch`: the model-driven sibling of `intraday-watch`.
 *
 * Same data collection as the rule engine, but judgment is delegated to a
 * prompt template executed through the Host `llm` service. The task stores its
 * own provider/model/prompt so every task can use a different template.
 */

import { resolvePromptTemplate } from './templates.js'

const SLOT_LABEL = {
  '09:40': '开盘定调',
  '10:30': '冷静分析',
  '13:10': '午后盯防',
  '14:30': 'A股尾盘',
  '15:40': '港股尾盘',
}
const QUIET_PATTERN = /本轮无新进展|无新进展|没有新的变化|暂无新变化/
const INDEX_NAMES = {
  '1.000001': '上证指数',
  '0.399001': '深证成指',
  '0.399006': '创业板指',
  '100.HSI': '恒生指数',
  '124.HSTECH': '恒生科技',
  '100.IXIC': '纳斯达克',
  '100.SPX': '标普500',
  '100.DJIA': '道琼斯',
}

function pad(n) {
  return String(n).padStart(2, '0')
}

function hhmm(date = new Date()) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function num(value, digits = 2) {
  return Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : '—'
}

function signed(value, digits = 2, suffix = '') {
  if (!Number.isFinite(Number(value))) return '—'
  const n = Number(value)
  return `${n > 0 ? '+' : ''}${n.toFixed(digits)}${suffix}`
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function inline(text) {
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
}

/** Minimal, dependency-free Markdown renderer for the report HTML. */
export function renderLlmHtml({ title, text, meta, stamp }) {
  const lines = String(text || '').split(/\r?\n/)
  const body = []
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    if (/^#{1,6}\s/.test(line)) {
      body.push(`<h3>${inline(line.replace(/^#{1,6}\s*/, ''))}</h3>`)
      continue
    }
    if (/^([-*•]|\d+[.)])\s/.test(line)) {
      body.push(`<div class="li">${inline(line.replace(/^([-*•]|\d+[.)])\s*/, '· '))}</div>`)
      continue
    }
    if (/^\|/.test(line)) {
      body.push(`<div class="li mono">${inline(line.replace(/\|/g, ' | '))}</div>`)
      continue
    }
    body.push(`<p>${inline(line)}</p>`)
  }
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px; background: #11111f; color: #e8e8f2;
         font: 15px/1.7 -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif; }
  .wrap { max-width: 760px; margin: 0 auto; }
  .card { background: #1a1a2e; border: 1px solid #2b2b45; border-radius: 14px;
          padding: 22px 24px; box-shadow: 0 12px 32px rgba(0,0,0,.35); }
  h1 { font-size: 20px; margin: 0 0 6px; letter-spacing: .3px; }
  .meta { color: #8b8ba7; font-size: 12px; margin-bottom: 16px; }
  h3 { font-size: 15px; margin: 20px 0 8px; color: #9fd0ff; }
  p { margin: 8px 0; }
  .li { margin: 4px 0 4px 4px; padding-left: 12px; border-left: 2px solid #33334f; }
  .mono { font-family: ui-monospace, Consolas, monospace; font-size: 12px; color: #a9a9c4; }
  strong { color: #ffd479; }
  code { background: #26263f; padding: 1px 5px; border-radius: 4px; font-size: 13px; }
  .foot { margin-top: 22px; color: #6f6f8a; font-size: 11px; border-top: 1px dashed #2b2b45; padding-top: 10px; }
</style>
</head>
<body>
<div class="wrap"><div class="card">
  <h1>${escapeHtml(title)}</h1>
  <div class="meta">${escapeHtml(meta || '')}</div>
  ${body.join('\n  ')}
  <div class="foot">由个股雷达大模型任务生成 · ${escapeHtml(stamp || new Date().toLocaleString())}<br>以上内容由模型根据实时数据生成，不构成投资建议。</div>
</div></div>
</body>
</html>`
}

function renderPrompt(template, values) {
  let text = String(template || '')
  for (const [key, value] of Object.entries(values)) {
    text = text.replaceAll(`{{${key}}}`, String(value ?? ''))
  }
  return text
}

export function createLlmTaskType({ getState, persist, sources, scanAll, llm, refreshMarket }) {
  async function collect(task) {
    const state = getState()
    const stocks = state.stocks || []
    if (stocks.length === 0) return { empty: '自选为空，请先添加个股' }

    const missing = stocks.filter((stock) => !state.snapshots?.[stock.code]?.quote).length
    if (missing === stocks.length && typeof scanAll === 'function') {
      await scanAll('llm-task')
    }

    let market = state.market
    if (!market && typeof refreshMarket === 'function') market = await refreshMarket().catch(() => null)

    let quotes = new Map()
    try {
      const result = await sources.quotes(stocks)
      quotes = result.quotes || new Map()
    } catch {
      // The snapshots remain usable when the live quote call fails.
    }

    const breadth = await sources.breadth?.().catch(() => null)
    const rows = stocks.map((stock) => {
      const snapshot = state.snapshots?.[stock.code] || {}
      const live = quotes.get(stock.code)
      const quote = live
        ? {
            price: live.price ?? live.f43,
            changePct: live.changePct ?? live.pct,
          }
        : snapshot.quote || {}
      return { stock, snapshot, quote }
    })
    const focus = rows.slice(0, 5)
    const [flowResults, chipResults, signalResults] = await Promise.all([
      Promise.all(focus.map(({ stock }) => (typeof sources.fundFlow === 'function' ? sources.fundFlow(stock.secid || stock.code, 2).catch(() => null) : null))),
      Promise.all(focus.map(({ stock }) => (typeof sources.chip === 'function' ? sources.chip(stock.code).catch(() => null) : null))),
      Promise.all(focus.map(({ stock }) => (typeof sources.klineSignals === 'function' ? sources.klineSignals(stock.code, 35).catch(() => null) : null))),
    ])
    return { state, stocks, market: market || null, breadth, rows, focus, flowResults, chipResults, signalResults }
  }

  function buildContext({ state, market, breadth, rows, task, focus = [], flowResults = [], chipResults = [], signalResults = [] }) {
    const indices = (market?.indices || [])
      .map((index) => `${INDEX_NAMES[index.secid] || index.name || index.secid} ${num(index.price)} ${signed(index.changePct, 2, '%')}`)
      .join('；')
    const breadthText = breadth
      ? `上涨 ${breadth.up ?? '—'} 家 / 下跌 ${breadth.down ?? '—'} 家 / 平盘 ${breadth.flat ?? '—'} 家`
      : '暂不可用'
    const stockLines = rows.map(({ stock, snapshot, quote }) => {
      const trend = snapshot.trend || {}
      const advice = snapshot.advice || {}
      const boards = (snapshot.boards || [])
        .slice(0, 3)
        .map((board) => board.name)
        .filter(Boolean)
        .join('、')
      const news = (snapshot.news?.items || [])
        .slice(0, 2)
        .map((item) => item.title)
        .filter(Boolean)
        .join('；')
      return [
        `- ${stock.name} ${stock.code}（${stock.kind === 'us' ? '美股' : stock.kind === 'hk' ? '港股' : stock.kind === 'etf' ? 'ETF' : 'A股'}）`,
        `现价 ${num(quote.price)}，涨跌 ${signed(quote.changePct, 2, '%')}`,
        trend.ma20 ? `MA20 ${num(trend.ma20)}（${quote.price >= trend.ma20 ? '上方' : '下方'}）` : '',
        Number.isFinite(trend.rsi14) ? `RSI14 ${num(trend.rsi14, 1)}` : '',
        advice.action ? `当前规则建议 ${advice.action}（评分 ${advice.score ?? '—'}）` : '',
        boards ? `板块 ${boards}` : '',
        news ? `资讯 ${news}` : '',
      ]
        .filter(Boolean)
        .join('，')
    })
    const flowLines = focus
      .map(({ stock }, index) => {
        const flow = flowResults[index]?.flow
        if (!Array.isArray(flow) || !flow.length) return ''
        const last = flow[flow.length - 1]
        const pct = last.mainPct === null || last.mainPct === undefined ? '—' : `${Number(last.mainPct) > 0 ? '+' : ''}${Number(last.mainPct).toFixed(2)}%`
        return `${stock.name}(${stock.code}) ${last.date || ''} 主力净流入占比 ${pct}`
      })
      .filter(Boolean)
    const chipLines = focus
      .map(({ stock }, index) => {
        const chip = chipResults[index]?.chip
        if (!chip) return ''
        const profit = chip.profitRatio === null || chip.profitRatio === undefined ? '—' : `${Math.round(Number(chip.profitRatio) * 100)}%`
        return `${stock.name}(${stock.code}) 获利比例 ${profit} 平均成本 ${chip.avgCost ?? '—'} 90%成本区间 ${chip.cost90Low ?? '—'}-${chip.cost90High ?? '—'}`
      })
      .filter(Boolean)
    const signalLines = focus.flatMap(({ stock }, index) =>
      (signalResults[index]?.signals || []).slice(0, 3).map((item) => `${stock.name}：${item.label}${item.date ? `（${item.date}）` : ''}`),
    )
    const newsLines = rows
      .flatMap(({ stock, snapshot }) => (snapshot.news?.items || []).slice(0, 2).map((item) => `${stock.name}：${item.title}`))
      .slice(0, 12)
    const memory = state.taskMemory?.[task.id]
    const memoryText = memory?.summary
      ? `${memory.hhmm || ''} 上一轮：${String(memory.summary).slice(0, 200)}`
      : '无'
    return {
      indices: indices || '暂不可用',
      breadth: breadthText,
      stocks: stockLines.join('\n') || '暂无数据',
      news: newsLines.length ? newsLines.join('\n') : '暂无可达资讯',
      fundflow: flowLines.length ? flowLines.join('\n') : '暂无资金流数据',
      chip: chipLines.length ? chipLines.join('\n') : '暂无筹码数据',
      signals: signalLines.length ? signalLines.join('\n') : '暂无技术信号',
      memory: memoryText,
      regime: market?.regime || '未知',
      date: new Date().toLocaleDateString('zh-CN'),
      weekday: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date().getDay()],
      time: hhmm(),
    }
  }

  async function run(task, options = {}) {
    const templateId = task.promptTemplate || 'prompt-trader'
    const state = getState()
    const template = resolvePromptTemplate(state, templateId)
    const provider = task.provider || llm.defaultSelection()?.provider || ''
    const model = task.model || llm.defaultSelection()?.model || ''

    const data = await collect(task)
    if (data.empty) {
      return { quiet: true, trigger: 'quiet', title: task.name, summary: data.empty, output: data.empty }
    }

    const values = buildContext({ ...data, task })
    const system = String(task.system || template?.system || '').trim()
    const prompt = renderPrompt(task.prompt || template?.prompt || '', values)
    const text = await llm.complete({ provider, model, system, prompt })

    const now = new Date()
    const slot = hhmm(now)
    const title = `${task.name} · ${SLOT_LABEL[slot] || 'AI 播报'} ${slot}`
    const firstLine = text.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || ''
    const quiet = QUIET_PATTERN.test(firstLine) || QUIET_PATTERN.test(text.slice(0, 200))
    const summary = firstLine.replace(/^#+\s*/, '').slice(0, 120)
    const meta = `${values.date} ${values.weekday} ${slot} · ${provider}/${model} · 自选 ${data.rows.length} 只`

    if (quiet) {
      state.taskMemory = state.taskMemory || {}
      state.taskMemory[task.id] = { at: Date.now(), hhmm: slot, summary, provider, model }
      persist()
      return {
        quiet: true,
        trigger: 'quiet',
        title: `AI 盯盘 ${slot}`,
        summary: '本轮无新进展',
        output: text,
        sections: [],
      }
    }

    state.taskMemory = state.taskMemory || {}
    state.taskMemory[task.id] = { at: Date.now(), hhmm: slot, summary, provider, model }
    persist()

    const report = {
      title,
      summary,
      trigger: options.manual ? '手动触发' : '模型判断',
      output: text,
      pushText: `**${title}**\n\n${text}`,
      sections: [
        { heading: 'AI 播报', lines: text.split(/\r?\n/).slice(0, 80) },
        {
          heading: '数据快照',
          lines: [
            `指数：${values.indices}`,
            `涨跌家数：${values.breadth}`,
            `模型：${provider}/${model}`,
            `模板：${template?.name || templateId}`,
          ],
        },
      ],
    }
    report.html = renderLlmHtml({ title, text, meta, stamp: now.toLocaleString('zh-CN') })
    return report
  }

  return {
    id: 'llm-watch',
    label: 'AI 盯盘（大模型）',
    description:
      '把实时行情、板块与资讯交给大模型，按提示词模板输出可执行建议。模型与提示词可在每个任务里单独选择。',
    params: [
      {
        key: 'temperature',
        label: '模型温度',
        type: 'number',
        default: 0.4,
        placeholder: '0.0 - 1.0',
      },
    ],
    run,
  }
}
