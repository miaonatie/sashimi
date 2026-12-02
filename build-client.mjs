/**
 * 构建脚本：tsc 编 Host 半边，client.js 原样拷进 dist。
 *
 * client.js 是浏览器产物（window.__ModuleLoader__ 格式），
 * 不能过 tsc —— 它没有 import/export，也不算模块。
 * 这里只做语法检查再拷贝，保证 dist 里两个文件都新鲜。
 *
 * tsc 通过它自己的 bin 脚本调用，不经 npx：
 * Node 24 起直接 spawn .cmd 会 EINVAL，而 shell:true 又带注入风险。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const SRC = path.join(ROOT, 'src')
const DIST = path.join(ROOT, 'dist')

fs.mkdirSync(DIST, { recursive: true })

// 1) tsc
const tscBin = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc')
if (!fs.existsSync(tscBin)) {
  console.error('找不到 typescript。先运行: pnpm install')
  process.exit(1)
}

const tsc = spawnSync(process.execPath, [tscBin], { cwd: ROOT, stdio: 'inherit' })
if (tsc.status !== 0) {
  console.error('tsc 编译失败')
  process.exit(tsc.status ?? 1)
}

// 2) client.js 语法检查后拷贝
const clientSrc = path.join(SRC, 'client.js')
const clientOut = path.join(DIST, 'client.js')
if (fs.existsSync(clientSrc)) {
  const check = spawnSync(process.execPath, ['--check', clientSrc], { stdio: 'inherit' })
  if (check.status !== 0) {
    console.error('client.js 语法检查失败')
    process.exit(check.status ?? 1)
  }

  // 样式引用校验：把对象当函数调、或引用不存在的样式键，
  // 浏览器里会让整个 slot 崩成空白，而语法检查查不出来。
  const styleCheck = spawnSync(process.execPath, [path.join(ROOT, 'check-styles.mjs')], {
    stdio: 'inherit',
  })
  if (styleCheck.status !== 0) {
    console.error('样式引用校验失败，已阻止构建')
    process.exit(styleCheck.status ?? 1)
  }

  fs.copyFileSync(clientSrc, clientOut)
  console.log(`client.js -> dist/client.js (${fs.statSync(clientOut).size} B)`)
}

console.log('build done')
