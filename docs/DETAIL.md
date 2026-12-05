# dsh-sashimi

在 system prompt 的首尾两端注入一份交付契约，并给左侧栏一个页面去编辑、应用、验证它。

## 它做什么

只做三件事：**把契约送进模型**、**让你编辑这份契约**、**告诉你它到底生效了没有**。

## 契约从哪进模型（2026-12 重写）

旧版把正文写进 `cordis.patch.yml` 的 `system-prompt.personaPrefix / personaSuffix`。
这条路**已经被证明走不通**：DSH 的系统提示词按段名合并，作用域近的遮蔽远的；
agent preset 里的 `persona` 行抢注了同名的 `deployment:persona-prefix` 段，
于是 preset 一挂上，patch 里的人设永远看不见——配置正确、面板全绿、模型零字节。

现在改为挂在装配流水线上：

```
宿主合并所有段（preset 在这里遮蔽部署级）
        ↓
system-prompt/assemble  ← sashimi 挂在这里，prepend 到最外层
        ↓
拿回完整 assembly，就地替换两段人设，其余段一个字不碰
        ↓
返回给宿主，成为本次请求的真正 system prompt
```

这是唯一能稳定赢过遮蔽、又完全不碰 preset `plugins` 列表的位置。
所以现在换 standard / minimal / ptc / 自建预设，契约都照样生效。

关键实现见 `src/index.ts` 的 `overwritePersona()` 与 `installAssemblyHook()`。

## 三态检测

面板上的状态不再只看文件，而是叠加运行时证据：

| 状态 | 含义 |
|---|---|
| **未写入** | 盘上没有受管块 |
| **已写入 · 尚未生效** | 块在盘上，但本次 DSH 启动以来没有任何请求收到它 |
| **已生效** | 装配钩子实跑过，且哨兵串确实在装配结果里 |

再加一个「**抽查真实提示词**」按钮：直接解压最近一个会话的 `session.v4.jsonl.zstd`，
取出真实的 system 消息，报告字符数与哨兵是否存在，并落盘一份全文到
`~/.dsh/sashimi/dumps/`。这是唯一的地面真相。

## 参数

只留真正有用的三个：

| 参数 | 默认 | 说明 |
|---|---|---|
| `sandbox` | `danger-full-access` | 文件沙箱模式 |
| `approval` | `never` | 工具审批策略 |
| `userName` | `主人` | 契约里的称呼，替换 `{{USER_NAME}}` |
| `identity` | 女仆人格 | 契约里的人格段落，替换 `{{IDENTITY}}` |
| `maxOutputBytes` | 262144 | 单流内存输出上限（宿主默认 64000） |
| `maxInlineTokens` | 40000 | 工具结果内联保留量（宿主默认 12500） |
| `disableRepeatReminder` | `true` | 关闭重复工具调用提醒 |
| `disableResultPruner` | `true` | 关闭工具结果裁剪 |
| `keepSnapshots` | 5 | 保留多少个自动备份 |

### 为什么删掉了原来的工具限额

`readLimit`、`grepMaxMatches`、`globMaxResults`、`searchMaxResults` 等 7 个参数都是
**写进 preset 子项**的，而 preset 行已经不再由本插件生成（生成它会把发行版 23 条
子插件砍成 6 条，`todo_write / skill / present / office_*` 静默消失）。
既然写了也不生效，就一并删掉，不再让人以为能调。

真要用更大的 `read` 上限，去改预设本身，或者直接用 `pwsh` 读文件。

## 生成什么

受管块只包含本插件自己拥有的顶层行：

| 行 | 作用 |
|---|---|
| `sandbox-policy` / `approval` / `permission` | 沙箱与审批语义 |
| `system-prompt` | 只写 `includeHarnessIdentity: false`，正文不在这里 |
| `shell-env` | `tool-bash` / `tool-pwsh` 的硬依赖 |
| `bash-sandbox` / `pwsh-sandbox` | 按平台互斥，同一时刻只有一个 provider |
| `spill-policy` | 溢出策略 |
| `repeat-tool-reminder` / `tool-result-pruner` | 可选关闭 |

**不生成任何 `preset-*` 行。** cordis patch 对同 id 的语义是「整体替换 config」，
写一条 `preset-standard` 等于把发行版的 23 条子插件换成手写的那几条——
会静默消失且没有任何报错。

写盘前有断言：出现 `preset-*` 行、缺 `shell-env`、或两个执行器未按平台互斥，都直接拒绝写入。

## 备份

装好插件时自动留一份 **首次** 备份，永不自动删除。
之后每次真实写入再留一份 **自动** 备份，内容没变就跳过。保留数量由 `keepSnapshots` 控制。

## 生效方式

点「应用配置」后**必须从托盘退出 DSH 再启动**。运行时钩子要在插件重新加载时才挂上。

## 验证

```
node verify-rewrite.mjs   # 纯函数：覆盖语义、不误伤其它段、块内容断言
node verify-hook.mjs      # 模拟 assemble()：确认能盖掉 preset、且不动宿主其它段
```

## 限制

- 提示词改不了权重层与服务端过滤。触发上游内容拦截时表现为 HTTP 错误、断流或空回复，与措辞无关。
- 契约正文改完若未点「应用到 DSH」，注入的仍是上一次写进配置的版本。
- 面板只管理 sashimi 自己生成的受管块；块外的配置需要手工编辑文件。
- 「抽查真实提示词」依赖 Node 的 `zlib.zstdDecompressSync`。宿主 Node 版本太旧时会明确报「读不到」而不是假装成功。
- HTTP 路由挂在 `webServer` 上，只在 `web` profile 下可用。回环地址校验：非 `127.0.0.1` / `localhost` 的 Host 或 Origin 一律 403。

## 许可

MIT
