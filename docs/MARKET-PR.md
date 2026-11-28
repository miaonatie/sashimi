# 提交到 awesome-dsh-plugin

上游要求：**PR 只加一个文件**，放在 `data/plugins/<owner>__<repo>.yml`。

## 步骤

```bash
# 1. fork 并克隆
gh repo fork awesome-dsh-plugin/awesome-dsh-plugin --clone
cd awesome-dsh-plugin

# 2. 放入条目（本仓库 pr/ 目录里已备好）
cp <本仓库>/pr/miaonatie__sashimi.yml data/plugins/

# 3. 本地跑 CI 同款校验
npm ci && node scripts/generate-readme.mjs

# 4. 提交
git checkout -b add-sashimi
git add data/plugins/miaonatie__sashimi.yml
git commit -m "Add miaonatie/sashimi"
git push -u origin add-sashimi
gh pr create --title "Add miaonatie/sashimi" --body-file <本仓库>/docs/PR-BODY.md
```

## CI 会检查什么

| 项 | 要求 | 本文档状态 |
|---|---|---|
| `filename` | 必须等于 url 推出的 slug | `miaonatie__sashimi.yml` ✅ |
| `url` | `https://github.com/owner/repo` 形状 | ✅ |
| `category` | 必须是 23 个取值之一 | `dev` ✅ |
| `description.en` | 存在、非空、**单行** | ✅ |
| `icon` | GitHub 托管、**位图**（不收 SVG） | `assets/icon-180.png` ✅ |
| 仓库年龄 | ≥ 1 天 | 需确认 |
| `dsh.bundle` | package.json 声明 | `{ patch: './cordis.patch.yml' }` ✅ |
| topic | 必须有 `dsh-plugin` | 已加 ✅ |

## 人工评审会看什么

维护者会**读代码核对描述**。当前描述声称：

- "three contract files" → `contract/{persona,contract,anchor}.md` 实为 3 个 ✅
- "every tool limit" → `src/index.ts` 里 16 个 Schema 字段 ✅

描述里不写数字和营销词，只写行为，降低被核对时的风险。

## 描述含 `: ` 必须加引号

YAML 会把 `: ` 当嵌套键。条目里 `en` 已用单引号包裹。

## 关于 tarball 字段

本插件 `dist/` 已提交在仓库里，源码可安装，**不需要** tarball。若日后 CI 报构建授权问题，再补 GitHub Release 附件并用 `tarball:` 指向。
