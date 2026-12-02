/**
 * 样式调用校验：抓「把对象当函数调」和「键根本不存在」两类错误。
 *
 * 这两类错误在 Node 里跑不出来（只有真实渲染到那一步才炸），
 * 但它们在浏览器里会让整个 slot 崩掉、面板变空白。所以在构建后静态查一遍。
 */
import fs from 'node:fs'

const src = fs.readFileSync(new URL('./src/client.js', import.meta.url), 'utf8')

// 1) 取 makeStyles 里 return 对象的全部键，记录每个键是对象还是函数
const retStart = src.indexOf('      return {\n        tone: tone,')
if (retStart < 0) { console.error('✗ 找不到 makeStyles 的 return 块'); process.exit(1) }
let depth = 0, retEnd = retStart
for (let i = src.indexOf('{', retStart); i < src.length; i++) {
  if (src[i] === '{') depth++
  else if (src[i] === '}') { depth--; if (depth === 0) { retEnd = i; break } }
}
const retBlock = src.slice(retStart, retEnd)

const kinds = new Map()
for (const m of retBlock.matchAll(/^        ([a-zA-Z][\w$]*):\s*(function\b|\{)/gm)) {
  kinds.set(m[1], m[2] === 'function' ? 'fn' : 'obj')
}

// 2) 扫描所有 S.xxx 用法
const problems = []
for (const m of src.matchAll(/\bS\.([a-zA-Z][\w$]*)\s*(\(?)/g)) {
  const key = m[1]
  const called = m[2] === '('
  const kind = kinds.get(key)
  if (!kind) {
    problems.push(`S.${key} 不存在（${called ? '被当作函数调用' : '被引用'}）`)
  } else if (called && kind === 'obj') {
    problems.push(`S.${key} 是对象，却被当函数调用`)
  } else if (!called && kind === 'fn' && !/S\.[\w$]+\s*[),;}\s]/.test(src.slice(m.index, m.index + 60))) {
    // 函数被直接当值用（极少见，提示但不阻断）
  }
}

const uniq = [...new Set(problems)]
if (uniq.length) {
  console.error('✗ 样式引用问题：')
  for (const p of uniq) console.error('   ' + p)
  process.exit(1)
}
console.log(`✓ 样式引用全部正确（${kinds.size} 个键，${new Set([...src.matchAll(/S\.([a-zA-Z][\w$]*)/g)].map(m=>m[1])).size} 个被引用）`)
