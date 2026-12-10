/**
 * 「盯盘助手」任务类型。
 *
 * 复刻 WorkBuddy 盯盘助手的节拍：交易时段内按关键时点做完整播报，其余时间
 * 只做轻量巡检，比较上一轮快照，触发阈值才推送。没有 LLM 参与，输出由行情
 * 与既有建议引擎拼装，因此结果可复现、可回看。
 */

import { isUsMarketOpen } from './calendar.js'

const ACTION_LABEL = { add: '加仓', hold: '持有', watch: '观望', flat: '平盘', trim: '减仓', avoid: '回避' }
const ACTION_EMOJI = { add: '🟢', hold: '⚪', watch: '🟡', flat: '⚪', trim: '🔴', avoid: '⛔' }
const REGIME_LABEL = { strong: '强势', up: '偏强', flat: '震荡', down: '偏弱', weak: '弱势' }

const SLOT_LABEL = {
  '09:40': '开盘激进提示',
  '10:30': '冷静分析',
  '13:10': '午后盯防',
  '14:30': 'A股尾盘决战',
  '15:40': '港股尾盘决战',
}

const SLOT_HINT = {
  '09:40': '看跳空方向与首 10 分钟量能，先手只给强势票。',
  '10:30': '早盘脉冲多为诱多，量能不配合就不追。',
  '13:10': '港股午后先动，留意板块轮动与自选异动。',
  '14:30': 'A股尾盘 30 分钟定去留，弱票不隔夜。',
  '15:40': '港股尾盘了结或持仓过夜，跨境 ETF 注意溢价。',
}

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
const INDEX_SECIDS = Object.keys(INDEX_NAMES)

const A_HOURS = [
  [9 * 60 + 30, 11 * 60 + 30],
  [13 * 60, 15 * 60],
]
const HK_HOURS = [
  [9 * 60 + 30, 12 * 60],
  [13 * 60, 16 * 60],
]

const DISCIPLINE = 'A股 T+1，港股、美股与跨境 ETF 可 T+0；关键位放量失守先减仓，尾盘不追高。'

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : null)
const fmt = (value, digits = 2) => (num(value) === null ? '—' : num(value).toFixed(digits))
const pct = (value) => (num(value) === null ? '—' : `${num(value) > 0 ? '+' : ''}${num(value).toFixed(2)}%`)
const signed = (value) => `${value > 0 ? '+' : ''}${value.toFixed(2)}pp`
const round2 = (value) => Math.round(value * 100) / 100
const pad = (value) => String(value).padStart(2, '0')

function hhmm(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function minutesOf(date) {
  return date.getHours() * 60 + date.getMinutes()
}

function within(minutes, windows) {
  return windows.some(([start, end]) => minutes >= start && minutes <= end)
}

function parseTimes(text) {
  return String(text || '')
    .split(/[\s,，、;；]+/)
    .map((token) => token.trim())
    .filter((token) => /^\d{1,2}:\d{2}$/.test(token))
    .map((token) => {
      const [hour, minute] = token.split(':')
      return `${pad(hour)}:${pad(minute)}`
    })
}

function slotFor(times, date) {
  const current = minutesOf(date)
  return times.find((token) => {
    const [hour, minute] = token.split(':').map(Number)
    return Math.abs(hour * 60 + minute - current) <= 1
  })
}

function reasonOf(advice) {
  if (!advice) return '等待首次扫描'
  const text = advice.summary || advice.reasons?.[0]?.zh || ''
  return String(text).replace(/\s+/g, ' ').slice(0, 42) || '信号中性'
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function renderHtml(payload) {
  const { title, summary, rows, triggers, at } = payload
  const banner = payload.regime === 'strong' || payload.regime === 'up' ? '#2fbf71' : payload.regime === 'down' || payload.regime === 'weak' ? '#e5484d' : '#e0a92e'
  const cards = rows
    .map((row) => {
      const color = row.action === 'add' ? '#2fbf71' : row.action === 'trim' || row.action === 'avoid' ? '#e5484d' : '#e0a92e'
      return `<article class="card" style="border-left-color:${color}">
  <header><span class="name">${escapeHtml(row.name)}</span><span class="code">${escapeHtml(row.code)}</span>
  <span class="pct" style="color:${num(row.pct) >= 0 ? '#e5484d' : '#2fbf71'}">${escapeHtml(pct(row.pct))}</span></header>
  <div class="price">${escapeHtml(fmt(row.price))} · <b>${escapeHtml(ACTION_LABEL[row.action] || row.action)}</b>${row.delta === null ? '' : ` · 较上轮 ${escapeHtml(signed(row.delta))}`}</div>
  <p>${escapeHtml(row.reason)}</p>
</article>`
    })
    .join('\n')
  const triggerLine = triggers.length ? `<p class="trigger">触发：${escapeHtml(triggers.join('；'))}</p>` : ''
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
:root{color-scheme:dark}
body{margin:0;background:#1a1a2e;color:#e8e8f0;font:14px/1.65 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
.wrap{max-width:820px;margin:0 auto;padding:28px 20px 40px}
h1{font-size:20px;margin:0 0 6px}
.banner{border-left:4px solid ${banner};background:#20203a;border-radius:10px;padding:14px 16px;margin:16px 0 20px}
.banner .summary{font-size:15px;font-weight:600}
.banner .sub{color:#9a9ab5;margin-top:4px}
.card{background:#20203a;border:1px solid #2e2e4d;border-left:4px solid #888;border-radius:10px;padding:12px 14px;margin:10px 0}
.card header{display:flex;gap:8px;align-items:baseline}
.card .name{font-weight:600}
.card .code{color:#9a9ab5;font-variant-numeric:tabular-nums}
.card .pct{margin-left:auto;font-weight:600;font-variant-numeric:tabular-nums}
.card .price{color:#c9c9dd;margin-top:4px;font-variant-numeric:tabular-nums}
.card p{margin:6px 0 0;color:#b9b9d0}
.trigger{color:#f2b544;margin:14px 0 0}
.discipline{background:#20203a;border:1px dashed #3a3a5c;border-radius:10px;padding:12px 14px;margin-top:18px;color:#b9b9d0}
footer{margin-top:18px;color:#7a7a96;font-size:12px}
</style></head>
<body><div class="wrap">
<h1>${escapeHtml(title)}</h1>
<div class="banner"><div class="summary">${escapeHtml(summary)}</div><div class="sub">${escapeHtml(REGIME_LABEL[payload.regime] || '—')} · 情绪 ${escapeHtml(payload.score)} ${payload.breadth ? `· 涨 ${payload.breadth.up} / 跌 ${payload.breadth.down}` : ''}</div></div>
${cards}
${triggerLine}
<div class="discipline">🧭 ${escapeHtml(DISCIPLINE)}</div>
<footer>生成于 ${escapeHtml(new Date(at).toLocaleString())} · 数据来自公开行情 · 仅供参考，不构成投资建议</footer>
</div></body></html>`
}

/**
 * @param {object} deps
 * @param {() => any} deps.getState
 * @param {() => void} deps.persist
 * @param {object} deps.sources
 * @param {(reason: string, options?: object) => Promise<any>} deps.scanAll
 */
export function createIntradayType(deps) {
  const { getState, persist, sources, scanAll } = deps

  async function run(task, options = {}) {
    const state = getState()
    const now = new Date()
    const hh = hhmm(now)
    const minutes = minutesOf(now)
    const manual = options.manual === true
    const weekday = now.getDay() !== 0 && now.getDay() !== 6
    const aOpen = weekday && within(minutes, A_HOURS)
    const hkOpen = weekday && within(minutes, HK_HOURS)
    const usOpen = isUsMarketOpen(now)
    const times = parseTimes(task.params?.times) 
    const keySlot = slotFor(times.length ? times : Object.keys(SLOT_LABEL), now)
    const jumpPct = Math.max(0.2, num(task.params?.jumpPct) ?? 1.5)
    const indexPct = Math.max(0.2, num(task.params?.indexPct) ?? 1)

    if ((state.stocks || []).length === 0) {
      return { quiet: true, title: `盯盘助手 ${hh}`, summary: '自选为空', trigger: 'empty', sections: [], output: `${hh} 自选为空，未执行巡检。` }
    }

    if (!aOpen && !hkOpen && !usOpen && !manual) {
      return {
        quiet: true,
        title: `盯盘助手 ${hh}`,
        summary: '非交易时段',
        trigger: 'closed',
        sections: [],
        output: `${hh} 非交易时段（A股 09:30-11:30 / 13:00-15:00，港股 09:30-12:00 / 13:00-16:00，美股美东 09:30-16:00），本轮无新进展。`,
      }
    }

    const list = (state.stocks || []).filter((stock) =>
      manual ? true : stock.kind === 'us' ? usOpen : stock.kind === 'hk' ? hkOpen : aOpen,
    )
    if (list.length === 0) {
      return {
        quiet: true,
        title: `盯盘助手 ${hh}`,
        summary: '自选标的均已收盘',
        trigger: 'closed',
        sections: [],
        output: `${hh} 自选中的标的当前均不在交易时段，本轮无新进展。`,
      }
    }

    const [quoteResult, indexMap, breadth] = await Promise.all([
      sources.quotes(list).catch((error) => ({ quotes: new Map(), missing: list.map((stock) => stock.code), errors: [error.message] })),
      sources.indices(INDEX_SECIDS).catch(() => new Map()),
      typeof sources.breadth === 'function' ? sources.breadth().catch(() => null) : Promise.resolve(null),
    ])

    const isKey = Boolean(keySlot)
    const shouldRefresh = (isKey || manual) && task.params?.scanOnKey !== false
    if (shouldRefresh) await scanAll('task').catch(() => {})

    const previous = (state.taskMemory || {})[task.id] || null
    const rows = list.map((stock) => {
      const live = quoteResult.quotes.get(stock.code) || null
      const snapshot = state.snapshots?.[stock.code] || {}
      const quote = live || snapshot.quote || null
      const advice = snapshot.advice || null
      const action = advice?.action || 'watch'
      const prevPct = num(previous?.quotes?.[stock.code]?.pct)
      const changePct = num(quote?.changePct)
      const delta = changePct !== null && prevPct !== null ? round2(changePct - prevPct) : null
      return {
        code: stock.code,
        name: quote?.name || snapshot.name || stock.name,
        kind: stock.kind,
        price: num(quote?.price),
        pct: changePct,
        action,
        reason: reasonOf(advice),
        delta,
      }
    })

    const quoted = rows.filter((row) => row.pct !== null)
    const triggers = []
    for (const row of quoted) {
      if (row.delta !== null && Math.abs(row.delta) >= jumpPct) {
        triggers.push(`${row.name} 较上轮 ${signed(row.delta)}`)
      }
      if (row.pct !== null && Math.abs(row.pct) >= 9.8 && row.kind !== 'hk' && row.kind !== 'us') {
        triggers.push(`${row.name} ${row.pct > 0 ? '涨停' : '跌停'}`)
      }
    }
    for (const [secid, quote] of indexMap) {
      const prevPct = num(previous?.indices?.[secid])
      const current = num(quote?.changePct)
      if (prevPct !== null && current !== null && Math.abs(current - prevPct) >= indexPct) {
        triggers.push(`${INDEX_NAMES[secid] || quote?.name || secid} 单轮 ${signed(current - prevPct)}`)
      }
    }
    if (breadth && previous?.breadth?.total > 300 && breadth.total > 300) {
      const before = previous.breadth.up / previous.breadth.total
      const after = breadth.up / breadth.total
      if (Math.abs(after - before) >= 0.15) {
        triggers.push(`涨跌家数骤变（涨 ${breadth.up} / 跌 ${breadth.down}）`)
      }
    }

    const full = manual || isKey || triggers.length > 0
    const memory = {
      at: now.getTime(),
      hhmm: hh,
      quotes: Object.fromEntries(quoted.map((row) => [row.code, { pct: row.pct, price: row.price }])),
      indices: Object.fromEntries([...indexMap].map(([secid, quote]) => [secid, num(quote?.changePct)])),
      breadth: breadth ? { up: breadth.up, down: breadth.down, total: breadth.total } : null,
    }
    if (quoted.length > 0) {
      state.taskMemory = state.taskMemory || {}
      state.taskMemory[task.id] = memory
      persist()
    }

    if (!full) {
      const widest = quoted.reduce((best, row) => (Math.abs(row.delta ?? 0) > Math.abs(best.delta ?? 0) ? row : best), quoted[0])
      return {
        quiet: true,
        title: `盯盘助手 ${hh}`,
        summary: '本轮无新进展',
        trigger: 'quiet',
        sections: [],
        output: `${hh} 本轮无新进展：未到关键时点，也未触发阈值（${quoted.length} 只报价${widest?.delta != null ? `，最大单轮 ${signed(widest.delta)}（${widest.name}）` : ''}）。`,
      }
    }

    if (quoted.length === 0) {
      return {
        quiet: false,
        title: `盯盘助手 ${hh}`,
        summary: '行情暂不可用',
        trigger: 'error',
        sections: [{ heading: '状态', lines: ['数据源暂时不可用，请检查网络或「数据通道」设置。'] }],
        output: `${hh} 行情暂不可用：${(quoteResult.errors || []).slice(0, 3).join('；') || '无报价返回'}`,
      }
    }

    const regime = state.market?.regime || null
    const sh = [...indexMap].find(([secid]) => secid === '1.000001')?.[1]
    const hkTech = [...indexMap].find(([secid]) => secid === '124.HSTECH')?.[1]
    const indexLines = [...indexMap].map(([secid, quote]) => {
      const prevPct = num(previous?.indices?.[secid])
      const delta = prevPct !== null && num(quote?.changePct) !== null ? round2(num(quote.changePct) - prevPct) : null
      return `${INDEX_NAMES[secid] || quote?.name || secid} ${fmt(quote?.price)} ${pct(quote?.changePct)}${delta === null ? '' : `（${signed(delta)}）`}`
    })
    const sessionLine = `A股 ${aOpen ? '交易中' : '已收盘'} · 港股 ${hkOpen ? '交易中' : '已收盘'} · 美股 ${usOpen ? '交易中' : '已收盘'}`
    const breadthLine = breadth ? `涨 ${breadth.up} · 跌 ${breadth.down} · 平 ${breadth.flat}` : '涨跌家数：暂不可用'
    const summaryParts = [
      REGIME_LABEL[regime] || '情绪未知',
      `上证 ${pct(sh?.changePct)}`,
      `恒科 ${pct(hkTech?.changePct)}`,
    ]
    if (keySlot) summaryParts.push(SLOT_LABEL[keySlot])
    else if (triggers.length > 0) summaryParts.push(`异动 ${triggers.length} 项`)
    const summary = summaryParts.join(' · ')

    const rowLines = rows.map((row) => {
      const deltaText = row.delta === null ? '' : `（较上轮 ${signed(row.delta)}）`
      const closed = (row.kind === 'us' && !usOpen) || (row.kind === 'hk' && !hkOpen) || (row.kind !== 'hk' && row.kind !== 'us' && !aOpen)
      return `${ACTION_EMOJI[row.action] || '⚪'} ${row.name} ${row.code} ${fmt(row.price)} ${pct(row.pct)}${deltaText} · ${ACTION_LABEL[row.action] || row.action}${closed ? '（已收盘）' : ''} — ${row.reason}`
    })

    const sections = [
      { heading: '大盘', lines: [sessionLine, `${REGIME_LABEL[regime] || '—'} · 情绪 ${state.market?.score ?? '—'}`, breadthLine, ...indexLines] },
      { heading: '自选', lines: rowLines },
    ]
    if (triggers.length > 0) sections.push({ heading: '触发', lines: triggers.slice(0, 8) })
    if (keySlot) sections.push({ heading: '节奏', lines: [SLOT_HINT[keySlot] || ''] })
    sections.push({ heading: '纪律', lines: [DISCIPLINE] })

    const title = `盯盘播报 · ${keySlot ? SLOT_LABEL[keySlot] : '盘中异动'} ${hh}`
    const pushText = [
      `## ${title}`,
      `📊 ${summary}`,
      ...rows.map((row) => {
        const deltaText = row.delta === null ? '' : `（${signed(row.delta)}）`
        return `${ACTION_EMOJI[row.action] || '⚪'} ${row.name}(${row.code}) ${pct(row.pct)}${deltaText} · **${ACTION_LABEL[row.action] || row.action}** — ${row.reason}`
      }),
      triggers.length ? `⚠️ ${triggers.slice(0, 6).join('；')}` : '',
      `🧭 ${DISCIPLINE}`,
    ]
      .filter(Boolean)
      .join('\n')

    const html = renderHtml({
      title,
      summary,
      regime,
      score: state.market?.score ?? '—',
      breadth: breadth ? { up: breadth.up, down: breadth.down } : null,
      rows: rows.map((row) => ({ ...row })),
      triggers,
      at: now.getTime(),
    })

    return {
      title,
      summary,
      trigger: keySlot ? `关键时点 ${keySlot}` : manual ? '手动触发' : '异动触发',
      decisions: rows.map(({ code, name, kind, price, action }) => ({ code, name, kind, price, action })),
      pushText,
      html,
      sections,
    }
  }

  return {
    id: 'intraday-watch',
    label: '盯盘助手',
    description: '交易时段按关键时点播报（09:40/10:30/13:10/14:30/15:40），其余时间巡检异动；输出大盘、自选建议与纪律',
    params: [
      { key: 'times', label: '关键时点', type: 'text', default: '09:40,10:30,13:10,14:30,15:40', placeholder: '09:40,10:30' },
      { key: 'jumpPct', label: '个股异动阈值%', type: 'number', default: 1.5 },
      { key: 'indexPct', label: '指数异动阈值%', type: 'number', default: 1 },
      { key: 'scanOnKey', label: '关键时点全量刷新', type: 'boolean', default: true },
    ],
    run,
  }
}

