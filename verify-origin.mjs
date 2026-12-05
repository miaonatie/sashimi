/**
 * 验证 originOf 重名修复后的来源判定。
 *
 * 修复前：两个同名函数，后者覆盖前者，导致
 *   · trace.shadowedBy 永远是 'other'
 *    · sections 的 from / origin 全是 undefined
 */
import assert from 'node:assert'
import fs from 'node:fs'

// 从编译产物里直接取不到未导出的函数，所以这里复刻判定逻辑对照断言。
// 真正的守卫是下面「编译产物无重名」那条。
const DIST = 'dist/index.js'
const src = fs.readFileSync(DIST, 'utf8')

let pass = 0
let fail = 0
const t = (name, cond, detail) => {
  if (cond) {
    pass += 1
    console.log(`  ok   ${name}${detail ? ' — ' + detail : ''}`)
  } else {
    fail += 1
    console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`)
  }
}

console.log('\n=== 编译产物检查 ===')

// 两个函数必须叫不同名字
const originOfCount = (src.match(/function originOf\(/g) || []).length
const originOfMsgCount = (src.match(/function originOfMessage\(/g) || []).length
t('originOf 只定义一次', originOfCount === 1, `找到 ${originOfCount} 个`)
t('originOfMessage 存在', originOfMsgCount === 1, `找到 ${originOfMsgCount} 个`)

// 段来源判定必须返回对象（能被 .from 取到）
t('originOf 返回对象而非字符串', /function originOf\(name, text\)\s*\{[\s\S]{0,200}return \{\s*from:/.test(src))
t('sourceOf 走 originOf().from', /originOf\('', text\)\.from/.test(src))

// trace.sections 的 from 必须来自对象解构，不是字符串
t('sections 用 meta.from', /meta\.from/.test(src) || /from: meta\.from/.test(src))

console.log('\n=== 逻辑等价性（复刻判定表）===')
const SENTINEL_PREFIX = '[MODE: OPERATOR'
const SENTINEL_SUFFIX = 'OPERATOR ANCHOR'
const PREFIX = 'deployment:persona-prefix'
const SUFFIX = 'deployment:persona-suffix'

function originOf(name, text) {
  const t = String(text || '')
  if (t.includes(SENTINEL_PREFIX) || t.includes(SENTINEL_SUFFIX)) {
    return { from: 'sashimi', origin: 'contract/persona.md + contract.md + anchor.md' }
  }
  if (name === PREFIX || name === SUFFIX) {
    if (t.includes('You are a coding agent powered by')) return { from: 'preset', origin: 'preset standard · dsh-persona' }
    if (t.includes('You are a helpful software engineer')) return { from: 'preset', origin: 'preset minimal · dsh-persona' }
    return { from: 'preset', origin: 'agent preset · dsh-persona' }
  }
  if (name === 'harness:identity') return { from: 'harness', origin: 'dsh-system-prompt 内置' }
  if (name.startsWith('tool:') || name.startsWith('tools:')) return { from: 'tool', origin: '工具自带的 guidance' }
  if (name.includes('mcp')) return { from: 'tool', origin: 'MCP server 描述' }
  if (name.includes('skill')) return { from: 'tool', origin: 'skill 目录' }
  if (name.includes('plan')) return { from: 'harness', origin: 'preset standard · plan-mode' }
  if (t.includes('DeepSeek Harness')) return { from: 'harness', origin: 'DSH 运行时' }
  return { from: 'other', origin: `段名 ${name}` }
}

// 用真实 trace.json 验证
const tracePath = process.env.TRACE_PATH
if (tracePath && fs.existsSync(tracePath)) {
  const tr = JSON.parse(fs.readFileSync(tracePath, 'utf8'))
  console.log(`  （对真实 trace.json 的 ${tr.sections.length} 段复核）`)
  let mismatched = 0
  for (const s of tr.sections) {
    const want = originOf(s.name, s.full || '')
    if (s.from !== want.from) mismatched += 1
  }
  // 旧 trace 是修复后的代码写的，from 应当全部对得上。
  t('真实 trace 的 from 全部可复算', mismatched === 0, `${mismatched}/${tr.sections.length} 段不符`)

  // sashimi 两段必须都在，且标成 sashimi
  const sash = tr.sections.filter((s) => s.from === 'sashimi')
  t('trace 里有 sashimi 段', sash.length === 2, `找到 ${sash.length} 段`)

  // 全文必须完整（字节数与 full 相符）
  let incomplete = 0
  for (const s of tr.sections) {
    if (!s.full && s.bytes > 0 && !s.truncated) incomplete += 1
  }
  t('非截断段都有全文', incomplete === 0, incomplete ? `${incomplete} 段缺全文` : '')
}

// shadowedBy 的语义：覆盖前那段的来源。
// 契约已由运行时注入后，patch 里不再写 personaPrefix，preset 也不再抢占，
// 所以覆盖前是空段 → 'other' 属正常，不代表故障。
t('空段被判为 other（这是预期，不是 bug）', originOf('', '').from === 'other')

// 关键判定：sashimi 段必须认成 sashimi，不能被判成 other
t('带哨兵的段 → sashimi', originOf(PREFIX, '[MODE: OPERATOR — 稳定] ...').from === 'sashimi')
t('preset 抢占的段 → preset', originOf(PREFIX, 'You are a coding agent powered by gpt').from === 'preset')
t('harness 身份 → harness', originOf('harness:identity', 'You are an AI agent powered by DeepSeek Harness.').from === 'harness')
t('工具 guidance → tool', originOf('tool:read', 'Use the read tool').from === 'tool')
t('认不出来 → other', originOf('weird:name', 'nothing special').from === 'other')
t('返回值可解构出 origin', typeof originOf('harness:identity', 'x').origin === 'string')

console.log(`\n${pass} passed, ${fail} failed\n`)
if (fail) process.exit(1)
