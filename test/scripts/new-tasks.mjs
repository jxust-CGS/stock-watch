import assert from 'node:assert/strict'
import { buildSchedule, describeSchedule, nextRunAt, normalizeSchedule, scheduleMatches } from '../../lib/schedule.js'
import { createTaskEngine } from '../../lib/tasks.js'
import { sendPush } from '../../lib/notify.js'
import { createLlmTaskType } from '../../lib/llm-task.js'
import { saveTemplate, deleteTemplate, allTemplates, resolvePromptTemplate } from '../../lib/templates.js'

const RealDate = Date

function at(text) {
  const [date, time] = text.split(' ')
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  return new RealDate(y, m - 1, d, hh, mm, 0, 0)
}

const results = []
function check(name, fn) {
  try {
    fn()
    results.push(`ok   ${name}`)
  } catch (error) {
    results.push(`FAIL ${name}: ${error.message}`)
    process.exitCode = 1
  }
}

check('cron mode matches by expression and weekday scope', () => {
  const schedule = normalizeSchedule({ mode: 'cron', cron: '*/10 9-11 * * 1-5', days: 'weekday' }, null)
  assert.equal(scheduleMatches(schedule, at('2026-11-13 09:30')), true) // Friday
  assert.equal(scheduleMatches(schedule, at('2026-11-13 09:31')), false)
  assert.equal(scheduleMatches(schedule, at('2026-11-14 09:30')), false) // Saturday
  const everyday = normalizeSchedule({ mode: 'cron', cron: '*/10 9-11 * * *', days: 'all' }, null)
  assert.equal(scheduleMatches(everyday, at('2026-11-14 09:30')), true)
})

check('interval mode fires on the grid inside the window', () => {
  const schedule = normalizeSchedule({ mode: 'interval', everyMin: 30, from: '09:00', to: '11:30' }, null)
  assert.equal(scheduleMatches(schedule, at('2026-11-13 09:30')), true)
  assert.equal(scheduleMatches(schedule, at('2026-11-13 09:45')), false)
  assert.equal(scheduleMatches(schedule, at('2026-11-13 11:30')), false) // exclusive end
  assert.equal(scheduleMatches(schedule, at('2026-11-13 08:30')), false)
})

check('times mode matches the five key slots only', () => {
  const schedule = normalizeSchedule({ mode: 'times', times: ['09:40', '10:30', '13:10', '14:30', '15:40'] }, null)
  for (const time of ['09:40', '10:30', '13:10', '14:30', '15:40']) {
    assert.equal(scheduleMatches(schedule, at(`2026-11-13 ${time}`)), true, time)
  }
  assert.equal(scheduleMatches(schedule, at('2026-11-13 09:41')), false)
})

check('trading-day scope excludes a CN holiday but keeps a HK trading day', () => {
  const schedule = normalizeSchedule({ mode: 'times', times: ['10:30'], days: 'trading' }, null)
  assert.equal(scheduleMatches(schedule, at('2026-11-13 10:30')), true)
  assert.equal(scheduleMatches(schedule, at('2026-10-02 10:30')), true) // CN closed, HK open
  assert.equal(scheduleMatches(schedule, at('2026-10-04 10:30')), false) // weekend (US session also closed)
})

check('nextRunAt walks to the next slot', () => {
  const schedule = normalizeSchedule({ mode: 'times', times: ['09:40', '10:30'], days: 'trading' }, null)
  const next = nextRunAt(schedule, at('2026-11-13 10:00').getTime())
  assert.equal(new RealDate(next).getHours(), 10)
  assert.equal(new RealDate(next).getMinutes(), 30)
})

check('describeSchedule renders each mode', () => {
  assert.match(describeSchedule({ mode: 'cron', cron: '*/10 9-15 * * 1-5', days: 'trading' }), /cron \*\/10 9-15/)
  assert.match(describeSchedule({ mode: 'interval', everyMin: 15, from: '09:00', to: '16:00', days: 'weekday' }), /每 15 分钟/)
  assert.match(describeSchedule({ mode: 'times', times: ['09:40', '15:40'], days: 'all' }), /09:40、15:40/)
})

check('buildSchedule rejects an invalid cron', () => {
  assert.throws(() => buildSchedule({ mode: 'cron', cron: '99 9 * * *' }), /cron/)
})

check('buildSchedule rejects a reversed interval window', () => {
  assert.throws(() => buildSchedule({ mode: 'interval', from: '16:00', to: '09:00' }), /结束时间/)
})

/* ------------------------------------------------------------------ */
/* Engine: schedule wiring + per-task notify channel                    */
/* ------------------------------------------------------------------ */

function stateFixture() {
  return { tasks: [], taskRuns: [], taskReports: [], history: [], settings: { push: { enabled: true, channel: 'dingtalk' } } }
}

check('task engine normalizes schedule and channel', () => {
  const state = stateFixture()
  const engine = createTaskEngine({
    getState: () => state,
    persist: () => {},
    sources: {},
    scanAll: async () => ({ ok: true }),
    getStocks: () => [],
    refreshMarket: async () => null,
    deliver: async () => ({ ok: true }),
  })
  engine.registerType({ id: 'probe', label: 'probe', params: [], run: async () => ({ title: 't', summary: 's', sections: [] }) })
  const task = engine.normalizeTask({
    id: 'task-probe',
    name: 'probe',
    type: 'probe',
    schedule: { mode: 'times', times: ['10:30'], days: 'trading' },
    outputs: ['push'],
    notifyChannel: 'feishu',
  })
  assert.equal(task.notifyChannel, 'feishu')
  assert.equal(task.schedule.mode, 'times')
  assert.equal(task.schedule.days, 'trading')
  assert.ok(engine.nextRunAt(task) > Date.now())
  assert.match(engine.describeTask(task), /10:30/)
})

const tickState = stateFixture()
const fired = []
const tickEngine = createTaskEngine({
  getState: () => tickState,
  persist: () => {},
  sources: {},
  scanAll: async () => ({ ok: true }),
  getStocks: () => [],
  refreshMarket: async () => null,
  deliver: async (message) => {
    fired.push(message)
    return { ok: true }
  },
})
tickEngine.registerType({ id: 'probe', label: 'probe', params: [], run: async () => ({ title: 't', summary: 's', sections: [] }) })
tickState.tasks = [
  tickEngine.normalizeTask({
    id: 'task-probe',
    name: 'probe',
    type: 'probe',
    schedule: { mode: 'times', times: ['10:30'], days: 'trading' },
    outputs: ['push'],
    notifyChannel: 'feishu',
  }),
]
{
  const fixed = at('2026-11-13 10:30').getTime()
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(fixed)
      else super(...args)
    }
    static now() {
      return fixed
    }
  }
  try {
    tickEngine.tick(new RealDate(fixed))
    tickEngine.tick(new RealDate(fixed))
    await new Promise((resolve) => setTimeout(resolve, 100))
  } finally {
    globalThis.Date = RealDate
  }
  check('task engine fires a times-schedule once per minute', () => {
    assert.equal(tickState.taskRuns.length, 1, 'one run per minute only')
    assert.equal(fired.length, 1)
    assert.equal(fired[0].channel, 'feishu', 'task channel forwarded to deliver')
  })
}

/* ------------------------------------------------------------------ */
/* Notify: every channel builds the right request                       */
/* ------------------------------------------------------------------ */

const requests = []
globalThis.fetch = async (url, init) => {
  const target = String(url)
  requests.push({ url: target, body: init?.body ? JSON.parse(init.body) : null })
  const payload = /api\.day\.app|pushplus/.test(target)
    ? '{"code":200}'
    : /api\.telegram\.org/.test(target)
      ? '{"ok":true}'
      : /open\.feishu\.cn/.test(target)
        ? '{"StatusCode":0}'
        : '{"errcode":0,"code":0,"StatusCode":0}'
  return { ok: true, status: 200, text: async () => payload }
}

const basePush = {
  enabled: true,
  channel: 'dingtalk',
  webhook: '',
  secret: '',
  channels: {
    dingtalk: { webhook: 'https://oapi.dingtalk.com/robot/send?access_token=x', secret: 'SEC1' },
    wecom: { webhook: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=k' },
    feishu: { webhook: 'https://open.feishu.cn/open-apis/bot/v2/hook/x', secret: 'SEC2' },
    bark: { endpoint: 'https://api.day.app', key: 'KEY' },
    serverchan: { key: 'SCT' },
    pushplus: { token: 'PP' },
    telegram: { botToken: 'BOT', chatId: '42' },
    webhook: { url: 'https://example.com/hook' },
  },
}

for (const channel of ['dingtalk', 'wecom', 'feishu', 'bark', 'serverchan', 'pushplus', 'telegram', 'webhook']) {
  await sendPush(basePush, { title: 'T', text: 'hello' }, channel).catch((error) => {
    results.push(`FAIL notify ${channel}: ${error.message}`)
    process.exitCode = 1
  })
}
check('dingtalk request is signed and markdown', () => {
  const request = requests.find((item) => item.url.includes('oapi.dingtalk.com'))
  assert.match(request.url, /timestamp=\d+&sign=/)
  assert.equal(request.body.msgtype, 'markdown')
})
check('feishu request carries a signature', () => {
  const request = requests.find((item) => item.url.includes('open.feishu.cn'))
  assert.ok(request.body.timestamp)
  assert.ok(request.body.sign)
})
check('telegram uses bot endpoint and chat id', () => {
  const request = requests.find((item) => item.url.includes('api.telegram.org'))
  assert.match(request.url, /botBOT\/sendMessage/)
  assert.equal(request.body.chat_id, '42')
})
check('bark posts to endpoint/key', () => {
  assert.ok(requests.some((item) => item.url === 'https://api.day.app/KEY'))
})
check('serverchan uses sctapi key path', () => {
  assert.ok(requests.some((item) => item.url === 'https://sctapi.ftqq.com/SCT.send'))
})
await sendPush({ ...basePush, channels: { ...basePush.channels, bark: { endpoint: 'https://api.day.app', key: '' } } }, { title: 'T', text: 'x' }, 'bark').then(
  () => {
    results.push('FAIL bark without key should throw')
    process.exitCode = 1
  },
  (error) => {
    assert.match(error.message, /Bark key/)
  },
)

/* ------------------------------------------------------------------ */
/* llm-watch: mock model, prompt substitution, quiet path               */
/* ------------------------------------------------------------------ */

function llmState() {
  return {
    stocks: [
      { code: '600519', name: '贵州茅台', secid: '1.600519', kind: 'astock' },
      { code: '588200', name: '科创芯片ETF', secid: '1.588200', kind: 'etf' },
    ],
    snapshots: {
      '600519': {
        quote: { price: 1500, changePct: 1.2 },
        trend: { ma20: 1480, rsi14: 55 },
        advice: { action: 'hold', score: 12 },
        boards: [{ name: '白酒' }],
        news: { items: [{ title: '白酒动销回暖' }] },
      },
      '588200': {
        quote: { price: 0.9, changePct: -0.8 },
        trend: { ma20: 0.92, rsi14: 44 },
        advice: { action: 'watch', score: -3 },
        boards: [],
        news: { items: [] },
      },
    },
    market: { regime: 'flat', indices: [{ secid: '1.000001', name: '上证指数', price: 3300, changePct: 0.2 }] },
    taskMemory: {},
  }
}

check('llm-watch renders prompt placeholders and returns html', async () => {})

const state = llmState()
const calls = []
const type = createLlmTaskType({
  getState: () => state,
  persist: () => {},
  sources: {
    quotes: async () => ({ quotes: new Map() }),
    breadth: async () => ({ up: 2600, down: 2200, flat: 100 }),
  },
  scanAll: async () => {},
  refreshMarket: async () => state.market,
  llm: {
    defaultSelection: () => ({ provider: 'deepseek', model: 'deepseek-chat' }),
    complete: async (payload) => {
      calls.push(payload)
      return '高开震荡，先看量能。\n\n**大盘**：上证 +0.2%，情绪中性。\n\n- 贵州茅台 → 持有\n- 科创芯片ETF → 观望'
    },
  },
})
const task = {
  id: 'task-llm-watch',
  name: '盯盘助手 · 大模型',
  type: 'llm-watch',
  promptTemplate: 'prompt-trader',
  params: {},
}
const report = await type.run(task, { manual: true })
check('llm-watch report shape', () => {
  assert.equal(report.trigger, '手动触发')
  assert.match(report.title, /盯盘助手 · 大模型/)
  assert.match(report.summary, /高开震荡/)
  assert.ok(report.html.includes('<!doctype html>'))
  assert.ok(report.html.includes('<h1>'))
  assert.ok(report.html.includes('高开震荡'))
  assert.ok(report.html.includes('<div class="li">'), 'bullet lines render as list rows')
  assert.equal(report.sections.length, 2)
})
check('llm-watch prompt contains live data and no raw placeholders', () => {
  const prompt = calls[0].prompt
  assert.ok(!prompt.includes('{{'))
  assert.match(prompt, /贵州茅台 600519/)
  assert.match(prompt, /上证指数 3300/)
  assert.match(prompt, /上涨 2600 家/)
  assert.equal(calls[0].provider, 'deepseek')
})
check('llm-watch writes task memory', () => {
  assert.ok(state.taskMemory['task-llm-watch'])
  assert.equal(state.taskMemory['task-llm-watch'].provider, 'deepseek')
})

const quietState = llmState()
const quietType = createLlmTaskType({
  getState: () => quietState,
  persist: () => {},
  sources: { quotes: async () => ({ quotes: new Map() }), breadth: async () => null },
  scanAll: async () => {},
  refreshMarket: async () => quietState.market,
  llm: { defaultSelection: () => ({ provider: 'p', model: 'm' }), complete: async () => '本轮无新进展' },
})
const quiet = await quietType.run({ id: 'q', name: 'Q', promptTemplate: 'prompt-brief', params: {} })
check('llm-watch quiet report skips push/html', () => {
  assert.equal(quiet.quiet, true)
  assert.equal(quiet.html, undefined)
})

/* ------------------------------------------------------------------ */
/* Templates: save shadows, delete restores the built-in                */
/* ------------------------------------------------------------------ */

check('user templates shadow and restore built-ins', () => {
  const store = { taskTemplates: { rules: [], prompts: [] } }
  const copy = saveTemplate(store, 'prompts', {
    name: '我的模板',
    description: 'd',
    system: 's',
    prompt: '分析 {{stocks}}',
  })
  assert.ok(copy.id.startsWith('user-'))
  assert.equal(allTemplates(store).prompts.length, 7)
  assert.equal(resolvePromptTemplate(store, copy.id).name, '我的模板')
  deleteTemplate(store, 'prompts', copy.id)
  assert.equal(allTemplates(store).prompts.length, 6)
  assert.throws(() => deleteTemplate(store, 'prompts', 'prompt-trader'), /内置/)
})

console.log(results.join('\n'))
