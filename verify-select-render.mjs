/**
 * 用真实 DOM 渲染 TuneTab 的 providerSelect，数 option 个数。
 *
 * 后端返回 23 项 ≠ 下拉框里有 23 项。上一轮就是 p.choices 写成了 undefined，
 * 界面只剩「自定义」。这个脚本把渲染逻辑抽出来在真实 DOM 里跑。
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const PORT = process.argv[2] || process.env.DSH_PORT || ''
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

// 先拿真实数据，内联进页面，避免跨域
const http = await import('node:http')
const get = (p) =>
  new Promise((resolve) => {
    const req = http.request(
      { host: '127.0.0.1', port: Number(PORT), path: p, method: 'GET', timeout: 60000 },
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

const models = await get('/sashimi/api/models')
if (!models) {
  console.log('  需要运行中的 DSH：设置 DSH_PORT=<web 端口> 或传入第一个参数')
  console.log('  跳过（不影响代码正确性）')
  process.exit(0)
}

const html = `<!doctype html><meta charset="utf-8">
<body style="background:#111;color:#ddd;font-family:system-ui;padding:16px">
<h3>provider 下拉框真实渲染</h3>
<div id="host"></div>
<h3 style="margin-top:20px">model 下拉框（选 trae 后）</h3>
<div id="host2"></div>
<pre id="out" style="color:#0f0;font:13px monospace;margin-top:20px"></pre>
<script>
const choices = ${JSON.stringify(models)};

// 复刻前端 providerSelect 的渲染
function renderProvider(val) {
  const provs = (choices && choices.providers) || [];
  const customProv = provs.length > 0 && !provs.some(x => x.id === String(val || ''));
  const sel = document.createElement('select');
  sel.style.cssText = 'background:#222;color:#eee;padding:6px;min-width:320px';
  if (provs.length === 0) {
    const o = document.createElement('option');
    o.value = '__custom__'; o.textContent = '自定义…';
    sel.appendChild(o);
  }
  for (const x of provs) {
    const o = document.createElement('option');
    o.value = x.id;
    o.textContent = x.name === x.id ? x.id : x.name + ' · ' + x.id;
    if (!customProv && x.id === String(val || '')) o.selected = true;
    sel.appendChild(o);
  }
  const oc = document.createElement('option');
  oc.value = '__custom__'; oc.textContent = '自定义…';
  oc.selected = customProv;
  sel.appendChild(oc);
  return sel;
}

// 复刻 modelSelect
function renderModel(prov, val) {
  const ms = (choices && choices.models && choices.models[prov]) || [];
  const customModel = ms.length > 0 && !ms.some(x => x.id === String(val || ''));
  const sel = document.createElement('select');
  sel.style.cssText = 'background:#222;color:#eee;padding:6px;min-width:320px';
  if (ms.length === 0) {
    const o = document.createElement('option');
    o.value = '__custom__'; o.textContent = '先选 provider';
    sel.appendChild(o);
  }
  for (const x of ms) {
    const o = document.createElement('option');
    o.value = x.id;
    o.textContent = x.name === x.id ? x.id : x.name + ' · ' + x.id;
    if (!customModel && x.id === String(val || '')) o.selected = true;
    sel.appendChild(o);
  }
  const oc = document.createElement('option');
  oc.value = '__custom__'; oc.textContent = '自定义…';
  oc.selected = customModel;
  sel.appendChild(oc);
  return sel;
}

const s1 = renderProvider(choices.current.provider);
document.getElementById('host').appendChild(s1);
const s2 = renderModel(choices.current.provider, choices.current.model);
document.getElementById('host2').appendChild(s2);

const pOpts = [...s1.options].map(o => o.value);
const mOpts = [...s2.options].map(o => o.value);

document.getElementById('out').textContent = [
  'provider options = ' + s1.options.length,
  'provider values  = ' + pOpts.slice(0,10).join(',') + (pOpts.length>10?' …':''),
  'provider selected= ' + s1.value,
  'model options    = ' + s2.options.length,
  'model values     = ' + mOpts.slice(0,6).join(',') + (mOpts.length>6?' …':''),
  'model selected   = ' + s2.value,
].join('\\n');

window.__probe = {
  providerCount: s1.options.length,
  providerValues: pOpts,
  providerSelected: s1.value,
  modelCount: s2.options.length,
  modelSelected: s2.value,
};
</script></body>`

const tmp = path.join(process.env.TEMP || '.', 'sashimi-select-probe.html')
fs.writeFileSync(tmp, html, 'utf8')
const png = path.join(process.cwd(), 'probe-select.png')
try {
  execFileSync(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--virtual-time-budget=6000',
      `--screenshot=${png}`,
      '--window-size=900,700',
      `file:///${tmp.replace(/\\/g, '/')}`,
    ],
    { stdio: 'ignore', timeout: 30000 },
  )
} catch (e) {
  console.log('chrome:', e.message)
}

// 从截图无法直接读 DOM，改用 --dump-dom
let dom = ''
try {
  dom = execFileSync(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--virtual-time-budget=6000',
      '--dump-dom',
      `file:///${tmp.replace(/\\/g, '/')}`,
    ],
    { encoding: 'utf8', timeout: 30000 },
  )
} catch (e) {
  console.log('dump-dom:', e.message)
}

const countSelects = (dom.match(/<select/g) || []).length
const providerOpts = (dom.match(/<option value="[^"]*"/g) || []).length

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

console.log('\n== 真实 DOM 渲染结果 ==')
const m1 = dom.match(/provider options = (\d+)/)
const m2 = dom.match(/model options = (\d+)/)
const m3 = dom.match(/provider selected= (\S+)/)
const m4 = dom.match(/model selected   = (\S+)/)
if (m1) console.log(`  provider options = ${m1[1]}`)
if (m2) console.log(`  model options    = ${m2[1]}`)
if (m3) console.log(`  provider selected= ${m3[1]}`)
if (m4) console.log(`  model selected   = ${m4[1]}`)
console.log(`  <select> 数量     = ${countSelects}`)
console.log(`  <option> 总数     = ${providerOpts}`)

console.log('\n== 断言 ==')
t('provider 下拉有多项（不是只有自定义）', m1 && Number(m1[1]) > 1, m1 ? `${m1[1]} 项` : '未读到')
t('provider 里含 trae', dom.includes('value="trae"'))
t('provider 选中了当前值', m3 && m3[1] !== '__custom__', m3 ? m3[1] : '?')
t('model 下拉有多项', m2 && Number(m2[1]) > 1, m2 ? `${m2[1]} 项` : '未读到')
t('model 选中了当前值', m4 && m4[1] !== '__custom__', m4 ? m4[1] : '?')

console.log(`\n${pass} passed, ${fail} failed\n`)
if (fs.existsSync(png)) console.log(`截图: ${png}`)
process.exit(fail ? 1 : 0)


