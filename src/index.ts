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

/** 自动备份保留份数。界面上不暴露——回滚主要靠关开关和切预设，这里只是兜底。 */
const AUTO_BACKUP_KEEP = 5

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
  /** 用户改过的显示名，存在 settings.json 的 snapLabels 里。 */
  label?: string
  /** 手动排序位次，小的在前；未设置时按时间倒序。 */
  order?: number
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
  // 显示名与手动排序存在 settings.json，跟着快照文件名走，所以改名不移动文件。
  const settings = readSettings()
  const labels = (settings.snapLabels || {}) as Record<string, string>
  const orders = (settings.snapOrder || {}) as Record<string, number>
  const out: Snap[] = []
  for (const n of names) {
    const full = path.join(dir, n)
    try {
      const st = fs.statSync(full)
      const text = fs.readFileSync(full, 'utf8')
      const base = n.replace(/\.patch\.yml$/, '')
      out.push({
        name: base,
        bytes: st.size,
        time: st.mtime.toISOString(),
        tier: detectTier(text),
        kind: kindOf(n),
        hash: fingerprint(text),
        label: labels[base],
        order: orders[base],
      })
    } catch {
      /* 读不到就跳过 */
    }
  }
  // 有手动位次的排前面，位次相同或未设置的按时间倒序。
  return out.sort((a, b) => {
    const ao = typeof a.order === 'number' ? a.order : Number.POSITIVE_INFINITY
    const bo = typeof b.order === 'number' ? b.order : Number.POSITIVE_INFINITY
    if (ao !== bo) return ao - bo
    return a.time < b.time ? 1 : -1
  })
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
  /** 英文标签，前端按当前语言挑。 */
  labelEn: string
  order: number
}

export const CONTRACT_FILES: ContractFile[] = [
  { key: 'persona', rel: 'contract/persona.md', label: '头部身份', labelEn: 'Persona', order: 0 },
  { key: 'contract', rel: 'contract/contract.md', label: '主体契约', labelEn: 'Contract', order: 10200 },
  { key: 'anchor', rel: 'contract/anchor.md', label: '尾部锚点', labelEn: 'Anchor', order: 10200 },
]

function readContractFile(rel: string): string {
  try {
    return fs.readFileSync(path.join(PKG, rel), 'utf8')
  } catch {
    return ''
  }
}

// ── 契约预设 ────────────────────────────────────────────────────────────────
//
// 预设是一组三件套正文（persona / contract / anchor）的命名集合。
// 内置的从包内 contract/ 读；用户新建的存 $DSH_HOME/sashimi/presets/<id>.json，
// 各自独立，切换预设只是换读哪一份，不动磁盘上的配置。

interface Preset {
  id: string
  name: string
  /** 内置预设不可删除、不可改名，但内容可以「另存为」到自定义。 */
  builtin: boolean
  description: string
  /** 三个文件的正文；内置预设在读取时填充。 */
  files: { persona: string; contract: string; anchor: string }
}

interface PresetMeta {
  id: string
  name: string
  builtin: boolean
  description: string
  bytes: number
  /** 三件套各自的大小与行数，列表里逐项展示。 */
  parts: { key: string; label: string; bytes: number; lines: number }[]
  /** 自定义预设的磁盘修改时间；内置的为 null。 */
  mtime: string | null
}

function presetsDir(): string {
  return path.join(dshHome(), 'sashimi', 'presets')
}

/** 当前选中的预设 id，存在 settings.json 里，与 config 分开。 */
function settingsPath(): string {
  return path.join(dshHome(), 'sashimi', 'settings.json')
}

interface PluginSettings {
  preset?: string
  keepSnapshots?: number
  /** 快照显示名，键是快照文件名（不含 .patch.yml）。 */
  snapLabels?: Record<string, string>
  /** 快照手动位次，键同上；不带 order 的按时间倒序排在其后。 */
  snapOrder?: Record<string, number>
}

function readSettings(): PluginSettings {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf8')) as PluginSettings
  } catch {
    return {}
  }
}

function writeSettings(patch: PluginSettings): void {
  const next = { ...readSettings(), ...patch }
  atomicWrite(settingsPath(), `${JSON.stringify(next, null, 2)}\n`)
}

/** 预设 id 只允许小写字母、数字、连字符，避免路径穿越。 */
function safeId(id: string): string {
  return /^[a-z0-9][a-z0-9-]{0,47}$/.test(id) ? id : ''
}

/** 内置预设：正文来自包内 contract/。 */
const BUILTIN_PRESETS: {
  id: string
  name: string
  /** 描述按语言给两份，前端按当前语言挑；缺哪份就用 zh。 */
  desc: { en: string; zh: string }
}[] = [
  {
    id: 'sashimi',
    name: 'sashimi',
    desc: {
      en: 'Full delivery contract: persona, contract body and anchor, injected at both ends.',
      zh: '完整交付契约：头部身份、主体契约、尾部锚点，注入首尾两端。',
    },
  },
  {
    id: 'official',
    name: 'Official',
    desc: {
      en: 'Nothing injected. Same system prompt as a stock install.',
      zh: '不注入任何正文，等同发行版默认的 system prompt。',
    },
  },
]

function builtinFiles(id: string): { persona: string; contract: string; anchor: string } {
  if (id === 'official') return { persona: '', contract: '', anchor: '' }
  return {
    persona: readContractFile('contract/persona.md'),
    contract: readContractFile('contract/contract.md'),
    anchor: readContractFile('contract/anchor.md'),
  }
}

/** 把三件套拆成逐项的大小与行数，供列表展示。 */
function partsOf(files: { persona: string; contract: string; anchor: string }): {
  key: string
  label: string
  bytes: number
  lines: number
}[] {
  return CONTRACT_FILES.map((c) => {
    const text = String((files as Record<string, string>)[c.key] || '')
    return {
      key: c.key,
      label: c.label,
      labelEn: c.labelEn,
      bytes: Buffer.byteLength(text, 'utf8'),
      lines: text ? text.split('\n').length : 0,
    }
  })
}

function customPresetPath(id: string): string {
  return path.join(presetsDir(), `${id}.json`)
}

/** 列出全部预设（内置 + 自定义），自定义按文件名排序。 */
function listPresets(): PresetMeta[] {
  const out: PresetMeta[] = BUILTIN_PRESETS.map((b) => {
    const f = builtinFiles(b.id)
    const bytes = Buffer.byteLength(f.persona + f.contract + f.anchor, 'utf8')
    return {
      id: b.id,
      name: b.name,
      builtin: true,
      description: b.desc.zh,
      desc: b.desc,
      bytes,
      parts: partsOf(f),
      mtime: null,
    }
  })
  let names: string[] = []
  try {
    names = fs.readdirSync(presetsDir()).filter((n) => n.endsWith('.json')).sort()
  } catch {
    return out
  }
  for (const n of names) {
    const id = n.replace(/\.json$/, '')
    try {
      const p = JSON.parse(fs.readFileSync(customPresetPath(id), 'utf8')) as Preset
      const bytes = Buffer.byteLength(
        String(p.files?.persona || '') + String(p.files?.contract || '') + String(p.files?.anchor || ''),
        'utf8',
      )
      let mtime: string | null = null
      try {
        mtime = fs.statSync(customPresetPath(id)).mtime.toISOString()
      } catch {
        mtime = null
      }
      out.push({
        id,
        name: String(p.name || id),
        builtin: false,
        description: String(p.description || ''),
        bytes,
        parts: partsOf({
          persona: String(p.files?.persona || ''),
          contract: String(p.files?.contract || ''),
          anchor: String(p.files?.anchor || ''),
        }),
        mtime,
      })
    } catch {
      /* 坏文件跳过，不让一个手改坏的 JSON 拖垮整张列表 */
    }
  }
  return out
}

/** 读一个预设的正文；找不到时退回内置 sashimi，保证总有东西可用。 */
function loadPreset(id: string): Preset {
  const meta = listPresets().find((p) => p.id === id)
  if (!meta) return loadPreset('sashimi')
  if (meta.builtin) return { ...meta, files: builtinFiles(meta.id) }
  try {
    const raw = JSON.parse(fs.readFileSync(customPresetPath(meta.id), 'utf8')) as Partial<Preset>
    return {
      ...meta,
      files: {
        persona: String(raw.files?.persona || ''),
        contract: String(raw.files?.contract || ''),
        anchor: String(raw.files?.anchor || ''),
      },
    }
  } catch {
    return { ...meta, files: { persona: '', contract: '', anchor: '' } }
  }
}

/** 当前生效的预设 id；没设过或指向已删除的自定义时回落到 sashimi。 */
function currentPresetId(): string {
  const want = String(readSettings().preset || '')
  if (safeId(want) && listPresets().some((p) => p.id === want)) return want
  return 'sashimi'
}

function saveCustomPreset(id: string, name: string, description: string, files: Record<string, string>): PresetMeta {
  const clean = safeId(id)
  if (!clean) throw new Error(`预设 id 不合法：${id}`)
  if (BUILTIN_PRESETS.some((b) => b.id === clean)) throw new Error(`不能覆盖内置预设：${clean}`)
  const payload: Preset = {
    id: clean,
    name: name || clean,
    builtin: false,
    description,
    files: {
      persona: String(files.persona || ''),
      contract: String(files.contract || ''),
      anchor: String(files.anchor || ''),
    },
  }
  atomicWrite(customPresetPath(clean), `${JSON.stringify(payload, null, 2)}\n`)
  const bytes = Buffer.byteLength(payload.files.persona + payload.files.contract + payload.files.anchor, 'utf8')
  return {
    id: clean,
    name: payload.name,
    builtin: false,
    description,
    bytes,
    parts: partsOf(payload.files),
    mtime: new Date().toISOString(),
  }
}

function deleteCustomPreset(id: string): boolean {
  const clean = safeId(id)
  if (!clean || BUILTIN_PRESETS.some((b) => b.id === clean)) return false
  try {
    fs.unlinkSync(customPresetPath(clean))
    return true
  } catch {
    return false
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
  // 正文来源是当前选中的预设，而不是写死的 contract/ 目录。
  // 这样切换预设就是换一份文本，配置里的其余部分一个字都不用动。
  const preset = loadPreset(currentPresetId())
  const raw: Record<string, string> = {
    persona: preset.files.persona,
    contract: preset.files.contract,
    anchor: preset.files.anchor,
  }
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
        labelEn: f.labelEn,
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
      preset: currentPresetId(),
      presetName: loadPreset(currentPresetId()).name,
      presets: listPresets(),
      tier: detectTier(fs.existsSync(patchFile()) ? fs.readFileSync(patchFile(), 'utf8') : ''),
    }),
  )

  /**
   * 读一份正文。
   *
   * `file` 与 `write` 都按「当前选中的预设」取正文，而不是固定读 contract/：
   * 否则切了预设、编辑器里显示的还是包内那份，改的也不是正在用的那份。
   * `?preset=` 可以显式指定，供预览/对比用。
   */
  reg('file', (req, res) => {
    const url = new URL(String(req.url), 'http://localhost')
    const rel = url.searchParams.get('rel') || ''
    const wantId = url.searchParams.get('preset') || currentPresetId()
    const hit = CONTRACT_FILES.find((f) => f.rel === rel)
    if (!hit) return json(res, 400, { error: 'unknown file' })
    const preset = loadPreset(wantId)
    const body = String((preset.files as Record<string, string>)[hit.key] || '')
    json(res, 200, {
      ok: true,
      rel: hit.rel,
      label: hit.label,
      preset: preset.id,
      presetName: preset.name,
      builtin: preset.builtin,
      readOnly: preset.id === 'official',
      bytes: Buffer.byteLength(body, 'utf8'),
      text: body,
    })
  })

  reg('write', async (req, res) => {
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' })
    const payload = JSON.parse((await readBody(req)) || '{}') as {
      rel?: string
      text?: string
      preset?: string
    }
    const hit = CONTRACT_FILES.find((f) => f.rel === payload.rel)
    if (!hit) return json(res, 400, { error: 'unknown file' })
    if (typeof payload.text !== 'string') return json(res, 400, { error: 'text required' })

    const wantId = payload.preset || currentPresetId()
    const preset = loadPreset(wantId)

    // 内置预设的正文在包内，改它等于改插件安装目录，重启会被覆盖。
    // 所以内置预设一律走「另存为自定义」，不就地写。
    if (preset.builtin) {
      return json(res, 400, {
        error: 'built-in preset is read-only; save it as a custom preset first',
        needsCopy: true,
      })
    }

    // 自定义预设：整份 JSON 原子替换，只改被编辑的那一件
    const nextFiles = { ...preset.files, [hit.key]: payload.text } as Record<string, string>
    try {
      saveCustomPreset(preset.id, preset.name, preset.description, nextFiles)
    } catch (e) {
      return json(res, 400, { error: String(e instanceof Error ? e.message : e) })
    }
    json(res, 200, {
      ok: true,
      rel: hit.rel,
      preset: preset.id,
      bytes: Buffer.byteLength(payload.text, 'utf8'),
      backup: null,
    })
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
    // 只有真正改写了配置才存一份 before-apply，并按 AUTO_BACKUP_KEEP 裁掉旧的。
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

    const snap = takeSnapshot('auto-before-apply', { keep: AUTO_BACKUP_KEEP })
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

  // 两份预设的正文对比：返回逐行差异，供「对比」视图用。
  reg('preset-diff', (req, res) => {
    const url = new URL(String(req.url), 'http://localhost')
    const a = url.searchParams.get('a') || ''
    const b = url.searchParams.get('b') || ''
    if (!a || !b) return json(res, 400, { error: 'a 与 b 都要给' })
    const pa = loadPreset(a)
    const pb = loadPreset(b)
    const parts: Record<string, { added: string[]; removed: string[] }> = {}
    for (const f of CONTRACT_FILES) {
      const ta = String((pa.files as Record<string, string>)[f.key] || '')
      const tb = String((pb.files as Record<string, string>)[f.key] || '')
      const la = ta.split('\n')
      const lb = tb.split('\n')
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
      parts[f.key] = { added, removed }
    }
    json(res, 200, {
      ok: true,
      a: { id: pa.id, name: pa.name },
      b: { id: pb.id, name: pb.name },
      parts,
    })
  })

  // ── 路径与打开 ──────────────────────────────────────────────────────────
  //
  // 面板上「打开所在文件夹」按钮的后端。只允许打开本插件自己管理的那几个
  // 目录，不接受前端传任意路径——否则这个面板就成了任意目录浏览器。
  reg('paths', (req, res) => {
    // 目录先确保存在，否则界面上会出现「没有绿点」的困惑。
    for (const d of [presetsDir(), snapsDir()]) {
      try {
        fs.mkdirSync(d, { recursive: true })
      } catch {
        /* 建不了就让 exists 报 false */
      }
    }
    const nowPreset = loadPreset(currentPresetId())
      const items: Record<string, unknown>[] = [
        {
          key: 'patch',
          label: 'Config file',
          labelZh: '配置文件',
          group: 'config',
          path: patchFile(),
          dir: path.dirname(patchFile()),
          exists: fs.existsSync(patchFile()),
          note: '受管区块写在这里',
          noteEn: 'The managed block lives here',
        },
        {
          key: 'presets',
          label: 'Preset folder',
          labelZh: '预设目录',
          group: 'config',
          path: presetsDir(),
          dir: presetsDir(),
          exists: fs.existsSync(presetsDir()),
          note: '自定义预设的 JSON',
          noteEn: 'Custom presets as JSON',
        },
        {
          key: 'bundle',
          label: 'Plugin folder',
          labelZh: '插件目录',
          group: 'config',
          path: PKG,
          dir: PKG,
          exists: true,
          note: '插件本体与内置契约',
          noteEn: 'The plugin itself, bundled contracts',
        },
      ]
      // 契约三件套：内置预设从包内读，自定义从 presets/*.json 读
      for (const f of CONTRACT_FILES) {
        const builtin = nowPreset.builtin
        items.push({
          key: 'contract-' + f.key,
          label: f.labelEn,
          labelZh: f.label,
          group: 'contract',
          path: builtin
            ? path.join(PKG, f.rel)
            : path.join(presetsDir(), `${nowPreset.id}.json`),
          dir: builtin ? path.dirname(path.join(PKG, f.rel)) : presetsDir(),
          exists: builtin ? fs.existsSync(path.join(PKG, f.rel)) : true,
          note: builtin ? '内置 · 包内文件' : '自定义 · 存在预设 JSON 里',
          noteEn: builtin ? 'Bundled file inside the plugin' : 'Stored inside the preset JSON',
          bytes: Buffer.byteLength(String((nowPreset.files as Record<string, string>)[f.key] || ''), 'utf8'),
        })
      }
      json(res, 200, { ok: true, items, preset: nowPreset.id })
  })

  reg('reveal', async (req, res) => {
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' })
    let body: { key?: string } = {}
    try {
      body = JSON.parse((await readBody(req)) || '{}')
    } catch {
      return json(res, 400, { error: 'invalid body' })
    }
    // 白名单：键而不是路径，杜绝前端指定任意位置
    const table: Record<string, string> = {
      patch: path.dirname(patchFile()),
      presets: presetsDir(),
      snapshots: snapsDir(),
      bundle: PKG,
    }
    const target = table[String(body.key || '')]
    if (!target) return json(res, 400, { error: `未知目标 ${String(body.key)}` })

    // 目录可能尚未创建（第一次用还没写过预设）
    try {
      if (!fs.existsSync(target)) fs.mkdirSync(target, { recursive: true })
    } catch (e) {
      return json(res, 500, { error: String(e instanceof Error ? e.message : e) })
    }

    const { spawn } = await import('node:child_process')
    try {
      if (process.platform === 'win32') {
        // explorer 找不到目录时退出码是 1，但并不代表打不开，所以不看退出码
        spawn('explorer.exe', [target.replace(/\//g, '\\')], { detached: true, stdio: 'ignore' }).unref()
      } else if (process.platform === 'darwin') {
        spawn('open', [target], { detached: true, stdio: 'ignore' }).unref()
      } else {
        spawn('xdg-open', [target], { detached: true, stdio: 'ignore' }).unref()
      }
    } catch (e) {
      return json(res, 500, { error: String(e instanceof Error ? e.message : e) })
    }
    json(res, 200, { ok: true, opened: target })
  })

  // ── 预设 ────────────────────────────────────────────────────────────────
  // 预设只换正文，不改配置。切换预设后需要重新 apply 才会写进受管块。
  reg('presets', (req, res) => {
    json(res, 200, { ok: true, current: currentPresetId(), presets: listPresets() })
  })

  reg('preset', async (req, res) => {
    const url = new URL(String(req.url), 'http://localhost')
    const id = url.searchParams.get('id') || ''

    if (req.method === 'GET') {
      if (!safeId(id) || !listPresets().some((p) => p.id === id)) {
        return json(res, 400, { error: `未知预设 ${id}` })
      }
      const p = loadPreset(id)
      json(res, 200, { ok: true, preset: { id: p.id, name: p.name, builtin: p.builtin, description: p.description, files: p.files } })
      return
    }

    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' })
    let body: {
      action?: string
      id?: string
      newId?: string
      name?: string
      description?: string
      files?: Record<string, string>
    } = {}
    try {
      body = JSON.parse((await readBody(req)) || '{}')
    } catch {
      return json(res, 400, { error: 'invalid body' })
    }

    const action = String(body.action || '')
    const target = String(body.id || '')

    try {
      if (action === 'select') {
        if (!listPresets().some((p) => p.id === target)) {
          return json(res, 400, { error: `未知预设 ${target}` })
        }
        writeSettings({ preset: target })
        return json(res, 200, { ok: true, current: target, restartRequired: false, reapplyNeeded: true })
      }
      if (action === 'save') {
        const meta = saveCustomPreset(
          target,
          String(body.name || ''),
          String(body.description || ''),
          (body.files || {}) as Record<string, string>,
        )
        return json(res, 200, { ok: true, preset: meta })
      }
      // 从任意预设复制一份：内置也能复制，复制出来的是自定义、可编辑
      if (action === 'duplicate') {
        const src = loadPreset(target)
        const newId = String(body.newId || '').trim().toLowerCase()
        if (!safeId(newId)) return json(res, 400, { error: `预设 id 不合法：${newId}` })
        if (listPresets().some((p) => p.id === newId)) {
          return json(res, 400, { error: `id 已存在：${newId}` })
        }
        const meta = saveCustomPreset(
          newId,
          String(body.name || '').trim() || src.name + ' 副本',
          String(body.description || '').trim() || src.description,
          src.files as unknown as Record<string, string>,
        )
        return json(res, 200, { ok: true, preset: meta })
      }
      // 改自定义预设的名字/说明，不动正文
      if (action === 'update-meta') {
        const p = loadPreset(target)
        if (p.builtin) return json(res, 400, { error: '内置预设不能改名' })
        const meta = saveCustomPreset(
          target,
          String(body.name || '').trim() || p.name,
          body.description === undefined ? p.description : String(body.description).trim(),
          p.files as unknown as Record<string, string>,
        )
        return json(res, 200, { ok: true, preset: meta })
      }
      if (action === 'delete') {
        if (currentPresetId() === target) {
          return json(res, 400, { error: '不能删除当前选中的预设，先切到别的预设' })
        }
        const gone = deleteCustomPreset(target)
        return gone
          ? json(res, 200, { ok: true, deleted: target })
          : json(res, 400, { error: `无法删除 ${target}（内置预设或不存在）` })
      }
      return json(res, 400, { error: `未知操作 ${action}` })
    } catch (e) {
      return json(res, 400, { error: String(e instanceof Error ? e.message : e) })
    }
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
