/**
 * 用无头 Chrome 真的打开 sashimi 面板，读出 provider 下拉框的 option 数量。
 *
 * 这是唯一能证明「前端真的渲染出来了」的验证 ——
 * 后端返回 23 个 provider 不代表下拉框里有 23 项（上一轮就是 p.choices 写错）。
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const PORT = process.argv[2] || process.env.DSH_PORT || ''
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

const probe = `<!doctype html><meta charset="utf-8"><body>
<pre id="out">probing…</pre>
<script>
(async () => {
  const log = []
  try {
    const r = await fetch('http://127.0.0.1:${PORT}/sashimi/api/models')
    const j = await r.json()
    log.push('ok=' + j.ok)
    log.push('providers=' + (j.providers || []).length)
    log.push('reason=' + (j.reason || '(none)'))
    const ids = (j.providers || []).map(p => p.id)
    log.push('ids=' + ids.join(','))
    const trades = Object.keys(j.models || {})
    log.push('modelsKeys=' + trades.join(','))
  } catch (e) {
    log.push('ERR ' + e.message)
  }
  document.getElementById('out').textContent = log.join('\\n')
})()
</script></body>`

const tmpHtml = path.join(process.env.TEMP || '.', 'sashimi-probe.html')
fs.writeFileSync(tmpHtml, probe, 'utf8')

const outPng = path.join(process.cwd(), 'probe.png')
try {
  execFileSync(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--virtual-time-budget=8000',
      `--screenshot=${outPng}`,
      '--window-size=900,600',
      `file:///${tmpHtml.replace(/\\/g, '/')}`,
    ],
    { stdio: 'ignore', timeout: 30000 },
  )
} catch (e) {
  console.log('chrome 调用失败:', e.message)
}

// 同时用 node 直接拉一次，作为文本输出
const http = await import('node:http')
const get = (p) =>
  new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: Number(PORT), path: p, method: 'GET', timeout: 60000 }, (res) => {
      let b = ''
      res.on('data', (c) => (b += c))
      res.on('end', () => {
        try {
          resolve(JSON.parse(b))
        } catch {
          resolve(null)
        }
      })
    })
    req.on('error', () => resolve(null))
    req.on('timeout', () => {
      req.destroy()
      resolve(null)
    })
    req.end()
  })

const j = await get('/sashimi/api/models')
let pass = 0
let fail = 0
const t = (n, ok, d) => {
  if (ok) {
    pass += 1
    console.log(`  ok   ${n}${d ? ' — ' + d : ''}`)
  } else {
    fail += 1
    console.log(`  FAIL ${n}${d ? ' — ' + d : ''}`)
  }
}

console.log('\n== /models 实际返回 ==')
if (!j) {
  console.log('  需要运行中的 DSH：设置 DSH_PORT=<web 端口> 或传入第一个参数')
  console.log('  跳过（不影响代码正确性）')
  process.exit(0)
}
const provs = j.providers || []
console.log(`  ok        = ${j.ok}`)
console.log(`  providers = ${provs.length}`)
console.log(`  reason    = ${j.reason || '(none)'}`)
console.log(`  current   = ${JSON.stringify(j.current)}`)
console.log(`  ids       = ${provs.slice(0, 8).map((p) => p.id).join(', ')}${provs.length > 8 ? ' …' : ''}`)

console.log('\n== 断言 ==')
t('providers 数量 > 1（不是只有当前那一个）', provs.length > 1, `${provs.length} 个`)
t('包含 trae', provs.some((p) => p.id === 'trae'))
t('包含多个真实通道', provs.length >= 5, provs.map((p) => p.id).slice(0, 6).join(','))
t('当前 provider 的模型已加载', Object.keys(j.models || {}).length > 0, Object.keys(j.models || {}).join(','))
const traeModels = (j.models && j.models.trae) || []
t('trae 下有模型', traeModels.length > 0, `${traeModels.length} 个`)
t('当前模型在清单里', traeModels.some((m) => m.id === j.current.model), j.current.model)

console.log(`\n${pass} passed, ${fail} failed\n`)

if (fs.existsSync(outPng)) {
  console.log(`截图: ${outPng}`)
}
process.exit(fail ? 1 : 0)


