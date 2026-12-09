import { createTaskEngine } from '../../lib/tasks.js'

// 只验证调度语义：times 模式能否命中多个时间点、交易日过滤是否生效
const fake = {
  getState: () => ({ tasks: [] }),
  persist: () => {},
  sources: {},
  scanAll: async () => {},
  getStocks: () => [],
  refreshMarket: async () => {},
  deliver: async () => ({ ok: true }),
}

const engine = createTaskEngine(fake)
// 真实插件里 pick-screen / pick-track 由 index.js 注册；这里补一个最小类型，
// 否则 normalizeTask() 认不出类型会回退成 stock-analysis（只是内置默认类型）。
engine.registerType({
  id: 'pick-screen',
  label: '盘后选股',
  description: '按启用的选股规则跑一批',
  params: [],
  run: async () => ({}),
})
const task = engine.normalizeTask({
  id: 'task-pick-screen',
  name: '盘后选股',
  type: 'pick-screen',
  cron: '10 15 * * 1-5',
  schedule: { mode: 'times', times: ['15:10', '16:00', '17:30'], days: 'trading' },
  outputs: ['panel', 'push'],
  enabled: true,
})

console.log('type kept  :', task.type)
console.log('schedule   :', engine.describeTask(task))
console.log('next       :', engine.nextRunAt(task) ? new Date(engine.nextRunAt(task)).toISOString() : 'none')

// 调度语义是「本机墙钟时间」（lib/schedule.js 用 getHours/getMinutes/getDay），
// 所以这里必须用本地时间构造。写死 +08:00 会让 15:10 在 UTC 的 CI 上变成
// 07:10Z，三个正例全部落空（历史 CI 失败即此因）。
const at = (hhmm, isoDay) => {
  const [year, month, day] = isoDay.split('-').map(Number)
  const [hour, minute] = hhmm.split(':').map(Number)
  return new Date(year, month - 1, day, hour, minute, 0, 0)
}
const cases = [
  ['2026-12-02', '15:09', false],
  ['2026-12-02', '15:10', true],
  ['2026-12-02', '16:00', true],
  ['2026-12-02', '17:30', true],
  ['2026-12-02', '17:31', false],
  ['2026-12-05', '15:10', false], // 周六
]

if (task.type !== 'pick-screen') {
  console.log(`FAIL task.type expect=pick-screen got=${task.type}`)
  process.exit(1)
}
console.log(`PASS task.type = ${task.type}`)

const schedule = task.schedule
let ok = 0
let fail = 0
for (const [day, time, expected] of cases) {
  const { scheduleMatches } = await import('../../lib/schedule.js')
  const got = scheduleMatches(schedule, at(time, day))
  const pass = got === expected
  if (pass) ok += 1
  else fail += 1
  console.log(`${pass ? 'PASS' : 'FAIL'} ${day} ${time} expect=${expected} got=${got}`)
}
console.log(`${ok} passed, ${fail} failed`)
if (fail) process.exit(1)
