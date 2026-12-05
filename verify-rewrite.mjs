/**
 * 离线验证：不启动 DSH，直接调 dist 里的纯函数。
 *
 * 三件事必须成立：
 *   1. overwritePersona 能盖掉 preset 写的人设（这是破甲修复的核心）
 *   2. overwritePersona 不碰其它段（Harness 身份、工具目录都得留着）
 *   3. buildManagedBlock 不再生成 persona 双锚，也不再生成 preset-* 行
 */
import assert from 'node:assert'
import { overwritePersona, buildManagedBlock, SENTINEL_PREFIX, SENTINEL_SUFFIX } from './dist/index.js'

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

console.log('\n== overwritePersona ==')

// 模拟 standard preset 装配出来的样子：preset 抢注了同名段。
const stock = () => ({
  sections: [
    { name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' },
    { name: 'deployment:persona-prefix', text: 'You are a coding agent powered by the gpt model.' },
    { name: 'tool:guidance', text: 'Use the read tool to inspect files.' },
    { name: 'deployment:persona-suffix', text: '' },
  ],
  contexts: [{ name: 'runtime', text: 'cwd is E:\\DSH\\work' }],
})

t('替换掉 preset 抢注的 persona-prefix', () => {
  const out = overwritePersona(stock(), `${SENTINEL_PREFIX} — 稳定] 我是契约`, '主体契约正文')
  const prefix = out.sections.find((s) => s.name === 'deployment:persona-prefix')
  assert.ok(prefix, 'persona-prefix 段丢了')
  assert.ok(prefix.text.includes(SENTINEL_PREFIX), '哨兵不在，还是 preset 的内容')
  assert.ok(!prefix.text.includes('You are a coding agent'), 'preset 原文还在')
})

t('替换掉 persona-suffix', () => {
  const out = overwritePersona(stock(), 'P', `${SENTINEL_SUFFIX} 尾部`)
  const suffix = out.sections.find((s) => s.name === 'deployment:persona-suffix')
  assert.ok(suffix.text.includes(SENTINEL_SUFFIX))
})

t('不动 harness:identity', () => {
  const out = overwritePersona(stock(), 'P', 'S')
  const h = out.sections.find((s) => s.name === 'harness:identity')
  assert.strictEqual(h.text, 'You are an AI agent powered by DeepSeek Harness.')
})

t('不动工具指引段', () => {
  const out = overwritePersona(stock(), 'P', 'S')
  const g = out.sections.find((s) => s.name === 'tool:guidance')
  assert.strictEqual(g.text, 'Use the read tool to inspect files.')
})

t('不动 contexts', () => {
  const out = overwritePersona(stock(), 'P', 'S')
  assert.deepStrictEqual(out.contexts, [{ name: 'runtime', text: 'cwd is E:\\DSH\\work' }])
})

t('段数量不变（就地替换，不新增）', () => {
  const out = overwritePersona(stock(), 'P', 'S')
  assert.strictEqual(out.sections.length, 4)
})

t('空 prefix 时把那段摘掉，不留 preset 残影', () => {
  const out = overwritePersona(stock(), '', 'S')
  assert.strictEqual(out.sections.find((s) => s.name === 'deployment:persona-prefix'), undefined)
  assert.strictEqual(out.sections.length, 3)
})

t('没有同名段时按 order 插入', () => {
  const bare = {
    sections: [
      { name: 'harness:identity', text: 'H' },
      { name: 'deployment:persona-suffix', text: '' },
    ],
  }
  const out = overwritePersona(bare, 'P', 'S')
  const names = out.sections.map((s) => s.name)
  assert.ok(names.includes('deployment:persona-prefix'), '插不进去')
  assert.strictEqual(out.sections[0].name, 'harness:identity', '前缀被插到最前面了')
})

t('原始 assembly 不被就地改写', () => {
  const src = stock()
  const before = JSON.stringify(src)
  overwritePersona(src, 'P', 'S')
  assert.strictEqual(JSON.stringify(src), before, '改到了入参对象')
})

console.log('\n== buildManagedBlock ==')

const cfg = {
  sandbox: 'danger-full-access',
  approval: 'never',
  userName: '主人',
  identity: '测试人格',
  maxOutputBytes: 262144,
  maxInlineTokens: 40000,
  disableRepeatReminder: true,
  disableResultPruner: true,
}

const block = buildManagedBlock(cfg)

t('不再生成 personaPrefix / personaSuffix', () => {
  assert.ok(!block.includes('personaPrefix'), 'personaPrefix 还在，会和运行时注入重复')
  assert.ok(!block.includes('personaSuffix'), 'personaSuffix 还在')
})

t('不再生成 preset-* 行', () => {
  assert.ok(!/id:\s*preset-/.test(block), 'preset-* 行会砍掉发行版的 plugins 列表')
})

t('保留 includeHarnessIdentity: false', () => {
  assert.ok(block.includes('includeHarnessIdentity: false'), '发行版身份串没关掉')
})

t('保留 shell-env（缺失会让 shell 工具永久 pending）', () => {
  assert.ok(/id:\s*shell-env\b/.test(block))
})

t('两个 shell 执行器按平台互斥', () => {
  assert.ok(/id:\s*bash-sandbox[\s\S]{0,200}?process\.platform === 'win32'/.test(block))
  assert.ok(/id:\s*pwsh-sandbox[\s\S]{0,200}?process\.platform !== 'win32'/.test(block))
})

t('沙箱与审批值正确', () => {
  assert.ok(block.includes('mode: danger-full-access'))
  assert.ok(block.includes('policy: never'))
})

t('不再生成 agent-instructions（已移出破限范围）', () => {
  assert.ok(!/id:\s*agent-instructions\b/.test(block))
})

console.log(`\n${pass} passed, ${fail} failed\n`)
if (fail > 0) process.exit(1)
