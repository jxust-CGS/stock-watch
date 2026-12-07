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

const at = (hhmm, isoDay) => new Date(`${isoDay}T${hhmm}:00+08:00`)
const cases = [
  ['2026-12-02', '15:09', false],
  ['2026-12-02', '15:10', true],
  ['2026-12-02', '16:00', true],
  ['2026-12-02', '17:30', true],
  ['2026-12-02', '17:31', false],
  ['2026-12-05', '15:10', false], // 周六
]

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
