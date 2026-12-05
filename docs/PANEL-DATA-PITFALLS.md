# 面板数据链路的三个坑（2026-12-04 第 10 轮修复）

这一轮用户报了三处「看不到东西」，根因各不相同，但都指向同一类错误：
**后端只算了统计量，没把正文交给前端。**

## 坑 1：全文空白 / 原始请求 0.0 KB

**症状**：面板上「全文」是个空框，「原始请求 0.0 KB JSON」。

**根因**：`inspect` 路由只返回 `chars` / `bytes` / `head`，**没有 `text` 字段**，
也没有 `raw`。前端读 `data.text` 得到 `undefined`，渲染成空。

```
# 修复前的响应键
ok, file, at, snapshots, seq, chars, bytes, hasPersona, hasAnchor,
config, context, toolCount, toolBytes, toolNames, segments, sections,
messages, userSaid, head, saved, savedRaw
                                  ↑ 没有 text，也没有 raw
```

**修复**：`inspect` 补上 `text`（system 全文）。
`raw` 有 1.4 MB，不放进常规响应 —— 新开 `raw` 路由按需拉。
`toolsJson` 同理走原有的 `tools` 路由。

## 坑 2：工具一直停在「正在读 schema…」

**症状**：点开工具块，永远显示读取中。

**根因**：前端 `loadTools()` 里写的是
```js
if (tools) { setBodyOpen(!bodyOpen); return }   // ← 有数据才走这里
call('tools', ...)                               // ← 但 tools 永远是 null
```
`tools` 状态从来没被赋过值，所以每次点都去发请求；而请求回来又和展开状态
互相覆盖。最终表现就是卡住。

**修复**：改成统一的 `toggle(key)`，展开时检查 `data.toolsJson` 是否已加载，
没有才拉；拉到就 `setData` 合并进去。

## 坑 3：sashimi 段 19207B，点开却只有 400 字符

**症状**：`deployment:persona-suffix` 标着 19207B，展开只有一小段。

**根因**：装配钩子写 trace 时只算了 `head: text.slice(0, 400)`，
**没有保存全文**。前端能展开的只有那 400 字符。

实测证据（修复前）：
```
deployment:persona-prefix  bytes=3610   head长度=400   full=无
deployment:persona-suffix  bytes=19207  head长度=400   full=无
```

**修复**：`TraceSection` 增加 `full`（全文）与 `truncated`（是否截断）。
落盘有两道上限，防止 trace.json 无限膨胀：
- 单段 240 KB
- 全量 4 MB（超了就整体退回 head，标记 truncated）

## 顺带修复

### user/message 的事件结构与其他类型不同

这是第 9 轮踩到的坑，这轮沿用修好的版本：

| 事件类型 | role/content 在哪 |
|---|---|
| `system/message`、`assistant/message`、`tool/result` | `data.message.{role,content}` |
| **`user/message`** | **`data.{role,content,source}`** ← 不同 |

只认 `data.message` 会把**所有用户输入漏掉**。

### 消息来源用 source.kind，不靠文本猜

`user/message` 带 `data.source.kind`，是宿主自己打的标记：

| source.kind | 含义 |
|---|---|
| `user` | 你真正打的 |
| `agent-instructions` | 工作区规则（AGENTS.md） |
| `runtime-context` | 工作目录 / 沙箱策略 |
| `skill-catalog` | 技能目录 |
| `time-context` | 时间戳 |
| `dsh-mnemon` | 记忆快照 |
| `spine-checkpoint` | 压缩摘录 |

比 `startsWith('<system-reminder>')` 这类前缀猜测可靠得多。

### 按轮次分组

`turn/start` 与 `step/start` 是日志里的显式边界。`user/message` 自身没有
turn 字段，所以按「经过的最后一个 turn/start」归属。

实测规律：**每个 turn/start 之后紧跟一条 `source.kind='user'` 的消息**，
10 个 turn/start 对应 10 条用户输入，分组结果与真实轮次 100% 吻合。

## 教训

**「有统计数据」不等于「有内容」。**
`bytes: 19207` 说明段存在，但面板要显示的是那 19207 字节本身。
两个都返回才算完成 —— 只给数字，界面就只能显示空框和 0.0 KB。

同类风险清单，以后加新字段时对照：
- 给了 `chars` 就必须给 `text`
- 给了 `toolBytes` 就必须有一条能取到 `toolsJson` 的路
- 给了 `bytes` 就必须给 `full`（或明确标注这是摘要）
