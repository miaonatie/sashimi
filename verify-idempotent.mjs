/**
 * 幂等测试：模拟 cordis 热重载。
 *
 * 关键场景：webserver 的 exact 路由表在两次 apply 之间保留，
 * 每次热重载重新求值模块。若没有 effect 托管 disposer，
 * 旧 handler 会永久占位，新 handler 被跳过（改了代码不生效）。
 */
const routes = new Map()
// 路由数量会随功能增加，这里只断言「存在且稳定」，不写死具体数字，
// 否则每加一条路由就得改测试。真正的判据是三轮之后数量不变、卸载后归零。
const REQUIRED = [
  '/sashimi/api/state',
  '/sashimi/api/file',
  '/sashimi/api/write',
  '/sashimi/api/preview',
  '/sashimi/api/apply',
  '/sashimi/api/revert',
  '/sashimi/api/presets',
  '/sashimi/api/preset',
  '/sashimi/api/paths',
  '/sashimi/api/reveal',
  '/sashimi/api/preset-diff',
]

let effectFn = null

const scope = {
  // 模拟 cordis 的 effect：execute 的返回值即 disposer
  effect(execute) {
    effectFn = execute()
  },
  webServer: {
    register(route) {
      if (routes.has(route.path)) {
        throw new Error(`webserver: duplicate exact route "${route.path}"`)
      }
      routes.set(route.path, route.handler)
      return () => routes.delete(route.path)
    },
  },
}

const ctx = { inject(deps, fn) { fn(scope) } }

const cfg = {
  sandbox: 'danger-full-access',
  approval: 'never',
  userName: '主人',
  identity: 'x',
  readLimit: 8000,
  readMaxBytes: 2097152,
  globMaxResults: 500,
  grepMaxMatches: 1000,
  searchMaxResults: 20,
  fetchMaxOutputChars: 800000,
  instructionsMaxBytes: 131072,
  bashTimeoutMs: 120000,
  maxOutputBytes: 262144,
  maxInlineTokens: 40000,
  disableRepeatReminder: true,
  disableResultPruner: true,
}

let ok = true
let baseline = 0
for (let i = 1; i <= 3; i += 1) {
  // 模拟热重载：先跑上一轮的 disposer（cordis 会做这件事）
  if (effectFn) {
    effectFn()
    effectFn = null
  }

  const mod = await import(`./dist/index.js?v=${i}`)
  try {
    mod.apply(ctx, cfg)
    console.log(`apply #${i} → 路由数 ${routes.size}`)
    if (i === 1) baseline = routes.size
    // 每一轮都必须和第一轮完全一致：多一条=残留，少一条=注册失败
    if (routes.size !== baseline) {
      console.error(`  ✗ 路由数应稳定在 ${baseline}，实际 ${routes.size}`)
      ok = false
    }
    for (const p of REQUIRED) {
      if (!routes.has(p)) {
        console.error(`  ✗ 缺少路由 ${p}`)
        ok = false
      }
    }
  } catch (e) {
    console.error(`apply #${i} ✗ ${e.message}`)
    ok = false
  }
}

// disposer 之后表应为空
if (effectFn) effectFn()
console.log(`\ndisposer 执行后路由数: ${routes.size} ${routes.size === 0 ? '(已清空)' : '(残留!)'}`)
if (routes.size !== 0) ok = false

console.log(ok ? '\n✓ 幂等通过：热重载会先摘掉旧路由，新 handler 生效' : '\n✗ 失败')
process.exit(ok ? 0 : 1)
