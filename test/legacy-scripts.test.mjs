import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readdirSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const here = path.dirname(fileURLToPath(import.meta.url))
const scriptsDir = path.join(here, 'scripts')

// account-live needs a real eastmoney cookie; channels talks to a running plugin
// on the developer machine, so neither can run in CI.
const SKIP = new Set(['account-live.mjs', 'channels.mjs'])

test('legacy scenario scripts stay green', async (t) => {
  const scripts = readdirSync(scriptsDir)
    .filter((name) => name.endsWith('.mjs') && !SKIP.has(name))
    .sort()

  assert.ok(scripts.length >= 20, `expected the migrated scenario scripts, found ${scripts.length}`)

  for (const name of scripts) {
    await t.test(name, async () => {
      let stdout = ''
      let stderr = ''
      try {
        const result = await run(process.execPath, [path.join(scriptsDir, name)], {
          cwd: path.join(here, '..'),
          maxBuffer: 8 * 1024 * 1024,
          timeout: 120_000,
        })
        stdout = result.stdout
        stderr = result.stderr
      } catch (error) {
        stdout = error.stdout || ''
        stderr = error.stderr || ''
        assert.fail(`${name} exited with ${error.code}\n${stdout}\n${stderr}`)
      }
      const failures = stdout
        .split(/\r?\n/)
        .filter((line) => /^\s*FAIL\b/.test(line) || /^\s*ERR\s/.test(line))
      assert.equal(failures.length, 0, `${name} reported failures:\n${failures.join('\n')}`)
    })
  }
})
