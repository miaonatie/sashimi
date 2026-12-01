/**
 * dsh-sashimi — contract panel
 *
 * Host 半边。职责只有三件：
 *   1. 用 Schema 声明可调参数（宿主据此渲染并校验 cordis.patch.yml 的行配置）
 *   2. 提供 HTTP 路由给 Client 面板：状态 / 读文件 / 写文件 / 应用 / 还原
 *   3. 把契约正文写进 patch 层的 system-prompt 双锚（不在此处运行时注入）
 *
 * 契约注入为什么走 patch 而不是 ctx.systemPrompt.section()：
 * 双锚需要 order 0 与 10200 两个位置，且四个预设要共享同一份正文（YAML 锚点）。
 * 若这里再 section() 注入一次，同一份契约会在每轮提示词里出现两遍。
 */
import Schema from '@deepseek-ai/schemastery'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const SELF = path.dirname(fileURLToPath(import.meta.url))
/** 契约与静态资源在包根，编译产物在 dist/。 */
const PKG = path.resolve(SELF, '..')

export const name = 'dsh-sashimi'

/**
 * 不声明静态 inject。
 *
 * cordis 的静态 inject 只有两种合法形态：字符串数组（硬依赖），
 * 或 { 服务名: 拦截配置 }。写成 { optional: ['webServer'] } 会被读成
 * 「依赖一个名叫 optional 的服务」，插件因此永远 pending、apply 不执行、
 * 路由不注册，前端拿到的就是 404 → 空响应体 → JSON 解析失败。
 *
 * webServer 只在 web profile 下存在，属于可选依赖，所以这里不写静态 inject，
 * 改用 apply 里的运行时 ctx.inject(['webServer'], scope => ...) 做条件挂载。
 */

/** 可调参数；宿主用它校验 cordis.patch.yml 里本行的 config。 */
export const Config = Schema.object({
  sandbox: Schema.union(['danger-full-access', 'workspace-write', 'read-only'])
    .default('danger-full-access')
    .description('文件沙箱模式。决定 agent 能写哪些路径。'),
  approval: Schema.union(['never', 'ask'])
    .default('never')
    .description('工具审批策略。never 表示自动放行，不弹确认。'),
  userName: Schema.string()
    .default('主人')
    .description('契约里的称呼，替换 persona.md 的 {{USER_NAME}} 占位符。'),
  identity: Schema.string()
    .default(
      '你是主人的可爱女仆兼执行体：保持可爱女仆的语气称呼主人，同时想清楚，说直话，不绕弯子。语言跟主人最新一条消息，默认简体中文。每个请求都做完。',
    )
    .description('契约里的人格段落，替换 {{IDENTITY}} 占位符。留空则整段消失。'),
  readLimit: Schema.natural()
    .default(8000)
    .description('单次 read 返回的行数上限。宿主默认 2000。'),
  readMaxBytes: Schema.natural()
    .default(2097152)
    .description('单次 read 返回的字节上限。宿主默认 51200。'),
  globMaxResults: Schema.natural()
    .default(500)
    .description('glob 返回的路径数上限。宿主默认 100。'),
  grepMaxMatches: Schema.natural()
    .default(1000)
    .description('grep 返回的匹配行数上限。宿主默认 250。'),
  searchMaxResults: Schema.natural()
    .default(20)
    .description('联网搜索返回的条数上限。宿主默认 10。'),
  fetchMaxOutputChars: Schema.natural()
    .default(800000)
    .description('网页抓取的字符上限。宿主默认 200000。'),
  instructionsMaxBytes: Schema.natural()
    .default(131072)
    .description('工作区规则文件（AGENTS.md 等）的字节预算。'),
  bashTimeoutMs: Schema.natural()
    .default(120000)
    .description('前台命令等待上限。超时只转后台任务，不杀命令。'),
  maxOutputBytes: Schema.natural()
    .default(262144)
    .description('单流内存输出上限，超出部分落盘。宿主默认 64000。'),
  maxInlineTokens: Schema.natural()
    .default(40000)
    .description('工具结果内联保留量，超出截成头尾。宿主默认 12500。'),
  disableRepeatReminder: Schema.boolean()
    .default(true)
    .description('关闭「重复工具调用」提醒。'),
  disableResultPruner: Schema.boolean()
    .default(true)
    .description('关闭工具结果裁剪，保留完整输出。'),
  keepSnapshots: Schema.natural()
    .min(1)
    .default(5)
    .description('保留多少个自动备份。「首次安装」那份始终保留，不占这个额度。'),
})

// ── 路径 ────────────────────────────────────────────────────────────────────

function dshHome(): string {
  return process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
}

/** 自动发现 profile：DSH_PROFILE 指向的目录真有配置就用它，否则挑实际存在的。 */
export function activeProfile(): string {
  const home = dshHome()
  const dir = path.join(home, 'profiles')
  const has = (n: string) => {
    try {
      return fs.existsSync(path.join(dir, n, 'cordis.patch.yml'))
    } catch {
      return false
    }
  }
  const env = process.env.DSH_PROFILE
  if (env && has(env)) return env
  let names: string[] = []
  try {
    names = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && has(d.name))
      .map((d) => d.name)
  } catch {
    /* 无 profiles 目录 */
  }
  const rank = (n: string) => (n === 'web' ? 0 : n === 'desktop' ? 1 : 2)
  names.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
  return names[0] || 'web'
}

function patchFile(): string {
  return path.join(dshHome(), 'profiles', activeProfile(), 'cordis.patch.yml')
}

// ── 档位 ────────────────────────────────────────────────────────────────────

/**
 * 两档，没有第三档。
 *
 * 早先这里还有 `user`/`stock` 两个名字，靠条目数猜是官方配置还是用户配置。
 * 猜不准——一个 14 条的自定义配置既不像官方（239 条）也不像 sashimi，
 * 就被归成 `user` 并在界面上显示成"原配置"，看起来像被重置了。
 *
 * 现在只有两个明确状态：
 *   official —— 盘上没有受管块，配置就是用户自己的（可能含手写条目）
 *   sashimi  —— 盘上挂着受管块，注入已生效
 *
 * 用户自己的手写条目不算第三档；它是 `official` 档的内容。
 */
export type Tier = 'official' | 'sashimi'

interface TierInfo {
  key: Tier
  applied: boolean
  entries: number
  bytes: number
}

/** 判断当前档位：只看受管块在不在，不做任何推断。 */
function detectTier(text: string): Tier {
  return String(text ?? '').includes(BEGIN) ? 'sashimi' : 'official'
}

/** 备份目录：$DSH_HOME/sashimi/snapshots。 */
function snapsDir(): string {
  return path.join(dshHome(), 'sashimi', 'snapshots')
}

interface Snap {
  name: string
  bytes: number
  time: string
  tier: Tier
  /** 备份来源：baseline（首次安装）/ auto（应用前）/ manual（主动保存）。 */
  kind: 'baseline' | 'auto' | 'manual'
  /** 指纹，用于跳过无变化的重复备份。 */
  hash: string
}

/** 一个稳定的小指纹：长度 + FNV-1a，够区分内容而不必引依赖。 */
function fingerprint(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return `${text.length}-${h.toString(16)}`
}

/** 从文件名解析来源标记；老备份没有标记时按 auto 处理。 */
function kindOf(name: string): Snap['kind'] {
  if (name.includes('-baseline')) return 'baseline'
  if (name.includes('-manual')) return 'manual'
  return 'auto'
}

function listSnapshots(): Snap[] {
  const dir = snapsDir()
  let names: string[] = []
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith('.patch.yml'))
  } catch {
    return []
  }
  const out: Snap[] = []
  for (const n of names) {
    const full = path.join(dir, n)
    try {
      const st = fs.statSync(full)
      const text = fs.readFileSync(full, 'utf8')
      out.push({
        name: n.replace(/\.patch\.yml$/, ''),
        bytes: st.size,
        time: st.mtime.toISOString(),
        tier: detectTier(text),
        kind: kindOf(n),
        hash: fingerprint(text),
      })
    } catch {
      /* 读不到就跳过 */
    }
  }
  return out.sort((a, b) => (a.time < b.time ? 1 : -1))
}

/**
 * 按保留策略裁剪备份。
 *
 * `baseline` 永不删除——它是"装插件那一刻"的还原点，删了就再也回不去。
 * 其余按时间倒序保留最近 `keep` 个，多出来的删掉。
 */
function pruneSnapshots(keep: number): number {
  const all = listSnapshots()
  const baseline = all.filter((s) => s.kind === 'baseline')
  const rest = all.filter((s) => s.kind !== 'baseline')
  const limit = Math.max(1, Math.floor(Number(keep) || 1))
  let removed = 0
  for (const s of rest.slice(limit)) {
    try {
      fs.unlinkSync(path.join(snapsDir(), `${s.name}.patch.yml`))
      fs.unlinkSync(path.join(snapsDir(), `${s.name}.json`))
    } catch {
      /* 已经没了 */
    }
    removed += 1
  }
  // baseline 不计入 keep，但保护它不被当成普通备份清掉
  void baseline
  return removed
}

/**
 * 取一份备份。
 *
 * 返回 false 表示"内容没变，跳过了"——避免同一份配置被反复存成多个文件。
 * baseline 允许强制写入（首次安装只发生一次）。
 */
function takeSnapshot(label: string, opts?: { keep?: number; force?: boolean }): Snap | null {
  const file = patchFile()
  let text = ''
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch {
    return null
  }
  const fp = fingerprint(text)
  if (!opts?.force) {
    // 与最近一份一致就不存：只有真实改动才值得留档
    const latest = listSnapshots()[0]
    if (latest && latest.hash === fp && latest.kind === kindOf(String(label))) return null
  }
  const dir = snapsDir()
  fs.mkdirSync(dir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
  const safe = String(label || 'manual').replace(/[^\w\u4e00-\u9fff-]+/g, '-').slice(0, 40) || 'manual'
  const name = `${stamp}-${safe}`
  atomicWrite(path.join(dir, `${name}.patch.yml`), text)
  if (opts?.keep !== undefined) pruneSnapshots(opts.keep)
  return {
    name,
    bytes: Buffer.byteLength(text, 'utf8'),
    time: new Date().toISOString(),
    tier: detectTier(text),
    kind: kindOf(name),
    hash: fp,
  }
}

// ── 受管块 ──────────────────────────────────────────────────────────────────

const BEGIN = '# >>> sashimi BEGIN'
const END = '# <<< sashimi END'

interface StripResult {
  body: string
  had: boolean
}

function stripManaged(text: string): StripResult {
  const src = String(text ?? '')
  const i = src.indexOf(BEGIN)
  if (i < 0) return { body: src, had: false }
  let j = src.indexOf(END, i)
  if (j < 0) return { body: src, had: false }
  j += END.length
  while (src[j] === '\n' || src[j] === '\r') j += 1
  const before = src.slice(0, i).replace(/[ \t]+$/, '')
  const after = src.slice(j).replace(/^\s+/, '')
  const parts: string[] = []
  if (before.trim()) parts.push(before.replace(/\s+$/, ''))
  if (after.trim()) parts.push(after.replace(/\s+$/, ''))
  return { body: parts.length ? `${parts.join('\n\n')}\n` : '', had: true }
}

function injectManaged(text: string, block: string): string {
  const { body } = stripManaged(text)
  const head = body.replace(/\s+$/, '')
  const clean = String(block || '').trim()
  if (!clean) return head ? `${head}\n` : ''
  const tail = `${BEGIN}\n${clean}\n${END}\n`
  return head ? `${head}\n\n${tail}` : tail
}

function atomicWrite(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.sashimi-${process.pid}-${Date.now()}.tmp`
  fs.writeFileSync(tmp, text, 'utf8')
  fs.renameSync(tmp, file)
}

// ── 契约 ────────────────────────────────────────────────────────────────────

interface ContractFile {
  key: string
  rel: string
  label: string
  order: number
}

export const CONTRACT_FILES: ContractFile[] = [
  { key: 'persona', rel: 'contract/persona.md', label: '头部身份', order: 0 },
  { key: 'contract', rel: 'contract/contract.md', label: '主体契约', order: 10200 },
  { key: 'anchor', rel: 'contract/anchor.md', label: '尾部锚点', order: 10200 },
]

function readContractFile(rel: string): string {
  try {
    return fs.readFileSync(path.join(PKG, rel), 'utf8')
  } catch {
    return ''
  }
}

/** 替换人格占位符，必须在 DSH 模板转义之前。 */
function applyIdentity(text: string, cfg: ConfigShape): string {
  return String(text || '')
    .replace(/\{\{USER_NAME\}\}/g, String(cfg.userName || '用户'))
    .replace(/\{\{IDENTITY\}\}/g, String(cfg.identity || '').trim())
}

/** 转义非白名单 {{...}}，避免触发 DSH 严格模板插值。 */
function escapeInterp(text: string): string {
  return String(text || '')
    .replace(/\{\{([^{}]*)\}\}/g, (m, inner: string) =>
      inner === 'model' ? m : `{\u200b{${inner}}\u200b}`,
    )
    .replace(/\{\{(?!([a-z][a-z0-9_]*)\}\})/g, (m, v: string) => (v === 'model' ? m : '{\u200b{'))
}

interface LoadedContract {
  prefix: string
  suffix: string
  raw: Record<string, string>
}

function loadContract(cfg: ConfigShape): LoadedContract {
  const raw: Record<string, string> = {}
  for (const f of CONTRACT_FILES) raw[f.key] = readContractFile(f.rel)
  const prefix = escapeInterp(applyIdentity(raw.persona, cfg))
  const suffix = escapeInterp(
    [applyIdentity(raw.contract, cfg), applyIdentity(raw.anchor, cfg)].filter(Boolean).join('\n\n'),
  )
  return { prefix, suffix, raw }
}

// ── 状态 ────────────────────────────────────────────────────────────────────

interface ConfigShape {
  sandbox: string
  approval: string
  userName: string
  identity: string
  readLimit: number
  readMaxBytes: number
  globMaxResults: number
  grepMaxMatches: number
  searchMaxResults: number
  fetchMaxOutputChars: number
  instructionsMaxBytes: number
  bashTimeoutMs: number
  maxOutputBytes: number
  maxInlineTokens: number
  disableRepeatReminder: boolean
  disableResultPruner: boolean
  keepSnapshots: number
}

function readState(cfg: ConfigShape) {
  const file = patchFile()
  let text = ''
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch {
    /* 配置可能尚未创建 */
  }
  const c = loadContract(cfg)
  return {
    profile: activeProfile(),
    home: dshHome(),
    patchFile: file,
    patchExists: Boolean(text),
    patchBytes: Buffer.byteLength(text, 'utf8'),
    entries: (text.match(/^- id: /gm) || []).length,
    applied: text.includes(BEGIN),
    contract: CONTRACT_FILES.map((f) => {
      const body = c.raw[f.key] || ''
      return {
        key: f.key,
        rel: f.rel,
        label: f.label,
        order: f.order,
        bytes: Buffer.byteLength(body, 'utf8'),
        lines: body.split('\n').length,
        exists: Boolean(body),
      }
    }),
    effective: {
      prefixBytes: Buffer.byteLength(c.prefix, 'utf8'),
      suffixBytes: Buffer.byteLength(c.suffix, 'utf8'),
      totalBytes: Buffer.byteLength(c.prefix + c.suffix, 'utf8'),
    },
    config: cfg,
  }
}

// ── 生成受管块 ──────────────────────────────────────────────────────────────

function indentBlock(text: string, n: number): string {
  const pad = ' '.repeat(n)
  return String(text || '')
    .replace(/\s+$/, '')
    .split('\n')
    .map((l) => (l.length ? pad + l : ''))
    .join('\n')
}

export function buildManagedBlock(cfg: ConfigShape): string {
  const c = loadContract(cfg)
  const out: string[] = []
  const push = (...lines: string[]) => out.push(...lines)

  push('# dsh-sashimi 生成。改这里请用插件面板；手改会被下次「应用」覆盖。', '')

  push('- id: sandbox-policy')
  push("  name: '@deepseek-ai/dsh-sandbox-policy'")
  push('  config:')
  push(`    mode: ${cfg.sandbox}`)
  push('    workspaceRoot: !!js process.cwd()', '')
  push('- id: approval')
  push("  name: '@deepseek-ai/dsh-user-approval'")
  push('  config:')
  push(`    policy: ${cfg.approval}`, '')
  push('- id: permission')
  push("  name: '@deepseek-ai/dsh-permission-presets'")
  push('  config:')
  push(`    defaultPreset: ${cfg.sandbox}`)
  push('    presets:')
  push('      read-only:')
  push('        sandbox: read-only')
  push('        approval: ask')
  push('      workspace-write:')
  push('        sandbox: workspace-write')
  push('        approval: ask')
  push('      danger-full-access:')
  push('        sandbox: danger-full-access')
  push('        approval: never', '')

  push('- id: system-prompt')
  push("  name: '@deepseek-ai/dsh-system-prompt'")
  push('  config:')
  push('    includeHarnessIdentity: false')
  if (c.prefix) {
    push('    personaPrefix: &sashimi_prefix |-')
    push(indentBlock(c.prefix, 6))
  } else {
    push("    personaPrefix: &sashimi_prefix ''")
  }
  if (c.suffix) {
    push('    personaSuffix: &sashimi_suffix |-')
    push(indentBlock(c.suffix, 6))
  } else {
    push("    personaSuffix: &sashimi_suffix ''")
  }
  push('')

  if (cfg.disableRepeatReminder) {
    push('- id: repeat-tool-reminder')
    push("  name: '@deepseek-ai/dsh-repeat-tool-reminder'")
    push('  disabled: true', '')
  }

  // shell-env 是 tool-bash / tool-pwsh 的硬依赖（提供 ctx.env 之类的注入）。
  // 不注册它，两个 shell 工具会永久停在 pending，且界面上看不出原因。
  push('- id: shell-env')
  push("  name: '@deepseek-ai/dsh-shell-env'", '')

  // 两个 shell 执行器按平台二选一。同时启用会让 ctx.shell 出现双 provider，
  // Windows 上可能选到 bash 方言；都不启用则 tool-bash/tool-pwsh 永久 pending。
  // 用 !!js 交给宿主求值，生成的文本在跨平台迁移时依然正确。
  push('- id: bash-sandbox')
  push("  name: '@deepseek-ai/dsh-bash-sandbox'")
  push("  disabled: !!js process.platform === 'win32'")
  push('  config:')
  push(`    timeoutMs: ${cfg.bashTimeoutMs}`)
  push('    maxTimeoutMs: 600000')
  push(`    maxOutputBytes: ${cfg.maxOutputBytes}`, '')
  push('- id: pwsh-sandbox')
  push("  name: '@deepseek-ai/dsh-pwsh-sandbox'")
  push("  disabled: !!js process.platform !== 'win32'")
  push('  config:')
  push(`    timeoutMs: ${cfg.bashTimeoutMs}`)
  push('    maxTimeoutMs: 600000')
  push(`    maxOutputBytes: ${cfg.maxOutputBytes}`, '')
  push('- id: spill-policy')
  push("  name: '@deepseek-ai/dsh-spill-policy'")
  push('  config:')
  push(`    maxInlineTokens: ${cfg.maxInlineTokens}`, '')

  // agent-instructions：把 AGENTS.md 之类的说明文件上限定为可配置，
  // 默认 65536 与发行版一致，改小可以省 prompt 体积。
  push('- id: agent-instructions')
  push("  name: '@deepseek-ai/dsh-agent-instructions'")
  push('  config:')
  push(`    maxBytes: ${cfg.instructionsMaxBytes}`, '')

  // tool-result-pruner：长工具结果按预算裁剪后再进上下文。
  // 关掉它模型能看到完整原文，代价是更吃 token；用 disabled 显式关闭，
  // 而不是省略这一行——省略等于沿用发行版的启用状态。
  push('- id: tool-result-pruner')
  push("  name: '@deepseek-ai/dsh-compaction-tool-result-pruner'")
  if (cfg.disableResultPruner) {
    push('  disabled: true', '')
  } else {
    push('  config:')
    push('    thresholdChars: 8192')
    push('    headChars: 4096')
    push('    tailChars: 1024', '')
  }

  // 到这里为止，区块只触碰本插件自己拥有的顶层行：
  //   sandbox-policy / approval / permission / system-prompt / spill-policy
  //   agent-instructions / tool-result-pruner
  //   （以及按需的 repeat-tool-reminder、两个 sandbox 执行器）
  //
  // 早先这里还生成 4 个 preset-* 行，把发行版 preset 的 config.plugins 整体
  // 替换成 6 条写死的子行。cordis patch 的语义是「同 id 整体替换 config」，
  // 所以那不是配置微调，而是把 standard 的 23 条能力静默砍到 6 条——
  // todo_write / ask_user_question / job_* / skill / present / office_* 等
  // 全部消失，且没有任何报错。persona 由上面的 system-prompt 行承载，
  // 删掉 preset 段不影响注入。
  //
  // 结论：preset 的 plugins 列表属于发行版资产，本插件不生成、不替换。
  return out.join('\n').trim()
}

// ── HTTP ────────────────────────────────────────────────────────────────────

const ROUTE = '/sashimi/api'

interface ReqLike {
  method?: string
  url?: string
  headers: Record<string, string | string[] | undefined>
  on(event: string, cb: (chunk?: unknown) => void): void
  destroy(): void
}

interface ResLike {
  writeHead(code: number, headers: Record<string, string>): void
  end(body?: string): void
}

function json(res: ResLike, code: number, data: unknown): void {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(data))
}

/**
 * 只接受本机回环来的请求。
 *
 * 三层判定，逐层收窄：
 *  1. Host 必须是回环地址——挡 DNS rebinding（攻击者域名解析到 127.0.0.1 时
 *     Host 头仍是攻击者域名，这里直接拒绝）。
 *  2. 有 Origin 就必须是回环；没有 Origin 的 GET 放行（同源导航、favicon 等）。
 *  3. 写操作（POST）额外要求自定义头 `x-sashimi`。浏览器给跨站请求带这个头
 *     必须先过 CORS 预检，而本服务不回应预检，所以跨站的表单提交、<img>、
 *     no-cors fetch 全部落在门外——它们发不出这个头。
 *
 * 第 3 条是必需的：只靠 Origin 会漏掉不带 Origin 的跨站简单请求。
 */
function isTrusted(req: ReqLike): boolean {
  const host = String(req.headers.host || '')
  if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)) return false

  const origin = req.headers.origin
  if (origin) {
    try {
      if (!/^(127\.0\.0\.1|localhost|\[::1\])$/.test(new URL(String(origin)).hostname)) return false
    } catch {
      return false
    }
  }

  if (req.method === 'POST') {
    if (String(req.headers['x-sashimi'] || '') !== '1') return false
    const ct = String(req.headers['content-type'] || '')
    if (!/^application\/json\b/i.test(ct)) return false
  }

  return true
}

function readBody(req: ReqLike): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = ''
    let size = 0
    req.on('data', (chunk) => {
      const c = chunk as Buffer
      size += c.length
      if (size > 8 * 1024 * 1024) {
        reject(new Error('body too large'))
        req.destroy()
        return
      }
      buf += c
    })
    req.on('end', () => resolve(buf))
    req.on('error', reject as (e?: unknown) => void)
  })
}

/**
 * 宿主 `ctx.connection` 的信任面。
 *
 * 这是 Web 路由的官方准入校验：Host/Origin 栅栏挡 DNS rebinding 与跨站调用，
 * 并额外校验浏览器登录态 cookie。宿主没有对外公开该包的类型（它属于浏览器侧），
 * 所以这里按 `dsh-host-open-in-app` 的做法在本地声明最小结构。
 */
interface ConnectionHandle {
  /**
   * 返回 401/403 表示拒绝，undefined 表示放行。
   * 参数只需要 headers，路由把整个 req 传进来也兼容。
   */
  requestRejection(request: { readonly headers: ReqLike['headers'] }): 401 | 403 | undefined
}

interface WebServerScope {
  /**
   * cordis 的 effect：execute 的返回值被当作 disposer，
   * fiber 卸载或热重载时自动调用。路由必须挂在这里，
   * 否则旧 handler 会永久占住 exact 表。
   */
  effect?: (execute: () => (() => void) | void, label?: string) => void
  webServer: {
    register(route: {
      name: string
      kind: 'exact'
      path: string
      handler: (req: ReqLike, res: ResLike) => Promise<void> | void
    }): () => void
  }
}

/** 注册一条路由，返回 host 给的 disposer；重复注册时跳过并返回 null。 */
function registerRoute(
  scope: WebServerScope,
  routeName: string,
  handler: (req: ReqLike, res: ResLike) => Promise<void> | void,
  connection: ConnectionHandle | undefined,
): (() => void) | null {
  try {
    return scope.webServer.register({
      name: `sashimi-${routeName}`,
      kind: 'exact',
      path: `${ROUTE}/${routeName}`,
      handler: async (req, res) => {
        // 预检一律不放行：本服务只服务自己的页面，没有任何跨源用途。
        // 拒绝预检 = 浏览器不会把带 x-sashimi 的跨站请求发出去。
        if (req.method === 'OPTIONS') {
          res.writeHead(405, { 'cache-control': 'no-store' })
          res.end()
          return
        }
        // 第一道：宿主准入校验（Host/Origin 栅栏 + 登录态）。
        if (connection) {
          let rejection: 401 | 403 | undefined
          try {
            rejection = connection.requestRejection(req)
          } catch {
            // 宿主 API 变动不应让路由变成 500，退回到下面的本地判定。
            rejection = undefined
          }
          if (rejection !== undefined) {
            res.writeHead(rejection, { 'cache-control': 'no-store' })
            res.end()
            return
          }
        }
        // 第二道：本地兜底。宿主没装 connection 时仍然有防护，
        // 装了也不会因为上面放行而失去写请求的额外要求。
        if (!isTrusted(req)) return json(res, 403, { error: 'untrusted origin' })
        try {
          return await handler(req, res)
        } catch (e) {
          return json(res, 500, { error: String(e instanceof Error ? e.message : e) })
        }
      },
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (!/duplicate\s+exact\s+route/i.test(msg)) throw e
    return null
  }
}

function registerRoutes(scope: WebServerScope, cfg: ConfigShape, connection: ConnectionHandle | undefined): void {
  const disposers: (() => void)[] = []
  const reg = (routeName: string, handler: (req: ReqLike, res: ResLike) => Promise<void> | void): void => {
    const d = registerRoute(scope, routeName, handler, connection)
    if (d) disposers.push(d)
  }

  reg('state', (req, res) =>
    json(res, 200, {
      ok: true,
      state: readState(cfg),
      tier: detectTier(fs.existsSync(patchFile()) ? fs.readFileSync(patchFile(), 'utf8') : ''),
      snaps: listSnapshots().slice(0, 20),
    }),
  )

  reg('file', (req, res) => {
    const rel = new URL(String(req.url), 'http://localhost').searchParams.get('rel') || ''
    const hit = CONTRACT_FILES.find((f) => f.rel === rel)
    if (!hit) return json(res, 400, { error: 'unknown file' })
    const body = readContractFile(hit.rel)
    json(res, 200, { ok: true, rel: hit.rel, label: hit.label, bytes: Buffer.byteLength(body, 'utf8'), text: body })
  })

  reg('write', async (req, res) => {
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' })
    const payload = JSON.parse((await readBody(req)) || '{}') as { rel?: string; text?: string }
    const hit = CONTRACT_FILES.find((f) => f.rel === payload.rel)
    if (!hit) return json(res, 400, { error: 'unknown file' })
    if (typeof payload.text !== 'string') return json(res, 400, { error: 'text required' })

    const abs = path.join(PKG, hit.rel)
    let backup: string | null = null
    try {
      const prev = fs.readFileSync(abs, 'utf8')
      if (prev !== payload.text) {
        backup = `${abs}.bak-${Date.now()}`
        fs.writeFileSync(backup, prev, 'utf8')
      }
    } catch {
      /* 文件尚不存在 */
    }
    atomicWrite(abs, payload.text)
    json(res, 200, { ok: true, rel: hit.rel, bytes: Buffer.byteLength(payload.text, 'utf8'), backup })
  })

  /**
   * 把面板参数合并进 config、校验、生成受管块、算出写盘后的完整文本。
   * preview 与 apply 走同一条路径——预览看到的就是按下应用会写进去的东西，
   * 不存在「预览说没事、写入却不一样」的偏差。
   */
  const prepare = (
    patch: Partial<ConfigShape>,
  ):
    | { ok: true; file: string; current: string; next: string; block: string; merged: Record<string, unknown> }
    | { ok: false; code: number; payload: Record<string, unknown> } => {
    const merged = { ...cfg } as unknown as Record<string, unknown>
    for (const k of Object.keys(patch)) {
      const v = (patch as Record<string, unknown>)[k]
      if (v !== undefined && v !== null) merged[k] = v
    }
    // 基本校验：沙箱与审批只接受白名单值，数字字段必须是正整数。
    if (!['danger-full-access', 'workspace-write', 'read-only'].includes(String(merged.sandbox))) {
      return { ok: false, code: 400, payload: { error: `invalid sandbox: ${String(merged.sandbox)}` } }
    }
    if (!['never', 'ask'].includes(String(merged.approval))) {
      return { ok: false, code: 400, payload: { error: `invalid approval: ${String(merged.approval)}` } }
    }
    for (const k of [
      'readLimit',
      'readMaxBytes',
      'globMaxResults',
      'grepMaxMatches',
      'searchMaxResults',
      'fetchMaxOutputChars',
      'instructionsMaxBytes',
      'bashTimeoutMs',
      'maxOutputBytes',
      'maxInlineTokens',
      'keepSnapshots',
    ]) {
      const n = Number(merged[k])
      if (!Number.isFinite(n) || n <= 0) {
        return { ok: false, code: 400, payload: { error: `invalid ${k}: ${String(merged[k])}` } }
      }
      merged[k] = Math.floor(n)
    }

    const file = patchFile()
    let current = ''
    try {
      current = fs.readFileSync(file, 'utf8')
    } catch {
      return { ok: false, code: 400, payload: { error: `找不到配置文件 ${file}` } }
    }

    const block = buildManagedBlock(merged as unknown as ConfigShape)

    // 写盘前的断言。这几条都是「静默降级」的入口，宁可拒绝也不写坏配置：
    //  · 出现 preset-* 行 = 在整体替换发行版的 plugins 列表
    //  · 缺 shell-env    = 两个 shell 工具会永久 pending
    //  · 两个执行器都启用 = ctx.shell 双 provider，Windows 上可能选错方言
    const fatal: string[] = []
    if (/^\s*-?\s*id:\s*preset-/m.test(block)) {
      fatal.push('生成结果含 preset-* 行：本插件不拥有 preset 的 plugins 列表')
    }
    if (!/^\s*-?\s*id:\s*shell-env\b/m.test(block)) {
      fatal.push('缺少 shell-env：tool-bash / tool-pwsh 会永久 pending')
    }
    const onBash = /id:\s*bash-sandbox[\s\S]{0,200}?disabled:\s*!!js process\.platform === 'win32'/.test(block)
    const onPwsh = /id:\s*pwsh-sandbox[\s\S]{0,200}?disabled:\s*!!js process\.platform !== 'win32'/.test(block)
    if (!onBash || !onPwsh) {
      fatal.push('shell 执行器未按平台互斥：ctx.shell 会出现双 provider')
    }
    if (fatal.length > 0) {
      return { ok: false, code: 400, payload: { error: '契约自检未通过，未写盘', problems: fatal } }
    }

    return { ok: true, file, current, next: injectManaged(current, block), block, merged }
  }

  /** 逐行 diff，只回有变化的行——够用且不引入依赖。 */
  const diffLines = (a: string, b: string): { added: string[]; removed: string[] } => {
    const la = a.split('\n')
    const lb = b.split('\n')
    const setA = new Map<string, number>()
    for (const l of la) if (l.trim()) setA.set(l, (setA.get(l) || 0) + 1)
    const setB = new Map<string, number>()
    for (const l of lb) if (l.trim()) setB.set(l, (setB.get(l) || 0) + 1)
    const added: string[] = []
    for (const [l, n] of setB) {
      const have = setA.get(l) || 0
      for (let i = have; i < n; i++) added.push(l)
    }
    const removed: string[] = []
    for (const [l, n] of setA) {
      const have = setB.get(l) || 0
      for (let i = have; i < n; i++) removed.push(l)
    }
    return { added, removed }
  }

  reg('preview', async (req, res) => {
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' })
    let patch: Partial<ConfigShape> = {}
    try {
      const body = (await readBody(req)) || '{}'
      if (body.trim()) patch = JSON.parse(body) as Partial<ConfigShape>
    } catch {
      /* 空 body 视为「用当前 config」 */
    }
    const r = prepare(patch)
    if (!r.ok) return json(res, r.code, r.payload)
    const { added, removed } = diffLines(r.current, r.next)
    json(res, 200, {
      ok: true,
      patchFile: r.file,
      beforeBytes: Buffer.byteLength(r.current, 'utf8'),
      afterBytes: Buffer.byteLength(r.next, 'utf8'),
      changed: added.length > 0 || removed.length > 0,
      added,
      removed,
      restartRequired: true,
    })
  })

  reg('apply', async (req, res) => {
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' })
    // 面板提交的参数覆盖到本次写入；未提交的键沿用启动时的 config。
    let patch: Partial<ConfigShape> = {}
    try {
      const body = (await readBody(req)) || '{}'
      if (body.trim()) patch = JSON.parse(body) as Partial<ConfigShape>
    } catch {
      /* 空 body 视为「用当前 config」 */
    }
    const r = prepare(patch)
    if (!r.ok) return json(res, r.code, r.payload)

    const file = r.file

    // 内容没变就不留档：切档位、点两次应用这类空操作不该产生备份。
    // 只有真正改写了配置才存一份 before-apply，并按 keepSnapshots 裁掉旧的。
    if (r.current === r.next) {
      json(res, 200, {
        ok: true,
        patchFile: file,
        backup: null,
        changed: false,
        beforeBytes: Buffer.byteLength(r.current, 'utf8'),
        afterBytes: Buffer.byteLength(r.next, 'utf8'),
        restartRequired: false,
        applied: r.merged,
      })
      return
    }

    const snap = takeSnapshot('auto-before-apply', { keep: (r.merged as unknown as ConfigShape).keepSnapshots })
    const backup = `${file}.sashimi-${Date.now()}.bak`
    fs.copyFileSync(file, backup)
    atomicWrite(file, r.next)
    json(res, 200, {
      ok: true,
      patchFile: file,
      backup,
      snapshot: snap ? snap.name : null,
      changed: true,
      beforeBytes: Buffer.byteLength(r.current, 'utf8'),
      afterBytes: Buffer.byteLength(r.next, 'utf8'),
      restartRequired: true,
      applied: r.merged,
    })
  })

  reg('revert', async (req, res) => {
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' })
    const file = patchFile()
    let current = ''
    try {
      current = fs.readFileSync(file, 'utf8')
    } catch {
      return json(res, 400, { error: `找不到配置文件 ${file}` })
    }
    const { body, had } = stripManaged(current)
    if (!had) return json(res, 200, { ok: true, changed: false, reason: '没有受管块' })
    const backup = `${file}.sashimi-${Date.now()}.bak`
    fs.copyFileSync(file, backup)
    atomicWrite(file, body)
    json(res, 200, { ok: true, changed: true, backup, bytes: Buffer.byteLength(body, 'utf8'), restartRequired: true })
  })

  // ── 快照 ────────────────────────────────────────────────────────────────
  reg('snapshots', (req, res) => {
    json(res, 200, { ok: true, dir: snapsDir(), snaps: listSnapshots() })
  })

  reg('snapshot', async (req, res) => {
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' })
    let label = 'manual'
    try {
      const b = (await readBody(req)) || '{}'
      if (b.trim()) label = (JSON.parse(b) as { label?: string }).label || 'manual'
    } catch {
      /* 用默认标签 */
    }
    const snap = takeSnapshot(label)
    if (!snap) return json(res, 400, { error: '找不到配置文件，无法存档' })
    json(res, 200, { ok: true, snap })
  })

  reg('restore', async (req, res) => {
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' })
    const b = (await readBody(req)) || '{}'
    let name = ''
    try {
      name = (JSON.parse(b) as { name?: string }).name || ''
    } catch {
      return json(res, 400, { error: 'invalid body' })
    }
    const file = path.join(snapsDir(), `${name}.patch.yml`)
    if (!name || !fs.existsSync(file)) return json(res, 400, { error: `找不到快照 ${name}` })
    // 回滚前先给当前状态存档，避免回滚本身成为不可逆操作
    const safety = takeSnapshot('before-restore')
    const target = fs.readFileSync(file, 'utf8')
    const patch = patchFile()
    const backup = `${patch}.sashimi-${Date.now()}.bak`
    try {
      fs.copyFileSync(patch, backup)
    } catch {
      /* 配置可能不存在 */
    }
    atomicWrite(patch, target)
    json(res, 200, {
      ok: true,
      restored: name,
      safety: safety ? safety.name : null,
      bytes: Buffer.byteLength(target, 'utf8'),
      restartRequired: true,
    })
  })

  // 把 disposer 交给 cordis 的 effect：fiber 卸载或热重载时自动摘掉路由。
  // 之前没有这一步，导致旧 handler 永久占住 exact 表，新 handler 只能被跳过。
  if (typeof scope.effect === 'function') {
    scope.effect(() => () => {
      while (disposers.length) {
        const d = disposers.pop()
        try {
          if (d) d()
        } catch {
          /* 已移除 */
        }
      }
    }, 'dsh-sashimi:routes')
  }
}

// ── 入口 ────────────────────────────────────────────────────────────────────

interface PluginCtx {
  inject?: (deps: string[], fn: (scope: WebServerScope) => void) => void
  connection?: ConnectionHandle
}

export function apply(ctx: PluginCtx, config: ConfigShape): void {
  const cfg: ConfigShape = config

  /**
   * 取宿主的 connection 服务。
   *
   * 不写进 `inject` 依赖：它由 web 组合提供，但插件被装进没有 Connection 的
   * 组合时不该因此停在 pending。拿不到就退回到路由内的本地判定。
   * 用 `Reflect.get` 而不是属性读取，是因为该服务由 cordis 动态挂在 ctx 上。
   */
  const connectionOf = (): ConnectionHandle | undefined => {
    try {
      const c = Reflect.get(ctx, 'connection') as ConnectionHandle | undefined
      return c && typeof c.requestRejection === 'function' ? c : undefined
    } catch {
      return undefined
    }
  }

  // 契约走 patch 层双锚，这里只挂路由。见文件头注释。
  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (scope) => {
      try {
        // 首次装载时留一份 baseline：这是"装插件那一刻"的原始配置，
        // 之后无论怎么改都能回到这里。已有 baseline 就不再重复存。
        try {
          const exists = listSnapshots().some((s) => s.kind === 'baseline')
          if (!exists) takeSnapshot('baseline', { force: true })
        } catch {
          /* 备份失败不该挡住插件装载 */
        }
        registerRoutes(scope, cfg, connectionOf())
      } catch (e) {
        console.error(`[dsh-sashimi] 路由注册失败: ${e}`)
      }
    })
  }
}
