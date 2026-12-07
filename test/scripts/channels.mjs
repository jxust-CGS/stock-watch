import http from 'node:http'

const BASE = 'http://127.0.0.1:55855/stock-watch/api'
const H = { 'x-stock-watch': '1', 'content-type': 'application/json' }
const api = async (path, body) => {
  const res = await fetch(BASE + path, body === undefined ? { headers: H } : { method: 'POST', headers: H, body: JSON.stringify(body) })
  const json = await res.json()
  if (!json.ok) throw new Error(`${path}: ${json.error}`)
  return json.data
}

let mode = 'ok'
const server = http.createServer((req, res) => {
  let body = ''
  req.on('data', (c) => (body += c))
  req.on('end', () => {
    if (mode === 'ok') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('{"errcode":0}')
    } else {
      res.writeHead(500, { 'content-type': 'text/plain' })
      res.end('boom')
    }
  })
})
await new Promise((resolve) => server.listen(18099, '127.0.0.1', resolve))

const log = (...args) => console.log(...args)
let failures = 0
const check = (label, cond, extra = '') => {
  log(`${cond ? 'PASS' : 'FAIL'} ${label}${extra ? ' :: ' + extra : ''}`)
  if (!cond) failures += 1
}

try {
  // 1. saved but untested
  await api('/push', { enabled: true, channel: 'webhook', channels: { webhook: { url: 'http://127.0.0.1:18099/hook' } } })
  let state = await api('/state')
  check('saved channel is untested', state.settings.push.channels.webhook.verified === false)

  // 2. successful test verifies it
  const ok = await api('/push/test', { channel: 'webhook' })
  check('test succeeds', ok.result.ok === true, JSON.stringify(ok.result?.error || ''))
  check('result carries verified', ok.result.verified === true)
  state = await api('/state')
  const cfg = state.settings.push.channels.webhook
  check('state marks verified', cfg.verified === true, `testedAt=${cfg.testedAt}`)
  check('verified list visible', Boolean(cfg.testedAt))

  // 3. task may select the verified channel
  const tasks = (await api('/tasks')).tasks
  const task = tasks.find((t) => t.id === 'task-intraday-watch')
  task.notifyChannel = 'webhook'
  if (!task.outputs.includes('push')) task.outputs = [...task.outputs, 'push']
  const saved = await api('/tasks/save', { task })
  check('task saves with verified channel', saved.saved?.notifyChannel === 'webhook', saved.saved?.notifyChannel)

  const runOk = await api('/tasks/run', { id: task.id })
  check('run pushes through verified channel', runOk.taskResult?.run?.outputs?.push === true, JSON.stringify(runOk.taskResult?.run?.outputs || {}))

  // 4. failure flips verification off and blocks task selection
  mode = 'fail'
  const bad = await api('/push/test', { channel: 'webhook' })
  check('failed test reported', bad.result.ok === false)
  state = await api('/state')
  check('state marks unverified', state.settings.push.channels.webhook.verified === false, state.settings.push.channels.webhook.testError)
  let rejected = ''
  try {
    await api('/tasks/save', { task })
  } catch (error) {
    rejected = error.message
  }
  check('unverified channel rejected by task save', /未通过测试/.test(rejected), rejected)

  const runBad = await api('/tasks/run', { id: task.id })
  const badOutputs = runBad.taskResult?.run?.outputs || {}
  check('run no longer pushes', badOutputs.push !== true && /未通过测试/.test(String(badOutputs.pushError || '')), String(badOutputs.pushError || JSON.stringify(badOutputs)))

  // 5. editing config invalidates verification
  await api('/push', { channels: { webhook: { url: 'http://127.0.0.1:18099/hook2' } } })
  state = await api('/state')
  check('config change invalidates', state.settings.push.channels.webhook.verified === false)

  // cleanup
  const current = (await api('/tasks')).tasks.find((t) => t.id === 'task-intraday-watch')
  current.notifyChannel = ''
  await api('/tasks/save', { task: current })
  await api('/push', { enabled: false, channels: { webhook: { url: null } } })
  log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL CHECKS PASS')
} finally {
  server.close()
}
process.exit(failures ? 1 : 0)
