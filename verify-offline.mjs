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
  keepSnapshots: 5,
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

function makeReq(url, method = 'GET', body = null, headers = null) {
  const handlers = {}
  return {
    url,
    method,
    headers: Object.assign({ host: '127.0.0.1:64997' }, headers || {}),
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

/** 合法的写请求：本机 + JSON + x-sashimi 标记，三样齐全才能过。 */
function makePost(url, payload, headers = null) {
  const body = JSON.stringify(payload || {})
  return makeReq(
    url,
    'POST',
    body,
    Object.assign({ 'content-type': 'application/json', 'x-sashimi': '1' }, headers || {}),
  )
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
  const res = await hit('/sashimi/api/apply', makePost('/sashimi/api/apply', { sandbox: 'not-a-mode' }))
  console.log('HTTP:', res.statusCode, res.statusCode === 400 ? '✓ 拒绝' : '✗ 竟然通过')
  console.log('  ', res.body.slice(0, 100))
}

// ── 跨站防护 ────────────────────────────────────────────────────────────
// 维护者会统一给条目补一条「HTTP 路由无权限校验」的披露。下面是自查，
// 每一格都对应一个真实的跨站攻击面，全部必须被拒。
console.log('\n=== 跨站防护（全部应 403 / 405）===')
{
  const cases = [
    ['外站 Origin（CSRF）', '/sashimi/api/apply', makePost('/sashimi/api/apply', {}, { origin: 'https://evil.example' }), 403],
    ['外站 Origin 读路由', '/sashimi/api/state', makeReq('/sashimi/api/state', 'GET', null, { origin: 'https://evil.example' }), 403],
    ['DNS rebinding（Host 是外站域名）', '/sashimi/api/state', makeReq('/sashimi/api/state', 'GET', null, { host: 'evil.example' }), 403],
    ['无 x-sashimi 头（简单请求伪造）', '/sashimi/api/apply', makeReq('/sashimi/api/apply', 'POST', '{}', { 'content-type': 'application/json' }), 403],
    ['表单型 content-type（跨站表单）', '/sashimi/api/apply', makeReq('/sashimi/api/apply', 'POST', '{}', { 'content-type': 'text/plain', 'x-sashimi': '1' }), 403],
    ['预检 OPTIONS', '/sashimi/api/apply', makeReq('/sashimi/api/apply', 'OPTIONS'), 405],
  ]
  let bad = 0
  for (const [label, routePath, req, want] of cases) {
    const res = await hit(routePath, req)
    const ok = res.statusCode === want
    if (!ok) bad++
    console.log(' ', ok ? '✓' : '✗', label.padEnd(34), 'HTTP', res.statusCode, ok ? '' : `(期望 ${want})`)
  }
  if (bad > 0) {
    console.error(`\n✗ ${bad} 项跨站防护未生效`)
    process.exit(1)
  }
}

console.log('\n=== 正常 POST 不被误伤 ===')
{
  // revert 是无副作用的写路由（无快照时直接返回），用它确认合法请求仍通
  const res = await hit('/sashimi/api/revert', makePost('/sashimi/api/revert', {}))
  console.log('HTTP:', res.statusCode, res.statusCode !== 403 ? '✓ 放行' : '✗ 被误拦')
  if (res.statusCode === 403) process.exit(1)
}

console.log('\n=== preview（写盘前预览）===')
{
  const res = await hit(
    '/sashimi/api/preview',
    makePost('/sashimi/api/preview', { bashTimeoutMs: 123456 }),
  )
  console.log('HTTP:', res.statusCode)
  if (res.statusCode !== 200) {
    console.error('✗ preview 失败:', res.body.slice(0, 200))
    process.exit(1)
  }
  const j = JSON.parse(res.body)
  console.log('  changed      :', j.changed)
  console.log('  added 行数   :', j.added.length)
  console.log('  removed 行数 :', j.removed.length)
  console.log('  字节before/after:', j.beforeBytes, '/', j.afterBytes)
  // bashTimeoutMs 会写进 YAML 的 timeoutMs，diff 里必须能看到这个新值
  const touched = j.added.concat(j.removed).some((l) => /123456/.test(l))
  if (!touched) {
    console.error('✗ preview 没有反映 bashTimeoutMs 改动')
    console.error('  added 样本:', j.added.slice(0, 3))
    console.error('  removed 样本:', j.removed.slice(0, 3))
    process.exit(1)
  }
  console.log('  ✓ diff 反映了 bashTimeoutMs 改动')
  const st = JSON.parse((await hit('/sashimi/api/state', makeReq('/sashimi/api/state'))).body)
  console.log('  ✓ preview 未写盘（state 仍可读，契约', st.state.effective.totalBytes, 'B）')
}

console.log('\n=== preview 也走同一套校验（应 400）===')
{
  const res = await hit('/sashimi/api/preview', makePost('/sashimi/api/preview', { sandbox: 'nope' }))
  console.log('HTTP:', res.statusCode, res.statusCode === 400 ? '✓ 拒绝' : '✗ 竟然通过')
}

console.log('\n=== 生成块的所有权边界 ===')
{
  const cfg = {
    sandbox: 'danger-full-access', approval: 'never', userName: '主人', identity: '测试人格。',
    readLimit: 8000, readMaxBytes: 2097152, globMaxResults: 500, grepMaxMatches: 1000,
    searchMaxResults: 20, fetchMaxOutputChars: 800000, instructionsMaxBytes: 131072,
    bashTimeoutMs: 120000, maxOutputBytes: 262144, maxInlineTokens: 40000,
    disableRepeatReminder: true, disableResultPruner: true, keepSnapshots: 5,
  }
  const block = mod.buildManagedBlock(cfg)
  const ids = [...block.matchAll(/^- id: (\S+)/gm)].map((m) => m[1])
  const checks = [
    ['不含 preset-* 行（不替换发行版 plugins）', !/id:\s*preset-/.test(block)],
    ['含 shell-env（shell 工具的硬依赖）', /^-\s*id:\s*shell-env$/m.test(block)],
    ['bash 执行器仅非 Windows 启用', /bash-sandbox[\s\S]{0,200}?disabled: !!js process\.platform === 'win32'/.test(block)],
    ['pwsh 执行器仅 Windows 启用', /pwsh-sandbox[\s\S]{0,200}?disabled: !!js process\.platform !== 'win32'/.test(block)],
    ['persona 走顶层 system-prompt', /personaPrefix: &sashimi_prefix/.test(block)],
  ]
  console.log('  顶层 id:', ids.join(', '))
  let bad = 0
  for (const [label, ok] of checks) {
    if (!ok) bad++
    console.log(' ', ok ? '✓' : '✗', label)
  }
  if (bad > 0) {
    console.error(`\n✗ ${bad} 项所有权断言失败`)
    process.exit(1)
  }
}

console.log('\n✓ 离线验证全部通过')
