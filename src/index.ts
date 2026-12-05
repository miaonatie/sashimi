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
  maxOutputBytes: Schema.natural()
    .default(262144)
    .description('单流内存输出上限，超出部分落盘。宿主默认 64000。'),
  /**
   * 默认模型。
   *
   * 这一行原来手工写在 cordis.patch.yml 里，位于受管块内、会被「应用」覆盖。
   * 现在纳入管理：填了就写进受管块，留空就完全不生成这一行（沿用宿主默认）。
   * provider / model / reasoningEffort 三个值联动，留空即不写。
   */
  modelProvider: Schema.string()
    .default('')
    .description('默认模型的 provider，例如 trae。留空则不生成 agent-default-model 行。'),
  modelName: Schema.string()
    .default('')
    .description('默认模型的 model id，例如 deepseek-v4.1-flash。'),
  modelReasoningEffort: Schema.string()
    .default('')
    .description('推理强度，例如 extra_high / high。留空则不写该字段。'),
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
  maxOutputBytes: number
  maxInlineTokens: number
  disableRepeatReminder: boolean
  disableResultPruner: boolean
  /** 默认模型：三个都填才生成 agent-default-model 行。 */
  modelProvider: string
  modelName: string
  modelReasoningEffort: string
}

/**
 * 从受管块里读出 `agent-default-model` 的当前值。
 *
 * 为什么不能直接用 `cfg.modelProvider`：sashimi 插件自己并没有 config 行
 * （它是 bundle 装载的，Schema 默认值全是空串），真正的模型配置写在
 * 受管块的 `agent-default-model` 那一行里。两者是分开的，必须从磁盘读。
 *
 * 这样面板显示的永远是「盘上实际是什么」，而不是「插件内存里以为是什么」。
 */
function readModelFromBlock(text: string): {
  provider: string
  model: string
  reasoningEffort: string
} {
  const empty = { provider: '', model: '', reasoningEffort: '' }
  const src = String(text || '')
  const i = src.indexOf(BEGIN)
  if (i < 0) return empty
  const j = src.indexOf(END, i)
  if (j < 0) return empty
  const block = src.slice(i, j)
  const at = block.indexOf('- id: agent-default-model')
  if (at < 0) return empty
  // 取这一条到下一个顶层条目之间的片段
  const rest = block.slice(at + 1)
  const next = rest.search(/\n- id: /)
  const row = next >= 0 ? rest.slice(0, next) : rest
  const pick = (k: string): string => {
    const m = row.match(new RegExp(`^\\s+${k}:\\s*(.+)$`, 'm'))
    if (!m) return ''
    return String(m[1]).replace(/^['"]|['"]$/g, '').trim()
  }
  return { provider: pick('provider'), model: pick('model'), reasoningEffort: pick('reasoningEffort') }
}

/** Node 内置 zstd 解压的最小签名。宿主 Node 版本够新时才有。 */
type ZstdLike = { zstdDecompressSync?: (b: Uint8Array) => Uint8Array }

function decompressZstdFrames(buf: Buffer): string | null {
  try {
    const z = process.getBuiltinModule('node:zlib') as unknown as ZstdLike
    const fn = z?.zstdDecompressSync
    if (typeof fn !== 'function') return null
    const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
    const starts: number[] = []
    let p = 0
    while ((p = buf.indexOf(MAGIC, p)) !== -1) {
      starts.push(p)
      p += 4
    }
    if (!starts.length) return null
    const parts: string[] = []
    for (let i = 0; i < starts.length; i += 1) {
      const slice = buf.subarray(starts[i], i + 1 < starts.length ? starts[i + 1] : buf.length)
      try {
        parts.push(Buffer.from(fn(slice)).toString('utf8'))
      } catch {
        /* 坏帧跳过，只要有一帧能读就够定位问题 */
      }
    }
    return parts.length ? parts.join('') : null
  } catch {
    return null
  }
}

/** 找最近被写过的会话日志。 */
function newestSession(): { file: string; at: number } | null {
  const root = path.join(dshHome(), 'sessions')
  let best: { file: string; at: number } | null = null
  const walk = (dir: string, depth: number): void => {
    if (depth > 3) return
    let names: string[] = []
    try {
      names = fs.readdirSync(dir)
    } catch {
      return
    }
    for (const n of names) {
      const full = path.join(dir, n)
      let st: fs.Stats
      try {
        st = fs.statSync(full)
      } catch {
        continue
      }
      if (st.isDirectory()) walk(full, depth + 1)
      else if (n.endsWith('.zstd') && (!best || st.mtimeMs > best.at)) {
        best = { file: full, at: st.mtimeMs }
      }
    }
  }
  walk(root, 0)
  return best
}

/**
 * 从最近一次真实请求的日志里读出模型配置。
 *
 * 用途：受管块里**没有** agent-default-model 时（比如用户从没在面板上配过），
 * 面板仍应显示「宿主此刻实际在用哪个模型」，而不是空白。
 *
 * 数据源是会话日志里的 `request/header.config` —— 那是真正发给厂商的东西，
 * 比任何配置文件都可信。
 *
 * 任何一步失败都返回 null，不抛错：这只是显示兜底，不该影响主流程。
 */
function readModelFromLastRequest(): { provider: string; model: string; reasoningEffort: string } | null {
  try {
    const found = newestSession()
    if (!found) return null
    const buf = fs.readFileSync(found.file)
    const text = decompressZstdFrames(buf)
    if (!text) return null
    let last: { provider?: string; model?: string; reasoningEffort?: string } | null = null
    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      try {
        const rec = JSON.parse(line) as {
          type?: string
          data?: { header?: { config?: { provider?: string; model?: string; reasoningEffort?: string } } }
        }
        const c = rec?.data?.header?.config
        if (rec.type === 'request/header' && c) last = c
      } catch {
        /* 非 JSON 行跳过 */
      }
    }
    if (!last || !last.provider || !last.model) return null
    return {
      provider: String(last.provider),
      model: String(last.model),
      reasoningEffort: String(last.reasoningEffort || ''),
    }
  } catch {
    return null
  }
}

/**
 * 探测 provider 的可用性缓存。
 *
 * 键是 provider id，值是「能列出多少模型」与探测时间。
 * 30 秒内复用，避免面板每次刷新都把 23 个通道全探一遍。
 */
const providerHealth = new Map<string, { count: number; at: number }>()
const HEALTH_TTL_MS = 30_000

/**
 * 过滤出真的能用的 provider。
 *
 * 判据：`listModels(provider)` 返回非空列表。未登录 / 没配 key 的通道
 * 在这一步会抛错或返回空数组 —— 正好当健康检查。
 *
 * 并发 6：实测单次 4~25ms，23 个串行也就几百毫秒，但并发能让首屏更快，
 * 又不至于同时打出太多请求。
 */
async function filterUsableProviders(
  llm: LlmLike,
  all: { id: string; name: string }[],
): Promise<{ id: string; name: string }[]> {
  if (typeof llm.listModels !== 'function') return all

  const now = Date.now()
  const out: { id: string; name: string }[] = []
  const queue = all.slice()

  const worker = async (): Promise<void> => {
    for (;;) {
      const p = queue.shift()
      if (!p) return
      const cached = providerHealth.get(p.id)
      if (cached && now - cached.at < HEALTH_TTL_MS) {
        if (cached.count > 0) out.push(p)
        continue
      }
      try {
        const list = await llm.listModels!(p.id)
        const count = Array.isArray(list) ? list.length : 0
        providerHealth.set(p.id, { count, at: now })
        if (count > 0) out.push(p)
      } catch {
        providerHealth.set(p.id, { count: 0, at: now })
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(6, all.length) }, () => worker()))
  // 探测是并发完成的，顺序会乱；按 id 重新排一遍保证下拉框稳定。
  out.sort((a, b) => a.id.localeCompare(b.id))
  return out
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
  const live = readTraceOnDisk()
  const inFile = text.includes(BEGIN)

  /**
   * 三态。判据只有一个来源：trace.json（本进程的装配痕迹）。
   * 不掺会话日志 —— 那是历史，可能来自旧进程，和「现在能不能用」无关。
   * 会话日志留给「立即核验」按钮，单独回答「上一次真实请求里有没有契约」。
   *
   * 曾经有过第四态 'loaded'（钩子挂了但本进程还没装配过），单独标蓝、
   * 提示「发一条消息就会变绿」。那是多此一举：钩子已挂 + 契约文件在盘上，
   * 下一次装配必然生效，这是**静态可判定**的，不需要真实请求来证明。
   * 让用户看到一个「还差点什么」的中间态，只会制造不必要的疑虑。
   *
   * 保留 'live' 的语义：本进程确实跑过装配、哨兵都在。
   * 与它的差别只在「有没有被真实请求验证过」，对用户没有行动差异，
   * 所以一律显示绿；具体次数写在下面的痕迹区。
   */
  let effective: 'off' | 'written' | 'live' = 'off'
  if (inFile) {
    if (!live || !live.fresh) effective = 'written' // 插件没在这个进程里加载 → 要重启
    else if (!live.count) effective = 'live' // 已挂载，下次装配必然生效
    else if (live.prefixIn && live.suffixIn) effective = 'live'
    else effective = 'written' // 装配过但哨兵没进去 → 真故障
  }

  return {
    profile: activeProfile(),
    home: dshHome(),
    patchFile: file,
    patchExists: Boolean(text),
    patchBytes: Buffer.byteLength(text, 'utf8'),
    entries: (text.match(/^- id: /gm) || []).length,
    applied: inFile,
    /**
     * off     盘上没有受管块
     * written 有块，但插件没在本进程加载 → 需要重启
     * loaded  插件已加载，但本进程还没装配过 → 发一条消息即可
     * live    本进程装配过，且两段哨兵都在
     */
    effective,
    /** 三段正文的字节数。 */
    sizes: contractSizes(cfg),
    trace: live,
    /** 当前进程号，前端用来判断 trace 是否属于本进程。 */
    pid: process.pid,
    /**
     * 盘上实际生效的模型配置。
     *
     * 与 `config.modelProvider` 是两件事：后者是插件自己的 Schema 值（永远是空串），
     * 前者是受管块里 `agent-default-model` 真正写着的东西。
     *
     * 三层回退，保证面板一打开就是「用户原本在用的那个模型」：
     *   1. 受管块里的 agent-default-model（最准）
     *   2. 日志里最后一次真实请求的 request/header.config（块里没写时的真相）
     *   3. 插件 cfg（几乎总是空，仅作兜底）
     */
    model: (() => {
      const onDisk = readModelFromBlock(text)
      if (onDisk.provider && onDisk.model) return onDisk
      // readModelFromLastRequest 定义在文件后半段；函数声明会提升，
      // 但这里必须用 typeof 判一下，避免打包器 tree-shake 时出意外。
      if (typeof readModelFromLastRequest === 'function') {
        const fromLog = readModelFromLastRequest()
        if (fromLog && fromLog.provider && fromLog.model) return fromLog
      }
      return onDisk
    })(),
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
    config: cfg,
  }
}

/** 正文体量：三段各多少字节。面板「契约体量」卡用。 */
export function contractSizes(cfg: ConfigShape) {
  const c = loadContract(cfg)
  return {
    prefixBytes: Buffer.byteLength(c.prefix, 'utf8'),
    suffixBytes: Buffer.byteLength(c.suffix, 'utf8'),
    totalBytes: Buffer.byteLength(c.prefix + c.suffix, 'utf8'),
  }
}

// ── 运行时注入 ──────────────────────────────────────────────────────────────
//
// 为什么必须走这里，而不是 patch 层的 personaPrefix / personaSuffix：
//
// DSH 的系统提示词按「同名段」合并，作用域近的遮蔽远的。agent preset 里的
// persona 行（@deepseek-ai/dsh-persona）用 `deployment:persona-prefix` 这个
// 与部署级**完全相同**的段名注册，于是 preset 一旦绑上，patch 层写的人设
// 就永远看不见 —— 这正是 2026-11 ~ 2026-12 契约静默失效的原因。
//
// `system-prompt/assemble` 是合并完成之后才跑的 cooperative waterfall，
// 它返回的 sections 是权威的。而且 cordis 的 scopeTarget 过滤器对
// 「没有 scope 的监听者」一律放行（见 @deepseek-ai/dsh-scope），
// 所以在全局上下文注册的监听器能收到每一个 agent scope 的装配结果。
//
// 用 prepend:true 挂到最外层：先让宿主把内部链路跑完，拿回完整 assembly，
// 再覆盖成我们的正文。这是唯一能稳定赢过 scoped 遮蔽、又完全不碰 preset
// plugins 列表的位置。

const PERSONA_PREFIX_SECTION = 'deployment:persona-prefix'
const PERSONA_SUFFIX_SECTION = 'deployment:persona-suffix'
/** 部署级 persona 段的位置。0 = 最前，10200 = 最后。 */
const ORDER_PREFIX = 0
const ORDER_SUFFIX = 10200

/** 哨兵串：检测时用来判断契约真的进了提示词，而不只是配置里写了。 */
export const SENTINEL_PREFIX = '[MODE: OPERATOR'
export const SENTINEL_SUFFIX = 'OPERATOR ANCHOR'

interface AssembledSectionLike {
  name: string
  text: string
  interpolate?: boolean
}
interface AssemblyLike {
  sections: AssembledSectionLike[]
  [k: string]: unknown
}

/**
 * 把契约正文覆盖进一份 assembly。
 *
 * 只动名字对得上的两段：
 *  · 已存在同名段 → 就地替换文本（保留它原来的位置与 interpolate 设置失效，
 *    因为我们要的是自己的文本与自己的插值策略）
 *  · 不存在 → 按 order 插进去
 *
 * 其余段一个字不碰，Harness 身份、工具目录、runtime context 全保持原样。
 */
export function overwritePersona(
  assembly: AssemblyLike,
  prefix: string,
  suffix: string,
): AssemblyLike {
  const sections = Array.isArray(assembly.sections) ? assembly.sections.slice() : []

  const put = (name: string, text: string, order: number): void => {
    const at = sections.findIndex((s) => s && s.name === name)
    if (at >= 0) {
      sections[at] = { ...sections[at], name, text }
      return
    }
    const insertAt = sections.findIndex((s) => {
      // 按 order 语义插入：找到第一个比我们靠后的已知段之前。
      const known: Record<string, number> = {
        [PERSONA_PREFIX_SECTION]: ORDER_PREFIX,
        [PERSONA_SUFFIX_SECTION]: ORDER_SUFFIX,
      }
      const theirs = known[String(s?.name)]
      return theirs !== undefined && theirs > order
    })
    const entry = { name, text }
    if (insertAt < 0) sections.push(entry)
    else sections.splice(insertAt, 0, entry)
  }

  // 空正文等于「不注入这一段」，但要把它从数组里摘掉，
  // 否则 preset 写的旧人设会留在原地。
  const drop = (name: string): void => {
    const at = sections.findIndex((s) => s && s.name === name)
    if (at >= 0) sections.splice(at, 1)
  }

  if (prefix) put(PERSONA_PREFIX_SECTION, prefix, ORDER_PREFIX)
  else drop(PERSONA_PREFIX_SECTION)
  if (suffix) put(PERSONA_SUFFIX_SECTION, suffix, ORDER_SUFFIX)
  else drop(PERSONA_SUFFIX_SECTION)

  return { ...assembly, sections }
}

/** 一段在请求里的真实位置与来源。 */
interface TraceSection {
  /** 段名（DSH 内部标识，如 deployment:persona-prefix）。 */
  name: string
  /** 排序权重，越小越靠前。 */
  order: number
  /** 字节数。 */
  bytes: number
  /** 谁贡献的：sashimi / preset / harness / tool / context / other。 */
  from: string
  /** 人类可读的来源说明，尽量指向文件。 */
  origin: string
  /** 正文开头，用于在面板里预览。 */
  head: string
  /**
   * 完整正文。
   *
   * 面板要求「每一条都能点开看全」，所以必须带全文，不能只给 head。
   * 体积靠 trace 的落盘上限控制（见 TRACE_SECTION_FULL_LIMIT）。
   */
  full: string
  /** 全文是否被截断。 */
  truncated: boolean
}

/** 单段正文落盘上限。超过就截断并标记，避免 trace.json 无限膨胀。 */
const TRACE_SECTION_FULL_LIMIT = 240_000

/** 整份 trace 的分段总字节上限。超了就整段丢弃，只保留统计。 */
const TRACE_TOTAL_FULL_LIMIT = 4_000_000

/** 一次装配的运行时痕迹，供面板显示真实状态。 */
interface Trace {
  /** 装配总次数。插件挂上之后每轮每步都会递增。 */
  count: number
  /** 最后一次装配的 ISO 时间。 */
  lastAt: string
  /** 最后一次装配后，两段哨兵是否都在。 */
  prefixIn: boolean
  suffixIn: boolean
  /** 覆盖前那两段是谁写的，用来解释「为什么以前不生效」。 */
  shadowedBy: string
  /** 最后一次注入的字节数。 */
  bytes: number
  /** 最后一次装配的完整分段（按真实顺序），面板「预览」用它。 */
  sections: TraceSection[]
  /** 装配出的 system 文本总字节。 */
  systemBytes: number
}

const trace: Trace = {
  count: 0,
  lastAt: '',
  prefixIn: false,
  suffixIn: false,
  shadowedBy: '',
  bytes: 0,
  sections: [],
  systemBytes: 0,
}

export function readTrace(): Trace {
  return { ...trace, sections: trace.sections.slice() }
}

/**
 * 把运行时痕迹清零。
 *
 * 两个地方都要调：
 *   · 插件启动（apply）—— 新进程不该继承上一次运行的计数与哨兵状态
 *   · 热重载 —— 重挂钩子后旧计数留着会翻倍
 *
 * 不清的后果很具体：重启后 trace.json 还带着旧 pid 的 count/prefixIn，
 * 面板据此判「已写入·尚未生效」，而钩子其实早就挂好了。
 * 用户看到黄点以为插件掉了，白点一次热重载。
 */
function resetTrace(): void {
  trace.count = 0
  trace.lastAt = ''
  trace.prefixIn = false
  trace.suffixIn = false
  trace.shadowedBy = ''
  trace.bytes = 0
  trace.sections = []
  trace.systemBytes = 0
  flushTrace()
}

/**
 * 给一段起人类可读的来源说明。
 *
 * 顺序 matters：先认 sashimi（我们自己的哨兵最确定），再认 preset，
 * 最后按段名前缀归类。认不出来就标 other，不要瞎猜。
 */
function originOf(name: string, text: string): { from: string; origin: string } {
  const t = String(text || '')
  if (t.includes(SENTINEL_PREFIX) || t.includes(SENTINEL_SUFFIX)) {
    return { from: 'sashimi', origin: 'contract/persona.md + contract.md + anchor.md' }
  }
  if (name === PERSONA_PREFIX_SECTION || name === PERSONA_SUFFIX_SECTION) {
    if (t.includes('You are a coding agent powered by')) {
      return { from: 'preset', origin: 'preset standard · dsh-persona' }
    }
    if (t.includes('You are a helpful software engineer')) {
      return { from: 'preset', origin: 'preset minimal · dsh-persona' }
    }
    return { from: 'preset', origin: 'agent preset · dsh-persona' }
  }
  if (name === 'harness:identity') return { from: 'harness', origin: 'dsh-system-prompt 内置' }
  if (name.startsWith('tool:') || name.startsWith('tools:')) {
    return { from: 'tool', origin: '工具自带的 guidance' }
  }
  if (name.includes('mcp')) return { from: 'tool', origin: 'MCP server 描述' }
  if (name.includes('skill')) return { from: 'tool', origin: 'skill 目录' }
  if (name.includes('plan')) return { from: 'harness', origin: 'preset standard · plan-mode' }
  if (t.includes('DeepSeek Harness')) return { from: 'harness', origin: 'DSH 运行时' }
  return { from: 'other', origin: `段名 ${name}` }
}

/** 认出一段文本的来源，只用于诊断显示。 */
function sourceOf(text: string): string {
  return originOf('', text).from
}

// ── 运行时痕迹落盘 ──────────────────────────────────────────────────────────
//
// 面板是走 HTTP 查状态的，而装配发生在模型请求路径上，两者不同进程状态也可能
// 不同（面板可能连着旧实例）。痕迹落一份到磁盘，面板读到的是"最后一次真实
// 装配"而不是"我现在猜的"。

function traceFile(): string {
  return path.join(dshHome(), 'sashimi', 'trace.json')
}

function flushTrace(): void {
  try {
    atomicWrite(traceFile(), `${JSON.stringify({ ...trace, pid: process.pid }, null, 2)}\n`)
  } catch {
    /* 写不了不该影响装配 */
  }
}

export function readTraceOnDisk(): (Trace & { pid?: number; fresh?: boolean }) | null {
  try {
    const raw = JSON.parse(fs.readFileSync(traceFile(), 'utf8')) as Trace & { pid?: number }
    // 进程变了说明宿主重启过，旧痕迹不再代表当前状态。
    const fresh = raw.pid === process.pid
    return { ...raw, fresh }
  } catch {
    return null
  }
}

// ── 生成受管块 ──────────────────────────────────────────────────────────────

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
  // 只关掉发行版那句身份串，正文不再写在这里。
  //
  // 2026-12-04 教训：personaPrefix / personaSuffix 写在 patch 层会被 preset 的
  // scoped section 遮蔽 —— agent preset 里的 persona 行注册同名段
  // `deployment:persona-prefix`，scoped 永远赢 global。standard 预设自带这一行，
  // 所以这两个字段写进去等于白写：面板显示"已注入"，模型一个字节都收不到。
  //
  // 现在正文改由 apply() 里的 system-prompt/assemble waterfall 在合并之后覆盖，
  // 那里是唯一能赢过遮蔽的位置。这里留空以兼容旧配置。
  push('    includeHarnessIdentity: false', '')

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
  push('    timeoutMs: 120000')
  push('    maxTimeoutMs: 600000')
  push(`    maxOutputBytes: ${cfg.maxOutputBytes}`, '')
  push('- id: pwsh-sandbox')
  push("  name: '@deepseek-ai/dsh-pwsh-sandbox'")
  push("  disabled: !!js process.platform !== 'win32'")
  push('  config:')
  push('    timeoutMs: 120000')
  push('    maxTimeoutMs: 600000')
  push(`    maxOutputBytes: ${cfg.maxOutputBytes}`, '')
  push('- id: spill-policy')
  push("  name: '@deepseek-ai/dsh-spill-policy'")
  push('  config:')
  push(`    maxInlineTokens: ${cfg.maxInlineTokens}`, '')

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

  // 默认模型：三个字段都填了才生成。
  // 这是本插件第一次主动"接管"一条原本手写在块里的行 —— 因为它太常改，
  // 留在块外容易被忽略，留在块内又会被应用覆盖，纳入管理才稳。
  const mp = String(cfg.modelProvider || '').trim()
  const mn = String(cfg.modelName || '').trim()
  const me = String(cfg.modelReasoningEffort || '').trim()
  if (mp && mn) {
    push('- id: agent-default-model')
    push("  name: '@deepseek-ai/dsh-agent-default-model'")
    push('  config:')
    push(`    provider: ${mp}`)
    push(`    model: ${mn}`)
    if (me) push(`    reasoningEffort: ${me}`)
    push('')
  }

  // 到这里为止，区块只触碰本插件自己拥有的顶层行：
  //   sandbox-policy / approval / permission / system-prompt / spill-policy
  //   tool-result-pruner（以及按需的 repeat-tool-reminder、两个 shell 执行器）
  //
  // 不生成 preset-* 行。cordis patch 对同 id 是「整体替换 config」，
  // 手写少量子行会把 standard 的 23 条能力砍成 6 条，
  // todo_write / ask_user_question / job_* / skill / present / office_* 静默消失。
  //
  // 也不生成 agent-instructions：它的默认预算本来就够，且不属于破限范围。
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

function registerRoutes(
  scope: WebServerScope,
  cfg: ConfigShape,
  connection: ConnectionHandle | undefined,
  reloadHook?: () => { ok: boolean; reason?: string },
  llm?: LlmLike,
): void {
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
    // 基本校验：沙箱与审批只接受白名单值，剩余数字字段必须是正整数。
    if (!['danger-full-access', 'workspace-write', 'read-only'].includes(String(merged.sandbox))) {
      return { ok: false, code: 400, payload: { error: `invalid sandbox: ${String(merged.sandbox)}` } }
    }
    if (!['never', 'ask'].includes(String(merged.approval))) {
      return { ok: false, code: 400, payload: { error: `invalid approval: ${String(merged.approval)}` } }
    }
    for (const k of ['maxOutputBytes', 'maxInlineTokens']) {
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

    /**
     * 模型三项的缺省值从**盘上受管块**读，不依赖插件自己的 cfg。
     *
     * 原因：sashimi 是 bundle 装载、没有自己的 config 行，
     * `cfg.modelProvider` 永远是空串，而真正的模型写在块里的
     * `agent-default-model`。若不开这个口子，任何一次「应用」都会
     * 因为 mp/mn 为空而**删掉模型那一行** —— 等于把用户的默认模型清空。
     *
     * 只有前端明确提交了值（keys 里存在）才用前端值覆盖盘上值，
     * 这样「用户改了」和「用户没动」能被区分开。
     */
    try {
      const onDisk = readModelFromBlock(current)
      const patchKeys = new Set(Object.keys(patch as Record<string, unknown>))
      for (const [k, v] of [
        ['modelProvider', onDisk.provider],
        ['modelName', onDisk.model],
        ['modelReasoningEffort', onDisk.reasoningEffort],
      ] as const) {
        if (!patchKeys.has(k) && !String(merged[k] ?? '').trim() && v) merged[k] = v
      }
    } catch {
      /* 读不到就按原样走，不阻塞应用 */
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

  // ── 真实提示词抽查 ──────────────────────────────────────────────────────
  //
  // 文件里写了什么 ≠ 模型收到了什么。2026-12 那次就是配置看着全对、
  // 面板全绿，实际一个字节都没进模型。这里直接读会话日志里的 system 消息，
  // 那是唯一的地面真相。
  reg('inspect', async (req, res) => {
    try {
      const found = newestSession()
      if (!found) return json(res, 200, { ok: false, reason: '找不到会话日志' })
      const got = await requestShapeOf(found.file)
      if (got === null) {
        return json(res, 200, { ok: false, reason: '日志解不开或没有 system 消息', file: found.file })
      }
      const text = got.text
      json(res, 200, {
        ok: true,
        file: found.file,
        at: found.at,
        /** 日志里一共几条 system 消息。>1 说明存在历史快照，我们看的是最新那条。 */
        snapshots: got.count,
        seq: got.seq,
        chars: text.length,
        bytes: Buffer.byteLength(text, 'utf8'),
        hasPersona: text.includes(SENTINEL_PREFIX),
        hasAnchor: text.includes(SENTINEL_SUFFIX),
        /** system 全文。面板的「全文」块直接用它，不给就是空的。 */
        text,
        /** 真实请求头：provider / model / maxTokens / reasoningEffort。 */
        config: got.config,
        /** 上下文窗口等元信息。 */
        context: got.context,
        /** 工具统计。schema 全文走 tools 路由按需拉，避免第一条响应过大。 */
        toolCount: got.toolCount,
        toolBytes: got.toolBytes,
        toolNames: got.toolNames,
        /** system 正文的粗切分段，供目录用。 */
        segments: got.segments,
        /** 运行时装配出的精确分段（带来源与全文），来自钩子。 */
        sections: readTraceOnDisk()?.sections || [],
        /** 本次请求的完整消息序列，按顺序（system 打头）。 */
        messages: got.messages,
        /** 用户真正打的那句话。 */
        userSaid: got.userSaid,
        head: text.slice(0, 600),
        /** 原始请求的字节数，展开时再拉全文。 */
        rawBytes: Buffer.byteLength(got.raw, 'utf8'),
        // 落盘一份，方便用户自己看全文
        saved: saveDump(text, found.at),
        savedRaw: saveRawRequest(got.raw, found.at),
      })
    } catch (e) {
      json(res, 500, { error: String(e instanceof Error ? e.message : e) })
    }
  })

  /**
   * 工具 schema 全文。
   *
   * 单独一条路由：120 个工具的 schema 有 120 KB 左右，塞进 state 会拖慢面板。
   * 面板点「查看工具 schema」时才拉。
   */
  reg('tools', async (req, res) => {
    try {
      const found = newestSession()
      if (!found) return json(res, 200, { ok: false, reason: '找不到会话日志' })
      const got = await requestShapeOf(found.file)
      if (got === null) return json(res, 200, { ok: false, reason: '读不到请求头' })
      json(res, 200, {
        ok: true,
        count: got.toolCount,
        bytes: got.toolBytes,
        names: got.toolNames,
        json: got.toolsJson,
        saved: saveToolsDump(got.toolsJson, found.at),
      })
    } catch (e) {
      json(res, 500, { error: String(e instanceof Error ? e.message : e) })
    }
  })

  /**
   * 原始请求全文。
   *
   * 1 MB 以上，不能塞进 inspect 的常规响应 —— 那样每次打开面板都要传一遍。
   * 面板点开「原始请求」时才拉这条。
   */
  reg('raw', async (req, res) => {
    try {
      const found = newestSession()
      if (!found) return json(res, 200, { ok: false, reason: '找不到会话日志' })
      const got = await requestShapeOf(found.file)
      if (got === null) return json(res, 200, { ok: false, reason: '读不到请求' })
      json(res, 200, {
        ok: true,
        bytes: Buffer.byteLength(got.raw, 'utf8'),
        json: got.raw,
        saved: saveRawRequest(got.raw, found.at),
      })
    } catch (e) {
      json(res, 500, { error: String(e instanceof Error ? e.message : e) })
    }
  })

  /**
   * 热重载：不重启 DSH，把装配钩子换成当前代码的这一版。
   *
   * 用途：改了 dist（插件代码）之后，旧进程里的钩子还是旧逻辑。
   * 以前只能从托盘退出重启，现在点一下这个就行。
   *
   * 注意它换不了 patch 层配置。沙箱/审批/模型写在 cordis.patch.yml 里，
   * 宿主只在加载时读一次，那些必须重启。
   */
  reg('reload', async (req, res) => {
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' })
    if (!reloadHook) return json(res, 400, { error: '热重载不可用（缺少钩子安装器）' })
    const r = reloadHook()
    if (!r.ok) return json(res, 500, { ok: false, error: r.reason || '重挂失败' })
    json(res, 200, {
      ok: true,
      pid: process.pid,
      /** 已挂上，但还没装配过 —— 发一条消息就会变成 live。 */
      message: '钩子已重挂。发一条消息即生效，无需重启 DSH。',
    })
  })

  /**
   * 立即核验：读会话日志，回答「上一次真实请求里到底有没有契约」。
   *
   * 这与 state.effective 是两件事，不能混：
   *   · effective  看本进程有没有装配过（判断"现在能不能用"）
   *   · verify     看历史请求里实际发了什么（判断"曾经发对没有"）
   * 混用会导致「面板说没生效、核验说已生效」的自相矛盾，用户无从判断。
   */
  reg('verify', async (req, res) => {
    try {
      const found = newestSession()
      if (!found) return json(res, 200, { ok: false, reason: '找不到会话日志' })
      const got = await requestShapeOf(found.file)
      if (got === null) {
        return json(res, 200, { ok: false, reason: '日志解不开或没有 system 消息', file: found.file })
      }
      const text = got.text
      json(res, 200, {
        ok: true,
        file: found.file,
        at: found.at,
        snapshots: got.count,
        seq: got.seq,
        chars: text.length,
        hasPersona: text.includes(SENTINEL_PREFIX),
        hasAnchor: text.includes(SENTINEL_SUFFIX),
        /** 契约三段的字节数，方便对照日志里那 29991 是不是全的。 */
        expectedBytes: contractSizes(cfg).totalBytes,
        saved: saveDump(text, found.at),
      })
    } catch (e) {
      json(res, 500, { error: String(e instanceof Error ? e.message : e) })
    }
  })

  /**
   * 模型下拉框的选项。
   *
   * 全部来自宿主自己注册的清单（`ctx.llm.listProviders()` + `listModels()`），
   * 不硬编码任何 provider 或 model 名 —— 换渠道、加订阅、升级宿主之后，
   * 这里自动跟着变。
   *
   * provider 的模型清单是**懒加载**的：只拉那些当前配置用到的、或者前端明确
   * 点名要的。因为 our-free-model 这类聚合插件可能注册上百个 provider，
   * 全量拉一遍会让面板卡住。
   *
   * `?provider=xxx` 指定要拉哪个 provider 的模型清单。
   */
  reg('models', async (req, res) => {
    const url = new URL(String(req.url), 'http://localhost')
    const want = url.searchParams.get('provider') || ''

    const current = (() => {
      // 优先读盘上受管块里的真实值；读不到才退回插件 Schema 值。
      try {
        const onDisk = readModelFromBlock(fs.readFileSync(patchFile(), 'utf8'))
        if (onDisk.provider || onDisk.model) return onDisk
      } catch {
        /* 文件读不到就走下面的回退 */
      }
      return {
        provider: String(cfg.modelProvider || ''),
        model: String(cfg.modelName || ''),
        reasoningEffort: String(cfg.modelReasoningEffort || ''),
      }
    })()

    // 宿主没装 llm 服务时，至少把当前值回给前端，让它能显示成一项。
    if (!llm || typeof llm.listProviders !== 'function') {
      return json(res, 200, {
        ok: true,
        providers: current.provider ? [{ id: current.provider, name: current.provider }] : [],
        models: {},
        current,
        efforts: KNOWN_EFFORTS,
        reason: '宿主未提供 llm 服务，只能显示当前配置',
      })
    }

    let providers: { id: string; name: string }[] = []
    try {
      providers = llm.listProviders().map((p) => ({ id: String(p.id), name: String(p.name || p.id) }))
    } catch (e) {
      return json(res, 200, {
        ok: true,
        providers: current.provider ? [{ id: current.provider, name: current.provider }] : [],
        models: {},
        current,
        efforts: KNOWN_EFFORTS,
        reason: `读取 provider 列表失败: ${String(e instanceof Error ? e.message : e)}`,
      })
    }
    providers.sort((a, b) => a.id.localeCompare(b.id))

    /**
     * 只保留**真的能用**的 provider。
     *
     * 宿主的 listProviders() 返回的是「已注册 adapter」的全部路由，不等于
     * 「现在真能发请求」。实测本机 23 个里只有 11 个能列出模型，其余 12 个
     * （claude / copilot / gemini / grok / cline / minimax …）都没登录或没 key，
     * 选了只会得到一个报错。
     *
     * 判据：`listModels(provider)` 能否返回非空列表。这一步对未授权通道会
     * 抛错或返回空，正好当健康检查用。
     *
     * 代价是要逐个探一次（实测每个 4~25ms），所以：
     *  · 限制并发 6，避免同时打太多
     *  · 结果缓存 30 秒，面板反复刷新不会重复探测
     */
    const live = await filterUsableProviders(llm, providers)

    // 当前 provider 即使探不到也要留着 —— 否则用户看不到自己正在用的那个，
    // 会以为配置坏了。它会带一个 unusable 标记让前端提示。
    const ids = new Set(live.map((p) => p.id))
    if (current.provider && !ids.has(current.provider)) {
      live.unshift({ id: current.provider, name: `${current.provider} (未授权)` })
    }
    providers = live

    const models: ModelChoices['models'] = {}
    const effortsByModel: Record<string, string[]> = {}
    const targets = new Set<string>()
    if (want) targets.add(want)
    if (current.provider) targets.add(current.provider)

    for (const id of targets) {
      if (typeof llm.listModels !== 'function') break
      try {
        const list = await llm.listModels(id)
        models[id] = list.map((m) => ({
          id: String(m.id),
          name: String(m.name || m.id),
          ...(m.description ? { description: String(m.description) } : {}),
        }))
        models[id].sort((a, b) => a.id.localeCompare(b.id))
      } catch (e) {
        models[id] = []
        // 单个 provider 拉失败不影响其它，静默记空数组
        void e
      }
    }

    /**
     * 逐个模型问宿主要「它支持哪些推理强度」。
     *
     * 这是 effort 下拉框的准确来源：宿主在 `prepareCall` 里把 adapter 解析出的
     * `reasoning.efforts` 一并给出，不同通道给出的值不一样。
     *
     * 代价是每个模型一次 resolve，可能触发网络（目录发现）。
     * 所以只对「当前 provider 下的模型」做，且上限 40 个；
     * 超出或失败就留空，由前端退回内置候选列表。
     */
    if (typeof llm.prepareCall === 'function') {
      for (const provId of targets) {
        const arr = models[provId] || []
        for (const m of arr.slice(0, 40)) {
          try {
            const prepared = await llm.prepareCall(provId, m.id)
            const r = prepared?.model?.reasoning
            if (r && Array.isArray(r.efforts) && r.efforts.length) {
              const ids = r.efforts.map((e) => String(e.id)).filter(Boolean)
              if (ids.length) effortsByModel[`${provId}/${m.id}`] = ids
            }
          } catch {
            /* 单个模型解析失败不影响其它 */
          }
        }
      }
    }

    // 当前 model 不在清单里也补一项，理由同上。
    if (current.provider && current.model) {
      const arr = models[current.provider]
      if (arr && !arr.some((m) => m.id === current.model)) {
        arr.unshift({ id: current.model, name: current.model })
      }
    }

    json(res, 200, {
      ok: true,
      providers,
      models,
      current,
      /** 兜底候选：宿主没给出 efforts 时前端用这个。 */
      efforts: KNOWN_EFFORTS,
      /** 精确候选：`provider/model` → 该模型真实支持的 effort 列表。 */
      effortsByModel,
    })
  })

  /**
   * 文件目录树。
   *
   * 面板底部的「文件位置」原来是一行行路径，改成树。
   * 只列本插件真正关心的位置，不做通用文件浏览器。
   */
  reg('tree', (req, res) => {
    const home = dshHome()
    const prof = path.join(home, 'profiles', activeProfile())
    const nowPreset = loadPreset(currentPresetId())
    const node = (
      p: string,
      note?: string,
    ): { name: string; path: string; kind: string; exists: boolean; bytes?: number; note?: string } => {
      let exists = false
      let bytes: number | undefined
      try {
        const st = fs.statSync(p)
        exists = true
        bytes = st.isFile() ? st.size : undefined
      } catch {
        exists = false
      }
      return {
        name: path.basename(p),
        path: p,
        kind: exists ? (bytes === undefined ? 'dir' : 'file') : 'missing',
        exists,
        bytes,
        note,
      }
    }
    const items = [
      {
        group: 'profile',
        label: '配置',
        nodes: [
          node(path.join(prof, 'cordis.patch.yml'), '受管块写在这里'),
          node(path.join(prof, 'package.json'), 'profile 依赖与 bundle'),
        ],
      },
      {
        group: 'plugin',
        label: '插件',
        nodes: [
          node(PKG, '插件本体'),
          node(path.join(PKG, 'contract', 'persona.md'), '头部身份'),
          node(path.join(PKG, 'contract', 'contract.md'), '主体契约'),
          node(path.join(PKG, 'contract', 'anchor.md'), '尾部锚点'),
        ],
      },
      {
        group: 'state',
        label: '运行状态',
        nodes: [
          node(path.join(home, 'sashimi', 'trace.json'), '最近一次装配痕迹'),
          node(path.join(home, 'sashimi', 'settings.json'), '预设与备份设置'),
          node(path.join(home, 'sashimi', 'dumps'), '抽查导出的提示词'),
        ],
      },
      {
        group: 'preset',
        label: '预设',
        nodes: [node(presetsDir(), '自定义预设 JSON'), node(snapsDir(), '备份快照')],
      },
    ]
    json(res, 200, { ok: true, items, preset: nowPreset.id, profile: activeProfile() })
  })

  // ── 会话日志抽查 ────────────────────────────────────────────────────────────
//
// DSH 的会话日志是 zstd 多帧流（每个事件一帧）。zstd 的 magic 是
// 28 b5 2f fd，按它切帧逐帧解压，比依赖一次性的整块解压稳。
// Node 24 的 zlib.zstdDecompressSync 是实验 API，所以整段包在 try 里，
// 不可用时返回原因而不是抛错 —— 面板要能显示"为什么看不到"。





/** 一条进入请求的对话消息。 */
interface ReqMessage {
  /** 在请求里的序号，从 0 开始。 */
  i: number
  /** system / user / assistant / tool / developer。 */
  role: string
  /** 这条消息是谁塞进来的：你 / DSH / 记忆 / 工具结果。 */
  origin: string
  chars: number
  bytes: number
  /** 前 160 字，列表里显示。 */
  head: string
  /** 完整正文，展开时看。 */
  text: string
  /** 多模态附件的描述（图片等）。 */
  attachments?: string[]
  /** 属于第几轮对话。0 表示 system 或轮次未知。 */
  turn: number
  /** 同一轮里的第几步（工具调用会推进 step）。 */
  step: number
}

/** 一次真实请求的可展示结构。 */
interface RequestShape {
  /** system 正文（最后一条）。 */
  text: string
  /** 日志里一共几条 system 消息。 */
  count: number
  /** 最后那条 system 的 seq。 */
  seq: number
  /** 请求头里的推理配置：provider / model / maxTokens / reasoningEffort。 */
  config: Record<string, unknown> | null
  /** 上下文窗口等元信息。 */
  context: Record<string, unknown> | null
  /** 工具数量与总字节（schema 太大，只给统计和名字）。 */
  toolCount: number
  toolBytes: number
  toolNames: string[]
  /** 工具 schema 的完整 JSON（截断到上限，避免拖垮面板）。 */
  toolsJson: string
  /** system 文本按空行切开的分段，用来做可读的目录。 */
  segments: { i: number; bytes: number; head: string }[]
  /** 本次请求的完整消息序列，按顺序。 */
  messages: ReqMessage[]
  /** 最后一条 user 消息里用户真正打的那句话（去掉注入块）。 */
  userSaid: string
  /** 整份请求的 JSON（可直接发给厂商的那种），供程序员核对。 */
  raw: string
}

/** 一条消息的正文转成纯文本，附件单独摘出来。 */
function textOfContent(content: unknown): { text: string; attachments: string[] } {
  if (typeof content === 'string') return { text: content, attachments: [] }
  if (!Array.isArray(content)) return { text: '', attachments: [] }
  const parts: string[] = []
  const attachments: string[] = []
  for (const c of content as { type?: string; text?: string; attachment?: { mediaType?: string; width?: number; height?: number; bytes?: number } }[]) {
    if (!c) continue
    if (c.type === 'text') parts.push(String(c.text || ''))
    else if (c.type === 'image') {
      const a = c.attachment || {}
      attachments.push(`image ${a.mediaType || '?'} ${a.width || '?'}x${a.height || '?'} ${a.bytes || '?'}B`)
    } else parts.push(`[${c.type || 'unknown'}]`)
  }
  return { text: parts.join('\n'), attachments }
}

/**
 * 认出一条**消息**是谁塞的（区别于 originOf：那个认的是 prompt 段）。
 *
 * DSH 每轮会先注入若干条 user 消息（工作区说明、运行时上下文、技能目录、
 * 时间戳、记忆快照……），最后才轮到你真正打的那句。
 *
 * 判据优先用日志里的 `source.kind` —— 那是宿主自己打的标记，比猜文本可靠。
 * 只有拿不到 source 时才退回前缀匹配。
 */
function originOfMessage(role: string, text: string, sourceKind?: string): string {
  if (role === 'system') return 'system'
  if (role === 'assistant') return 'assistant'
  if (role === 'tool') return 'tool'
  if (role === 'developer') return 'developer'

  switch (sourceKind) {
    case 'user':
      return 'you'
    case 'agent-instructions':
      return 'dsh-instructions'
    case 'runtime-context':
      return 'dsh-runtime'
    case 'skill-catalog':
      return 'dsh-skills'
    case 'time-context':
      return 'dsh-time'
    case 'dsh-mnemon':
      return 'memory'
    case 'spine-checkpoint':
      return 'dsh-spine'
    default:
      break
  }

  // 没有 source（老日志或被压缩过）时退回文本前缀。
  const t = text.trimStart()
  if (t.startsWith('<system-reminder>')) return 'dsh-reminder'
  if (t.startsWith('Time sampled while preparing')) return 'dsh-time'
  if (t.startsWith('[MNEMON]')) return 'memory'
  if (t.startsWith('MNEMON RUNTIME MEMORY SNAPSHOT')) return 'memory'
  if (t.startsWith('这是旧内容摘录')) return 'dsh-spine'
  return 'you'
}

/**
 * 从会话日志里还原**最后一次真实请求**的形状。
 *
 * 必须取最后一条 system，不是第一条。DSH 会在会话开头固化一份 system 快照，
 * 那是「本会话启动时」的提示词；之后每轮装配的结果会作为新事件追加。
 * 只读第一条会永远看到旧快照 —— 2026-12-04 排查时因此误判过一次，
 * 明明 seq=1554 已经带着契约，抽查却报「没找到」。
 *
 * 日志里两种消息结构并存，必须都吃：
 *   · system / assistant / tool / developer → `data.message.{role,content}`
 *   · user/message                          → `data.{role,content,source}`
 * 只认前一种会把所有 user 消息漏掉，导致「认不出用户输入」。
 */
async function requestShapeOf(file: string): Promise<RequestShape | null> {
  let buf: Buffer
  try {
    buf = fs.readFileSync(file)
  } catch {
    return null
  }
  const text = decompressZstdFrames(buf)
  if (!text) return null

  let lastSys: { text: string; seq: number } | null = null
  let count = 0
  let header: {
    config?: Record<string, unknown>
    tools?: { name?: string; description?: string; parameters?: unknown }[]
  } | null = null
  let contextMeta: Record<string, unknown> | null = null
  /** 消息事件按日志顺序收。 */
  const msgEvents: {
    seq: number
    role: string
    content: unknown
    sourceKind?: string
    turn: number
    step: number
  }[] = []
  /**
   * 当前的轮次与步。
   *
   * `turn/start` 与 `step/start` 是日志里的显式边界；user/message 自己没有
   * turn 字段，所以只能按「经过的最后一个 turn/start」归属。
   * 实测每个 turn/start 之后紧跟一条 source.kind='user' 的消息，这个推断是准的。
   */
  let curTurn = 0
  let curStep = 0

  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      const rec = JSON.parse(line) as {
        seq?: number
        type?: string
        data?: {
          message?: { role?: string; content?: unknown }
          header?: { config?: Record<string, unknown>; tools?: { name?: string }[] }
          provider?: string
          model?: string
          contextWindow?: number
          // user/message 把字段放在 data 顶层
          role?: string
          content?: unknown
          source?: { kind?: string }
          // 轮次边界
          turn?: number
          step?: number
        }
      }
      // 先把轮次边界吃掉，再处理消息。
      if (rec.type === 'turn/start') {
        curTurn = Number(rec.data?.turn) || curTurn + 1
        curStep = 0
        continue
      }
      if (rec.type === 'step/start') {
        curStep = Number(rec.data?.step) || curStep + 1
        continue
      }
      // request/header 会出现多次（每个请求一次），要最后一次。
      if (rec.type === 'request/header' && rec.data?.header) {
        header = rec.data.header
        continue
      }
      if (rec.type === 'request/context' && rec.data) {
        contextMeta = {
          provider: rec.data.provider,
          model: rec.data.model,
          contextWindow: rec.data.contextWindow,
        }
        continue
      }

      const d = rec?.data
      if (!d) continue
      // 两种结构：data.message 优先，退回 data 顶层
      const role = d.message?.role || d.role
      const content = d.message ? d.message.content : d.content
      if (!role) continue

      if (role === 'system') {
        const body = textOfContent(content).text
        count += 1
        lastSys = { text: body, seq: Number(rec.seq) || 0 }
      }
      msgEvents.push({
        seq: Number(rec.seq) || 0,
        role,
        content,
        sourceKind: d.source?.kind,
        // 消息自己带 turn 就用它，否则归属到当前轮
        turn: Number(d.turn) || curTurn,
        step: Number(d.step) || curStep,
      })
    } catch {
      /* 非 JSON 行跳过 */
    }
  }

  if (!lastSys) return null

  const tools = Array.isArray(header?.tools) ? header!.tools : []
  const toolsJson = tools.length ? JSON.stringify(tools, null, 2) : ''
  // system 正文按空行切段，给面板一个可读的目录。
  // 注意这只是展示用的粗切分，真实的分段名在 trace.sections 里。
  const segments: RequestShape['segments'] = []
  lastSys.text.split('\n\n').forEach((seg) => {
    if (!seg.trim()) return
    segments.push({
      i: segments.length,
      bytes: Buffer.byteLength(seg, 'utf8'),
      head: seg.slice(0, 120),
    })
  })

  /**
   * 组装请求消息序列。
   *
   * system 只留最后一条（旧的快照不算「这次发给厂商的东西」），
   * 其余按日志顺序。带 source.kind='user' 的就是用户真正打的字。
   */
  const messages: ReqMessage[] = []
  messages.push({
    i: 0,
    role: 'system',
    origin: 'system',
    chars: lastSys.text.length,
    bytes: Buffer.byteLength(lastSys.text, 'utf8'),
    head: lastSys.text.slice(0, 160),
    text: lastSys.text,
    turn: 0,
    step: 0,
  })
  for (const ev of msgEvents) {
    if (ev.role === 'system') continue
    const { text: body, attachments } = textOfContent(ev.content)
    if (!body && !attachments.length) continue
    messages.push({
      i: messages.length,
      role: ev.role,
      origin: originOfMessage(ev.role, body, ev.sourceKind),
      chars: body.length,
      bytes: Buffer.byteLength(body, 'utf8'),
      head: body.slice(0, 160) || `(${attachments.length} 个附件)`,
      text: body,
      ...(attachments.length ? { attachments } : {}),
      turn: ev.turn,
      step: ev.step,
    })
  }

  // 最后一条 origin==='you' 的 user → 用户真正说的那句话
  let userSaid = ''
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'user' && messages[i].origin === 'you') {
      userSaid = messages[i].text
      break
    }
  }

  // 整份请求的 JSON：跟厂商实际收到的一致（messages 数组 + tools）
  const rawObj = {
    model: header?.config?.model,
    config: header?.config || null,
    messages: messages.map((m) => ({
      role: m.role,
      content: m.text ? [{ type: 'text', text: m.text }] : [],
      ...(m.attachments ? { attachments: m.attachments } : {}),
    })),
    tools: tools.map((t) => ({ name: t?.name })),
  }

  return {
    text: lastSys.text,
    count,
    seq: lastSys.seq,
    config: header?.config || null,
    context: contextMeta,
    toolCount: tools.length,
    toolBytes: Buffer.byteLength(toolsJson, 'utf8'),
    toolNames: tools.map((t) => String(t?.name || '')).filter(Boolean),
    toolsJson: toolsJson.slice(0, 400000),
    segments,
    messages,
    userSaid,
    raw: JSON.stringify(rawObj, null, 2).slice(0, 2000000),
  }
}

/**
 * 从会话日志里取出**最后一条** system 消息的正文。
 *
 * 必须取最后一条，不是第一条（原因见 requestShapeOf 的注释）。
 * 同时返回一共几条 system 消息，方便判断快照是否过时。
 */
async function systemPromptOf(file: string): Promise<{ text: string; count: number; seq: number } | null> {
  let buf: Buffer
  try {
    buf = fs.readFileSync(file)
  } catch {
    return null
  }
  const text = decompressZstdFrames(buf)
  if (!text) return null
  let last: { text: string; seq: number } | null = null
  let count = 0
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      const rec = JSON.parse(line) as {
        seq?: number
        data?: { message?: { role?: string; content?: unknown } }
      }
      const msg = rec?.data?.message
      if (msg?.role !== 'system') continue
      const content = msg.content
      let body = ''
      if (Array.isArray(content)) {
        body = content.map((c: unknown) => String((c as { text?: string })?.text || '')).join('\n')
      } else if (typeof content === 'string') {
        body = content
      }
      count += 1
      // 保留最后一条：日志是追加写的，越靠后越新。
      last = { text: body, seq: Number(rec.seq) || 0 }
    } catch {
      /* 非 JSON 行跳过 */
    }
  }
  return last ? { ...last, count } : null
}

/** 把抽查结果落盘，路径回给前端。 */
function saveDump(text: string, atMs: number): string | null {
  try {
    const dir = path.join(dshHome(), 'sashimi', 'dumps')
    fs.mkdirSync(dir, { recursive: true })
    const stamp = new Date(atMs || Date.now()).toISOString().replace(/[-:T]/g, '').slice(0, 14)
    const file = path.join(dir, `system-prompt-${stamp}.txt`)
    atomicWrite(file, text)
    return file
  } catch {
    return null
  }
}

/** 把工具 schema 落盘。和学习用，不参与注入。 */
function saveToolsDump(json: string, atMs: number): string | null {
  if (!json) return null
  try {
    const dir = path.join(dshHome(), 'sashimi', 'dumps')
    fs.mkdirSync(dir, { recursive: true })
    const stamp = new Date(atMs || Date.now()).toISOString().replace(/[-:T]/g, '').slice(0, 14)
    const file = path.join(dir, `tools-${stamp}.json`)
    atomicWrite(file, json)
    return file
  } catch {
    return null
  }
}

/** 把整份请求原文落盘，供程序员对照。 */
function saveRawRequest(json: string, atMs: number): string | null {
  if (!json) return null
  try {
    const dir = path.join(dshHome(), 'sashimi', 'dumps')
    fs.mkdirSync(dir, { recursive: true })
    const stamp = new Date(atMs || Date.now()).toISOString().replace(/[-:T]/g, '').slice(0, 14)
    const file = path.join(dir, `request-${stamp}.json`)
    atomicWrite(file, json)
    return file
  } catch {
    return null
  }
}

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
    let body: { key?: string; path?: string } = {}
    try {
      body = JSON.parse((await readBody(req)) || '{}')
    } catch {
      return json(res, 400, { error: 'invalid body' })
    }
    // 两种入参：
    //   key   —— 历史白名单键（patch/presets/snapshots/bundle），保留兼容
    //   path  —— 目录树里点的那一行，必须落在允许的根之下
    // 不接受任意路径，避免这个面板变成通用目录浏览器。
    const table: Record<string, string> = {
      patch: path.dirname(patchFile()),
      presets: presetsDir(),
      snapshots: snapsDir(),
      bundle: PKG,
    }
    let target = table[String(body.key || '')]
    if (!target && body.path) {
      const want = path.resolve(String(body.path))
      const roots = [dshHome(), PKG].map((r) => path.resolve(r))
      const inside = roots.some((r) => want === r || want.startsWith(r + path.sep))
      if (!inside) return json(res, 403, { error: '路径不在允许范围内' })
      // 文件就打开它所在目录；目录就直接打开
      try {
        target = fs.statSync(want).isDirectory() ? want : path.dirname(want)
      } catch {
        return json(res, 404, { error: '路径不存在' })
      }
    }
    if (!target) return json(res, 400, { error: `未知目标 ${String(body.key || body.path)}` })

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

/**
 * 宿主 `ctx.llm` 的最小接口。
 *
 * 只声明本插件真正用到的两个方法 —— 宿主会把整个服务对象挂在 ctx 上，
 * 但我们不依赖它的其它部分，写全了反而容易随版本漂移而失配。
 *
 * `listProviders()` 给出所有已注册的 provider 路由，
 * `listModels(provider)` 给出该 provider 下的模型清单。
 * 这两样合起来就是「模型」下拉框的全部选项，不需要任何硬编码。
 */
interface LlmLike {
  listProviders?: () => { id: string; name: string }[]
  listModels?: (provider: string) => Promise<
    { provider?: string; id: string; name?: string; description?: string }[]
  >
  providerInfo?: (provider: string) => { id: string; name: string } | undefined
  /**
   * 解析某个 provider/model 的完整元信息。
   *
   * 返回的是 `LlmResolvedModelInfo`，其中 `reasoning.efforts` 是该模型
   * **真实支持**的推理强度清单 —— 不同通道不一样（trae 认 extra_high，
   * pi-ai 的 Google 系列只认 low/medium/high）。这是 effort 下拉框的唯一正确来源。
   */
  prepareCall?: (
    provider: string,
    model: string,
    signal?: unknown,
  ) => Promise<{
    model?: {
      reasoning?: {
        efforts?: { id: string; name?: string; description?: string }[]
        defaultEffort?: string
      }
    }
  }>
}

/**
 * 已知的推理强度候选。
 *
 * 宿主没有统一的 effort 清单接口 —— `reasoning` 挂在 adapter 私有的
 * `LlmResolvedModelInfo` 上，不对外暴露。这里列出实测见过的值：
 * 本机 trae 通道用 `extra_high`，pi-ai 的 Google 系列用 low/medium/high
 * （服务端拒收 minimal，pi-ai 拒收 xhigh）。
 *
 * 下拉框会把它和「当前配置里的值」合并，所以即使宿主以后加了新档位，
 * 手填的值也不会被抹掉。
 */
const KNOWN_EFFORTS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'extra_high']

/** 一次模型选择所需的全部选项。 */
interface ModelChoices {
  /** provider 列表。 */
  providers: { id: string; name: string }[]
  /** provider → 该 provider 下的模型。 */
  models: Record<string, { id: string; name: string; description?: string }[]>
  /** 当前配置里的值（可能不在清单里，前端要保留为一项）。 */
  current: { provider: string; model: string; reasoningEffort: string }
  /** 已知的推理强度候选（兜底用，仅在宿主没给出 efforts 时展示）。 */
  efforts: string[]
  /** `provider/model` → 该模型真实支持的 effort 列表。宿主给了就用它。 */
  effortsByModel?: Record<string, string[]>
  /** 取不到时的原因。 */
  reason?: string
}

interface PluginCtx {
  inject?: (deps: string[], fn: (scope: WebServerScope) => void) => void
  connection?: ConnectionHandle
  /** cordis 事件总线；装配钩子挂在它上面。 */
  on?: (name: string, listener: (...args: any[]) => unknown, options?: unknown) => unknown
  /** 模型服务；面板的模型下拉框用它拿真实清单。 */
  llm?: LlmLike
}

/**
 * 把契约挂到装配流水线上。
 *
 * 每次模型请求都会走 `system-prompt/assemble`。我们挂在最外层（prepend）：
 * 先把宿主的内部链路跑完拿到完整 assembly，再把两段人设覆盖成自己的。
 *
 * 失败时绝不抛错 —— 装配失败等于这一轮对话直接挂掉，比契约没生效严重得多。
 * 出错就原样放行宿主的结果，并在痕迹里记下原因。
 */
function installAssemblyHook(ctx: PluginCtx, cfg: ConfigShape): (() => void) | null {
  if (typeof ctx.on !== 'function') return null
  try {
    const ret = ctx.on(
      'system-prompt/assemble',
      async (assembly: unknown, _context: unknown, next: () => Promise<unknown>) => {
        const inner = (await next()) as AssemblyLike
        try {
          const c = loadContract(cfg)
          const out = overwritePersona(inner, c.prefix, c.suffix)

          // 记录痕迹：覆盖前那两段是谁写的，覆盖后哨兵在不在。
          const before = (inner.sections || []).map((s) => String(s?.text || '')).join('\n')
          const after = out.sections.map((s) => String(s?.text || '')).join('\n')
          const prevPrefix = (inner.sections || []).find((s) => s.name === PERSONA_PREFIX_SECTION)
          trace.count += 1
          trace.lastAt = new Date().toISOString()
          trace.prefixIn = after.includes(SENTINEL_PREFIX)
          trace.suffixIn = after.includes(SENTINEL_SUFFIX)
          trace.shadowedBy = prevPrefix ? sourceOf(String(prevPrefix.text || '')) : 'none'
          trace.bytes = Buffer.byteLength(c.prefix + c.suffix, 'utf8')
          // 前一版是谁写的也能从整段看出来（preset 可能只覆盖了 suffix）
          if (trace.shadowedBy === 'none' || trace.shadowedBy === 'empty') {
            trace.shadowedBy = sourceOf(before)
          }
          // 记下这次装配的完整分段结构，按真实顺序（order 已经由宿主排好）。
          // 面板「预览」直接渲染这份数据，不再靠猜。
          const ORDER_OF: Record<string, number> = {
            [PERSONA_PREFIX_SECTION]: ORDER_PREFIX,
            [PERSONA_SUFFIX_SECTION]: ORDER_SUFFIX,
          }
          trace.sections = out.sections.map((s, i) => {
            const text = String(s?.text || '')
            const name = String(s?.name || `section-${i}`)
            const meta = originOf(name, text)
            // 全文：单段超上限就截断并标记，面板里显示「已截断」。
            const full = text.length > TRACE_SECTION_FULL_LIMIT ? text.slice(0, TRACE_SECTION_FULL_LIMIT) : text
            return {
              name,
              order: ORDER_OF[name] !== undefined ? ORDER_OF[name] : i,
              bytes: Buffer.byteLength(text, 'utf8'),
              from: meta.from,
              origin: meta.origin,
              head: text.slice(0, 400),
              full,
              truncated: full.length < text.length,
            }
          })
          // 总量兜底：万一某个组合把全文堆到几 MB，trace.json 落盘会拖慢装配。
          // 超过总上限就整体放弃全文，只留 head（面板会提示"点抽查看全文"）。
          const totalFull = trace.sections.reduce((n, s) => n + s.full.length, 0)
          if (totalFull > TRACE_TOTAL_FULL_LIMIT) {
            for (const s of trace.sections) {
              s.full = s.head
              s.truncated = true
            }
          }
          trace.systemBytes = Buffer.byteLength(after, 'utf8')
          flushTrace()
          return out
        } catch (e) {
          trace.count += 1
          trace.lastAt = new Date().toISOString()
          trace.prefixIn = false
          trace.suffixIn = false
          trace.shadowedBy = `hook-error: ${String(e instanceof Error ? e.message : e)}`
          flushTrace()
          console.error(`[dsh-sashimi] 装配钩子失败，本轮放行宿主未改动: ${e}`)
          return inner
        }
      },
      { prepend: true },
    )
    // cordis 的 ctx.on 返回 disposer；不是函数时退化成空操作。
    return typeof ret === 'function' ? (ret as () => void) : () => {}
  } catch (e) {
    console.error(`[dsh-sashimi] 无法挂载装配钩子: ${e}`)
    return null
  }
}

export function apply(ctx: PluginCtx, config: ConfigShape): void {
  const cfg: ConfigShape = config

  /**
   * 钩子的 disposer。热重载时先摘掉旧的再挂新的，
   * 否则一次「刷新」会留下两条钩子，计数会翻倍。
   */
  let hookDisposer: (() => void) | null = null

  /**
   * 热重载：重挂装配钩子。
   *
   * 契约正文本来就在每次装配时重读磁盘，所以**改正文不需要重启 DSH**。
   * 真正需要重挂的只有一种情况：插件代码本身换了（dist 更新）。
   * 那时旧进程里的钩子还是旧代码，必须重挂才能用上新逻辑。
   *
   * 这个函数只换钩子，不碰 patch 层配置 —— 沙箱、审批、模型那些写在
   * cordis.patch.yml 里的东西，宿主只在加载时读一次，那是真的必须重启。
   */
  const reloadHook = (): { ok: boolean; reason?: string } => {
    try {
      if (hookDisposer) {
        try {
          hookDisposer()
        } catch {
          /* 已经摘过了 */
        }
        hookDisposer = null
      }
      const d = installAssemblyHook(ctx, cfg)
      if (!d) return { ok: false, reason: '当前上下文不支持挂载装配钩子' }
      hookDisposer = d
      // 重挂之后把痕迹清零，免得旧计数和新钩子混在一起。
      resetTrace()
      return { ok: true }
    } catch (e) {
      return { ok: false, reason: String(e instanceof Error ? e.message : e) }
    }
  }

  // 先把契约接上。这一步不依赖 webServer，没有面板也要生效。
  hookDisposer = installAssemblyHook(ctx, cfg)
  // 清掉上一次运行留在磁盘上的痕迹。
  //
  // 不清的话：新进程启动 → 面板读 trace.json → 看到旧 pid 的 count/prefixIn
  // → 判断「已写入·尚未生效」，而实际上钩子已经挂好了。
  // 用户看到黄点会以为插件掉了，还得点一次热重载。
  //
  // 清零后 trace.pid 就是当前进程，effective 会正确落到 'loaded'
  // （已加载·还没发消息），发一条消息自然变绿。
  resetTrace()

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

  // 契约走运行时钩子，patch 层只放权限。这里挂面板路由。
  if (typeof ctx.inject === 'function') {
    /**
     * 先等 `llm` 就绪，再挂路由。
     *
     * 之前是在 webServer 回调里用 `Reflect.get(ctx, 'llm')` 现取，结果拿到
     * undefined —— 因为 llm 由 llm-pi-ai 在它自己的 fiber 里注册，
     * 与本插件 apply() 的执行时机没有先后保证。
     * 用 inject 声明依赖，cordis 会等到服务可用再调用回调，这才是正确方式。
     *
     * 拿不到 llm 也不该拖垮整个面板（比如纯 desktop profile 没装模型插件），
     * 所以挂载路由那一步放在内层，llm 只是其中一个参数。
     */
    const mountRoutes = (llmService?: LlmLike): void => {
      ctx.inject!(['webServer'], (scope) => {
        try {
          // 首次装载时留一份 baseline：这是"装插件那一刻"的原始配置，
          // 之后无论怎么改都能回到这里。已有 baseline 就不再重复存。
          try {
            const exists = listSnapshots().some((s) => s.kind === 'baseline')
            if (!exists) takeSnapshot('baseline', { force: true })
          } catch {
            /* 备份失败不该挡住插件装载 */
          }
          registerRoutes(scope, cfg, connectionOf(), reloadHook, llmService)
        } catch (e) {
          console.error(`[dsh-sashimi] 路由注册失败: ${e}`)
        }
      })
    }

    // cordis 的 inject 回调签名：(scope) => void，scope 上挂着被注入的服务。
    try {
      ctx.inject(['llm'], (scope: unknown) => {
        const s = scope as { llm?: LlmLike } & Record<string, unknown>
        const svc =
          (s && typeof s.llm === 'object' && s.llm !== null ? s.llm : undefined) ||
          (ctx.llm as LlmLike | undefined)
        mountRoutes(svc && typeof svc.listProviders === 'function' ? svc : undefined)
      })
    } catch {
      // inject 本身失败（旧宿主不支持多依赖）时退一步：不注入，直接挂。
      mountRoutes(undefined)
    }
  }
}
