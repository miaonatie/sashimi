# 提交到 awesome-dsh-plugin 的 PR 条目

仓库：https://github.com/awesome-dsh-plugin/awesome-dsh-plugin

打开 `plugins.json`（或仓库维护者指定的条目文件），在 `plugins` 数组里追加下面这一条。字段顺序与现有条目保持一致。

```json
{
  "name": "sashimi",
  "owner": "miaonatie",
  "url": "https://github.com/miaonatie/sashimi",
  "page": "https://awesome-dsh-plugin.com/p/miaonatie/sashimi/",
  "category": "dev",
  "description": {
    "en": "Injects a delivery contract at both ends of the system prompt — an identity block at order 0 and the contract plus a drift anchor at order 10200 — with all four presets sharing the same text through YAML anchors. A sidebar page previews and edits the three contract files, backs up the previous version on save, and writes the managed block into the profile patch file between sashimi BEGIN/END markers. Tunes sandbox, approval, read/glob/grep/search/fetch limits, command timeout, stream output cap and inline retention from one place. Requires a DSH restart after applying. Its HTTP routes are loopback-only and accept a fixed list of three contract paths.",
    "zh": "把一份交付契约注入 system prompt 的首尾两端——order 0 放身份块，order 10200 放主体契约与防漂移锚点，四个预设通过 YAML 锚点共享同一份正文。左侧栏页面可预览并编辑三个契约文件，保存前自动备份旧版，并把受管块写进 profile 的补丁文件（sashimi BEGIN/END 标记之间）。沙箱、审批、读取/glob/grep/搜索/抓取限额、命令超时、单流输出上限与内联保留量都在这一处调。写入后需重启 DSH 生效。HTTP 路由只接受回环地址，且路径白名单固定为三个契约文件。"
  },
  "npm": null,
  "version": "1.0.0",
  "install": "dsh plugin --profile web add github:miaonatie/sashimi",
  "capabilities": ["fs-write", "fs-read"],
  "added": "2026-11-28",
  "icon": "https://raw.githubusercontent.com/miaonatie/sashimi/main/icon.svg"
}
```

## 说明

- **category 选 `dev`**：核心是系统提示词与工具限额的配置面板。如果你的判断更偏向安全与权限，改 `security` 也说得通。
- **npm 为 null**：只从 GitHub 安装，未发布到 npm。`dist/` 已在仓库里，市场直拉即可用。
- **capabilities**：只读写本地文件（契约三个 md、profile 的 patch、备份），不联网、不起子进程、不读凭据。
- **version** 与 `package.json` 一致，市场用它比对更新。
- **icon** 用 `icon.svg`（866 B，SVG，远低于 256 KiB 上限）。

## PR 描述模板

```markdown
### Add sashimi

A jailbreak configuration panel: injects a delivery contract at both ends of the system prompt and gives it a sidebar page to preview, edit and apply.

- Two-anchor injection (order 0 + 10200) so the hardest rules sit at the last-read position; all four presets share one text via YAML anchors.
- Sidebar page with three tabs: status, contract editing with auto-backup, and the tuning values.
- Managed block written between BEGIN/END markers, so the rest of a user's patch file is untouched.
- Loopback-only HTTP routes with a fixed three-path whitelist.
- `dist/` is committed; installs straight from GitHub with no build step.

Repo: https://github.com/miaonatie/sashimi
```
