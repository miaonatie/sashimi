# Changelog

## 2.0.0 — 2026-12-05

一次架构级重写。核心变化：**契约的注入点从配置层搬到运行时装配流水线**，
并让面板报告「契约到底有没有送到模型」，而不是「配置文件里写了什么」。

### 修复：契约静默失效

1.x 把契约写进 `cordis.patch.yml` 的 `system-prompt.personaPrefix / personaSuffix`。
这条路被证伪：DSH 的系统提示词按**段名**合并，作用域近的遮蔽远的；
agent preset 里的 `persona` 行抢先注册了同名的 `deployment:persona-prefix`，
于是 preset 一挂上，patch 里的人设永远看不见 —— 配置正确、面板全绿、模型零字节。

现在改为挂在 `system-prompt/assemble` 瀑布上（`prepend` 到最外层）：
拿回宿主合并完成的 assembly 之后，就地替换两段人设，其余段一字不动。
这是唯一能稳定赢过遮蔽、又不碰 preset `plugins` 列表的位置。

### 变更：注入不再依赖 preset

- 受管块不再生成 `personaPrefix` / `personaSuffix` 双锚
- 不再生成任何 `preset-*` 行（手写子列表会把发行版 23 条能力砍到 6 条，
  `todo_write` / `skill` / `present` / `office_*` 会静默消失）
- 换 standard / minimal / ptc / 自建预设，契约都照常生效

### 新增：真实的生效状态

状态判据改为 `trace.json`（本进程的装配痕迹），不再是「文件里有没有块」：

| 状态 | 含义 | 该做什么 |
|---|---|---|
| 未写入 | 盘上没有受管块 | 打开开关并应用 |
| 已写入 · 尚未生效 | 块在，但插件没在本进程加载 | 重启 DSH |
| 已生效 | 装配过，两段哨兵都在 | 无需操作 |

`apply()` 启动时清零 trace，避免重启后读到上一次运行的旧计数而误报「尚未生效」。

### 新增：面板能看真实请求

- **预览** 卡片渲染最近一次真实请求：provider / model / maxTokens / reasoningEffort、
  分层组成（段名 + 字节 + 来源徽标）、消息序列（按轮次分组）、工具清单、原始 JSON
- **热重载**：改完 `dist` 点一下重挂钩子，不必重启 DSH
- **立即核验**：解压会话日志，确认那一次请求里到底有没有契约

关键修正是「读最后一条 system，不是第一条」—— 会话开头的快照是启动时的旧提示词，
只读第一条会永远得出错误结论。

### 新增：模型三级联动

provider / model / effort 三项改为下拉，选项全部来自宿主的真实 API：

| 层级 | 来源 |
|---|---|
| provider | `llm.listProviders()`，再用 `listModels()` 逐个做健康检查 |
| model | `llm.listModels(provider)` |
| effort | `llm.prepareCall(p, m).model.reasoning.efforts` |

只有能返回模型列表的 provider 才会出现在下拉里。实测本机 23 个注册通道中
仅 11 个真正可用，其余 12 个未登录 / 无 key，隐藏它们比让人选了报错更有用。

模型三项的当前值从受管块读取（插件本身没有 config 行，Schema 值恒为空），
并以「最后一次真实请求」兜底，保证面板打开就显示用户原本在用的模型。

### 移除

`readLimit` `readMaxBytes` `globMaxResults` `grepMaxMatches` `searchMaxResults`
`fetchMaxOutputChars` `instructionsMaxBytes` `bashTimeoutMs` 八个参数，以及
`agent-instructions` 行。它们都写在 preset 子项里，而 preset 行已不再由本插件生成 ——
写了也不生效，留着只会让人以为能调。

### 验证

`npm run verify` 覆盖六组断言：覆盖语义、钩子行为、重启状态、模型读取、
provider 过滤、默认模型回退。全部为可复跑的脚本，不依赖手动确认。

---

## 1.0.0

初版：把三段契约写进 patch 层的 persona 双锚，配面板预览/编辑/应用。
