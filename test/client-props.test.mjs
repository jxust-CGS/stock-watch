import { test } from 'node:test'
import { readFileSync } from 'node:fs'

// 回归守卫：`function X(props)` 里不允许裸写 onClose。
// 事故案例：RiskDialog 的 Esc 处理写成 `if (event.key === 'Escape') onClose()`
// 且依赖数组写 `[onClose]` —— 依赖数组在渲染期求值，直接 ReferenceError 把整个面板打崩。
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const lines = source.split(/\r?\n/)

const decls = []
lines.forEach((line, index) => {
  const m = line.match(/^(\s*)function\s+([A-Za-z0-9_]+)\s*\(([^)]*)\)/)
  if (m) decls.push({ index, name: m[2], params: m[3] })
})

const ownerOf = (index) => {
  let best = null
  for (const decl of decls) if (decl.index <= index) best = decl
  return best
}

test('props 组件里不裸用 onClose', () => {
  const suspects = []
  lines.forEach((line, index) => {
    const trimmed = line.trim()
    if (!/\bonClose\b/.test(trimmed)) return
    // 去掉属性键 `onClose:` 与合法的 props.onClose，剩下的才是裸引用
    const rest = trimmed.replace(/onClose\s*:/g, '').replace(/props\.onClose/g, '')
    if (!/\bonClose\b/.test(rest)) return
    const owner = ownerOf(index)
    if (!owner || owner.params !== 'props') return
    suspects.push(`L${index + 1} ${owner.name}: ${trimmed}`)
  })
  if (suspects.length) console.log(suspects.join('\n'))
  if (suspects.length) throw new Error(`发现 ${suspects.length} 处裸 onClose 引用`)
})
