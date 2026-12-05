# 重启后「掉状态」的真因与修法（2026-12-05 第二次）

## 先说结论：插件没掉，是状态判定被旧数据骗了

用户反馈「关掉 DSH 再开就掉了，要点一下热重载」。

实测：重启后 trace.json 里的 `pid` 是**上一次运行的**，
面板据此判 `written`（黄点「已写入·尚未生效」），
而钩子其实早就挂好了 —— 发一条消息就正常。

**功能一直是好的，只是界面在吓人。**

## 根因：apply() 启动时不清 trace.json

```ts
// 修复前
hookDisposer = installAssemblyHook(ctx, cfg)   // 挂上钩子
// ← 没有清 trace.json
```

于是重启后：

| 步骤 | trace.json | 面板判定 |
|---|---|---|
| DSH 重启，新 pid 222 | 还是旧 pid 111 的数据 | — |
| 插件 apply()，钩子挂好 | 未清空 | 读到 pid 111 ≠ 222 → **written** |
| 用户没发消息 | 未变 | 一直是黄点 → 以为掉了 |
| 点热重载 → 发消息 | 清零后重新计数 | live |

中间那一步的 `written` 是**误判** —— 它本来想表达「插件没加载」，
实际却是「加载了，但痕迹是上一轮留下的」。

## 修法

新增 `resetTrace()`，在两个地方调用：

```ts
/** 把运行时痕迹清零。 */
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
```

| 调用点 | 作用 |
|---|---|
| `apply()` 启动时 | 不继承上一次运行的计数 |
| `reloadHook()` 热重载时 | 重挂后旧计数不留 |

### 修复后的行为

```
重启 → apply() 挂钩子 + resetTrace()
     → trace.pid = 当前进程, count = 0
     → 判定 'loaded'（蓝点「已加载 · 还没发消息」）
     → 发一条消息 → 'live'（绿点）
```

用户不再需要点热重载，因为**那条路本来就不该存在**。
热重载的正当用途只有一个：改了 dist 里的插件代码。

## 四态判定表（最终版）

| 状态 | 条件 | 用户该做什么 |
|---|---|---|
| `off` | 盘上没受管块 | 打开开关并应用 |
| `written` | 有块，但 trace 是别的进程 | **重启 DSH** |
| `loaded` | trace 同进程，`count === 0` | **发一条消息** |
| `live` | trace 同进程，两段哨兵都在 | 无需操作 |

判据只有 `trace.json`。会话日志不参与三态判断 ——
那是历史，可能来自旧进程，和「现在能不能用」无关。
会话日志只用于「立即核验」按钮，回答「曾经发对没有」。

## 附带修复：契约管理那一行上下不齐

用户指出「文字上下宽度不一致，看着不协调」。

根因是三个元素的**行盒高度互不相同**：

| 元素 | 字号 | 原来 | 行盒 |
|---|---|---|---|
| 标题「管理」 | 15.5px | `lineHeight: 1` | 15.5px |
| 徽章「2 个预设」 | 13px | `lineHeight: 1` | 22px（有固定 height） |
| 右侧「生效预设」 | 13.5px | `lineHeight: 1` | 22px |

`lineHeight: 1` 让标题的行盒只有 15.5px，而同行的徽章是 22px，
两者垂直居中的基线对不齐，视觉上就是「一宽一窄」。

修法：三处统一成 **22px 行盒 + 垂直居中**：

```js
// 标题
lineHeight: '22px', height: 22,
// 徽章
fontSize: 13, lineHeight: '22px',
// 右侧提示
lineHeight: '22px', height: 22,
```

现在三者中线一致，上下留白相同。

## 验证

`node verify-restart.mjs`：

```
== 四态判定 ==
  ok   盘上没块 → off
  ok   有块但 trace 是旧进程 → written（该重启）
  ok   刚重启、trace 已清零同一进程 → loaded（该发消息）
  ok   装配过且哨兵都在 → live
  ok   装配过但哨兵没进 → written（真故障）

== 重启前后对比（模拟）==
  不清 trace 时，重启后读到：trace.pid=111 当前=222 → written ← 黄点
  清了 trace 后，重启后读到：trace.pid=222 当前=222 → loaded  ← 蓝点

10 passed, 0 failed
```

## 教训

**状态文件跨进程存活，就必须在新进程启动时显式失效。**

`trace.json` 是磁盘上的，上一个进程写的它不知道进程已经换了。
凡是「运行时状态」落盘，都要回答一个问题：
**新进程启动时，这份数据的哪些字段还成立？**

这里的答案是一个都不成立 —— 计数、哨兵、时间都是上一轮的事实。
所以启动即清零，让它退化成「本进程还没装配过」这个诚实的初始态。
