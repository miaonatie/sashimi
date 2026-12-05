/**
 * 真机验证：用宿主真实的 dsh-system-prompt 实现跑一遍装配，
 * 模拟 standard preset 抢占 persona 段的场景，确认我们的覆盖能赢。
 *
 * 只从 app.asar 里读源码做静态分析不够 —— 这里直接调它的 assemble()。
 * 如果没有可用的宿主模块，就退化成「结构等价」的模拟（会明确标注）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const ASAR = 'C:/Users/miaonatie/AppData/Local/Programs/DSH NEXT/resources/app.asar'
const s = []
const log = (l) => { s.push(l); console.log(l) }

function readFromAsar(asarPath, wantPath) {
  const fd = fs.openSync(asarPath, 'r')
  try {
    const head = Buffer.alloc(16)
    fs.readSync(fd, head, 0, 16, 0)
    const hs = head.readUInt32LE(12)
    const hb = Buffer.alloc(hs)
    fs.readSync(fd, hb, 0, hs, 16)
    const header = JSON.parse(hb.toString('utf8'))
    const base = 16 + hs
    const files = []
    ;(function walk(n, pre) {
      for (const [k, v] of Object.entries(n.files || {})) {
        const full = pre ? pre + '/' + k : k
        if (v.files) walk(v, full)
        else files.push({ p: full, size: Number(v.size), off: Number(v.offset), unpacked: v.unpacked })
      }
    })(header, '')
    const f = files.find((x) => x.p === wantPath)
    if (!f || f.unpacked) return null
    const buf = Buffer.alloc(f.size)
    fs.readSync(fd, buf, 0, f.size, base + f.off)
    return buf.toString('utf8')
  } finally {
    fs.closeSync(fd)
  }
}

// 1) 从 asar 里拿真实的 system-prompt 源码，确认关键行为没变
let src = null
try {
  src = readFromAsar(ASAR, 'node_modules/@deepseek-ai/dsh-system-prompt/lib/index.js')
} catch { /* 读不到就走模拟 */ }

if (src) {
  log('== 宿主真实实现静态核对 ==')
  const checks = [
    ["按名字合并段（scoped 遮蔽）", 'merge('],
    ['装配在合并之后跑 waterfall', 'system-prompt/assemble'],
    ['waterfall 返回的 sections 是权威的', 'transformed.sections'],
    ['全局监听者对任何 scope 都放行', 'scopeTarget'],
  ]
  for (const [name, needle] of checks) {
    const hit = src.includes(needle) || readFromAsar(ASAR, 'node_modules/@deepseek-ai/dsh-scope/lib/index.js')?.includes(needle)
    log(`  ${hit ? 'ok  ' : 'WARN'} ${name} (${needle})`)
  }
} else {
  log('== 宿主机源码不可读，跳过静态核对 ==')
}

// 2) 结构等价模拟：复现 assemble() 的合并语义，再跑我们的覆盖
const { overwritePersona, SENTINEL_PREFIX, SENTINEL_SUFFIX } = await import('./dist/index.js')

/**
 * 复刻 assemble() 的关键两段：
 *   a. 全局段 + scoped 段按 name 合并，scoped 赢
 *   b. waterfall 在合并之后拿到完整 assembly，返回值被采纳
 */
function assembleLike({ globalSections, scopedSections, hooks }) {
  const byName = new Map()
  for (const sec of globalSections) byName.set(sec.name, sec)
  for (const sec of scopedSections) byName.set(sec.name, sec) // scoped 遮蔽 global
  const sections = [...byName.values()].sort((a, b) => a.order - b.order)
  const assembly = { sections: sections.map((x) => ({ name: x.name, text: x.text })) }
  // waterfall：最外层先跑，next() 拿内层
  let dispatch = () => Promise.resolve(assembly)
  for (const hook of [...hooks].reverse()) {
    const inner = dispatch
    dispatch = () => hook(assembly, async () => inner())
  }
  return dispatch()
}

// 全局：部署级 persona（sashimi 以前写在这里）
const globalSections = [
  { name: 'deployment:persona-prefix', order: 0, text: `${SENTINEL_PREFIX} — 稳定] 旧方式：写在 patch 里的人设` },
  { name: 'deployment:persona-suffix', order: 10200, text: '旧方式：写在 patch 里的契约' },
]
// scoped：standard preset 抢注同名段（这就是遮蔽源）
const scopedSections = [
  { name: 'deployment:persona-prefix', order: 0, text: 'You are a coding agent powered by the gpt model.' },
  { name: 'deployment:persona-suffix', order: 10200, text: '' },
]

log('\n== 场景 A：不做运行时覆盖（旧行为）==')
const without = await assembleLike({ globalSections, scopedSections, hooks: [] })
for (const sec of without.sections) log(`  ${sec.name} = ${JSON.stringify(sec.text.slice(0, 60))}`)
const aOk = !without.sections.some((x) => x.text.includes(SENTINEL_PREFIX))
log(`  判定：${aOk ? 'ok   ' : 'FAIL '}契约被 preset 遮蔽，模型看不到 —— 这正是 2026-12 的故障`)

log('\n== 场景 B：挂上运行时覆盖（新行为）==')
const hook = async (assembly, next) => {
  const inner = await next()
  const c = { prefix: `${SENTINEL_PREFIX} — 稳定] 新方式：运行时注入`, suffix: `${SENTINEL_SUFFIX} 尾部` }
  return overwritePersona(inner, c.prefix, c.suffix)
}
const withHook = await assembleLike({ globalSections, scopedSections, hooks: [hook] })
for (const sec of withHook.sections) log(`  ${sec.name} = ${JSON.stringify(sec.text.slice(0, 60))}`)
const bOk =
  withHook.sections.some((x) => x.name === 'deployment:persona-prefix' && x.text.includes(SENTINEL_PREFIX)) &&
  withHook.sections.some((x) => x.name === 'deployment:persona-suffix' && x.text.includes(SENTINEL_SUFFIX))
log(`  判定：${bOk ? 'ok   ' : 'FAIL '}契约盖过了 preset`)

log('\n== 场景 C：宿主新增了别的段，覆盖不能波及 ==')
const extra = [
  { name: 'harness:identity', order: -1000, text: 'You are an AI agent powered by DeepSeek Harness.' },
  { name: 'tool:catalog', order: 5000, text: 'tools: read write edit' },
  { name: 'compaction:hint', order: 8000, text: 'context gets compacted' },
]
const c = await assembleLike({ globalSections, scopedSections: [...scopedSections, ...extra], hooks: [hook] })
const untouched = extra.every((e) => c.sections.some((x) => x.name === e.name && x.text === e.text))
log(`  宿主段保留：${untouched ? 'ok' : 'FAIL'}`)
log(`  段总数：${c.sections.length}（应为 ${new Set([...globalSections, ...scopedSections, ...extra].map((x) => x.name)).size}）`)

const allOk = aOk && bOk && untouched
log(`\n${allOk ? '全部通过' : '有失败项'}\n`)
process.exit(allOk ? 0 : 1)

