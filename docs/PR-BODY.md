### Add miaonatie/sashimi

A jailbreak configuration panel for DSH. The plugin writes a delivery contract into the system prompt at two positions and exposes the whole configuration through a sidebar page, so the text and the numeric limits can be edited in one place instead of hand-editing YAML.

**What it does**

- Splits the contract into three files and injects the first at `personaPrefix` (order 0) and the other two at `personaSuffix` (order 10200). All four presets share one copy of the text through YAML anchors, so the config stores it once.
- A sidebar page with three tabs: status (which of the three tiers is active, contract byte counts), contract editing (three files, each saved with a timestamped backup), and settings (sandbox, approval, identity, and the tool/runtime limits).
- Writes its managed block between `sashimi BEGIN` and `sashimi END` markers, so the rest of a user's patch file is left alone. Every write is preceded by a backup.
- Six HTTP routes, loopback-only, with a fixed three-path whitelist for file access.
- `dist/` is committed; it installs from source with no build step.

**Not a meta-package.** It composes configuration and ships a settings surface; it does not bundle or depend on other plugins.

**Verified**

- `node verify-offline.mjs` — loads the module, triggers `apply` with a stub context, asserts all eight routes register, calls the `state` handler and checks the returned JSON, and confirms the path whitelist and argument validation reject bad input.
- `node verify-idempotent.mjs` — simulates three hot reloads and asserts route count stays stable and disposers clear the table on unload.

Repo: https://github.com/miaonatie/sashimi
