/**
 * Browser bridge for Eastmoney personal lists.
 *
 * Eastmoney has no public OAuth, so the plugin launches the local Edge/Chrome
 * over CDP and the user signs in with a QR code in that window. Once `ut` and
 * `ct` appear in the browser cookie jar, the cookies are copied into a normal
 * server-side call (the myfavor gateway accepts it with the quote page's
 * Referer/Origin headers).
 */

import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { fetchEastmoneyAccount } from './eastmoney-account.js'

const EDGE_CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
]
const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
]
const HOME_URL = 'https://quote.eastmoney.com/zixuan/'
const CDP_TIMEOUT = 15_000

function pickBrowser() {
  const override = String(process.env.SW_BROWSER || '').trim()
  if (override) {
    const path = resolve(override)
    if (existsSync(path)) return path
  }
  for (const path of [...EDGE_CANDIDATES, ...CHROME_CANDIDATES]) {
    if (existsSync(path)) return path
  }
  return ''
}

function delay(ms) {
  return new Promise((done) => setTimeout(done, ms))
}

async function cdpJson(port, path, timeout = 4000) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    signal: AbortSignal.timeout(timeout),
  })
  if (!response.ok) throw new Error(`CDP HTTP ${response.status}`)
  return response.json()
}

async function cdpEvalOnce(port, expression) {
  const targets = await cdpJson(port, '/json/list')
  const pages = targets.filter((item) => item.type === 'page')
  const page = pages.find((item) => /eastmoney\.com/.test(item.url))
  if (!page || !page.webSocketDebuggerUrl) throw new Error('没有可用的东财页面')

  return new Promise((resolveCall, rejectCall) => {
    const socket = new WebSocket(page.webSocketDebuggerUrl)
    const timer = setTimeout(() => {
      try {
        socket.close()
      } catch {
        /* ignore */
      }
      rejectCall(new Error('浏览器响应超时'))
    }, CDP_TIMEOUT)
    const callId = 1
    socket.onopen = () => {
      socket.send(
        JSON.stringify({
          id: callId,
          method: 'Runtime.evaluate',
          params: { expression, awaitPromise: true, returnByValue: true, userGesture: true },
        }),
      )
    }
    socket.onerror = () => {
      clearTimeout(timer)
      rejectCall(new Error('无法连接浏览器调试端口'))
    }
    socket.onmessage = (event) => {
      let message
      try {
        message = JSON.parse(String(event.data))
      } catch {
        return
      }
      if (message.id !== callId) return
      clearTimeout(timer)
      try {
        socket.close()
      } catch {
        /* ignore */
      }
      if (message.error) {
        rejectCall(new Error(message.error.message || '浏览器执行失败'))
        return
      }
      const result = message.result?.result
      if (result?.subtype === 'error') {
        rejectCall(new Error(result.description || '页面脚本报错'))
        return
      }
      resolveCall(result?.value)
    }
  })
}

async function cdpEval(port, expression) {
  let last = null
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      return await cdpEvalOnce(port, expression)
    } catch (error) {
      last = error
      if (!/Execution context|Cannot find context|响应超时|没有可用的页面/.test(error.message)) throw error
      await delay(700)
    }
  }
  throw last
}

async function cdpCookies(port) {
  const targets = await cdpJson(port, '/json/list')
  const pages = targets.filter((item) => item.type === 'page')
  const page = pages.find((item) => /eastmoney\.com/.test(item.url)) || pages[0]
  if (!page || !page.webSocketDebuggerUrl) throw new Error('没有可用的东财页面')

  return new Promise((resolveCall, rejectCall) => {
    const socket = new WebSocket(page.webSocketDebuggerUrl)
    const timer = setTimeout(() => {
      try {
        socket.close()
      } catch {
        /* ignore */
      }
      rejectCall(new Error('读取浏览器 Cookie 超时'))
    }, CDP_TIMEOUT)
    socket.onopen = () => {
      socket.send(JSON.stringify({ id: 1, method: 'Network.getAllCookies', params: {} }))
    }
    socket.onerror = () => {
      clearTimeout(timer)
      rejectCall(new Error('无法连接浏览器调试端口'))
    }
    socket.onmessage = (event) => {
      let message
      try {
        message = JSON.parse(String(event.data))
      } catch {
        return
      }
      if (message.id !== 1) return
      clearTimeout(timer)
      try {
        socket.close()
      } catch {
        /* ignore */
      }
      if (message.error) {
        rejectCall(new Error(message.error.message || '读取 Cookie 失败'))
        return
      }
      const list = Array.isArray(message.result?.cookies) ? message.result.cookies : []
      resolveCall(
        list
          .filter((item) => /eastmoney\.com/.test(String(item.domain || '')))
          .map((item) => `${item.name}=${item.value}`)
          .join('; '),
      )
    }
  })
}

export function createEastmoneyBrowser({ dir }) {
  let child = null
  let port = 0
  let profileDir = ''
  let starting = null

  const userDataDir = () => resolve(join(dir, 'browser-profile'))
  const portFile = () => resolve(join(dir, 'browser-port.json'))

  async function adopt() {
    if (child && port) return true
    const accept = async (savedPort) => {
      const version = await cdpJson(savedPort, '/json/version', 1500)
      if (!version?.webSocketDebuggerUrl) return false
      const targets = await cdpJson(savedPort, '/json/list', 1500)
      // Accept the browser even when the quote page was closed or navigated
      // away; sync() opens (or re-opens) it through ensurePage().
      if (!targets.some((item) => item.type === 'page')) return false
      port = savedPort
      profileDir = userDataDir()
      return true
    }
    try {
      const saved = JSON.parse(readFileSync(portFile(), 'utf8'))
      const savedPort = Number(saved?.port)
      if (savedPort && (await accept(savedPort))) return true
    } catch {
      /* fall through to the port scan */
    }
    // The window may have been opened by an earlier plugin process; scan the
    // debugging range so a hot reload can still pick it up.
    for (let base = 9300; base < 9700; base += 50) {
      const batch = Array.from({ length: 50 }, (_, index) => base + index)
      const hits = await Promise.all(
        batch.map(async (candidate) => {
          try {
            return (await accept(candidate)) ? candidate : 0
          } catch {
            return 0
          }
        }),
      )
      if (hits.some(Boolean)) return true
    }
    return false
  }

  async function waitReady() {
    const deadline = Date.now() + 12_000
    while (Date.now() < deadline) {
      try {
        const version = await cdpJson(port, '/json/version')
        if (version?.webSocketDebuggerUrl) return true
      } catch {
        /* keep waiting */
      }
      await delay(300)
    }
    return false
  }

  async function ensurePage() {
    const deadline = Date.now() + 12_000
    while (Date.now() < deadline) {
      try {
        const targets = await cdpJson(port, '/json/list')
        if (targets.some((item) => item.type === 'page' && /eastmoney\.com/.test(item.url))) return true
      } catch {
        /* ignore */
      }
      try {
        await fetch(`http://127.0.0.1:${port}/json/new?url=${encodeURIComponent(HOME_URL)}`, { method: 'PUT' })
      } catch {
        try {
          await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(HOME_URL)}`)
        } catch {
          /* ignore */
        }
      }
      await delay(1000)
    }
    return false
  }

  async function start() {
    if (child && child.exitCode === null) return { running: true, port }
    if (starting) return starting
    starting = (async () => {
      const binary = pickBrowser()
      if (!binary) throw new Error('没有找到 Edge 或 Chrome，请先安装浏览器，或用文本粘贴导入')
      profileDir = userDataDir()
      port = 9300 + Math.floor(Math.random() * 400)
      const headless = process.env.SW_BROWSER_HEADLESS === '1'
      child = spawn(
        binary,
        [
          `--remote-debugging-port=${port}`,
          `--user-data-dir=${profileDir}`,
          '--no-first-run',
          '--no-default-browser-check',
          ...(headless ? ['--headless=new', '--disable-gpu'] : ['--new-window']),
          HOME_URL,
        ],
        { stdio: 'ignore', windowsHide: false },
      )
      child.on('exit', () => {
        child = null
        port = 0
      })
      const ready = await waitReady()
      if (!ready) {
        stop()
        throw new Error('浏览器启动超时，请重试或改用文本粘贴导入')
      }
      await ensurePage()
      try {
        writeFileSync(portFile(), JSON.stringify({ port, pid: child.pid, at: Date.now() }), 'utf8')
      } catch {
        /* ignore */
      }
      return { running: true, port }
    })()
    try {
      return await starting
    } finally {
      starting = null
    }
  }

  function stop() {
    if (child && child.exitCode === null) {
      try {
        child.kill()
      } catch {
        /* ignore */
      }
    } else if (!child && port) {
      try {
        const saved = JSON.parse(readFileSync(portFile(), 'utf8'))
        if (Date.now() - Number(saved?.at || 0) < 12 * 3600_000) {
          process.kill(Number(saved.pid))
        }
      } catch {
        /* the window may already be closed */
      }
    }
    try {
      writeFileSync(portFile(), JSON.stringify({ port: 0, at: Date.now() }), 'utf8')
    } catch {
      /* ignore */
    }
    child = null
    port = 0
    return { running: false }
  }

  async function sync() {
    let running = await adopt()
    if (!running) {
      // The window may have been closed (or the plugin restarted while it was
      // gone). Re-open it with the saved profile: the login state is kept, so
      // the list loads without a second QR scan.
      await start()
      running = await waitReady()
    }
    if (running) await ensurePage()
    if (!running) throw new Error('浏览器启动失败，请点击「扫码 / 浏览器登录」重试')
    const cookie = await cdpCookies(port)
    const names = new Set(
      String(cookie || '')
        .split(';')
        .map((pair) => pair.split('=')[0].trim())
        .filter(Boolean),
    )
    if (!names.has('ut') || !names.has('ct')) {
      return { loggedIn: false, message: '还没有检测到登录态，请在弹出的浏览器窗口里扫码登录东财，登录后会自动继续' }
    }
    const book = await fetchEastmoneyAccount(cookie)
    return { loggedIn: true, book }
  }

  return {
    start,
    stop,
    sync,
    status: () => ({ running: Boolean(child) || Boolean(port), port, profile: profileDir }),
  }
}
