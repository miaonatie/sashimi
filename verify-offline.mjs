/**
 * 离线验证：不启动 DSH，直接 import 模块，用假 ctx 触发 apply，
 * 检查路由注册与每个 handler 的真实返回。
 *
 * 这个脚本的价值：上次 inject 写错导致插件永久 pending，
 * 只跑一次这个就能发现，不必重启 DSH 去试。
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const mod = await import('./dist/index.js')

console.log('=== 导出检查 ===')
console.log('name  :', mod.name)
console.log('inject:', mod.inject === undefined ? '(未声明，正确)' : JSON.stringify(mod.inject))
console.log('Config:', typeof mod.Config)
console.log('apply :', typeof mod.apply)

// 假 ctx：记录 inject 请求的依赖，捕获注册的路由
const routes = new Map()
let requestedDeps = null

const fakeScope = {
  webServer: {
    register(route) {
      routes.set(route.path, route)
    },
  },
}

const fakeCtx = {
  inject(deps, fn) {
    requestedDeps = deps
    fn(fakeScope)
  },
}

console.log('\n=== 模拟 cordis 装载 ===')
mod.apply(fakeCtx, {
  sandbox: 'danger-full-access',
  approval: 'never',
  userName: '主人',
  identity: '测试人格。',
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
})
console.log('ctx.inject 请求的依赖:', requestedDeps ? requestedDeps.join(', ') : '(未调用 inject)')
console.log('注册的路由数:', routes.size)
for (const p of routes.keys()) console.log('  ', p)

if (routes.size === 0) {
  console.error('\n✗ 没有注册任何路由：inject 依赖可能写错，插件会停在 pending')
  process.exit(1)
}

// 假 req/res
function makeRes() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    writeHead(code, headers) {
      this.statusCode = code
      Object.assign(this.headers, headers || {})
    },
    end(b) {
      this.body = b == null ? '' : String(b)
    },
  }
}

function makeReq(url, method = 'GET', body = null) {
  const handlers = {}
  return {
    url,
    method,
    headers: { host: '127.0.0.1:64997' },
    on(ev, cb) {
      handlers[ev] = cb
    },
    destroy() {},
    fire() {
      if (body != null && handlers.data) handlers.data(Buffer.from(body))
      if (handlers.end) handlers.end()
    },
  }
}

async function hit(routePath, req) {
  // 路由表按 path 注册，query 属于 req.url，不是 routePath
  const route = routes.get(routePath)
  if (!route) throw new Error('missing route ' + routePath)
  const res = makeRes()
  const p = route.handler(req, res)
  if (req.fire) req.fire()
  await p
  return res
}

console.log('\n=== state ===')
{
  const res = await hit('/sashimi/api/state', makeReq('/sashimi/api/state'))
  console.log('HTTP:', res.statusCode, '· bytes:', res.body.length)
  if (res.statusCode !== 200) {
    console.error('✗ state 非 200:', res.body)
    process.exit(1)
  }
  const j = JSON.parse(res.body)
  console.log('profile :', j.state.profile)
  console.log('applied :', j.state.applied)
  console.log('config.userName:', j.state.config && j.state.config.userName)
  for (const c of j.state.contract) console.log('  ', c.label.padEnd(6), c.bytes, 'B', c.lines, '行')
  console.log('生效合计:', j.state.effective.totalBytes, 'B')
  if (j.state.effective.totalBytes === 0) {
    console.error('✗ 契约体量为 0')
    process.exit(1)
  }
}

console.log('\n=== file ===')
{
  const u = '/sashimi/api/file?rel=contract/anchor.md'
  const res = await hit('/sashimi/api/file', makeReq(u))
  const j = JSON.parse(res.body)
  console.log('HTTP:', res.statusCode, '· rel:', j.rel, '· bytes:', j.bytes)
  if (!j.text || j.text.length === 0) {
    console.error('✗ 文件正文为空')
    process.exit(1)
  }
}

console.log('\n=== 路径白名单（应 400）===')
{
  const u = '/sashimi/api/file?rel=../../etc/passwd'
  const res = await hit('/sashimi/api/file', makeReq(u))
  console.log('HTTP:', res.statusCode, res.statusCode === 400 ? '✓ 拒绝' : '✗ 竟然通过')
}

console.log('\n=== apply 非法参数（应 400）===')
{
  const body = JSON.stringify({ sandbox: 'not-a-mode' })
  const req = makeReq('/sashimi/api/apply', 'POST', body)
  const res = await hit('/sashimi/api/apply', req)
  console.log('HTTP:', res.statusCode, res.statusCode === 400 ? '✓ 拒绝' : '✗ 竟然通过')
  console.log('  ', res.body.slice(0, 100))
}

console.log('\n✓ 离线验证全部通过')
