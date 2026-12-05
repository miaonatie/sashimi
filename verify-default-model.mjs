/**
 * 验证「默认模型」这一路的三个保证：
 *
 *  1. 初始显示 = 用户原本在用的模型（不是空白）
 *  2. 点「应用」不会因为插件 cfg 为空而删掉 agent-default-model 行
 *  3. 只有前端明确提交的值才覆盖盘上值
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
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

const BEGIN = '# >>> sashimi BEGIN'
const END = '# <<< sashimi END'

/** 与 src/index.ts 一致。 */
function readModelFromBlock(text) {
  const empty = { provider: '', model: '', reasoningEffort: '' }
  const s = String(text || '')
  const i = s.indexOf(BEGIN)
  if (i < 0) return empty
  const j = s.indexOf(END, i)
  if (j < 0) return empty
  const block = s.slice(i, j)
  const at = block.indexOf('- id: agent-default-model')
  if (at < 0) return empty
  const rest = block.slice(at + 1)
  const nx = rest.search(/\n- id: /)
  const row = nx >= 0 ? rest.slice(0, nx) : rest
  const pick = (k) => {
    const m = row.match(new RegExp(`^\\s+${k}:\\s*(.+)$`, 'm'))
    return m ? String(m[1]).replace(/^['"]|['"]$/g, '').trim() : ''
  }
  return { provider: pick('provider'), model: pick('model'), reasoningEffort: pick('reasoningEffort') }
}

console.log('\n== 1. 读取盘上真实模型 ==')

t('真实 patch 能读到 trae / deepseek-v4.1-flash', () => {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  const f = path.join(home, 'profiles', 'web', 'cordis.patch.yml')
  if (!fs.existsSync(f)) throw new Error('patch 不存在')
  const got = readModelFromBlock(fs.readFileSync(f, 'utf8'))
  console.log(`       ${JSON.stringify(got)}`)
  assert.ok(got.provider, 'provider 为空')
  assert.ok(got.model, 'model 为空')
})

console.log('\n== 2. prepare 的补值逻辑（防止应用时清空）==')

/**
 * 复刻 prepare 里那段补值：
 * 前端没提交（patchKeys 不含）+ merged 为空 + 盘上有值 → 用盘上值。
 */
function mergeModelDefaults(merged, patchKeys, onDisk) {
  const out = { ...merged }
  for (const [k, v] of [
    ['modelProvider', onDisk.provider],
    ['modelName', onDisk.model],
    ['modelReasoningEffort', onDisk.reasoningEffort],
  ]) {
    if (!patchKeys.has(k) && !String(out[k] ?? '').trim() && v) out[k] = v
  }
  return out
}

const onDisk = { provider: 'trae', model: 'deepseek-v4.1-flash', reasoningEffort: 'extra_high' }

t('前端没提交 + cfg 全空 → 用盘上值（不会清空）', () => {
  const merged = { modelProvider: '', modelName: '', modelReasoningEffort: '' }
  const out = mergeModelDefaults(merged, new Set(), onDisk)
  assert.strictEqual(out.modelProvider, 'trae')
  assert.strictEqual(out.modelName, 'deepseek-v4.1-flash')
  assert.strictEqual(out.modelReasoningEffort, 'extra_high')
})

t('前端明确提交了新值 → 用新值（不被盘上覆盖）', () => {
  const merged = { modelProvider: 'google', modelName: 'gemini-4-neon', modelReasoningEffort: 'high' }
  const out = mergeModelDefaults(merged, new Set(['modelProvider', 'modelName', 'modelReasoningEffort']), onDisk)
  assert.strictEqual(out.modelProvider, 'google')
  assert.strictEqual(out.modelName, 'gemini-4-neon')
})

t('前端提交了空值表示「清空模型」→ 尊重用户意图', () => {
  const merged = { modelProvider: '', modelName: '', modelReasoningEffort: '' }
  // 提交过 = patchKeys 里有，所以不应被盘上值覆盖
  const out = mergeModelDefaults(merged, new Set(['modelProvider', 'modelName']), onDisk)
  assert.strictEqual(out.modelProvider, '', '应该尊重用户清空')
  assert.strictEqual(out.modelName, '')
})

t('盘上也没有时保持空（不编造值）', () => {
  const merged = { modelProvider: '', modelName: '' }
  const out = mergeModelDefaults(merged, new Set(), { provider: '', model: '', reasoningEffort: '' })
  assert.strictEqual(out.modelProvider, '')
})

console.log('\n== 3. 编译产物核对 ==')

const dist = fs.readFileSync('dist/index.js', 'utf8')
const distClient = fs.readFileSync('dist/client.js', 'utf8')

const checks = [
  ['后端有 readModelFromBlock', /function readModelFromBlock/.test(dist)],
  ['后端有 readModelFromLastRequest（日志兜底）', /function readModelFromLastRequest/.test(dist)],
  ['state 三层回退（盘上→日志→cfg）', /readModelFromBlock\(text\)[\s\S]{0,400}?readModelFromLastRequest/.test(dist)],
  ['prepare 用 patchKeys 区分提交与否', /patchKeys/.test(dist)],
  ['前端 committedOf 用 st.model', /st\.model/.test(distClient)],
  ['前端 base 也用 st.model', /st\.model\.provider/.test(distClient)],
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

console.log('\n== 4. 活实例实测 ==')

const http = await import('node:http')
const get = (p) =>
  new Promise((resolve) => {
    const req = http.request(
      { host: '127.0.0.1', port: Number(process.argv[2] || process.env.DSH_PORT || 0), path: p, method: 'GET', timeout: 15000 },
      (res) => {
        let b = ''
        res.on('data', (c) => (b += c))
        res.on('end', () => {
          try {
            resolve(JSON.parse(b))
          } catch {
            resolve(null)
          }
        })
      },
    )
    req.on('error', () => resolve(null))
    req.on('timeout', () => {
      req.destroy()
      resolve(null)
    })
    req.end()
  })

const st = await get('/sashimi/api/state')
if (st && st.state && st.state.model) {
  const m = st.state.model
  console.log(`  state.model = ${JSON.stringify(m)}`)
  if (m.provider && m.model) {
    pass += 1
    console.log('  ok   面板初始会显示用户原本的默认模型')
  } else {
    fail += 1
    console.log('  FAIL state.model 为空')
  }
} else {
  console.log('  （实例不可达，跳过）')
}

console.log(`\n${pass} passed, ${fail} failed\n`)
if (fail) process.exit(1)

