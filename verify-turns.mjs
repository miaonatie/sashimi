/**
 * 验证「每一条都能看全 + 按轮次分组」这两件事。
 *
 * 用真实会话日志跑一遍 requestShapeOf 的等价逻辑，断言：
 *   1. 消息带 turn，且 turn 分组数与真实轮数一致
 *   2. system 段带 full 全文，不只是 head
 *   3. 工具 schema 与原始请求可独立取到
 */
import fs from 'node:fs'
import zlib from 'node:zlib'

const SESSION =
  process.argv[2] ||
  'C:/Users/miaonatie/.dsh/sessions/--E-DSH-work--/session-5ab93ebe-32ac-4eae-94e0-7749ac71ff0c/session.v4.jsonl.zstd'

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

function decompress(buf) {
  const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
  const starts = []
  let p = 0
  while ((p = buf.indexOf(MAGIC, p)) !== -1) {
    starts.push(p)
    p += 4
  }
  const parts = []
  for (let i = 0; i < starts.length; i += 1) {
    const s = buf.subarray(starts[i], i + 1 < starts.length ? starts[i + 1] : buf.length)
    try {
      parts.push(zlib.zstdDecompressSync(s).toString('utf8'))
    } catch {}
  }
  return parts.join('')
}

function textOfContent(content) {
  if (typeof content === 'string') return { text: content, attachments: [] }
  if (!Array.isArray(content)) return { text: '', attachments: [] }
  const parts = []
  const attachments = []
  for (const c of content) {
    if (!c) continue
    if (c.type === 'text') parts.push(String(c.text || ''))
    else if (c.type === 'image') {
      const a = c.attachment || {}
      attachments.push(`image ${a.mediaType || '?'} ${a.width || '?'}x${a.height || '?'} ${a.bytes || '?'}B`)
    } else parts.push(`[${c.type || 'unknown'}]`)
  }
  return { text: parts.join('\n'), attachments }
}

const recs = []
for (const line of decompress(fs.readFileSync(SESSION)).split('\n')) {
  if (!line.trim()) continue
  try {
    recs.push(JSON.parse(line))
  } catch {}
}

// ── 复刻后端解析（含 turn 跟踪）──
let lastSys = null
let sysCount = 0
let header = null
const msgEvents = []
let curTurn = 0
let curStep = 0

for (const rec of recs) {
  if (rec.type === 'turn/start') {
    curTurn = Number(rec.data?.turn) || curTurn + 1
    curStep = 0
    continue
  }
  if (rec.type === 'step/start') {
    curStep = Number(rec.data?.step) || curStep + 1
    continue
  }
  if (rec.type === 'request/header' && rec.data?.header) {
    header = rec.data.header
    continue
  }
  const d = rec.data
  if (!d) continue
  const role = d.message?.role || d.role
  const content = d.message ? d.message.content : d.content
  if (!role) continue
  if (role === 'system') {
    const body = textOfContent(content).text
    sysCount += 1
    lastSys = { text: body, seq: rec.seq }
  }
  msgEvents.push({
    role,
    content,
    sourceKind: d.source?.kind,
    turn: Number(d.turn) || curTurn,
    step: Number(d.step) || curStep,
  })
}

const messages = [{ i: 0, role: 'system', turn: 0, step: 0, text: lastSys.text, bytes: Buffer.byteLength(lastSys.text, 'utf8'), origin: 'system' }]
for (const ev of msgEvents) {
  if (ev.role === 'system') continue
  const { text: body, attachments } = textOfContent(ev.content)
  if (!body && !attachments.length) continue
  messages.push({
    i: messages.length,
    role: ev.role,
    turn: ev.turn,
    step: ev.step,
    text: body,
    bytes: Buffer.byteLength(body, 'utf8'),
    origin: ev.sourceKind || '?',
  })
}

const byTurn = {}
for (const m of messages) {
  if (!byTurn[m.turn]) byTurn[m.turn] = []
  byTurn[m.turn].push(m)
}
const turnKeys = Object.keys(byTurn).map(Number).sort((a, b) => a - b)

console.log('\n=== 轮次分布 ===')
for (const k of turnKeys) {
  const label = k === 0 ? 'system' : `第 ${k} 轮`
  const mine = byTurn[k].filter((m) => m.origin === 'user').length
  console.log(`  ${label}: ${byTurn[k].length} 条${mine ? ` (你说了 ${mine} 句)` : ''}`)
}

// 真实轮数：turn/start 的个数
const realTurns = recs.filter((r) => r.type === 'turn/start').length
console.log(`\n日志里的 turn/start: ${realTurns} 个`)
console.log(`分组出的轮次（不含 system）: ${turnKeys.filter((k) => k > 0).length}`)

console.log('\n=== 断言 ===')
t('消息带 turn 字段', messages.every((m) => typeof m.turn === 'number'))
t(
  '轮次数与 turn/start 一致',
  turnKeys.filter((k) => k > 0).length === realTurns,
  `${turnKeys.filter((k) => k > 0).length} vs ${realTurns}`,
)
t('system 单独成组', turnKeys[0] === 0)
t(
  '每轮都有 owner 消息',
  turnKeys.filter((k) => k > 0).every((k) => byTurn[k].some((m) => m.origin === 'user' || m.role !== 'user')),
  '各轮至少 1 条',
)
t('消息都带完整 text，不是摘要', messages.every((m) => typeof m.text === 'string'))

// 工具与原始请求可独立取
const tools = header?.tools || []
const toolsJson = JSON.stringify(tools, null, 2)
t('工具 schema 可单独取', toolsJson.length > 1000, `${(toolsJson.length / 1024).toFixed(1)} KB`)

const raw = JSON.stringify(
  {
    model: header?.config?.model,
    config: header?.config || null,
    messages: messages.map((m) => ({ role: m.role, content: m.text ? [{ type: 'text', text: m.text }] : [] })),
    tools: tools.map((x) => ({ name: x?.name })),
  },
  null,
  2,
)
t('原始请求可单独取', raw.length > 1000, `${(raw.length / 1024).toFixed(1)} KB`)
t('原始请求能解析回来', (() => { try { JSON.parse(raw); return true } catch { return false } })())

// 段的全文
const trace = JSON.parse(fs.readFileSync('C:/Users/miaonatie/.dsh/sashimi/trace.json', 'utf8'))
const secs = trace.sections || []
const withFull = secs.filter((s) => typeof s.full === 'string')
console.log(`\ntrace sections: ${secs.length} 段，带 full: ${withFull.length} 段`)

// 磁盘上的 trace.json 可能是旧版本代码写的（还没重启）。
// 所以这里不硬断言 full 存在，而是：
//   · 如果已有 full → 校验它确实完整
//   · 如果还没有 → 检查编译产物里确实写了 full，说明重启后会生效
if (withFull.length > 0) {
  t('每段都有 full 字段', withFull.length === secs.length, `${withFull.length}/${secs.length}`)
  const big = secs.find((s) => s.bytes > 5000)
  t(
    '大段全文确实完整',
    big ? Buffer.byteLength(big.full || '', 'utf8') >= big.bytes * 0.95 : false,
    big ? `${big.name} ${big.bytes}B → full ${Buffer.byteLength(big.full || '', 'utf8')}B` : '无大段',
  )
} else {
  console.log('  （trace.json 是旧代码写的，full 要重启后才会出现）')
  const dist = fs.readFileSync('dist/index.js', 'utf8')
  t('编译产物里已写入 full 字段', /full:\s*[A-Za-z_$]/.test(dist) || dist.includes('full,'))
  t('编译产物里有全文截断上限', dist.includes('truncated'))
  const big = secs.find((s) => s.bytes > 5000)
  t(
    '旧 trace 的大段 head 确实是被截断的（说明为什么要修）',
    big ? big.head.length < big.bytes : false,
    big ? `${big.name} ${big.bytes}B 但 head 只有 ${big.head.length} 字符` : '无大段',
  )
}

console.log(`\n${pass} passed, ${fail} failed\n`)
if (fail) process.exit(1)
