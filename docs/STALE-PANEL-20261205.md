# 面板显示「已写入·尚未生效」但 API 说 live —— 排查记录

2026-12-05 用户截图：面板黄点「已写入 · 尚未生效 / 42 次装配 / 01:37:43 / 来自 other」，
而同一时刻 `GET /sashimi/api/state` 返回 `effective: "live"`。

## 结论先说

**面板显示的是过期数据。契约本身一直是好的。**

同一时刻两边对照：

| 字段 | 面板显示 | API 实际 |
|---|---|---|
| effective | 已写入·尚未生效 | **live** |
| count | 42 次 | 11 次 |
| lastAt | 01:37:43 | 03:15:18 |
| shadowedBy | other | other |

count 42 vs 11、时间差 1.6 小时 —— 面板停在 DSH 重启之前。

## 为什么面板会停在旧数据

`Overview` 组件的 `refresh()` 只在两处触发：

```js
useEffect(function () { refresh() }, [refresh])   // 组件首次挂载
useEffect(..., [refreshKey])                       // 应用/切预设后
```

装配发生在**模型请求路径**上，面板只是侧栏里的一个 webview。
不发消息、不做操作，`state` 永远不会重拉。

于是出现这个死循环般的现象：
- 重启 DSH → 面板重新挂载 → 拉到当时的状态（written，因为还没发消息）
- 发消息 → 钩子跑起来，trace 更新，`effective` 变 live
- **面板不动 → 还是显示 written**

用户看到的永远是「重启后第一眼」那个快照。

## 修法

两处改动：

### 1. 页面重新可见时刷新

```js
useEffect(function () {
  function onVisible() { if (!document.hidden) refresh() }
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('focus', onVisible)
  return function () { /* 摘掉 */ }
}, [refresh])
```

侧栏切标签、点回窗口都会触发，状态跟着更新。

### 2. 「尚未生效」拆成两种原因

原来一句话糊在一起，用户无从判断该做什么：

| 情况 | 判据 | 提示 |
|---|---|---|
| 插件没加载 | `trace.pid !== 当前 pid` | 从托盘退出 DSH 再启动 |
| 加载了但还没发消息 | `trace.fresh && !trace.count` | 发一条消息就会变绿 |

`readTraceOnDisk()` 本来就返回 `fresh = (raw.pid === process.pid)`，
前端只是没用它。现在用上了。

## 顺带发现的真 bug：两个 originOf 重名

排查过程中发现 `src/index.ts` 里有**两个同名函数**：

| 行 | 签名 | 用途 |
|---|---|---|
| 875 | `originOf(name, text): {from, origin}` | 判定 prompt 段的来源 |
| 1827 | `originOf(role, text, sourceKind?): string` | 判定消息的来源 |

TypeScript 允许同名函数声明（相当于后者覆盖前者），
所以所有调用实际都走了 1827 行那个**返回 string** 的版本。

后果：
- `sourceOf(text)` 里 `originOf('', text).from` → `undefined.from` → 取不到
- 第 2450 行 `const meta = originOf(name, text)` 拿到的是 string，
  `meta.from` / `meta.origin` 全是 `undefined`

修复：把第二个重命名为 `originOfMessage`，调用点同步改。

修完后 `trace.sections` 的 `from` 全部可复算（35/35 段对得上）。

## 一个不需要修的告警

`shadowedBy: "other"` 看着可疑，其实**正常**：

`shadowedBy` 记的是「覆盖前那一段的来源」。契约改成运行时注入后，
patch 里不再写 `personaPrefix`，standard preset 也不再抢占，
所以覆盖前那一段本来就是空的 → `sourceOf('') = 'other'`。

只有真的被别的东西占过（`preset` / `harness` / `sashimi`）才值得显示。
已改成这几种之外不渲染，避免误导。

## 已验证：全文是完整的

上一轮担心「sashimi 19207B 点开只有 400 字符」。本轮实测：

```
deployment:persona-prefix   bytes=3610   full字符=1374  full字节=3610   完整=true
deployment:persona-suffix   bytes=19207  full字符=9707  full字节=19207  完整=true
```

字符数少于字节数是因为中文 UTF-8 占 3 字节，不是截断。
`full` 字段的内容与 `bytes` 声明完全吻合。

## 教训

**「后端算对了」和「界面显示了」是两件事。**

这次三种表现（空框、卡读取、旧状态）根因分别是：
- 没返回字段（`text` / `raw` 缺失）
- 状态变量从没赋值
- 组件不刷新

共同点都是「后端正确，链路断了」。所以验证脚本必须覆盖到
**前端拿到的那个 JSON 里有没有这个字段**，而不只是后端函数返回了什么。

新增自检清单：
- 三态判断依赖的每个字段，前端要真的读它（`fresh` 之前就没读）
- 任何「状态型」展示都要有刷新触发条件，不能只靠首次挂载
- 同名函数在 TS 里不报错，靠命名区分职责（`originOf` / `originOfMessage`）
