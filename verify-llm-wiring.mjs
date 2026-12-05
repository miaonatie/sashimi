/**
 * 验证 models 路由的数据源链路。
 *
 * 关键点：
 *  1. llm 服务必须通过 ctx.inject(['llm'], ...) 拿到，不能 Reflect.get
 *  2. providers 来自 listProviders()（同步）
 *  3. models 来自 listModels(provider)（异步）
 *  4. efforts 来自 prepareCall(provider, model) 的 model.reasoning.efforts
 *     —— 这是「该模型真实支持的档位」，不是硬编码
 */
import fs from 'node:fs'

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

const dist = fs.readFileSync('dist/index.js', 'utf8')
const distClient = fs.readFileSync('dist/client.js', 'utf8')

console.log('\n== 后端：llm 服务接入 ==')

const checks = [
  ['用 inject 声明 llm 依赖（不是 Reflect.get）',
    /inject\(\[['"]llm['"]\]/.test(dist)],
  ['保留了 webServer 的注入',
    /inject!?\(\[['"]webServer['"]\]/.test(dist)],
  ['调用 listProviders', /listProviders/.test(dist)],
  ['调用 listModels', /listModels/.test(dist)],
  ['调用 prepareCall 取 efforts', /prepareCall/.test(dist)],
  ['读取 reasoning.efforts', /reasoning\?*\.?\s*efforts|\.reasoning/.test(dist)],
  ['返回 effortsByModel', /effortsByModel/.test(dist)],
  ['efforts 有上限保护', /slice\(0,\s*40\)/.test(dist)],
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

console.log('\n== 前端：三级联动 ==')

const fe = [
  ['providerSelect 选择器', /providerSelect/.test(distClient)],
  ['modelSelect 选择器', /modelSelect/.test(distClient)],
  ['effortSelect 选择器', /effortSelect/.test(distClient)],
  ['effort 优先用 effortsByModel', /effortsByModel/.test(distClient)],
  ['换 provider 时清空 model', /next\.modelName\s*=\s*''/.test(distClient)],
  ['换 model 时重拉 efforts', /onModelChange/.test(distClient)],
  ['保留自定义手填兜底', /__custom__/.test(distClient)],
]

for (const [name, ok] of fe) {
  if (ok) {
    pass += 1
    console.log(`  ok   ${name}`)
  } else {
    fail += 1
    console.log(`  FAIL ${name}`)
  }
}

console.log('\n== 现有运行实例的实测（重启前基线）==')

// 读一下当前实例返回，作为对照
try {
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
              resolve({ raw: b })
            }
          })
        },
      )
      req.on('error', () => resolve({ error: true }))
      req.on('timeout', () => {
        req.destroy()
        resolve({ error: 'timeout' })
      })
      req.end()
    })

  const st = await get('/sashimi/api/state')
  if (st && st.state) {
    console.log(`  state.model = ${JSON.stringify(st.state.model)}`)
    console.log(`  effective   = ${st.state.effective}`)
    pass += 1
    console.log('  ok   能读到盘上的模型配置')
  } else {
    console.log('  （当前实例不可达，跳过）')
  }

  const md = await get('/sashimi/api/models')
  if (md && md.ok) {
    console.log(`  providers = ${(md.providers || []).length}`)
    console.log(`  reason    = ${md.reason || '(无)'}`)
    if ((md.providers || []).length <= 1 && md.reason) {
      console.log('  ⚠ 当前实例仍是旧代码（llm 未接入），重启后会变多')
    } else if ((md.providers || []).length > 1) {
      pass += 1
      console.log('  ok   llm 已接入，providers 有多项')
    }
  }
} catch (e) {
  console.log(`  （探测失败：${e.message}）`)
}

console.log(`\n${pass} passed, ${fail} failed\n`)
if (fail) process.exit(1)

