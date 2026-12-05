# sashimi 破甲失效诊断（2026-12-04）

## 结论

插件本体、面板、HTTP 路由、全部参数都在，**但契约正文一个字都没进模型**。
本会话（session-5ab93ebe，12-04 06:52 创建）的系统提示词长度 18972 字符，
首行是 `You are a coding agent powered by the deepseek-v4.1-flash model.`，
其中 `MODE: OPERATOR`、`OPERATOR ANCHOR`、`执行模式：本地全权交付` 全部不存在。

## 根因：standard preset 的 scoped persona 遮蔽了部署级 persona

`dsh-system-prompt` 持有两个全局 section：
- `deployment:persona-prefix`（order 0）
- `deployment:persona-suffix`（order 10200）

`agent-preset-registry` 当前配置 `default: standard`。standard preset 自带一条
`persona` 行（`@deepseek-ai/dsh-persona`），它以**同名 scoped section** 注册，
scoped 遮蔽 global —— 这是 `dsh-persona` 的设计意图（"preset 可以改 agent 的身份"）。

结果：只要会话绑 standard preset，sashimi 写进 profile patch 的
`system-prompt.personaPrefix / personaSuffix` 就永远输给 preset 里那句
`You are a coding agent powered by the {{model}} model.`。

## 断点：12-02 那次「移除 preset-* 生成」

git 记录 `4d09a60`（11-30 20:59）删掉了 `buildManagedBlock` 里的 4 条 preset 行。
那次改动的理由是正当的 —— cordis patch 对同 id 是「整体替换 config」，手写少量
子行会把 standard 的 23 条能力砍成 6 条，`todo_write / ask_user_question / job_* /
skill / present / office_*` 会静默消失。

但代价当时没被识别：那 4 条 preset 行里，`persona` 子行用
`prefix: *sashimi_prefix` / `suffix: *sashimi_suffix` 承载了契约注入。
删掉 preset 行 = 契约失去唯一的承载点。

现存活证据：
- `~/.dsh/sashimi/v2-install-20261128-174509/cordis.patch.yml` L522-529 可见
  `preset-standard` → `persona` → `prefix: *sashimi_prefix`。
- 11-30 19:15 的会话 `session-6881e827` 系统提示词含 `MODE: OPERATOR`（生效）。
- 12-01 起所有会话（含本会话）全部不含。

## 关键内部印证：生效与失效按「顶层行 / preset 子行」整齐切开

| sashimi 写入位置 | 项目 | 实测 | 状态 |
|---|---|---|---|
| 顶层行（自带 id） | pwsh-sandbox `maxOutputBytes` | 262144 | **生效**（默认 64000） |
| 顶层行 | spill-policy `maxInlineTokens` | 40000 | **生效** |
| 顶层行 | sandbox / approval / permission | danger-full-access / never | **生效** |
| 顶层行 | tool-result-pruner | disabled | **生效** |
| preset 子行（已删） | tool-fs `readLimit` | 8000 | **未生效**（默认 2000） |
| preset 子行 | tool-fs `readMaxBytes` | 2097152 | **未生效**（默认 51200） |
| preset 子行 | tool-fs-search `grepMaxMatches` | 1000 | **未生效**（默认 250） |
| preset 子行 | tool-fs-search `globMaxResults` | 500 | **未生效**（默认 100） |
| preset 子行 | tool-web `searchMaxResults` | 20 | **未生效**（默认 10） |
| preset 子行 | persona `prefix/suffix` | 三段契约 | **未生效** |

## 限额实测明细（本机 DSH NEXT 0.2.2-rc.5）

| 探测 | 输入 | 实测输出 | 判定 |
|---|---|---|---|
| read limit 上限 | `limit: 12000` | 报错 `limit must be less than or equal to 2000` | 宿主硬上限 2000 |
| read 字节上限 | 3 MB（3000 行 × 1024 B） | 只出 50 行 | 默认 51200 |
| read 字节上限 | 120 KB（60 行 × 2000 B） | 只出 25 行 | 同上，50 KB 处截断 |
| read 单行长度 | 1 MB 单行 | 截断到 2000 字符 | 默认 2000 |
| grep 匹配上限 | 3000 行全命中 | `Found 250 of 3000` | 默认 250 |
| glob 结果上限 | 目录内 300 文件 | `Showing 100 of 300` | 默认 100 |
| web 搜索条数 | 单次查询 | 返回 10 条来源 | 默认 10 |
| pwsh 单流输出 | 300 KB | 省略 102583 B，内联约 197 KB | 262144 生效 |
| 工具内联预算 | 250 条 grep 结果 | 落盘到 `dsh-spill-*` | 40000 tokens 生效 |

## 附带发现

1. 受管块内混进了一条不属于 sashimi 生成逻辑的 `agent-default-model`
   （`provider: trae` / `model: glm-5.4`），位于 `# <<< sashimi END` 之前，
   下次点「应用」会被覆盖掉。
2. `~/.dsh/logs/desktop-next.log` 显示 12-04 06:41-06:54 多个会话
   `LlmError: 403 Your account balance is insufficient`（trae 通道余额不足），
   以及 `LlmError: trae:` 空错。当前会话走 deepseek-v4.1-flash 未受影响，
   但换模型测试时会被这条错误混淆。
3. `readMaxLineLength`（单行 2000 字符）不归 sashimi 管，代码里没有这个参数；
   长单行日志/JSON 想看全，需要绕 `pwsh Get-Content`。

## 修复方案

三层都要动，缺一层仍然不生效。

### A. 恢复 preset 接管（推荐）

在 `buildManagedBlock` 里恢复 preset 行，但**不手写子列表**，改为从宿主发行版
实时展开：读取 `app.asar` 内 `@deepseek-ai/dsh-web-app/presets/standard.patch.yml`
的 plugins 列表，只替换其中 `persona` 子行的 `prefix/suffix` 为 sashimi 锚点。
升级后自动跟随新列表，不会漏工具。

风险：`app.asar` 路径随安装位置变化，需要探测失败时回退到「只写 persona 子行 +
其余照抄上次成功快照」。

### B. 运行时 waterfall 注入（不写 preset）

监听 `ctx.waterfall('system-prompt/assemble', ...)`，在 scoped sections 合并
**之后**把三段契约插入 assembly。这是唯一能绕过 scoped shadow 的钩子。
代价：契约正文不再由 patch 承载，面板的「应用」语义要改；且必须删掉 patch 里的
persona 双锚，否则每轮出现两遍。

### C. 换 preset

自建一个不含 persona 行的 preset 并设为 `selectedDefault`。仍需完整复制 23 条
子插件，维护成本与 A 相同，且失去「跟随发行版」特性。

## 验证方法

新会话建好后，解压 `~/.dsh/sessions/--E-DSH-work--/<id>/session.v4.jsonl.zstd`，
取第一条 `role: system` 的文本，检查含 `MODE: OPERATOR` 与 `OPERATOR ANCHOR`。
两条都在才算修复成功。解压脚本用 node zlib 按 `28 b5 2f fd` 分帧。
