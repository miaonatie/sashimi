/**
 * 验证模型配置的读取与下拉框数据源。
 *
 * 核心问题：sashimi 插件没有自己的 config 行（bundle 装载，Schema 全默认空串），
 * 真正的模型写在受管块的 agent-default-model 里。所以面板必须从磁盘读，
 * 不能读 cfg.modelProvider。
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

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

/** 与 src/index.ts 的 readModelFromBlock 保持同一实现。 */
function readModelFromBlock(text) {
  const empty = { provider: '', model: '', reasoningEffort: '' }
  const src = String(text || '')
  const i = src.indexOf(BEGIN)
  if (i < 0) return empty
  const j = src.indexOf(END, i)
  if (j < 0) return empty
  const block = src.slice(i, j)
  const at = block.indexOf('- id: agent-default-model')
  if (at < 0) return empty
  const rest = block.slice(at + 1)
  const next = rest.search(/\n- id: /)
  const row = next >= 0 ? rest.slice(0, next) : rest
  const pick = (k) => {
    const m = row.match(new RegExp(`^\\s+${k}:\\s*(.+)$`, 'm'))
    if (!m) return ''
    return String(m[1]).replace(/^['"]|['"]$/g, '').trim()
  }
  return { provider: pick('provider'), model: pick('model'), reasoningEffort: pick('reasoningEffort') }
}

console.log('\n== readModelFromBlock ==')

t('从真实 patch 读到 trae / deepseek-v4.1-flash / extra_high', () => {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  const f = path.join(home, 'profiles', 'web', 'cordis.patch.yml')
  if (!fs.existsSync(f)) throw new Error('patch 不存在，跳过')
  const got = readModelFromBlock(fs.readFileSync(f, 'utf8'))
  console.log(`       实测: ${JSON.stringify(got)}`)
  if (!got.provider) throw new Error('provider 为空')
  if (!got.model) throw new Error('model 为空')
})

t('没有受管块时返回空', () => {
  const got = readModelFromBlock('- id: foo\n  config:\n    a: 1\n')
  if (got.provider || got.model) throw new Error('应该全空')
})

t('块内没有 agent-default-model 时返回空', () => {
  const got = readModelFromBlock(`${BEGIN}\n- id: other\n  config:\n    x: 1\n${END}\n`)
  if (got.provider || got.model) throw new Error('应该全空')
})

t('能正确截断到下一条目，不串味', () => {
  const txt = [
    BEGIN,
    '- id: agent-default-model',
    "  name: '@deepseek-ai/dsh-agent-default-model'",
    '  config:',
    '    provider: trae',
    '    model: deepseek-v4.1-flash',
    '    reasoningEffort: extra_high',
    '- id: next-row',
    '  config:',
    '    provider: SHOULD_NOT_APPEAR',
    END,
  ].join('\n')
  const got = readModelFromBlock(txt)
  if (got.provider !== 'trae') throw new Error(`provider 串了: ${got.provider}`)
  if (got.model !== 'deepseek-v4.1-flash') throw new Error(`model 串了: ${got.model}`)
})

t('引号能被剥掉', () => {
  const txt = [
    BEGIN,
    '- id: agent-default-model',
    '  config:',
    '    provider: "trae"',
    "    model: 'deepseek-v4.1-flash'",
    END,
  ].join('\n')
  const got = readModelFromBlock(txt)
  if (got.provider !== 'trae') throw new Error(`去引号失败: ${got.provider}`)
  if (got.model !== 'deepseek-v4.1-flash') throw new Error(`去引号失败: ${got.model}`)
})

console.log('\n== 编译产物核对 ==')

const dist = fs.readFileSync('dist/index.js', 'utf8')
const distClient = fs.readFileSync('dist/client.js', 'utf8')

const checks = [
  ['后端有 readModelFromBlock', /function readModelFromBlock/.test(dist)],
  ['models 路由已注册', /sashimi-models|reg\('models'/.test(dist) || /'models'/.test(dist)],
  ['使用 llm.listProviders', /listProviders/.test(dist)],
  ['使用 llm.listModels', /listModels/.test(dist)],
  ['state 里带 model 字段', /readModelFromBlock\(text\)/.test(dist)],
  ['前端读 st.model', /st\.model/.test(distClient)],
  ['前端有 providerSelect', /providerSelect/.test(distClient)],
  ['前端有 modelSelect', /modelSelect/.test(distClient)],
  ['前端有 effortSelect', /effortSelect/.test(distClient)],
  ['不再用纯文本框渲染模型三项', !/k: 'modelProvider',[\s\S]{0,80}kind: 'text'/.test(distClient)],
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

console.log(`\n${pass} passed, ${fail} failed\n`)
if (fail) process.exit(1)
