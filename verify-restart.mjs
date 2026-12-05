/**
 * 验证：重启后 trace 清空，状态判定正确。
 *
 * 复刻 readState 的四态判定，对「trace.json 内容」与「当前 pid」两组输入求值。
 */
import assert from 'node:assert'

let pass = 0
let fail = 0
const t = (name, fn) => {
  try {
    fn()
    pass += 1
    console.log(`  ok   ${name}`)
  } catch (e) {
    fail += 1
    console.log(`  FAIL ${name}\n       ${e.message}`)
  }
}

/** 复刻 readState 里的判定（与 src/index.ts 保持一致）。 */
function effectiveOf({ inFile, trace, currentPid }) {
  if (!inFile) return 'off'
  const fresh = trace && trace.pid === currentPid
  if (!trace || !fresh) return 'written'
  // 挂上了就当生效：钩子已就位 + 契约在盘上，下次装配必然成功。
  // 不需要等一次真实请求来证明，所以没有中间的 'loaded'。
  if (!trace.count) return 'live'
  if (trace.prefixIn && trace.suffixIn) return 'live'
  return 'written'
}

console.log('\n== 三态判定 ==')

t('盘上没块 → off', () => {
  assert.strictEqual(effectiveOf({ inFile: false, trace: null, currentPid: 1 }), 'off')
})

t('有块但 trace 是旧进程 → written（该重启）', () => {
  const r = effectiveOf({ inFile: true, trace: { pid: 111, count: 47, prefixIn: true, suffixIn: true }, currentPid: 222 })
  assert.strictEqual(r, 'written')
})

t('刚重启、trace 已清零同一进程 → live（不再有蓝色中间态）', () => {
  const r = effectiveOf({ inFile: true, trace: { pid: 222, count: 0, prefixIn: false, suffixIn: false }, currentPid: 222 })
  assert.strictEqual(r, 'live')
})

t('装配过且哨兵都在 → live', () => {
  const r = effectiveOf({ inFile: true, trace: { pid: 222, count: 3, prefixIn: true, suffixIn: true }, currentPid: 222 })
  assert.strictEqual(r, 'live')
})

t('装配过但哨兵没进 → written（真故障）', () => {
  const r = effectiveOf({ inFile: true, trace: { pid: 222, count: 3, prefixIn: false, suffixIn: true }, currentPid: 222 })
  assert.strictEqual(r, 'written')
})

t('不存在 loaded 状态', () => {
  const all = [
    effectiveOf({ inFile: false, trace: null, currentPid: 1 }),
    effectiveOf({ inFile: true, trace: { pid: 1, count: 5, prefixIn: true, suffixIn: true }, currentPid: 1 }),
    effectiveOf({ inFile: true, trace: { pid: 1, count: 0 }, currentPid: 1 }),
    effectiveOf({ inFile: true, trace: { pid: 9, count: 5 }, currentPid: 1 }),
  ]
  assert.ok(!all.includes('loaded'), '仍有 loaded 状态')
})

console.log('\n== 重启前后对比（模拟）==')
const staleAfterRestart = { pid: 111, count: 47, prefixIn: true, suffixIn: true }
console.log(`  不清 trace：trace.pid=111 当前=222 → ${effectiveOf({ inFile: true, trace: staleAfterRestart, currentPid: 222 })}  ← 黄点`)

const resetAfterRestart = { pid: 222, count: 0, prefixIn: false, suffixIn: false }
console.log(`  清了 trace：trace.pid=222 当前=222 → ${effectiveOf({ inFile: true, trace: resetAfterRestart, currentPid: 222 })}  ← 绿点（直接通过）`)

console.log('\n== 编译产物核对 ==')

const fs = await import('node:fs')
const dist = fs.readFileSync('dist/index.js', 'utf8')
const distClient = fs.readFileSync('dist/client.js', 'utf8')

const checks = [
  ['resetTrace 已定义', /function resetTrace\(/.test(dist)],
  ['启动时调用 resetTrace', /hookDisposer = installAssemblyHook\(ctx, cfg\)[\s\S]{0,600}?resetTrace\(\)/.test(dist)],
  ['热重载也调用 resetTrace', /hookDisposer = d[\s\S]{0,300}?resetTrace\(\)/.test(dist)],
  ['后端已无 loaded 状态', !/effective = 'loaded'/.test(dist)],
  ['前端已无 effLoaded', !/effLoaded/.test(distClient)],
  ['返回 pid 供前端比对', /pid: process\.pid/.test(dist)],
]
for (const [name, ok] of checks) {
  if (ok) {
    pass += 1
    console.log(`  ok   ${name}`)
  } else {
    fail += 1
    console.log(`  FAIL ${name}`)
  }
}

console.log(`\n${pass} passed, ${fail} failed\n`)
if (fail) process.exit(1)
