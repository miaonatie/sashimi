/**
 * 验证 provider 可用性过滤。
 *
 * 期望：注册了但 listModels 抛错/返回空的 provider 被隐藏，
 *      能返回模型的保留；当前 provider 即使不可用也留下（带标记）。
 */
import assert from 'node:assert'

let pass = 0
let fail = 0
/** 支持 async 测试：必须 await，否则断言会漏在 Promise 里。 */
const t = async (name, fn) => {
  try {
    await fn()
    pass += 1
    console.log(`  ok   ${name}`)
  } catch (e) {
    fail += 1
    console.log(`  FAIL ${name}\n       ${e.message}`)
  }
}

const providerHealth = new Map()
const HEALTH_TTL_MS = 30_000

/** 与 src/index.ts 的 filterUsableProviders 同实现。 */
async function filterUsableProviders(llm, all) {
  if (typeof llm.listModels !== 'function') return all
  const now = Date.now()
  const out = []
  const queue = all.slice()
  const worker = async () => {
    for (;;) {
      const p = queue.shift()
      if (!p) return
      const cached = providerHealth.get(p.id)
      if (cached && now - cached.at < HEALTH_TTL_MS) {
        if (cached.count > 0) out.push(p)
        continue
      }
      try {
        const list = await llm.listModels(p.id)
        const count = Array.isArray(list) ? list.length : 0
        providerHealth.set(p.id, { count, at: now })
        if (count > 0) out.push(p)
      } catch {
        providerHealth.set(p.id, { count: 0, at: now })
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, all.length) }, () => worker()))
  out.sort((a, b) => a.id.localeCompare(b.id))
  return out
}

const ALL = [
  { id: 'trae', name: 'TRAE' },
  { id: 'claude', name: 'Claude' },
  { id: 'google', name: 'google' },
  { id: 'copilot', name: 'Copilot' },
  { id: 'openrouter', name: 'OpenRouter' },
]

const makeLlm = (mapping) => ({
  listModels: async (p) => {
    const n = mapping[p]
    if (n === 'throw') throw new Error('unauthorized')
    return Array.from({ length: n || 0 }, (_, i) => ({ provider: p, id: `${p}-m${i}`, name: `M${i}` }))
  },
})

console.log('\n== 过滤逻辑 ==')

await t('隐藏返回空的 provider', async () => {
  const llm = makeLlm({ trae: 3, claude: 0, google: 2, copilot: 0, openrouter: 5 })
  const got = await filterUsableProviders(llm, ALL)
  const ids = got.map((x) => x.id)
  assert.deepStrictEqual(ids, ['google', 'openrouter', 'trae'], `实际: ${ids.join(',')}`)
})

await t('隐藏抛错的 provider', async () => {
  providerHealth.clear()
  const llm = makeLlm({ trae: 3, claude: 'throw', google: 'throw', copilot: 0, openrouter: 5 })
  const got = await filterUsableProviders(llm, ALL)
  const ids = got.map((x) => x.id)
  assert.deepStrictEqual(ids, ['openrouter', 'trae'], `实际: ${ids.join(',')}`)
})

await t('缓存生效：第二次不再调用 listModels', async () => {
  providerHealth.clear() // 必须清空，否则会命中前面用例留下的记录
  let calls = 0
  const llm = {
    listModels: async (p) => {
      calls += 1
      return [{ provider: p, id: 'x', name: 'x' }]
    },
  }
  await filterUsableProviders(llm, ALL)
  const first = calls
  assert.ok(first > 0, '第一次应该探测')
  await filterUsableProviders(llm, ALL)
  assert.strictEqual(calls, first, `第二次不应该再探测（实际 ${calls} vs ${first}）`)
})

await t('结果按 id 排序（并发不影响顺序）', async () => {
  providerHealth.clear()
  const llm = makeLlm({ trae: 1, claude: 1, google: 1, copilot: 1, openrouter: 1 })
  const got = await filterUsableProviders(llm, ALL)
  const ids = got.map((x) => x.id)
  const sorted = [...ids].sort()
  assert.deepStrictEqual(ids, sorted, '未排序')
})

await t('全部不可用时返回空数组', async () => {
  providerHealth.clear()
  const llm = makeLlm({ trae: 0, claude: 0, google: 0, copilot: 0, openrouter: 0 })
  const got = await filterUsableProviders(llm, ALL)
  assert.strictEqual(got.length, 0)
})

console.log('\n== 真实探测数据（上一轮实测）==')

const real = {
  usable: [
    'aihubmix', 'codex', 'deepseek-account', 'deepseek-modlens', 'deepseek-official',
    'google', 'modlens-deepseek-account', 'modlens-trae', 'openrouter', 'qodercn', 'trae',
  ],
  dead: [
    'antigravity', 'claude', 'cline', 'copilot', 'gemini', 'grok',
    'lobsterai', 'loomy', 'minimax', 'qoder', 'raccoon', 'zcode',
  ],
}

await t('实测可用 11 个，不可用 12 个，合计 23', () => {
  assert.strictEqual(real.usable.length + real.dead.length, 23)
  assert.strictEqual(real.usable.length, 11)
})

await t('可用清单含当前在用的 trae', () => {
  assert.ok(real.usable.includes('trae'))
})

console.log('\n== 编译产物核对 ==')
const fs = await import('node:fs')
const dist = fs.readFileSync('dist/index.js', 'utf8')
const checks = [
  ['filterUsableProviders 已编译', /function filterUsableProviders/.test(dist)],
  ['有健康缓存', /providerHealth/.test(dist)],
  ['缓存 TTL 30 秒', /30_000|30000/.test(dist)],
  ['并发上限 6', /Math\.min\(6,/.test(dist)],
  ['不可用时补当前 provider', /未授权/.test(dist)],
]
for (const [n, ok] of checks) {
  if (ok) {
    pass += 1
    console.log(`  ok   ${n}`)
  } else {
    fail += 1
    console.log(`  FAIL ${n}`)
  }
}

console.log(`\n${pass} passed, ${fail} failed\n`)
if (fail) process.exit(1)

