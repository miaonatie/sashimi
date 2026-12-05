# 免重启刷新（2026-12-05）

## 先说结论：契约正文本来就不用重启

`loadContract(cfg)` 在**每次装配时都重读磁盘**：

```ts
ctx.on('system-prompt/assemble', async (assembly, _ctx, next) => {
  const inner = await next()
  const c = loadContract(cfg)      // ← 每次都重新读
  return overwritePersona(inner, c.prefix, c.suffix)
})
```

所以：

| 改动 | 需要重启？ |
|---|---|
| 契约正文（persona / contract / anchor） | **不需要**，下一条消息就生效 |
| 称呼 `userName` / 人格段 `identity` | **不需要**（它们在装配时套用） |
| 插件代码（dist） | 需要重挂钩子 → 用「热重载」按钮 |
| 沙箱 / 审批 / 模型（patch 层） | **必须重启**，宿主只在加载时读一次 |

## 四态，不再是三态

以前把两种完全不同的情况混成一句「已写入 · 尚未生效」，
用户不知道该重启还是该说话。现在分开：

| 状态 | 含义 | 该做什么 |
|---|---|---|
| 未写入 | 盘上没有受管块 | 打开开关并应用 |
| **已写入 · 尚未生效** | 块在，但插件没在本进程加载 | **重启 DSH** |
| **已加载 · 还没发消息** | 插件挂了，但本进程还没装配过 | **发一条消息** |
| 已生效 | 装配过，两段哨兵都在 | 无需操作 |

判据只有一个来源：`trace.json`。不再掺会话日志 —— 那是历史，
可能来自旧进程，和「现在能不能用」无关。

## 两个按钮

### 热重载 `POST /sashimi/api/reload`

把装配钩子换成**磁盘上当前代码**的这一版，不重启 DSH。

用途：改了 `dist` 之后，旧进程里的钩子还是旧逻辑，必须重挂。

实现要点：
- `installAssemblyHook` 返回 cordis 的 disposer，重挂前先调它摘掉旧的
- 否则一次刷新会留下两条钩子，计数翻倍
- 重挂后把 trace 清零，免得旧计数混进来

**换不了 patch 层配置。** 沙箱、审批、模型写在 `cordis.patch.yml` 里，
宿主只在加载时读一次，那些是真必须重启的。

### 立即核验 `GET /sashimi/api/verify`

读会话日志，回答「上一次真实请求里到底有没有契约」。

**和 `effective` 是两件事，不能混：**

| 接口 | 回答的问题 | 数据源 |
|---|---|---|
| `state.effective` | 现在能不能用 | `trace.json`（本进程） |
| `verify` | 曾经发对没有 | 会话日志（历史请求） |

混用会造成「面板说没生效、核验说已生效」的自相矛盾 ——
这正是上一轮用户截图里那个困惑的根源。

## 关于上一轮那个「矛盾」

用户截图：黄点「已写入·尚未生效 / 42 次 / 01:37:43」，
但同一时刻 `state` 返回 `live`。

查清楚了：那是**面板拿着旧数据**。
DSH 在 03:28:49 重启过，面板还停在重启前的 trace 上。

已加 `visibilitychange` + `focus` 监听，切回来就重拉。
现在还会在痕迹区显示 `trace pid 56444 · 当前进程 56444（同一次运行）`，
一眼能看出数据属于哪次运行。

## 一个必须直说的限制

**本轮新加的路由，在旧进程里是不存在的。**

实测：`dist/index.js` 是 03:39:46 改的，DSH 是 03:28:49 启动的，
所以 `POST /reload` 返回 **405**、`GET /verify` 返回 **404**。

这是先有鸡还是先有蛋：**热重载本身必须先加载一次才能用**。

所以这次仍需重启一次。**之后**改了 `dist` 点「热重载」即可，
不用再退出重进。

## 顺带补的历史缺口

构建时发现 13 个文案键从来就没定义过（一直渲染成 `undefined`）：

```
off, preview, previewing, cancel, close,
presetLines, presetCount, presetUpdated, presetRenamed,
presetCopy, presetRename, presetRenameTitle, presetNameHint
```

都是预设管理对话框和「预览改动」按钮在用的。已全部补齐中英双语。

这类缺口不会报错，只会在界面上显示空白或 `undefined` ——
以后加文案应养成跑一遍键检查的习惯。
