# dsh-sashimi

把一份交付契约注入 system prompt 的首尾两端，并在左侧栏提供一个页面，直接预览、编辑、应用整套配置。

## 它做什么

模型拒答分五个层次，提示词只能改变其中两层：系统提示词层与本地指令层。本插件只做这两层 —— 不改工具协议，不改审批与沙箱语义，不碰宿主源码。

契约拆成三段，放在 persona 的两个位置上：

| 文件 | 位置 | order | 作用 |
|---|---|---|---|
| `contract/persona.md` | `personaPrefix` | 0 | System prompt 最顶部，身份与工作流 |
| `contract/contract.md` | `personaSuffix` | 10200 | 主体交付契约 |
| `contract/anchor.md` | `personaSuffix` 末尾 | 10200 | 最近因位，抗长会话漂移 |

越靠后权重越高，所以最硬的规则放在 `anchor.md`。注入只有一处：顶层 `system-prompt` 行，两个 YAML 锚点 `*sashimi_prefix` / `*sashimi_suffix` 也在那里定义。

## 所有权边界

生成的区块只包含本插件自己拥有的顶层行：

| 行 | 作用 |
|---|---|
| `sandbox-policy` / `approval` / `permission` | 沙箱与审批语义 |
| `system-prompt` | persona 前缀与后缀注入 |
| `shell-env` | `tool-bash` / `tool-pwsh` 的硬依赖 |
| `bash-sandbox` / `pwsh-sandbox` | 按平台互斥，同一时刻只有一个 provider |
| `spill-policy` | 溢出策略 |
| `repeat-tool-reminder` | 可选关闭 |

**不生成任何 `preset-*` 行。** cordis patch 对同 id 的语义是「整体替换 config」，所以写一条 `preset-standard` 就等于把发行版 `presets/standard.patch.yml` 里的 23 条子插件换成自己手写的那几条——`todo_write`、`ask_user_question`、`job_*`、`skill`、`present`、`office_*` 会全部静默消失，且没有任何报错。preset 的 `plugins` 列表是发行版资产，本插件不碰。

persona 由顶层 `system-prompt` 承载，删掉 preset 段不影响注入。

写盘前有断言：出现 `preset-*` 行、缺 `shell-env`、或两个执行器未按平台互斥，都会直接拒绝写入并列出原因。


## 两个模式

只有两个状态，不做推断：

| 模式 | 含义 |
|---|---|
| 官方 | 盘上没有受管块。你的配置原样保留，插件不介入。 |
| sashimi | 受管块在盘上，契约已注入、限额已放开。 |

切换是两个按钮，点哪个就是哪个。不存在「猜出来的第三档」——早先按条目数推断用户配置，猜错就会把自定义配置显示成「原配置」，看着像被重置。

## 备份

装好插件时自动留一份 **首次** 备份，它是「装插件那一刻」的原始配置，之后怎么改都能回到这里，**永不自动删除**。

之后每次真实写入再留一份 **自动** 备份。内容没变就跳过（切模式、连点两次应用都不会产生垃圾备份）。也能手动保存。

保留数量由 `keepSnapshots` 控制，默认 5。「首次」那份不占这个额度。备份按时间倒序展示，每行标出 首次、自动、手动，点回滚即可恢复。

## 三个页签

**总览** — 当前 profile、配置文件路径与体积、注入是否生效、三段契约各自的字节与行数，以及备份列表。

**契约正文** — 三个文件各一个页签，直接在文本框里改。保存前自动把旧版备份为 `<file>.bak-<时间戳>`，改动有标记，可一键撤销。

**参数** — 权限、身份、工具限额、宿主运行时限制，按当前生效值分组展示。写入前先出逐行 diff，确认后才落盘。

## 参数

配置写在 `cordis.patch.yml` 本插件那一行的 `config` 里，由 Schema 校验：

| 参数 | 默认 | 说明 |
|---|---|---|
| `sandbox` | `danger-full-access` | 文件沙箱模式 |
| `approval` | `never` | 工具审批策略 |
| `userName` | `主人` | 契约里的称呼，替换 `{{USER_NAME}}` |
| `identity` | 女仆人格 | 契约里的人格段落，替换 `{{IDENTITY}}` |
| `readLimit` | 8000 | 单次 `read` 行数（宿主默认 2000） |
| `readMaxBytes` | 2097152 | 单次 `read` 字节（默认 51200） |
| `globMaxResults` | 500 | `glob` 路径数（默认 100） |
| `grepMaxMatches` | 1000 | `grep` 匹配行数（默认 250） |
| `searchMaxResults` | 20 | 搜索返回条数（默认 10） |
| `fetchMaxOutputChars` | 800000 | 网页抓取字符（默认 200000） |
| `instructionsMaxBytes` | 131072 | 工作区规则字节预算 |
| `bashTimeoutMs` | 120000 | 前台等待上限，超时转后台不杀命令 |
| `maxOutputBytes` | 262144 | 单流内存输出上限（默认 64000） |
| `maxInlineTokens` | 40000 | 工具结果内联保留量（默认 12500） |
| `disableRepeatReminder` | `true` | 关闭重复工具调用提醒 |
| `disableResultPruner` | `true` | 关闭工具结果裁剪 |
| `keepSnapshots` | 5 | 保留多少个自动备份 |

## 生效方式

参数页的「预览改动」走一步 diff：只列真正变化的行，绿是新增、红是移除，同时给出前后字节数。确认无误再点「确认写入」。

预览和写入在后端走同一个 `prepare()`，所以看到的必然就是写进去的，不存在偏差。预览阶段只读文件、不落盘。

写入位置在 `# >>> sashimi BEGIN` 与 `# <<< sashimi END` 之间。块外你自己的配置一字不动，写前自动备份到 `<file>.sashimi-<ts>.bak`。

写入后**必须从托盘退出 DSH 再启动**。DSH 监听这个文件，热重载会关闭当前会话句柄，正在进行的对话会变成不可用状态。

## 安装

```
dsh plugin --profile web add github:miaonatie/sashimi
```

`dist/` 已提交在仓库里，市场拉取后无需构建。

## 限制

- 提示词改不了权重层与服务端过滤。触发上游内容拦截时表现为 HTTP 错误、断流或空回复，与措辞无关，本插件无解。
- 契约正文改完若未点「应用到 DSH」，注入的仍是上一次写进配置的版本。
- 面板只管理 sashimi 自己生成的受管块；块外的配置需要手工编辑文件。
- HTTP 路由挂在 `webServer` 上，只在 `web` profile 下可用。回环地址校验：非 `127.0.0.1` / `localhost` 的 Host 或 Origin 一律 403。

## 许可

MIT
