import { PRESETS, describePreset, describeConditions } from '../../lib/presets.js'

const rule = PRESETS.find((item) => item.id === 'resonance')
console.log('preset count:', PRESETS.length, '| order:', PRESETS.map((p) => p.order).join(','))
console.log('name:', rule.name, '| resonanceMin:', rule.filter.resonanceMin)
console.log('summary:', describePreset(rule))
console.log('conditions:', describeConditions(rule).join(' / '))

const ok = PRESETS.length === 8 && rule.filter.resonanceMin === 2 && describePreset(rule).includes('概念共振 ≥2')
console.log(ok ? 'PASS preset registered' : 'FAIL preset')
process.exit(ok ? 0 : 1)
