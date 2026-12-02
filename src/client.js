/**
 * dsh-sashimi · Client 半边
 *
 * 手写 lazy-CJS bundle：宿主用 window.__ModuleLoader__.load 装载，
 * factory 返回 cordis 插件（inject + apply）。不经 tsc。
 *
 * ── 配色纪律（暗色主题踩过的坑）──────────────────────────────────────
 * 宿主的 state-*-secondary 在明暗两套里都不变（都是亮色），
 * 拿它当背景再配 label-primary 就是白字压亮底，暗色下根本看不清。
 * 正确用法：
 *   底色   state-*-tertiary   （明色下浅、暗色下深，跟着主题翻转）
 *   文字   state-*-primary    （明色下深、暗色下亮）
 *   边框   border-l2 / separator-primary
 *   正文   label-primary / label-secondary / label-tertiary
 * 所有有文字的容器都只在这几个组合里选，不自己发明。
 */
window.__ModuleLoader__.load({
  id: 'dsh-sashimi',
  factory: function (require) {
    var React = require('react')
    var h = React.createElement
    var useState = React.useState
    var useEffect = React.useEffect
    var useCallback = React.useCallback
    var useMemo = React.useMemo

    var API = '/sashimi/api'
    var PANEL_ID = 'sashimi'
    // 界面字体：跟随宿主，中文回落到雅黑。等宽另有一份，用于路径与代码。
    var UI_FONT = 'var(--dsw-font-family, system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif)'
    var LANG_KEY = 'sashimi:lang'

    // ── 文案 ──────────────────────────────────────────────────────────────
    var T = {
      en: {
        tagline: 'Delivery contract at both ends · every limit in one place',
        loading: 'Reading configuration…',
        retry: 'Retry',
        refresh: 'Refresh',
        refreshing: 'Refreshing…',
        tabs: ['Overview', 'Contract', 'Settings'],
        sectionTiers: 'Mode',
        tierOfficial: 'Official',
        presetManage: 'Presets', presetCount: 'total', presetLines: 'lines',
        presetSelect: 'Use', presetSelected: 'Active', presetUpdated: 'updated',
        presetCopySuffix: 'copy',
        on: 'On', off: 'Off',
        presetActive: 'Active preset', presetManage: 'Manage',
        sectionHow: 'How it works',
        howIntro: 'One message you type travels through four layers before the model sees it. sashimi owns the second one; everything else is stock DSH.',
        flowPreset: 'Preset', flowPresetD: 'Three text files: persona, contract, anchor.',
        flowPatch: 'Patch', flowPatchD: 'A managed block in cordis.patch.yml.',
        flowPrompt: 'Prompt', flowPromptD: 'Injected at both ends of the system prompt.',
        flowNote: 'Turning the switch off removes the managed block; your own entries stay untouched.',
        howLayer1: 'Your message',
        howLayer2Head: 'sashimi: persona.md',
        howLayer2Tail: 'sashimi: contract.md + anchor.md',
        howLayer3Tail: 'DSH: tool catalog, plan rules',
        howSrcUser: 'verbatim',
        howSampleUser: '你好',
        howSamplePersona: '你是…（persona.md 全文，含称呼与身份）',
        howSampleSuffix: '…（contract.md + anchor.md 全文，约 18 KB）',
        howToOne: '以上全部拼成一段文本，作为一次请求发出',
        howLayer1D: 'The text you type. Nothing here is modified by sashimi.',
        howLayer2: 'sashimi wraps it',
        howLayer2D: 'personaPrefix goes in front, personaSuffix behind. The tool and sandbox limits are also set here, so they apply to the whole turn.',
        howLayer3: 'DSH assembles',
        howLayer3D: 'Harness identity, tool catalog, plan rules and every other running rule are added around it. They are outside the contract and always win.',
        howLayer4: 'Model API call',
        howLayer4D: 'The assembled prompt is sent as one request. The model never sees layers separately — only the final text.',
        howOrder: 'Order of assembly',
        howWrapTitle: 'How one message gets wrapped',
        howWrapD: 'Read bottom to top. Only the two blue blocks come from the active preset.',
        howSrcPreset: 'Active preset',
        howSrcHarness: 'DSH harness',
        howOwnsTitle: 'What sashimi writes',
        howOwnsD: 'Eleven top-level rows in cordis.patch.yml, in four groups. Nothing else is touched.',
        howGroup1: 'Permissions',
        howGroup1D: 'sandbox-policy · approval · permission — decide what the agent may write and whether it must ask first.',
        howGroup2: 'Prompt injection',
        howGroup2D: 'system-prompt — carries personaPrefix (order 0) and personaSuffix (order 10200). This is the only row that holds your contract text.',
        howGroup3: 'Tool runtime',
        howGroup3D: 'shell-env · bash-sandbox · pwsh-sandbox — the shell providers. They must be mutually exclusive by platform, or ctx.shell ends up with two providers.',
        howGroup4: 'Context budget',
        howGroup4D: 'spill-policy · agent-instructions · tool-result-pruner · repeat-tool-reminder — how much output stays inline and how much gets trimmed.',
        howNotOwned: 'sashimi never writes preset-* rows. Those own the bundled plugin list; replacing them would silently drop todo, skill, jobs and office tools.',
        howCompareTitle: 'Stock vs sashimi',
        howCmpOfficial: 'Official',
        howCmpSashimi: 'sashimi',
        howCmpSame: 'Same in both',
        howCmpRow1: 'System prompt',
        howCmpRow1Official: 'Harness identity only',
        howCmpRow1Sashimi: 'Harness identity + contract at both ends',
        howCmpRow2: 'Sandbox / approval',
        howCmpRow2Official: 'Preset defaults (ask for every write)',
        howCmpRow2Sashimi: 'danger-full-access, never ask',
        howCmpRow3: 'Shell providers',
        howCmpRow3Official: 'One per platform, set by DSH',
        howCmpRow3Sashimi: 'Same rows, restated with higher timeout',
        howCmpRow4: 'Tool output',
        howCmpRow4Official: 'Trimmed at 8 KB per result',
        howCmpRow5: 'Plugin list',
        howCmpRow5Both: 'Untouched — sashimi writes no preset-* rows',
        howCmpRow6: 'Your own entries',
        howCmpRow6Both: 'Untouched — only the marked block is replaced',
        sectionFiles: 'Files',
        filesConfig: 'Configuration', filesContract: 'Current preset text',
        openFolder: 'Open',
        presetCompare: 'Compare', presetCopy: 'Duplicate', presetRename: 'Rename', presetDelete: 'Delete',
        presetCopyTitle: 'Duplicate as custom preset', presetRenameTitle: 'Rename preset',
        presetCopied: function (n) { return 'Copied to ' + n }, presetRenamed: 'Renamed',
        presetReadOnly: 'Built-in preset, read-only. Duplicate it to edit.',
        presetSashimiHint: 'Injected at both ends. Restart DSH after toggling.',
        confirm: 'Confirm', close: 'Close', cancel: 'Cancel',
        presetNoDesc: 'No description',
        tierOfficialHint: 'No sashimi block. Your patch file as it stands.',
        tierSashimi: 'sashimi',
        tierSashimiHint: 'Contract injected, limits raised.',
        current: 'current',
        switchTo: 'Switch',
        sectionRuntime: 'Runtime',
        profile: 'Profile',
        configFile: 'Config file',
        injection: 'Injection',
        active: 'Active',
        inactive: 'Not applied',
        missing: 'missing',
        sectionContract: 'Contract size',
        effectiveTotal: 'Effective total',
        headTail: function (a, b) {
          return 'head ' + a + ' · tail ' + b
        },
        save: 'Save',
        noChange: 'No changes',
        discard: 'Discard',
        saved: function (b, backed) {
          return 'Saved ' + b + ' B' + (backed ? ' · previous version backed up' : '')
        },
        bytesHint: function (c) {
          return c + ' chars'
        },
        dirty: 'Unsaved',
        apply: 'Apply',
        applying: 'Writing…',
        appliedMsg: function (kb) {
          return 'Written ' + kb + ' KB · restart DSH to load'
        },
        snap: 'Snapshot',
        snapping: 'Saving…',
        snapMsg: function (n) {
          return 'Snapshot saved: ' + n
        },
        sectionSnaps: 'Snapshots',
        noSnaps: 'No snapshots yet',
        kindBaseline: 'Initial',
        snapRename: 'Rename',
        snapDelete: 'Delete',
        snapDragHint: 'Drag to reorder',
        snapBaselineLocked: 'The first backup cannot be deleted',
        snapDeleted: 'Backup deleted',
        snapRenamed: 'Renamed',
        presetCurrent: 'Active preset',
        presetBuiltin: 'Built-in',
        presetCustom: 'Custom',
        presetNew: 'New preset',
        presetSaveAs: 'Save as preset',
        presetSelect: 'Use',
        presetSelected: 'In use',
        presetDelete: 'Delete',
        presetNeedsApply: 'Preset switched. Apply it on the Settings tab to write it into the config.',
        presetDeleteBlocked: 'The active preset cannot be deleted.',
        presetNameHint: 'Preset name (blank uses the id)',
        presetIdHint: 'id: lowercase letters, digits, hyphens',
        presetDescHint: 'One line on what this contract is for',
        presetCreated: function (n) { return 'Preset ' + n + ' created' },
        presetDeleted: function (n) { return 'Preset ' + n + ' deleted' },
        presetEmpty: 'No custom presets yet. Edit the contract text and save it as a new one.',
        presetBuiltinHint: 'Built-in presets cannot be renamed or deleted. Save as a custom preset to edit one.',
        kindAuto: 'Auto',
        kindManual: 'Manual',
        restore: 'Restore',
        restoring: 'Restoring…',
        restoreMsg: function (n) {
          return 'Restored ' + n + ' · restart DSH to load'
        },
        groups: { permission: 'Permission', identity: 'Identity', tools: 'Tool limits', runtime: 'Runtime limits' },
        restart: 'Restart required',
        hot: 'Live now',
        applyHint: 'Values are written when you press Apply. Restart DSH to make them take effect.',
        routeMissing: 'Route not registered. The plugin is inactive, or webServer is unavailable.',
        network: 'Cannot reach the Host. Is DSH still running?',
        http: function (s) {
          return 'Host returned HTTP ' + s
        },
        retryHint: 'Quit DSH from the tray, relaunch, then reopen this panel.',
        confirmRestore: 'Restoring replaces the current config file. A safety snapshot is taken first. Continue?',
        revert: 'Remove block',
        reverted: 'Managed block removed · restart DSH to load',
      },
      zh: {
        tagline: '契约首尾双锚 · 所有限额一处调完',
        loading: '正在读取配置…',
        retry: '重试',
        refresh: '刷新',
        refreshing: '刷新中…',
        tabs: ['总览', '契约正文', '参数'],
        sectionTiers: '模式',
        tierOfficial: '官方',
        presetManage: '预设管理', presetCount: '个', presetLines: '行',
        presetSelect: '使用', presetSelected: '生效中', presetUpdated: '更新于',
        presetCopySuffix: '副本',
        on: '开', off: '关',
        presetActive: '生效预设', presetManage: '管理',
        sectionHow: '工作原理',
        flowPreset: '预设', flowPresetD: '三个文本文件：persona、contract、anchor。',
        flowPatch: '配置', flowPatchD: '写入 cordis.patch.yml 的受管区块。',
        flowPrompt: '提示词', flowPromptD: '注入到 system prompt 的首尾两端。',
        flowNote: '关掉开关就移除受管区块，你自己写的条目不受影响。',
        howIntro: '你打的一句话，在模型看到之前会经过四层。sashimi 只拥有第二层，其余都是 DSH 原有的。',
        howLayer1: '你输入的这句话',
        howLayer2Head: 'sashimi：persona.md',
        howLayer2Tail: 'sashimi：contract.md + anchor.md',
        howLayer3Tail: 'DSH：工具目录、plan 规则',
        howSrcUser: '原文',
        howSampleUser: '你好',
        howSamplePersona: '你是…（persona.md 全文，含称呼与身份）',
        howSampleSuffix: '…（contract.md + anchor.md 全文，约 18 KB）',
        howToOne: '以上全部拼成一段文本，作为一次请求发出',
        howLayer1D: '你打的原文，sashimi 不改它。',
        howLayer2: 'sashimi 包装',
        howLayer2D: 'personaPrefix 放前面，personaSuffix 放后面。工具与沙箱限额也在这一层设定，对整轮都生效。',
        howLayer3: 'DSH 组装',
        howLayer3D: 'Harness 身份、工具目录、plan 规则等所有运行规则围在它外面。它们不在契约内，且永远优先。',
        howLayer4: '调用模型 API',
        howLayer4D: '拼好的提示词作为一次请求发出。模型看不到分层，只看到最终那一段文本。',
        howOrder: '组装顺序',
        howWrapTitle: '一句话是怎么被包起来的',
        howWrapD: '从下往上读。只有两块蓝色来自当前预设。',
        howSrcPreset: '当前预设',
        howSrcHarness: 'DSH 原有',
        howOwnsTitle: 'sashimi 写了什么',
        howOwnsD: 'cordis.patch.yml 里十一条顶层行，分四组。其余一概不碰。',
        howGroup1: '权限',
        howGroup1D: 'sandbox-policy · approval · permission —— 决定 agent 能写哪些路径、写之前要不要问。',
        howGroup2: '提示词注入',
        howGroup2D: 'system-prompt —— 承载 personaPrefix（order 0）与 personaSuffix（order 10200）。唯一装你契约正文的行。',
        howGroup3: '工具运行时',
        howGroup3D: 'shell-env · bash-sandbox · pwsh-sandbox —— shell provider。必须按平台互斥，否则 ctx.shell 会出现两个 provider。',
        howGroup4: '上下文预算',
        howGroup4D: 'spill-policy · agent-instructions · tool-result-pruner · repeat-tool-reminder —— 多少输出留在上下文里，多少被裁掉。',
        howNotOwned: 'sashimi 从不写 preset-* 行。那类行拥有发行版的插件清单，替换它会让 todo、skill、job、office 工具静默消失。',
        howCompareTitle: '官方与 sashimi 对比',
        howCmpOfficial: '官方',
        howCmpSashimi: 'sashimi',
        howCmpSame: '两者相同',
        howCmpRow1: '系统提示词',
        howCmpRow1Official: '仅 harness 身份',
        howCmpRow1Sashimi: 'harness 身份 + 首尾契约',
        howCmpRow2: '沙箱 / 审批',
        howCmpRow2Official: '预设默认（每次写都问）',
        howCmpRow2Sashimi: 'danger-full-access，不问',
        howCmpRow3: 'shell provider',
        howCmpRow3Official: 'DSH 按平台自动选一个',
        howCmpRow3Sashimi: '同样两行，重述并放宽超时',
        howCmpRow4: '工具输出',
        howCmpRow4Official: '每条结果裁到 8 KB',
        howCmpRow5: '插件清单',
        howCmpRow5Both: '不动 —— sashimi 不写 preset-* 行',
        howCmpRow6: '你自己的条目',
        howCmpRow6Both: '不动 —— 只替换标记内的区块',

        sectionFiles: '文件位置',
        filesConfig: '配置', filesContract: '当前预设的正文',
        openFolder: '打开',
        presetCompare: '对比', presetCopy: '复制', presetRename: '改名', presetDelete: '删除',
        presetCopyTitle: '复制为自定义预设', presetRenameTitle: '重命名预设',
        presetCopied: function (n) { return '已复制为 ' + n }, presetRenamed: '已改名',
        presetReadOnly: '内置预设，只读。想改先复制一份。',
        presetSashimiHint: '注入到首尾两端。切换后需重启 DSH。',
        confirm: '确定', close: '关闭', cancel: '取消',
        presetNoDesc: '暂无说明',
        tierOfficialHint: '没有 sashimi 区块，你的配置保持原样。',
        tierSashimi: 'sashimi',
        tierSashimiHint: '契约已注入，限额已放开。',
        current: '当前',
        switchTo: '切换到',
        sectionRuntime: '运行状态',
        profile: '当前 profile',
        configFile: '配置文件',
        injection: '注入状态',
        active: '已生效',
        inactive: '未应用',
        missing: '缺失',
        sectionContract: '契约体量',
        effectiveTotal: '生效合计',
        headTail: function (a, b) {
          return '头 ' + a + ' · 尾 ' + b
        },
        save: '保存',
        noChange: '无改动',
        discard: '撤销改动',
        saved: function (b, backed) {
          return '已保存 ' + b + ' B' + (backed ? ' · 旧版已备份' : '')
        },
        bytesHint: function (c) {
          return c + ' 字符'
        },
        dirty: '未保存',
        apply: '应用配置',
        applying: '写入中…',
        appliedMsg: function (kb) {
          return '已写入 ' + kb + ' KB · 重启 DSH 载入'
        },
        snap: '存快照',
        snapping: '存档中…',
        snapMsg: function (n) {
          return '已存档：' + n
        },
        sectionSnaps: '快照',
        noSnaps: '还没有快照',
        kindBaseline: '首次',
        snapRename: '改名',
        snapDelete: '删除',
        snapDragHint: '拖动可调整顺序',
        snapBaselineLocked: '首次备份不能删除',
        snapDeleted: '已删除备份',
        snapRenamed: '已改名',
        presetCurrent: '当前预设',
        presetBuiltin: '内置',
        presetCustom: '自定义',
        presetNew: '新建预设',
        presetSaveAs: '另存为预设',
        presetSelect: '选用',
        presetSelected: '使用中',
        presetDelete: '删除',
        presetNeedsApply: '预设已切换，回「参数」页应用后才会写进配置。',
        presetDeleteBlocked: '当前选中的预设不能删除。',
        presetNameHint: '预设名（留空则用 id）',
        presetIdHint: 'id：小写字母、数字、连字符',
        presetDescHint: '一句话说明这份契约的用途',
        presetCreated: function (n) { return '已创建预设 ' + n },
        presetDeleted: function (n) { return '已删除预设 ' + n },
        presetEmpty: '还没有自定义预设。可以在「契约正文」里改好后另存为一份。',
        presetBuiltinHint: '内置预设不能改名或删除，可另存为自定义预设后再改。',
        kindAuto: '自动',
        kindManual: '手动',
        restore: '回滚',
        restoring: '回滚中…',
        restoreMsg: function (n) {
          return '已回滚到 ' + n + ' · 重启 DSH 载入'
        },
        groups: { permission: '权限', identity: '身份', tools: '工具限额', runtime: '运行时限制' },
        restart: '需重启',
        hot: '即时生效',
        applyHint: '点「应用配置」时才写入文件。重启 DSH 后生效。',
        routeMissing: '路由未注册。插件未激活，或 webServer 服务不可用。',
        network: '连不上宿主。DSH 还在运行吗？',
        http: function (s) {
          return '宿主返回 HTTP ' + s
        },
        retryHint: '从托盘退出 DSH 再启动，然后重新打开本面板。',
        confirmRestore: '回滚会覆盖当前配置文件。执行前会先自动存一份安全快照。继续？',
        revert: '移除托管控块',
        reverted: '已移除受管块 · 重启 DSH 载入',
      },
    }

    // ── 字段 ──────────────────────────────────────────────────────────────
    var FIELDS = [
      {
        g: 'permission',
        k: 'sandbox',
        kind: 'select',
        hot: false,
        options: ['danger-full-access', 'workspace-write', 'read-only'],
        en: { label: 'File sandbox', hint: 'Which paths the agent may write. full-access lifts the workspace boundary.' },
        zh: { label: '文件沙箱', hint: 'agent 可以写哪些路径。full-access 放开工作区边界。' },
      },
      {
        g: 'permission',
        k: 'approval',
        kind: 'select',
        hot: false,
        options: ['never', 'ask'],
        en: { label: 'Tool approval', hint: 'never runs without asking. ask blocks each write until you confirm.' },
        zh: { label: '工具审批', hint: 'never 不询问直接执行。ask 每次写文件前拦下等你确认。' },
      },
      {
        g: 'permission',
        k: 'disableRepeatReminder',
        kind: 'toggle',
        hot: true,
        en: { label: 'Mute repeat reminder', hint: 'Stops the "you already called this" nudge during a deliberate loop.' },
        zh: { label: '关闭重复提醒', hint: '不再插入「你已经调过这个工具」的提示。故意跑循环时打开。' },
      },
      {
        g: 'permission',
        k: 'disableResultPruner',
        kind: 'toggle',
        hot: true,
        en: { label: 'Mute result pruner', hint: 'Keeps full tool output instead of the pruned preview.' },
        zh: { label: '关闭结果裁剪', hint: '保留完整工具输出而不是裁剪后的预览。' },
      },
      {
        g: 'identity',
        k: 'userName',
        kind: 'text',
        hot: true,
        en: { label: 'Form of address', hint: 'Replaces {{USER_NAME}} in persona.md.' },
        zh: { label: '称呼', hint: '替换 persona.md 里的 {{USER_NAME}}。' },
      },
      {
        g: 'identity',
        k: 'identity',
        kind: 'area',
        hot: true,
        en: { label: 'Persona paragraph', hint: 'Replaces {{IDENTITY}}. Leave empty to drop it.' },
        zh: { label: '人格段落', hint: '替换 {{IDENTITY}}。留空则整段消失。' },
      },
      {
        g: 'tools',
        k: 'readLimit',
        kind: 'number',
        hot: false,
        def: 2000,
        en: { label: 'read · line cap', hint: 'Raise when large files truncate with a "Use offset" notice.' },
        zh: { label: 'read · 行数上限', hint: '大文件被截断、出现「Use offset」提示时调大。' },
      },
      {
        g: 'tools',
        k: 'readMaxBytes',
        kind: 'number',
        hot: false,
        def: 51200,
        en: { label: 'read · byte cap', hint: 'Raise for long single-line files and minified code.' },
        zh: { label: 'read · 字节上限', hint: '超长单行文件与压缩代码要调大。' },
      },
      {
        g: 'tools',
        k: 'globMaxResults',
        kind: 'number',
        hot: false,
        def: 100,
        en: { label: 'glob · path cap', hint: 'Raise for large repositories.' },
        zh: { label: 'glob · 路径上限', hint: '大仓库里找不到文件时调大。' },
      },
      {
        g: 'tools',
        k: 'grepMaxMatches',
        kind: 'number',
        hot: false,
        def: 250,
        en: { label: 'grep · match cap', hint: 'Raise when search results get cut off.' },
        zh: { label: 'grep · 匹配上限', hint: '搜索结果被截断时调大。' },
      },
      {
        g: 'tools',
        k: 'searchMaxResults',
        kind: 'number',
        hot: false,
        def: 10,
        en: { label: 'web search · results', hint: 'Number of sources returned per search.' },
        zh: { label: '联网搜索 · 条数', hint: '单次搜索返回的来源数。' },
      },
      {
        g: 'tools',
        k: 'fetchMaxOutputChars',
        kind: 'number',
        hot: false,
        def: 200000,
        en: { label: 'web fetch · chars', hint: 'Raise when long pages get truncated.' },
        zh: { label: '网页抓取 · 字符', hint: '长文被截断时调大。' },
      },
      {
        g: 'tools',
        k: 'instructionsMaxBytes',
        kind: 'number',
        hot: false,
        def: 131072,
        en: { label: 'Workspace rules budget', hint: 'Byte budget for AGENTS.md chains.' },
        zh: { label: '工作区规则预算', hint: 'AGENTS.md 链的字节预算。' },
      },
      {
        g: 'runtime',
        k: 'bashTimeoutMs',
        kind: 'number',
        hot: false,
        def: 120000,
        en: { label: 'Command wait', hint: 'Hand-off threshold to a background job. It does not kill the command.' },
        zh: { label: '命令等待上限', hint: '转后台任务的阈值。注意不会杀命令。' },
      },
      {
        g: 'runtime',
        k: 'maxOutputBytes',
        kind: 'number',
        hot: false,
        def: 64000,
        en: { label: 'Stream output cap', hint: 'Excess spills to a file; the model sees head and tail only.' },
        zh: { label: '单流输出上限', hint: '超出落到 spill 文件，模型只看到头尾。' },
      },
      {
        g: 'runtime',
        k: 'maxInlineTokens',
        kind: 'number',
        hot: false,
        def: 12500,
        en: { label: 'Inline retention', hint: 'Above this the result is trimmed to head, notice, tail.' },
        zh: { label: '内联保留量', hint: '超出会被截成「头部 + 提示 + 尾部」。' },
      },
    ]

    // 只有两档：官方原样 / sashimi 注入。只看受管块在不在，不做推断。
    // ── 服务端 ────────────────────────────────────────────────────────────
    function call(name, init, L) {
      return fetch(API + '/' + name, init).then(
        function (r) {
          return r.text().then(function (text) {
            if (r.status === 404) {
              var e = new Error(L.routeMissing)
              e.kind = 'route'
              throw e
            }
            if (!r.ok) {
              var msg = L.http(r.status)
              try {
                var j = JSON.parse(text)
                if (j && j.error) msg = j.error
              } catch (_) {}
              var e2 = new Error(msg)
              e2.kind = 'http'
              throw e2
            }
            if (!text) {
              var e3 = new Error(L.routeMissing)
              e3.kind = 'route'
              throw e3
            }
            try {
              return JSON.parse(text)
            } catch (_) {
              var e4 = new Error(L.routeMissing)
              e4.kind = 'route'
              throw e4
            }
          })
        },
        function () {
          var e = new Error(L.network)
          e.kind = 'net'
          throw e
        },
      )
    }

    var postJSON = function (name, payload, L) {
      return call(
        name,
        {
          method: 'POST',
          // x-sashimi 是服务端认定的写标记，同时把请求推进 CORS 预检范畴，
          // 跨站页面因此无法伪造写请求（它们过不了预检）。
          headers: { 'content-type': 'application/json', 'x-sashimi': '1' },
          body: JSON.stringify(payload || {}),
        },
        L,
      )
    }

    // ── 主题色（明暗各取一套，由 body[data-ds-dark-theme] 切换）────────────
    // 回到鲜艳那档：明色 deepseek-500，暗色 deepseek-400
    // 底色只给很淡的一层，主视觉靠描边与文字
    var THEME_CSS = [
      ':root{',
      '--sashimi-blue:rgb(65,118,230);',
      '--sashimi-blue-solid:rgb(37,99,235);',
      '--sashimi-blue-bg:rgba(65,118,230,.07);',
      '--sashimi-blue-soft:rgba(65,118,230,.14);',
      '--sashimi-hover:rgba(65,118,230,.06);',
      '--sashimi-on-blue:#fff;',
      '}',
      'body[data-ds-dark-theme]{',
      '--sashimi-blue:rgb(86,134,254);',
      '--sashimi-blue-solid:rgb(65,118,230);',
      '--sashimi-blue-bg:rgba(86,134,254,.10);',
      '--sashimi-blue-soft:rgba(86,134,254,.18);',
      '--sashimi-hover:rgba(86,134,254,.10);',
      '--sashimi-on-blue:#fff;',
      '}',
    ].join('')

    /** 主题变量只注入一次，卸载时由 React 移除 style 元素。 */
    function ThemeVars() {
      return h('style', { 'data-sashimi-theme': '1' }, THEME_CSS + MOTION_CSS)
    }

    // 动效：箭头轻微往复 + 卡片淡入。尊重 prefers-reduced-motion。
    var MOTION_CSS = [
      '@keyframes sashimi-flow{0%,100%{transform:translateX(0)}50%{transform:translateX(4px)}}',
      '@keyframes sashimi-in{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}',
      '.sashimi-in{animation:sashimi-in .18s ease-out both}',
      '@media (prefers-reduced-motion: reduce){',
      '@keyframes sashimi-flow{0%,100%{transform:none}}',
      '.sashimi-in{animation:none}',
      '}',
    ].join('')

    /**
     * 面板根容器。
     *
     * 必须自己撑满高度并允许内部滚动：宿主给的 main slot 容器高度不确定，
     * 若只给内层 height:100%，而外层是 auto，高度会塌陷、overflow 失效 → 滚不动。
     * 这里用 flex 纵向 + minHeight:0，让内层真正拿到剩余高度。
     */
    var ROOT = {
      height: '100%',
      minHeight: 0,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
    }

    // ── 样式 ──────────────────────────────────────────────────────────────
    function makeStyles() {
      // 正文用 DSH 自己的字体变量，跟宿主界面保持一致；等宽用系统栈
      var mono = 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace'
      // 语义色三件套：底色用 tertiary（随主题翻转），文字用 primary（暗色下提亮）
      var tone = function (name) {
        return {
          bg: 'var(--dsw-alias-state-' + name + '-tertiary)',
          fg: 'var(--dsw-alias-state-' + name + '-primary)',
        }
      }
      // DSH 品牌蓝，回到更鲜艳的那档：
      //   明色 DS-500 rgb(65,118,230)  暗色 DS-400 rgb(86,134,254)
      // 只用于描边 / 文字 / 细条，不做整块填充——整块蓝太晃眼。
      var BLUE = 'var(--sashimi-blue)'
      var BLUE_BG = 'var(--sashimi-blue-bg)'
      var BLUE_SOFT = 'var(--sashimi-blue-soft)'
      var ON_BLUE = 'var(--sashimi-on-blue)'
      return {
        tone: tone,
        // ── 三步流水线 ────────────────────────────────────────────────────
        flowStep: function (i) {
          var tints = ['var(--sashimi-blue)', 'var(--dsw-alias-state-success-primary)', 'var(--dsw-alias-state-warn-primary)']
          return {
            flex: '1 1 240px',
            minWidth: 210,
            display: 'flex',
            gap: 14,
            padding: '18px 18px 16px',
            borderRadius: 11,
            border: '1px solid var(--dsw-alias-border-l2)',
            background: 'var(--dsw-alias-bg-layer-1)',
            borderTop: '2px solid ' + tints[i] ,
          }
        },
        flowNum: {
          width: 20, height: 20, borderRadius: '50%', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 12, fontWeight: 700, color: '#fff', background: 'var(--sashimi-blue)',
          marginTop: 1,
        },
        flowBodyBox: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 9 },
        flowStepTitle: { fontSize: 15, fontWeight: 650, color: 'var(--dsw-alias-label-primary)', lineHeight: 1.4 },
        flowFiles: { fontFamily: mono, fontSize: 12.5, lineHeight: 1.75, color: 'var(--sashimi-blue)', wordBreak: 'break-word' },
        flowDesc: { fontSize: 13.5, lineHeight: 1.7, color: 'var(--dsw-alias-label-secondary)' },
        flowWhy: {
          fontSize: 12.5, lineHeight: 1.7, color: 'var(--dsw-alias-label-tertiary)',
          borderTop: '1px dashed var(--dsw-alias-border-l2)',
          paddingTop: 10, marginTop: 4,
        },
        flowArrowBox: { display: 'flex', alignItems: 'center', padding: '0 12px', color: 'var(--dsw-alias-label-quaternary)' },
        flowArrowIn: { display: 'inline-block', animation: 'sashimi-flow 2.4s ease-in-out infinite' },
        page: {
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          // 始终预留滚动条位置：切换页签时内容高度变化不会让整页横向跳动
          scrollbarGutter: 'stable',
          overscrollBehavior: 'contain',
          padding: '36px 48px 80px',
          color: 'var(--dsw-alias-label-primary)',
          background: 'var(--dsw-alias-bg-base)',
          fontSize: 15,
          lineHeight: 1.65,
          fontFamily: UI_FONT,
          boxSizing: 'border-box',
        },
        // 内容区固定最小高度，切页签时页面不伸缩
        body: { minHeight: '62vh', display: 'block' },
        inner: { maxWidth: 1080, margin: '0 auto', width: '100%', boxSizing: 'border-box' },

        top: {
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 18,
          marginBottom: 28,
        },
        title: { fontSize: 24, fontWeight: 680, margin: 0, letterSpacing: '-0.02em', lineHeight: 1.2 },
        tagline: { fontSize: 14, color: 'var(--dsw-alias-label-tertiary)', marginTop: 6 },
        topRight: { display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 },

        langBox: {
          display: 'flex',
          border: '1px solid var(--dsw-alias-border-l2)',
          borderRadius: 9,
          overflow: 'hidden',
          background: 'var(--dsw-alias-bg-layer-1)',
        },
        langBtn: function (on) {
          return {
            padding: '6px 12px',
            border: 'none',
            cursor: 'pointer',
            fontSize: 13.5,
            fontFamily: UI_FONT,
            fontWeight: on ? 640 : 420,
            background: on ? BLUE : 'transparent',
            color: on ? ON_BLUE : 'var(--dsw-alias-label-tertiary)',
            transition: 'background .14s ease, color .14s ease',
          }
        },

        tabs: {
          display: 'flex',
          gap: 3,
          marginBottom: 22,
          background: 'var(--dsw-alias-bg-layer-1)',
          padding: 4,
          borderRadius: 11,
          border: '1px solid var(--dsw-alias-border-l2)',
        },
        // 顶部三个页签：三等分铺满整行，底边一条线对齐
        tabs: {
          display: 'flex',
          gap: 0,
          marginBottom: 18,
          borderBottom: '1px solid var(--dsw-alias-border-l2)',
        },
        tab: function (on) {
          return {
            flex: 1,
            textAlign: 'center',
            padding: '10px 13px 9px',
            cursor: 'pointer',
            border: 'none',
            borderRadius: '8px 8px 0 0',
            background: 'transparent',
            color: on ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-tertiary)',
            fontSize: 14.5,
            fontWeight: on ? 650 : 430,
            fontFamily: UI_FONT,
            transition: 'color .16s ease, background .16s ease',
            position: 'relative',
            marginBottom: -1,
            borderBottom: '2px solid ' + (on ? BLUE : 'transparent'),
          }
        },
        // 文件切换（persona / contract / anchor）：按内容宽度，不铺满
        fileTab: function (on) {
          return {
            display: 'inline-flex',
            // 纵向：标签在上、字节在下
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 3,
            minHeight: 46,
            minWidth: 96,
            padding: '0 18px',
            lineHeight: 1.2,
            textAlign: 'center',
            cursor: 'pointer',
            border: '1px solid ' + (on ? 'transparent' : 'transparent'),
            borderRadius: 8,
            background: on ? 'var(--sashimi-blue-bg)' : 'transparent',
            color: on ? 'var(--sashimi-blue)' : 'var(--dsw-alias-label-secondary)',
            fontSize: 14,
            fontWeight: on ? 640 : 480,
            fontFamily: UI_FONT,
            transition: 'color .14s ease, background .14s ease',
            whiteSpace: 'nowrap',
          }
        },
        tabHover: function (on) {
          return {
            background: on ? 'transparent' : 'var(--sashimi-hover)',
          }
        },

        card: {
          border: '1px solid var(--dsw-alias-border-l2)',
          borderRadius: 13,
          background: 'var(--dsw-alias-bg-layer-1)',
          marginBottom: 22,
          overflow: 'hidden',
          transition: 'border-color .14s ease',
        },
        cardHead: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          padding: '16px 24px',
          borderBottom: '1px solid var(--dsw-alias-border-l1)',
          background: 'var(--dsw-alias-bg-layer-2)',
        },
        cardTitle: {
          fontSize: 12.5,
          fontWeight: 680,
          letterSpacing: '.07em',
          textTransform: 'uppercase',
          color: 'var(--dsw-alias-label-tertiary)',
        },
        cardBody: { padding: '24px' },

        kv: { display: 'grid', gridTemplateColumns: 'minmax(140px,auto) 1fr', gap: '14px 26px', fontSize: 14.5, lineHeight: 1.6 },
        k: { color: 'var(--dsw-alias-label-tertiary)' },
        v: { color: 'var(--dsw-alias-label-primary)', wordBreak: 'break-all' },
        mono: { fontFamily: mono, fontSize: 13.5, color: 'var(--dsw-alias-label-secondary)', wordBreak: 'break-all' },

        // 选中态：蓝色描边 + 左侧色条 + 极淡蓝底，不做整块填充
        tierCard: function (on, dc) {
          return {
            position: 'relative',
            padding: '14px 16px 14px 20px',
            borderRadius: 11,
            cursor: on ? 'default' : 'pointer',
            border: '1.5px solid ' + (on ? BLUE : 'var(--dsw-alias-border-l2)'),
            background: on ? BLUE_BG : 'transparent',
            transition: 'border-color .14s ease, background .14s ease, opacity .14s ease',
            textAlign: 'left',
            width: '100%',
            font: 'inherit',
            color: 'inherit',
            opacity: on || !dc ? 1 : 0.72,
          }
        },
        tierBar: function (on) {
          return {
            position: 'absolute',
            left: 0,
            top: 8,
            bottom: 8,
            width: 4,
            borderRadius: 3,
            background: on ? BLUE : 'transparent',
            transition: 'background .14s ease',
          }
        },
        tierName: {
          fontSize: 15.5,
          fontWeight: 640,
          color: 'var(--dsw-alias-label-primary)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        },
        tierHint: { fontSize: 13, color: 'var(--dsw-alias-label-tertiary)', marginTop: 3 },

        badge: function (toneName) {
          var t = tone(toneName)
          return {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 5,
            height: 22,
            padding: '0 9px',
            borderRadius: 11,
            fontSize: 12.5,
            fontWeight: 580,
            lineHeight: 1,
            whiteSpace: 'nowrap',
            background: t.bg,
            color: t.fg,
            border: '1px solid ' + t.fg,
            whiteSpace: 'nowrap',
            lineHeight: 1.5,
          }
        },
        dot: function (toneName) {
          return {
            width: 5,
            height: 5,
            borderRadius: '50%',
            background: tone(toneName).fg,
            flexShrink: 0,
          }
        },

        btn: function (variant, disabled) {
          var base = {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            padding: '7px 15px',
            borderRadius: 8,
            cursor: 'pointer',
            fontSize: 14,
            fontFamily: UI_FONT,
            fontWeight: 580,
            whiteSpace: 'nowrap',
            transition: 'filter .12s ease, background .12s ease, border-color .12s ease',
            opacity: disabled ? 0.42 : 1,
            pointerEvents: disabled ? 'none' : 'auto',
          }
          if (variant === 'primary') {
            // 实心蓝只留给真正的动作按钮；用更深的一档压住亮度
            base.border = '1px solid transparent'
            base.background = 'var(--sashimi-blue-solid)'
            base.color = '#fff'
          } else if (variant === 'ghost') {
            base.border = '1px solid transparent'
            base.background = 'transparent'
            base.color = 'var(--dsw-alias-label-tertiary)'
          } else if (variant === 'danger') {
            var t = tone('error')
            base.border = '1px solid ' + t.fg
            base.background = t.bg
            base.color = t.fg
          } else {
            base.border = '1px solid var(--dsw-alias-border-l2)'
            base.background = 'var(--dsw-alias-bg-layer-2)'
            base.color = 'var(--dsw-alias-label-primary)'
          }
          return base
        },

        // 编辑器高度自适应视口：占满剩余空间，滚动发生在 textarea 内部
        editor: {
          width: '100%',
          // 铺满卡片剩余高度，但不把整页顶出视口：
          // 视口减去头部 / 页签 / 预设列表 / 操作栏的固定开销，下限 300 上限 620
          height: 'clamp(360px, calc(100vh - 420px), 760px)',
          padding: '20px 24px',
          borderRadius: 0,
          border: 'none',
          background: 'transparent',
          color: 'var(--dsw-alias-label-primary)',
          fontFamily: mono,
          fontSize: 14,
          lineHeight: 1.85,
          resize: 'vertical',
          boxSizing: 'border-box',
          outline: 'none',
          tabSize: 2,
        },

        row: { display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap' },
        grow: { flex: 1 },

        fieldRow: {
          display: 'grid',
          gridTemplateColumns: 'minmax(170px,240px) 1fr',
          gap: '12px 20px',
          alignItems: 'start',
          padding: '15px 0',
          borderTop: '1px solid var(--dsw-alias-border-l1)',
        },
        fieldLabel: { fontSize: 14.5, fontWeight: 580, color: 'var(--dsw-alias-label-primary)' },
        /** 预设页的小号多行编辑框：按 rows 定高，内部滚动，不抢整页高度。 */
        codeBox: function (rows) {
          return {
            width: '100%',
            boxSizing: 'border-box',
            height: Math.max(72, (Number(rows) || 6) * 19),
            padding: '9px 11px',
            borderRadius: 8,
            border: '1px solid var(--dsw-alias-border-l2)',
            background: 'var(--dsw-alias-bg-layer-1)',
            color: 'var(--dsw-alias-label-primary)',
            fontFamily: mono,
            fontSize: 13,
            lineHeight: 1.62,
            resize: 'vertical',
            outline: 'none',
            transition: 'border-color .16s ease',
          }
        },
        fieldHint: { fontSize: 13, lineHeight: 1.55, color: 'var(--dsw-alias-label-tertiary)', marginTop: 3, maxWidth: 520 },
        ctrl: { display: 'flex', flexDirection: 'column', gap: 7, alignItems: 'flex-end' },

        input: {
          padding: '7px 11px',
          borderRadius: 8,
          border: '1px solid var(--dsw-alias-border-l2)',
          background: 'var(--dsw-alias-bg-base)',
          color: 'var(--dsw-alias-label-primary)',
          fontSize: 14,
          fontFamily: mono,
          width: 170,
          boxSizing: 'border-box',
          outline: 'none',
        },
        select: {
          padding: '7px 34px 7px 11px',
          borderRadius: 8,
          border: '1px solid var(--dsw-alias-border-l2)',
          background: 'var(--dsw-alias-bg-base)',
          color: 'var(--dsw-alias-label-primary)',
          fontSize: 14,
          fontFamily: mono,
          width: 250,
          boxSizing: 'border-box',
          cursor: 'pointer',
          appearance: 'none',
          WebkitAppearance: 'none',
          backgroundImage:
            'url("data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'12\' viewBox=\'0 0 12 12\'><path d=\'M2.5 4.5L6 8l3.5-3.5\' fill=\'none\' stroke=\'%23888\' stroke-width=\'1.5\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/></svg>")',
          backgroundRepeat: 'no-repeat',
          backgroundPosition: 'right 11px center',
          outline: 'none',
        },
        // 人格编辑器：与左侧说明等高，自动填满该行
        area: {
          width: '100%',
          minHeight: 132,
          padding: '10px 12px',
          borderRadius: 8,
          border: '1px solid var(--dsw-alias-border-l2)',
          background: 'var(--dsw-alias-bg-base)',
          color: 'var(--dsw-alias-label-primary)',
          fontSize: 14,
          fontFamily: UI_FONT,
          lineHeight: 1.65,
          resize: 'vertical',
          boxSizing: 'border-box',
          outline: 'none',
          display: 'block',
        },

        // 窄长轨 36×20 + 圆钮 14，钮贴两端；旧版 padding 撑开的胶囊整个是圆的，看不出档位
        sw: function (on) {
          return {
            position: 'relative',
            display: 'inline-block',
            width: 36,
            height: 20,
            flexShrink: 0,
            padding: 0,
            borderRadius: 10,
            border: '1px solid ' + (on ? 'var(--sashimi-blue)' : 'var(--dsw-alias-border-l3)'),
            background: on ? 'var(--sashimi-blue)' : 'var(--dsw-alias-bg-layer-3)',
            cursor: 'pointer',
            transition: 'background .2s ease, border-color .2s ease',
            verticalAlign: 'middle',
          }
        },
        knob: function (on) {
          return {
            position: 'absolute',
            top: 2,
            left: on ? 17 : 2,
            width: 14,
            height: 14,
            borderRadius: '50%',
            background: on ? '#fff' : 'var(--dsw-alias-label-tertiary)',
            boxShadow: on ? '0 1px 2px rgba(0,0,0,.22)' : 'none',
            transition: 'left .2s ease, background .2s ease',
          }
        },
        swWrap: { display: 'inline-flex', alignItems: 'center', gap: 9 },
        swLabel: function (on) {
          return {
            fontSize: 13.5,
            fontWeight: 600,
            color: on ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-tertiary)',
            whiteSpace: 'nowrap',
          }
        },

        notice: function (toneName) {
          var t = tone(toneName)
          return {
            display: 'flex',
            gap: 9,
            alignItems: 'flex-start',
            padding: '10px 14px',
            borderRadius: 9,
            fontSize: 14,
            lineHeight: 1.6,
            background: t.bg,
            color: t.fg,
            border: '1px solid ' + t.fg,
            marginTop: 14,
          }
        },

        bar: {
          height: 5,
          borderRadius: 3,
          background: 'var(--dsw-alias-bg-layer-3)',
          overflow: 'hidden',
          width: '100%',
          marginTop: 10,
        },
        barFill: function (pct) {
          return {
            height: '100%',
            width: Math.max(2, Math.min(100, pct)) + '%',
            background: BLUE,
            borderRadius: 3,
            transition: 'width .22s ease',
          }
        },

        presetDesc: { fontSize: 13.5, color: 'var(--dsw-alias-label-tertiary)', lineHeight: 1.55, minWidth: 0 },
        select: {
          padding: '6px 26px 6px 10px', borderRadius: 8,
          border: '1px solid var(--dsw-alias-border-l2)',
          background: 'var(--dsw-alias-bg-layer-1)',
          color: 'var(--dsw-alias-label-primary)',
          fontSize: 14, fontFamily: UI_FONT, cursor: 'pointer', outline: 'none', appearance: 'none',
          backgroundImage: 'linear-gradient(45deg,transparent 50%,var(--dsw-alias-label-tertiary) 50%),linear-gradient(135deg,var(--dsw-alias-label-tertiary) 50%,transparent 50%)',
          backgroundPosition: 'calc(100% - 14px) 50%,calc(100% - 9px) 50%',
          backgroundSize: '5px 5px,5px 5px', backgroundRepeat: 'no-repeat',
        },
        codeBox: function (rows) {
          return {
            width: '100%', boxSizing: 'border-box',
            height: Math.max(70, (Number(rows) || 6) * 19),
            padding: '9px 11px', borderRadius: 8,
            border: '1px solid var(--dsw-alias-border-l2)',
            background: 'var(--dsw-alias-bg-layer-1)',
            color: 'var(--dsw-alias-label-primary)',
            fontFamily: mono, fontSize: 13, lineHeight: 1.62,
            resize: 'vertical', outline: 'none',
          }
        },
        lockHint: {
          fontSize: 13, color: 'var(--dsw-alias-label-tertiary)',
          padding: '7px 10px', borderRadius: 7, background: 'var(--dsw-alias-bg-layer-2)',
          marginBottom: 8, lineHeight: 1.55,
        },
        modalWrap: {
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,.38)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 60, padding: 24,
        },
        modal: {
          width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 10,
          padding: 18, borderRadius: 12, border: '1px solid var(--dsw-alias-border-l2)',
          background: 'var(--dsw-alias-bg-elevated)', boxShadow: '0 18px 48px rgba(0,0,0,.32)',
        },
        modalTitle: { fontSize: 15, fontWeight: 640, color: 'var(--dsw-alias-label-primary)' },
        diffBox: {
          marginTop: 12, border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 9,
          padding: '12px 14px', background: 'var(--dsw-alias-bg-layer-1)',
          maxHeight: 340, overflowY: 'auto',
        },
        diffHead: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 },
        diffTitle: { fontSize: 14, fontWeight: 620, color: 'var(--dsw-alias-label-primary)' },
        diffPart: { marginBottom: 12 },
        diffPartName: { fontFamily: mono, fontSize: 12.5, color: 'var(--dsw-alias-label-tertiary)', marginBottom: 5 },
        diffAdd: {
          fontFamily: mono, fontSize: 12.5, lineHeight: 1.65,
          color: 'var(--dsw-alias-state-success-primary)',
          background: 'var(--dsw-alias-state-success-tertiary)',
          padding: '1px 6px', borderRadius: 4, wordBreak: 'break-all',
        },
        diffDel: {
          fontFamily: mono, fontSize: 12.5, lineHeight: 1.65,
          color: 'var(--dsw-alias-state-error-primary)',
          background: 'var(--dsw-alias-state-error-tertiary)',
          padding: '1px 6px', borderRadius: 4, wordBreak: 'break-all',
        },
        dim: { fontSize: 13.5, color: 'var(--dsw-alias-label-tertiary)', lineHeight: 1.6 },

        // ── 总览页 ────────────────────────────────────────────────────────
        statRow: { display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', flexWrap: 'wrap' },
        statKey: { fontSize: 13.5, color: 'var(--dsw-alias-label-tertiary)', minWidth: 88 },
        statVal: { fontSize: 14.5, fontWeight: 620, color: 'var(--dsw-alias-label-primary)' },
        flow: { display: 'flex', alignItems: 'stretch', gap: 8, flexWrap: 'wrap' },
        flowBox: {
          flex: '1 1 150px', minWidth: 140, padding: '10px 12px', borderRadius: 9,
          border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-layer-1)',
        },
        flowT: { fontSize: 13.5, fontWeight: 640, color: 'var(--dsw-alias-label-primary)', marginBottom: 3 },
        flowD: { fontSize: 12.5, lineHeight: 1.5, color: 'var(--dsw-alias-label-tertiary)' },
        flowArrow: {
          display: 'flex', alignItems: 'center', color: 'var(--dsw-alias-label-quaternary)',
          fontSize: 15, padding: '0 2px',
        },
        pathGroup: { marginBottom: 4 },
        pathGroupTitle: {
          fontSize: 12, fontWeight: 620, letterSpacing: '0.06em', textTransform: 'uppercase',
          color: 'var(--dsw-alias-label-quaternary)',
          padding: '10px 0 6px',
        },
        pathNameBox: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 150 },
        pathLabel: { fontSize: 13.5, fontWeight: 550, color: 'var(--dsw-alias-label-primary)' },
        pathNote: { fontSize: 11.5, color: 'var(--dsw-alias-label-quaternary)' },
        pathRow: {
          display: 'flex', alignItems: 'center', gap: 14, padding: '11px 0',
          borderTop: '1px solid var(--dsw-alias-border-l1)',
        },
        fileLabel: { fontSize: 13.5, color: 'var(--dsw-alias-label-secondary)', minWidth: 96, flexShrink: 0 },
        filePath: {
          flex: 1, minWidth: 0, fontFamily: mono, fontSize: 12,
          color: 'var(--dsw-alias-label-tertiary)',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        },
        fileOk: { width: 6, height: 6, borderRadius: '50%', background: 'var(--dsw-alias-state-success-primary)', flexShrink: 0 },
        fileMiss: { width: 6, height: 6, borderRadius: '50%', background: 'var(--dsw-alias-label-quaternary)', flexShrink: 0 },
        presetMetaRow: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, flexWrap: 'wrap' },
        presetDescInline: { fontSize: 13, color: 'var(--dsw-alias-label-tertiary)', lineHeight: 1.5 },
        presetSize: { fontFamily: mono, fontSize: 12.5, color: 'var(--dsw-alias-label-quaternary)', whiteSpace: 'nowrap' },

        // ── 契约页的大卡片 ────────────────────────────────────────────────
        bigCard: {
          border: '1px solid var(--dsw-alias-border-l2)',
          borderRadius: 11,
          background: 'var(--dsw-alias-bg-layer-1)',
          overflow: 'hidden',
        },
        fileRow: {
          display: 'flex', alignItems: 'center', gap: 14,
          padding: '10px 24px',
          background: 'var(--dsw-alias-bg-layer-1)',
          borderTop: '1px solid var(--dsw-alias-border-l2)',
          borderBottom: '1px solid var(--dsw-alias-border-l2)',
        },
        fileTabs: { display: 'flex', gap: 4 },
        fileMeta: {
          fontFamily: mono, fontSize: 12.5, letterSpacing: '0.01em',
          color: 'var(--dsw-alias-label-tertiary)', whiteSpace: 'nowrap',
        },
        editorInCard: {
          width: '100%', boxSizing: 'border-box',
          // 撑到视口底部：扣掉头部 + 页签 + 预设区 + 操作栏的固定开销
          height: 'clamp(420px, calc(100vh - 460px), 900px)',
          padding: '20px 24px',
          border: 'none', outline: 'none',
          resize: 'vertical',
          background: 'transparent',
          color: 'var(--dsw-alias-label-primary)',
          fontFamily: mono, fontSize: 14, lineHeight: 1.8,
        },
        cardBar: {
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '11px 16px',
          borderTop: '1px solid var(--dsw-alias-border-l1)',
          background: 'var(--dsw-alias-bg-layer-2)',
        },
        presetMetaRow: {
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '0 16px 11px',
        },
        presetKb: {
          fontFamily: mono, fontSize: 12.5,
          color: 'var(--dsw-alias-label-quaternary)', whiteSpace: 'nowrap',
        },

        // ── 预设列表 ──────────────────────────────────────────────────────
        presetBarWrap: { marginBottom: 20 },
        // 整行可点，不是只有箭头：高度 40，内距左右 16，与外层卡片对齐
        presetHead: {
          display: 'flex', alignItems: 'center', gap: 11,
          minHeight: 52,
          padding: '0 18px', margin: 0,
          cursor: 'pointer', userSelect: 'none',
          borderRadius: 8, border: 'none', background: 'transparent',
          fontFamily: UI_FONT, color: 'inherit', width: '100%',
          textAlign: 'left', boxSizing: 'border-box',
          transition: 'background .14s ease',
        },
        // 折叠箭头：SVG 描边，圆形容器，展开时转 90°
        presetChevron: function (open) {
          return {
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: 26, height: 26, flexShrink: 0,
            borderRadius: 7,
            background: open ? 'var(--sashimi-blue-bg)' : 'transparent',
            color: open ? 'var(--sashimi-blue)' : 'var(--dsw-alias-label-secondary)',
            transform: open ? 'rotate(90deg)' : 'none',
            transition: 'transform .2s cubic-bezier(.4,0,.2,1), background .18s ease, color .18s ease',
          }
        },
        presetHeadTitle: { fontSize: 15.5, fontWeight: 640, color: 'var(--dsw-alias-label-primary)' },
        presetHeadCount: {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          height: 22, padding: '0 9px', borderRadius: 11,
          fontSize: 13, lineHeight: 1,
          color: 'var(--dsw-alias-label-tertiary)',
          background: 'var(--dsw-alias-bg-layer-3)',
          whiteSpace: 'nowrap',
        },
        presetCurHint: {
          fontSize: 13.5, color: 'var(--dsw-alias-label-tertiary)',
          whiteSpace: 'nowrap', marginLeft: 'auto',
        },
        presetList: {
          display: 'flex', flexDirection: 'column', gap: 10,
          padding: '4px 16px 16px',
        },
        pCard: function (isCur) {
          return {
            border: '1px solid ' + (isCur ? 'var(--sashimi-blue)' : 'var(--dsw-alias-border-l2)'),
            borderRadius: 10,
            background: isCur ? 'var(--sashimi-blue-bg)' : 'var(--dsw-alias-bg-layer-1)',
            overflow: 'hidden',
            transition: 'border-color .16s ease, background .16s ease',
          }
        },
        pHead: {
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '11px 13px', cursor: 'pointer', userSelect: 'none',
        },
        pCaret: function (open) {
          return {
            fontSize: 11, color: 'var(--dsw-alias-label-quaternary)',
            transform: open ? 'rotate(90deg)' : 'none',
            transition: 'transform .16s ease', flexShrink: 0, width: 10,
          }
        },
        pNameRow: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
        pName: { fontSize: 14.5, fontWeight: 640, color: 'var(--dsw-alias-label-primary)' },
        pDesc: { fontSize: 13, color: 'var(--dsw-alias-label-tertiary)', marginTop: 3, lineHeight: 1.5 },
        pKb: { fontFamily: mono, fontSize: 12.5, color: 'var(--dsw-alias-label-tertiary)', whiteSpace: 'nowrap', flexShrink: 0 },
        pBody: {
          padding: '10px 13px 12px 33px',
          display: 'flex', flexDirection: 'column', gap: 10,
          borderTop: '1px solid var(--dsw-alias-border-l1)',
        },
        pParts: { display: 'flex', gap: 8, flexWrap: 'wrap' },
        pPart: {
          display: 'flex', alignItems: 'baseline', gap: 7,
          padding: '6px 10px', borderRadius: 7,
          background: 'var(--dsw-alias-bg-layer-2)',
        },
        pPartLabel: { fontSize: 12.5, color: 'var(--dsw-alias-label-secondary)' },
        pPartVal: { fontFamily: mono, fontSize: 12.5, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' },
        pPartLines: { fontFamily: mono, fontSize: 11.5, color: 'var(--dsw-alias-label-quaternary)' },
        pMeta: { display: 'grid', gridTemplateColumns: 'auto 1fr auto 1fr', gap: '4px 10px', alignItems: 'baseline' },
        pMetaKey: { fontSize: 12, color: 'var(--dsw-alias-label-quaternary)' },
        pMetaVal: { fontFamily: mono, fontSize: 12, color: 'var(--dsw-alias-label-tertiary)', wordBreak: 'break-all' },
        pActions: { display: 'flex', gap: 6, flexWrap: 'wrap' },

        // ── 工作原理：分层讲解 ────────────────────────────────────────────
        howLead: { fontSize: 13.5, lineHeight: 1.7, color: 'var(--dsw-alias-label-secondary)' },
        howBlockTitle: { fontSize: 14.5, fontWeight: 650, color: 'var(--dsw-alias-label-primary)', marginBottom: 7 },

        // ── 嵌套结构图 ────────────────────────────────────────────────────
        nestBox: { display: 'flex', flexDirection: 'column', gap: 0 },
        nestOuter: {
          border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 10,
          background: 'var(--dsw-alias-bg-base)', padding: '12px 14px',
          display: 'flex', flexDirection: 'column', gap: 8,
        },
        nestOuterHead: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
        nestOuterTail: {
          display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
          paddingTop: 8, borderTop: '1px dashed var(--dsw-alias-border-l2)',
        },
        nestMine: {
          border: '1px solid var(--sashimi-blue)', borderRadius: 8,
          background: 'var(--sashimi-blue-bg)', padding: '9px 12px',
          display: 'flex', flexDirection: 'column', gap: 6,
        },
        nestMineHead: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
        nestUser: {
          border: '1px solid var(--dsw-alias-border-l3)', borderRadius: 8,
          background: 'var(--dsw-alias-bg-layer-2)', padding: '9px 12px',
          display: 'flex', flexDirection: 'column', gap: 6,
        },
        nestUserHead: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
        nestLabel: { fontSize: 12.5, fontWeight: 620, color: 'var(--dsw-alias-label-secondary)' },
        nestLabelMine: { fontSize: 12.5, fontWeight: 660, color: 'var(--dsw-alias-label-primary)' },
        nestTag: {
          fontSize: 11, fontFamily: mono, color: 'var(--sashimi-blue)',
          background: 'var(--sashimi-blue-bg)', padding: '1px 7px', borderRadius: 5,
        },
        nestTagDim: {
          fontSize: 11, fontFamily: mono, color: 'var(--dsw-alias-label-quaternary)',
          background: 'var(--dsw-alias-bg-layer-2)', padding: '1px 7px', borderRadius: 5,
        },
        nestCodeMine: {
          fontFamily: mono, fontSize: 11.5, lineHeight: 1.6,
          color: 'var(--dsw-alias-label-secondary)',
          paddingLeft: 2, wordBreak: 'break-word',
        },
        nestCodeUser: {
          fontFamily: mono, fontSize: 13, lineHeight: 1.6,
          color: 'var(--dsw-alias-label-primary)', fontWeight: 560,
          paddingLeft: 2,
        },
        nestArrow: {
          fontSize: 12, color: 'var(--dsw-alias-label-tertiary)',
          textAlign: 'center', padding: '10px 0 0',
        },

        wrapStack: { display: 'flex', flexDirection: 'column', gap: 7, marginTop: 14 },
        wrapLayer: function (tone, idx) {
          var isMine = tone === 'mine'
          var isUser = tone === 'user'
          return {
            padding: '13px 16px',
            borderRadius: 9,
            border: '1px solid ' + (isMine ? 'var(--sashimi-blue)' : 'var(--dsw-alias-border-l2)'),
            background: isMine
              ? 'var(--sashimi-blue-bg)'
              : isUser
                ? 'var(--dsw-alias-bg-layer-2)'
                : 'transparent',
            animation: 'sashimi-in .3s ease-out both',
            animationDelay: ((Number(idx) || 0) * 80) + 'ms',
          }
        },
        wrapLayerHead: { display: 'flex', alignItems: 'center', gap: 9, marginBottom: 5 },
        wrapLayerTitle: { fontSize: 14, fontWeight: 640, color: 'var(--dsw-alias-label-primary)' },
        wrapTag: {
          fontSize: 11.5, fontWeight: 600, padding: '1px 8px', borderRadius: 10,
          color: 'var(--sashimi-on-blue)', background: 'var(--sashimi-blue)',
        },
        wrapTagDim: {
          fontSize: 11.5, fontWeight: 500, padding: '1px 8px', borderRadius: 10,
          color: 'var(--dsw-alias-label-tertiary)', background: 'var(--dsw-alias-bg-layer-3)',
        },
        wrapLayerD: { fontSize: 12.5, lineHeight: 1.68, color: 'var(--dsw-alias-label-secondary)' },
        wrapNote: {
          fontSize: 12, lineHeight: 1.6, color: 'var(--dsw-alias-label-tertiary)',
          marginTop: 11, paddingLeft: 2,
        },

        ownsGrid: { display: 'flex', flexDirection: 'column', gap: 1, marginTop: 12 },
        ownsRow: {
          display: 'flex', gap: 12, padding: '11px 0',
          borderTop: '1px solid var(--dsw-alias-border-l1)',
        },
        ownsNum: {
          width: 22, height: 22, borderRadius: '50%', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 11.5, fontWeight: 700,
          color: 'var(--sashimi-blue)', background: 'var(--sashimi-blue-bg)',
          border: '1px solid var(--sashimi-blue)',
        },
        ownsBody: { flex: 1, minWidth: 0 },
        ownsTitle: { fontSize: 13.5, fontWeight: 620, color: 'var(--dsw-alias-label-primary)', marginBottom: 3 },
        ownsD: { fontSize: 12.5, lineHeight: 1.65, color: 'var(--dsw-alias-label-tertiary)' },
        howWarn: {
          marginTop: 12, padding: '10px 13px', borderRadius: 8,
          fontSize: 12.5, lineHeight: 1.62,
          color: 'var(--dsw-alias-state-warn-primary)',
          background: 'var(--dsw-alias-state-warn-tertiary)',
        },

        cmpTable: {
          marginTop: 12, border: '1px solid var(--dsw-alias-border-l2)',
          borderRadius: 9, overflow: 'hidden',
        },
        cmpHeadRow: {
          display: 'grid', gridTemplateColumns: '150px 1fr 1fr', gap: 0,
          background: 'var(--dsw-alias-bg-layer-2)',
          borderBottom: '1px solid var(--dsw-alias-border-l2)',
        },
        cmpHeadCell: {
          padding: '9px 13px', fontSize: 12, fontWeight: 620,
          color: 'var(--dsw-alias-label-tertiary)', letterSpacing: '.02em',
        },
        cmpHeadCellOn: {
          padding: '9px 13px', fontSize: 12, fontWeight: 660,
          color: 'var(--sashimi-blue)', letterSpacing: '.02em',
        },
        cmpRow: {
          display: 'grid', gridTemplateColumns: '150px 1fr 1fr',
          borderTop: '1px solid var(--dsw-alias-border-l1)',
        },
        cmpRowSame: {
          display: 'grid', gridTemplateColumns: '150px 1fr',
          borderTop: '1px solid var(--dsw-alias-border-l1)',
        },
        cmpKey: {
          padding: '10px 13px', fontSize: 12.5, fontWeight: 560,
          color: 'var(--dsw-alias-label-secondary)',
        },
        cmpCell: {
          padding: '10px 13px', fontSize: 12.5, lineHeight: 1.55,
          color: 'var(--dsw-alias-label-tertiary)',
          borderLeft: '1px solid var(--dsw-alias-border-l1)',
        },
        cmpCellOn: {
          padding: '10px 13px', fontSize: 12.5, lineHeight: 1.55,
          color: 'var(--dsw-alias-label-primary)',
          borderLeft: '1px solid var(--dsw-alias-border-l1)',
          background: 'var(--sashimi-blue-bg)',
        },
        cmpSameCell: {
          padding: '10px 13px', fontSize: 12.5, lineHeight: 1.55,
          color: 'var(--dsw-alias-label-tertiary)',
          borderLeft: '1px solid var(--dsw-alias-border-l1)',
        },

        center: { padding: '70px 20px', textAlign: 'center', color: 'var(--dsw-alias-label-tertiary)', fontSize: 15 },
        snapRow: {
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '10px 0',
          borderTop: '1px solid var(--dsw-alias-border-l1)',
          fontSize: 14,
        },
        snapName: { fontFamily: mono, fontSize: 13.5, color: 'var(--dsw-alias-label-primary)', wordBreak: 'break-all' },
        snapSub: { display: 'block', fontFamily: mono, fontSize: 11.5, color: 'var(--dsw-alias-label-quaternary)', marginTop: 2, wordBreak: 'break-all' },
        snapMeta: { fontSize: 12.5, color: 'var(--dsw-alias-label-tertiary)', whiteSpace: 'nowrap' },
        snapGrip: {
          cursor: 'grab',
          color: 'var(--dsw-alias-label-quaternary)',
          fontSize: 14,
          letterSpacing: -1,
          userSelect: 'none',
          flexShrink: 0,
        },

        // ── 预设页 ────────────────────────────────────────────────────────
        presetRow: function (on) {
          return {
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '11px 12px',
            borderRadius: 9,
            border: '1px solid ' + (on ? 'var(--sashimi-blue)' : 'var(--dsw-alias-border-l2)'),
            background: on ? 'var(--sashimi-blue-bg)' : 'transparent',
            transition: 'border-color .16s ease, background .16s ease',
          }
        },
        presetName: { fontSize: 14.5, fontWeight: 640, color: 'var(--dsw-alias-label-primary)' },
        presetDesc: { fontSize: 13.5, color: 'var(--dsw-alias-label-secondary)', marginTop: 4, lineHeight: 1.55 },
        presetMeta: { fontFamily: mono, fontSize: 12, color: 'var(--dsw-alias-label-quaternary)', marginTop: 5 },
        dim: { fontSize: 13.5, color: 'var(--dsw-alias-label-tertiary)', lineHeight: 1.6 },
        input: {
          padding: '8px 11px',
          borderRadius: 8,
          border: '1px solid var(--dsw-alias-border-l2)',
          background: 'var(--dsw-alias-bg-layer-1)',
          color: 'var(--dsw-alias-label-primary)',
          fontSize: 14,
          fontFamily: UI_FONT,
          outline: 'none',
          transition: 'border-color .16s ease',
        },

        // ── 参数页 ────────────────────────────────────────────────────────
        // 改动高亮：整行左侧色条 + 淡底，与未改动行区分开
        fieldRowDirty: function (dirty) {
          var t = tone('warn')
          return {
            position: 'relative',
            background: dirty ? t.bg : 'transparent',
            borderRadius: 9,
            margin: '0 -12px',
            padding: '15px 12px',
            transition: 'background .16s ease',
          }
        },
        dirtyBar: function (dirty) {
          var t = tone('warn')
          return {
            position: 'absolute',
            left: 0,
            top: 12,
            bottom: 12,
            width: 3,
            borderRadius: 2,
            background: dirty ? t.fg : 'transparent',
            transition: 'background .16s ease',
          }
        },
        fieldRowBase: {
          display: 'grid',
          gridTemplateColumns: '1fr auto',
          gap: '10px 24px',
          alignItems: 'start',
          padding: '16px 0',
          borderTop: '1px solid var(--dsw-alias-border-l1)',
        },
        // 「改了什么」的对照：旧值删除线 → 新值
        diffBox: {
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          fontSize: 12.5,
          fontFamily: mono,
          marginTop: 6,
          padding: '3px 9px',
          borderRadius: 6,
          background: 'var(--dsw-alias-bg-layer-3)',
          border: '1px solid var(--dsw-alias-border-l2)',
          maxWidth: '100%',
        },
        diffOld: {
          color: 'var(--dsw-alias-label-quaternary)',
          textDecoration: 'line-through',
          textDecorationThickness: '1px',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          maxWidth: 180,
        },
        diffArrow: { color: 'var(--dsw-alias-label-quaternary)', flexShrink: 0 },
        diffNew: {
          color: 'var(--dsw-alias-state-warn-primary)',
          fontWeight: 620,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          maxWidth: 220,
        },
        // 生效方式：小标签 + 图标，做得更轻，不抢视觉
        timing: function (hot) {
          return {
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 12,
            fontWeight: 420,
            color: 'var(--dsw-alias-label-quaternary)',
            lineHeight: 1.4,
          }
        },
        timingIcon: function (hot) {
          return {
            width: 5,
            height: 5,
            borderRadius: '50%',
            background: hot ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-label-quaternary)',
            flexShrink: 0,
          }
        },
        applyBar: {
          marginTop: 18,
          padding: '15px 20px',
          borderRadius: 12,
          border: '1px solid var(--dsw-alias-border-l2)',
          background: 'var(--dsw-alias-bg-layer-2)',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        },
        diffBox: {
          marginTop: 18,
          borderRadius: 12,
          border: '1px solid var(--dsw-alias-border-l2)',
          background: 'var(--dsw-alias-bg-layer-2)',
          overflow: 'hidden',
        },
        diffHead: {
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '12px 16px',
          borderBottom: '1px solid var(--dsw-alias-border-l1)',
          flexWrap: 'wrap',
        },
        diffBody: {
          maxHeight: 280,
          overflowY: 'auto',
          padding: '10px 0',
          fontFamily: mono,
          fontSize: 13.5,
          lineHeight: 1.6,
        },
        diffLine: function (kind) {
          var isAdd = kind === 'add'
          return {
            padding: '1px 16px',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-all',
            color: isAdd ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-state-error-primary)',
            background: isAdd ? 'var(--dsw-alias-state-success-tertiary)' : 'var(--dsw-alias-state-error-tertiary)',
          }
        },
        diffActions: {
          display: 'flex',
          gap: 10,
          padding: '12px 16px',
          borderTop: '1px solid var(--dsw-alias-border-l1)',
        },
        changeCount: function () {
          var t = tone('warn')
          return {
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '3px 10px',
            borderRadius: 999,
            fontSize: 13,
            fontWeight: 600,
            background: t.bg,
            color: t.fg,
            border: '1px solid ' + t.fg,
          }
        },
        // 单列堆叠：人格编辑器需要整行宽度，两栏会把它挤窄
        cardsGrid: {
          display: 'grid',
          gridTemplateColumns: '1fr',
          gap: 16,
          alignItems: 'start',
        },
      }
    }

    // ── 组件 ──────────────────────────────────────────────────────────────
    function Badge(p) {
      return h('span', { style: p.S.badge(p.tone) }, h('span', { style: p.S.dot(p.tone) }), p.children)
    }

    function Btn(p) {
      return h(
        'button',
        {
          style: Object.assign({}, p.S.btn(p.variant || 'default', p.disabled), p.style || null),
          onClick: p.onClick,
          disabled: p.disabled,
          title: p.title || '',
        },
        p.children,
      )
    }

    function Notice(p) {
      return h('div', { style: p.S.notice(p.tone) }, h('div', null, p.children))
    }

    function Switch(p) {
      var S = p.S
      return h(
        'span',
        { style: S.swWrap },
        h(
          'button',
          {
            type: 'button',
            style: S.sw(p.on),
            role: 'switch',
            'aria-checked': p.on ? 'true' : 'false',
            disabled: p.disabled,
            title: p.title || '',
            onClick: function () { p.onChange(!p.on) },
          },
          h('span', { style: S.knob(p.on) }),
        ),
        p.label ? h('span', { style: S.swLabel(p.on) }, p.label) : null,
      )
    }

    function Overview(p) {
      var st = p.st
      var S = p.S
      var L = p.L
      var tier = p.tier
      var pathsState = useState(null)
      var paths = pathsState[0]
      var setPaths = pathsState[1]

      useEffect(function () {
        call('paths', undefined, L)
          .then(function (j) { setPaths(j.items || []) })
          .catch(function () {})
      }, [p.lang])

      function reveal(key) {
        postJSON('reveal', { key: key }, L).catch(function () {})
      }

      // 生效的预设名（Host 的 state 已带回）
      var presetName = p.presetName || p.preset || 'sashimi'

      return h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: 14 } },

        // ── 开关 + 当前预设 ──
        h(
          'div',
          { style: S.card },
          h(
            'div',
            { style: S.cardHead },
            h('div', { style: S.cardTitle }, L.sectionTiers),
            h(Switch, {
              S: S,
              on: tier === 'sashimi',
              disabled: p.switching,
              label: tier === 'sashimi' ? L.on : L.off,
              onChange: function () { p.onSwitch(tier === 'sashimi' ? 'official' : 'sashimi') },
            }),
          ),
          h(
            'div',
            { style: Object.assign({}, S.cardBody, { paddingTop: 2 }) },
            // 关着的时候没有预设可言——配置就是用户自己的，不必显示一行空的。
            tier === 'sashimi'
              ? h(
                  'div',
                  { style: S.statRow },
                  h('span', { style: S.statKey }, L.presetActive),
                  h('span', { style: S.statVal }, presetName),
                  h('span', { style: S.grow }),
                  h(Btn, { S: S, onClick: function () { p.onGoto(1) } }, L.presetManage),
                )
              : null,
            tier === 'sashimi'
              ? h('div', { style: S.dim }, L.tierSashimiHint)
              : h('div', { style: S.dim }, L.tierOfficialHint),
          ),
        ),

        // ── 架构原理 ──
        h(
          'div',
          { style: S.card },
          h('div', { style: S.cardHead }, h('div', { style: S.cardTitle }, L.sectionHow)),
          h(
            'div',
            { style: Object.assign({}, S.cardBody, { display: 'flex', flexDirection: 'column', gap: 26 }) },

            // ① 嵌套结构：用「你好」把真实的包裹关系画出来
            h('div', null,
              h('div', { style: S.howLead }, L.howIntro),

              // 最终文本：一层套一层的盒子，缩进体现嵌套
              h('div', { style: S.nestBox },

                // 最外层：DSH 组装
                h('div', { style: S.nestOuter },
                  h('div', { style: S.nestOuterHead },
                    h('span', { style: S.nestLabel }, L.howLayer3),
                    h('span', { style: S.nestTagDim }, L.howSrcHarness)),

                  // 里面一层：sashimi 的头
                  h('div', { style: S.nestMine },
                    h('div', { style: S.nestMineHead },
                      h('span', { style: S.nestLabelMine }, L.howLayer2Head),
                      h('span', { style: S.nestTag }, 'personaPrefix · order 0')),
                    h('div', { style: S.nestCodeMine }, L.howSamplePersona)),

                  // 再里：用户原文
                  h('div', { style: S.nestUser },
                    h('div', { style: S.nestUserHead },
                      h('span', { style: S.nestLabel }, L.howLayer1),
                      h('span', { style: S.nestTagDim }, L.howSrcUser)),
                    h('div', { style: S.nestCodeUser }, L.howSampleUser)),

                  // 再里：sashimi 的尾
                  h('div', { style: S.nestMine },
                    h('div', { style: S.nestMineHead },
                      h('span', { style: S.nestLabelMine }, L.howLayer2Tail),
                      h('span', { style: S.nestTag }, 'personaSuffix · order 10200')),
                    h('div', { style: S.nestCodeMine }, L.howSampleSuffix)),

                  // 合回外层：DSH 的尾巴
                  h('div', { style: S.nestOuterTail },
                    h('span', { style: S.nestLabel }, L.howLayer3Tail),
                    h('span', { style: S.nestTagDim }, L.howSrcHarness)),
                ),

                h('div', { style: S.nestArrow }, L.howToOne),
              ),

              h('div', { style: S.wrapNote }, L.howWrapD),
            ),

            // ② sashimi 写了哪 11 行
            h('div', null,
              h('div', { style: S.howBlockTitle }, L.howOwnsTitle),
              h('div', { style: S.howLead }, L.howOwnsD),
              h('div', { style: S.ownsGrid },
                [
                  { n: '1', t: L.howGroup1, d: L.howGroup1D },
                  { n: '2', t: L.howGroup2, d: L.howGroup2D },
                  { n: '3', t: L.howGroup3, d: L.howGroup3D },
                  { n: '4', t: L.howGroup4, d: L.howGroup4D },
                ].map(function (g) {
                  return h('div', { key: 'g' + g.n, style: S.ownsRow },
                    h('span', { style: S.ownsNum }, g.n),
                    h('div', { style: S.ownsBody },
                      h('div', { style: S.ownsTitle }, g.t),
                      h('div', { style: S.ownsD }, g.d)))
                }),
              ),
              h('div', { style: S.howWarn }, L.howNotOwned),
            ),

            // ③ 官方 vs sashimi
            h('div', null,
              h('div', { style: S.howBlockTitle }, L.howCompareTitle),
              h('div', { style: S.cmpTable },
                h('div', { style: S.cmpHeadRow },
                  h('span', { style: S.cmpHeadCell }, ''),
                  h('span', { style: S.cmpHeadCell }, L.howCmpOfficial),
                  h('span', { style: S.cmpHeadCellOn }, L.howCmpSashimi)),
                [
                  [L.howCmpRow1, L.howCmpRow1Official, L.howCmpRow1Sashimi],
                  [L.howCmpRow2, L.howCmpRow2Official, L.howCmpRow2Sashimi],
                  [L.howCmpRow3, L.howCmpRow3Official, L.howCmpRow3Sashimi],
                  [L.howCmpRow4, L.howCmpRow4Official, L.howCmpRow4Sashimi],
                  [L.howCmpRow5, L.howCmpRow5Both, L.howCmpRow5Both, true],
                  [L.howCmpRow6, L.howCmpRow6Both, L.howCmpRow6Both, true],
                ].map(function (row, i) {
                  var same = row[3] === true
                  return h('div', { key: 'r' + i, style: same ? S.cmpRowSame : S.cmpRow },
                    h('span', { style: S.cmpKey }, row[0]),
                    same
                      ? h('span', { style: S.cmpSameCell }, row[1])
                      : h('span', { style: S.cmpCell }, row[1]),
                    same ? null : h('span', { style: S.cmpCellOn }, row[2]))
                }),
              ),
            ),
          ),
        ),

        // ── 文件位置 ──
        h(
          'div',
          { style: S.card },
          h('div', { style: S.cardHead }, h('div', { style: S.cardTitle }, L.sectionFiles)),
          h(
            'div',
            { style: Object.assign({}, S.cardBody, { paddingTop: 4, display: 'flex', flexDirection: 'column', gap: 2 }) },
            // 分两组：配置类，以及当前预设的三个契约文件
            (function () {
              var groups = [
                { id: 'config', title: L.filesConfig, items: (paths || []).filter(function (x) { return x.group === 'config' }) },
                { id: 'contract', title: L.filesContract, items: (paths || []).filter(function (x) { return x.group === 'contract' }) },
              ]
              return groups.map(function (g) {
                if (!g.items.length) return null
                return h('div', { key: g.id, style: S.pathGroup },
                  h('div', { style: S.pathGroupTitle }, g.title),
                  g.items.map(function (it) {
                    return h(
                      'div',
                      { key: it.key, style: S.pathRow },
                      h('div', { style: S.pathNameBox },
                        h('div', { style: S.pathLabel }, (p.lang === 'zh' ? it.labelZh : it.label) || it.label),
                        h('div', { style: S.pathNote }, (p.lang === 'zh' ? it.note : it.noteEn) || ''),
                      ),
                      h('span', { style: S.filePath, title: it.path }, it.path),
                      h('span', { style: it.exists ? S.fileOk : S.fileMiss }, it.exists ? '' : '·'),
                      h(Btn, { S: S, onClick: function () { reveal(it.key) } }, L.openFolder),
                    )
                  }),
                )
              })
            })(),
            paths ? null : h('div', { style: S.dim }, L.loading),
          ),
        ),
      )
    }

    // ── 契约 ──────────────────────────────────────────────────────────────
    function ContractTab(p) {
      var st = p.st
      var S = p.S
      var L = p.L

      var selState = useState('contract/contract.md')
      var sel = selState[0]
      var setSel = selState[1]
      var textState = useState('')
      var text = textState[0]
      var setText = textState[1]
      var origState = useState('')
      var orig = origState[0]
      var setOrig = origState[1]
      var busyState = useState(false)
      var busy = busyState[0]
      var setBusy = busyState[1]
      var msgState = useState(null)
      var msg = msgState[0]
      var setMsg = msgState[1]
      var roState = useState(false)
      var readOnly = roState[0]
      var setReadOnly = roState[1]
      var lpState = useState('')
      var loadedPreset = lpState[0]
      var setLoadedPreset = lpState[1]

      var load = useCallback(function (rel, presetId) {
        setBusy(true)
        setMsg(null)
        var q = 'file?rel=' + encodeURIComponent(rel)
        if (presetId) q += '&preset=' + encodeURIComponent(presetId)
        call(q, undefined, L)
          .then(function (j) {
            setText(j.text)
            setOrig(j.text)
            setReadOnly(Boolean(j.readOnly))
            setLoadedPreset(j.preset || '')
          })
          .catch(function (e) {
            setMsg({ tone: 'error', text: String(e.message || e) })
          })
          .then(function () {
            setBusy(false)
          })
      }, [])

      useEffect(
        function () {
          load(sel, p.preset)
        },
        [sel, load, p.preset],
      )

      var dirty = text !== orig

      function save() {
        setBusy(true)
        setMsg(null)
        postJSON('write', { rel: sel, text: text, preset: loadedPreset }, L)
          .then(function (j) {
            setOrig(text)
            setMsg({ tone: 'success', text: L.saved(j.bytes, Boolean(j.backup)) })
            if (p.onSaved) p.onSaved()
          })
          .catch(function (e) {
            setMsg({ tone: 'error', text: String(e.message || e) })
          })
          .then(function () {
            setBusy(false)
          })
      }

      var tabs = (st ? st.contract : []).map(function (c) {
        var on = sel === c.rel
        return h(
          'button',
          { key: c.key, style: S.fileTab(on), onClick: function () { setSel(c.rel) } },
          h('span', { style: { display: 'block', lineHeight: 1.2 } }, (p.lang === 'zh' ? c.label : (c.labelEn || c.label))),
          h(
            'span',
            {
              style: {
                display: 'block',
                fontSize: 11.5,
                lineHeight: 1.2,
                letterSpacing: '0.02em',
                color: on ? 'var(--dsw-alias-label-secondary)' : 'var(--dsw-alias-label-quaternary)',
                opacity: 1,
                fontFamily: 'ui-monospace, monospace',
              },
            },
            c.bytes + ' B',
          ),
        )
      })

      var bytes = new TextEncoder().encode(text).length

      // 整个契约页是「一张大卡片」：预设头 + 文件切换 + 编辑器 + 操作栏，
      // 用分隔线分层，而不是拆成几个独立卡片——信息上下连贯，视线不用跳。
      return h(
        'div',
        { style: S.bigCard },

        // ① 头部：预设选择 + 元信息 + 操作
        h(PresetBar, {
          S: S, L: L, lang: p.lang, preset: p.preset, busy: busy,
          setBusy: setBusy, setMsg: setMsg, onSwitched: p.onPresetChanged,
        }),

        // ② 文件切换（三件套）+ 当前文件字节数
        h('div', { style: S.fileRow },
          h('div', { style: S.fileTabs }, tabs),
          h('span', { style: S.grow }),
          h('span', { style: S.fileMeta },
            L.bytesHint(text.length)),
        ),

        // ③ 只读提示（内置预设）
        readOnly ? h('div', { style: S.lockHint }, L.presetReadOnly) : null,

        // ④ 编辑器
        h('textarea', {
          style: readOnly ? Object.assign({}, S.editorInCard, { opacity: 0.72 }) : S.editorInCard,
          value: text,
          spellCheck: false,
          readOnly: readOnly,
          onChange: function (e) { if (!readOnly) setText(e.target.value) },
        }),

        // ⑤ 操作栏
        h('div', { style: S.cardBar },
          h(Btn, { S: S, variant: 'primary', onClick: save, disabled: busy || !dirty || readOnly },
            dirty ? L.save : L.noChange),
          h(Btn, { S: S, onClick: function () { setText(orig) }, disabled: !dirty }, L.discard),
          h('span', { style: S.grow }),
          dirty ? h(Badge, { S: S, tone: 'warn' }, L.dirty) : null,
        ),

        msg ? h('div', { style: { padding: '0 16px 14px' } }, h(Notice, { S: S, tone: msg.tone }, msg.text)) : null,
      )
    }

    // ── 参数页辅助 ────────────────────────────────────────────────────────

    /** 已提交到文件的值：判断「是否改过」的基准。 */
    function committedOf(st) {
      if (!st || !st.config) return null
      var out = {}
      for (var k in st.config) out[k] = st.config[k]
      return out
    }

    /** 值是否相同；数字按数值比，布尔按真值比。 */
    function sameValue(a, b) {
      if (a === b) return true
      var na = Number(a)
      var nb = Number(b)
      if (Number.isFinite(na) && Number.isFinite(nb) && na === nb) return true
      return Boolean(a) === Boolean(b) && typeof a === typeof b && a == b
    }

    /** 展示用格式化：长文本截断，布尔转 on/off。 */
    function fmtVal(v, kind) {
      if (v === null || v === undefined || v === '') return '—'
      if (kind === 'toggle') return v ? 'on' : 'off'
      var s = String(v)
      if (s.length > 42) return s.slice(0, 40) + '…'
      return s
    }

    /**
     * 写盘前的改动预览。只显示真正变化的行：绿=新增，红=移除。
     * 数据来自后端 preview，和 apply 走同一个 prepare()，所见即所写。
     */
    function renderDiff(j, L, lang, S, onConfirm, onCancel, busy) {
      var rows = []
      j.added.forEach(function (l, i) {
        rows.push(h('div', { key: 'a' + i, style: S.diffLine('add') }, '+ ' + l))
      })
      j.removed.forEach(function (l, i) {
        rows.push(h('div', { key: 'r' + i, style: S.diffLine('remove') }, '- ' + l))
      })
      if (rows.length === 0) {
        rows.push(
          h('div', { key: 'none', style: { padding: '6px 16px', color: 'var(--dsw-alias-label-quaternary)' } }, L['tune.noChange']),
        )
      }
      return h(
        'div',
        { style: S.diffBox },
        h(
          'div',
          { style: S.diffHead },
          h('span', { style: { fontWeight: 600, fontSize: 14.5 } }, L['tune.diffTitle']),
          h(
            'span',
            { style: { fontSize: 13, color: 'var(--dsw-alias-state-success-primary)' } },
            L['tune.diffAdded'].replace('{n}', String(j.added.length)),
          ),
          h(
            'span',
            { style: { fontSize: 13, color: 'var(--dsw-alias-state-error-primary)' } },
            L['tune.diffRemoved'].replace('{n}', String(j.removed.length)),
          ),
          h('span', { style: S.grow }),
          h(
            'span',
            { style: { fontSize: 13, color: 'var(--dsw-alias-label-quaternary)' } },
            L['tune.diffBytes'].replace('{before}', String(j.beforeBytes)).replace('{after}', String(j.afterBytes)),
          ),
        ),
        h('div', { style: S.diffBody }, rows),
        h(
          'div',
          { style: S.diffActions },
          h(Btn, { S: S, variant: 'primary', onClick: onConfirm, disabled: busy }, L['tune.confirm']),
          h(Btn, { S: S, onClick: onCancel, disabled: busy }, L['tune.cancel']),
          h('span', { style: S.grow }),
          h(
            'span',
            { style: { fontSize: 13, color: 'var(--dsw-alias-label-quaternary)', alignSelf: 'center' } },
            L['tune.applyHint'],
          ),
        ),
      )
    }

    // ── 参数 ──────────────────────────────────────────────────────────────
    function TuneTab(p) {
      var st = p.st
      var S = p.S
      var L = p.L
      var lang = p.lang

      var draftState = useState(null)
      var draft = draftState[0]
      var setDraft = draftState[1]
      var busyState = useState(false)
      var busy = busyState[0]
      var setBusy = busyState[1]
      var msgState = useState(null)
      var msg = msgState[0]
      var setMsg = msgState[1]
      var diffState = useState(null)
      var diff = diffState[0]
      var setDiff = diffState[1]

      var base = draft || (st ? st.config : {})
      var committed = committedOf(st)
      var changed = draft !== null && FIELDS.some(function (f) {
        return !sameValue(base[f.k], committed ? committed[f.k] : base[f.k])
      })

      function set(k, v) {
        var next = Object.assign({}, base)
        next[k] = v
        setDraft(next)
        setMsg(null)
      }

      // 两步式应用：先 preview 拿 diff，用户看清楚再写。
      // preview 与 apply 在后端走同一个 prepare()，所以看到的必然就是写进去的。
      function apply() {
        setBusy(true)
        setMsg(null)
        postJSON('preview', draft || {}, L)
          .then(function (j) {
            if (!j.changed) {
              setMsg({ tone: 'info', text: L['tune.noChange'] })
              return null
            }
            setDiff(j)
            return null
          })
          .catch(function (e) {
            setMsg({ tone: 'error', text: String(e.message || e) })
          })
          .then(function () {
            setBusy(false)
          })
      }

      function confirmWrite() {
        setBusy(true)
        setMsg(null)
        postJSON('apply', draft || {}, L)
          .then(function (j) {
            setDiff(null)
            setMsg({ tone: 'success', text: L.appliedMsg(Math.round(j.afterBytes / 1024)) })
            setDraft(null)
            if (p.onApplied) p.onApplied()
          })
          .catch(function (e) {
            setMsg({ tone: 'error', text: String(e.message || e) })
          })
          .then(function () {
            setBusy(false)
          })
      }

      var groups = []
      FIELDS.forEach(function (f) {
        if (groups.indexOf(f.g) < 0) groups.push(f.g)
      })

      var cards = groups.map(function (g) {
        var list = FIELDS.filter(function (f) { return f.g === g })
        var rows = list.map(function (f) {
          var meta = lang === 'zh' ? f.zh : f.en
          var val = base[f.k]
          var orig = committed ? committed[f.k] : val
          var dirty = draft !== null && !sameValue(val, orig)
          var control = null

          if (f.kind === 'select') {
            control = h(
              'select',
              {
                style: Object.assign({}, S.select, dirty ? { borderColor: 'var(--dsw-alias-state-warn-primary)' } : null),
                value: String(val == null ? '' : val),
                onChange: function (e) { set(f.k, e.target.value) },
              },
              f.options.map(function (o) {
                return h('option', { key: o, value: o }, o)
              }),
            )
          } else if (f.kind === 'toggle') {
            control = h(Switch, { S: S, on: Boolean(val), onChange: function (v) { set(f.k, v) } })
          } else if (f.kind === 'area') {
            control = h('textarea', {
              style: Object.assign({}, S.area, dirty ? { borderColor: 'var(--dsw-alias-state-warn-primary)' } : null),
              value: String(val == null ? '' : val),
              spellCheck: false,
              onChange: function (e) { set(f.k, e.target.value) },
            })
          } else if (f.kind === 'text') {
            control = h('input', {
              style: Object.assign({}, S.input, { width: 240, fontFamily: UI_FONT }, dirty ? { borderColor: 'var(--dsw-alias-state-warn-primary)' } : null),
              type: 'text',
              value: String(val == null ? '' : val),
              onChange: function (e) { set(f.k, e.target.value) },
            })
          } else {
            var d = f.def
            var cur = Number(val)
            control = h(
              'div',
              { style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
              h('input', {
                style: Object.assign({}, S.input, dirty ? { borderColor: 'var(--dsw-alias-state-warn-primary)' } : null),
                type: 'number',
                min: 1,
                value: String(val == null ? '' : val),
                onChange: function (e) { set(f.k, e.target.value === '' ? '' : Number(e.target.value)) },
              }),
              d
                ? h(
                    'span',
                    { style: { fontSize: 12.5, color: 'var(--dsw-alias-label-quaternary)' } },
                    (lang === 'zh' ? '宿主默认 ' : 'default ') + d +
                      (Number.isFinite(cur) && cur !== d && d > 0
                        ? '  ·  ' + (cur / d).toFixed(cur / d < 10 ? 1 : 0) + '×'
                        : ''),
                  )
                : null,
            )
          }

          // 改动对照：旧值 → 新值
          var diff = null
          if (dirty) {
            var oldText = fmtVal(orig, f.kind)
            var newText = fmtVal(val, f.kind)
            diff = h(
              'div',
              { style: S.diffBox },
              h('span', { style: S.diffOld, title: oldText }, oldText),
              h('span', { style: S.diffArrow }, '→'),
              h('span', { style: S.diffNew, title: newText }, newText),
            )
          }

          // 长文本字段（人格段落）跨整行：说明在上、编辑器在下铺满宽度
          var wide = f.kind === 'area'

          if (wide) {
            return h(
              'div',
              { key: f.k, style: S.fieldRowBase },
              h(
                'div',
                { style: { gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 8 } },
                h(
                  'div',
                  null,
                  h('div', { style: S.fieldLabel }, meta.label),
                  h('div', { style: S.fieldHint }, meta.hint),
                  h(
                    'div',
                    { style: S.timing(f.hot) },
                    h('span', { style: S.timingIcon(f.hot) }),
                    f.hot ? L.hot : L.restart,
                  ),
                ),
                control,
                diff,
              ),
            )
          }

          return h(
            'div',
            { key: f.k, style: S.fieldRowBase },
            h(
              'div',
              null,
              h('div', { style: S.fieldLabel }, meta.label),
              h('div', { style: S.fieldHint }, meta.hint),
              h(
                'div',
                { style: S.timing(f.hot) },
                h('span', { style: S.timingIcon(f.hot) }),
                f.hot ? L.hot : L.restart,
              ),
            ),
            h('div', { style: Object.assign({}, S.ctrl, { gridColumn: '2' }) }, control, diff),
          )        })
        return h(
          'div',
          { key: g, style: S.card },
          h('div', { style: S.cardHead }, h('div', { style: S.cardTitle }, L.groups[g] || g)),
          h(
            'div',
            { style: Object.assign({}, S.cardBody, { paddingTop: 4, paddingBottom: 6 }) },
            list.map(function (f, idx) {
              var meta = lang === 'zh' ? f.zh : f.en
              var val = base[f.k]
              var orig = committed ? committed[f.k] : val
              var dirty = draft !== null && !sameValue(val, orig)
              // 直接复用上面渲染好的行，只在外层套高亮容器
              return h(
                'div',
                { key: f.k, style: S.fieldRowDirty(dirty) },
                h('span', { style: S.dirtyBar(dirty) }),
                rows[idx],
              )
            }),
          ),
        )
      })

      var changeCount = draft
        ? FIELDS.filter(function (f) { return !sameValue(base[f.k], committed ? committed[f.k] : base[f.k]) }).length
        : 0

      return h(
        'div',
        null,
        h('div', { style: S.cardsGrid }, cards),
        diff ? renderDiff(diff, L, lang, S, confirmWrite, function () { setDiff(null) }, busy) : null,
        h(
          'div',
          { style: S.applyBar },
          h(
            Btn,
            { S: S, variant: 'primary', onClick: apply, disabled: busy || changeCount === 0 || !!diff },
            busy ? L.previewing : L.preview,
          ),
          changeCount > 0
            ? h('span', { style: S.changeCount() }, changeCount + ' ' + (lang === 'zh' ? '项待应用' : 'pending'))
            : h(
                'span',
                { style: { fontSize: 13.5, color: 'var(--dsw-alias-label-quaternary)' } },
                lang === 'zh' ? '没有未应用的改动' : 'No pending changes',
              ),
          changeCount > 0
            ? h(
                Btn,
                {
                  S: S,
                  onClick: function () {
                    setDraft(null)
                    setMsg(null)
                    setDiff(null)
                  },
                },
                lang === 'zh' ? '全部还原' : 'Discard all',
              )
            : null,
          h('span', { style: S.grow }),
          h(
            'span',
            { style: { fontSize: 12.5, color: 'var(--dsw-alias-label-quaternary)', maxWidth: 300, lineHeight: 1.5, textAlign: 'right' } },
            L.applyHint,
          ),
        ),
        msg ? h(Notice, { S: S, tone: msg.tone }, msg.text) : null,
      )
    }

    // ── 预设条 ────────────────────────────────────────────────────────────
    //
    // 契约页顶部：选预设 + 该预设的常用操作。
    // 内置预设只读（正文在包内，改了重启被覆盖），要编辑先「复制」。
    function PresetBar(p) {
      var S = p.S
      var L = p.L
      var listState = useState([])
      var list = listState[0]
      var setList = listState[1]
      var curState = useState(p.preset || 'sashimi')
      var cur = curState[0]
      var setCur = curState[1]
      var openState = useState({})
      var openMap = openState[0]
      var setOpenMap = openState[1]
      var dlgState = useState(null)
      var dlg = dlgState[0]
      var setDlg = dlgState[1]
      var diffState = useState(null)
      var diff = diffState[0]
      var setDiff = diffState[1]
      var moState = useState(false)
      var manageOpen = moState[0]
      var setManageOpen = moState[1]

      var reload = useCallback(function () {
        call('presets', undefined, L)
          .then(function (j) {
            setList(j.presets || [])
            setCur(j.current || 'sashimi')
          })
          .catch(function () {})
      }, [p.lang])

      useEffect(function () { reload() }, [reload])

      function toggle(id) {
        setOpenMap(function (prev) {
          var next = Object.assign({}, prev)
          next[id] = !next[id]
          return next
        })
      }

      function act(payload, okFn) {
        p.setBusy(true)
        postJSON('preset', payload, L)
          .then(function (j) {
            if (okFn) p.setMsg({ tone: 'success', text: okFn(j) })
            setDlg(null)
            reload()
            if (p.onSwitched) p.onSwitched()
          })
          .catch(function (e) { p.setMsg({ tone: 'error', text: String(e.message || e) }) })
          .then(function () { p.setBusy(false) })
      }

      function select(id) {
        if (id === cur) return
        p.setBusy(true)
        postJSON('preset', { action: 'select', id: id }, L)
          .then(function (j) {
            setCur(j.current)
            p.setMsg({ tone: 'info', text: L.presetNeedsApply })
            if (p.onSwitched) p.onSwitched()
          })
          .catch(function (e) { p.setMsg({ tone: 'error', text: String(e.message || e) }) })
          .then(function () { p.setBusy(false) })
      }

      function askDiff(id) {
        var other = id === 'sashimi' ? 'official' : 'sashimi'
        p.setBusy(true)
        call('preset-diff?a=' + encodeURIComponent(other) + '&b=' + encodeURIComponent(id), undefined, L)
          .then(function (j) { setDiff(j) })
          .catch(function (e) { p.setMsg({ tone: 'error', text: String(e.message || e) }) })
          .then(function () { p.setBusy(false) })
      }

      function submit() {
        if (!dlg) return
        if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(String(dlg.id || '').trim().toLowerCase())) {
          p.setMsg({ tone: 'error', text: L.presetIdHint })
          return
        }
        if (dlg.kind === 'copy') {
          act({ action: 'duplicate', id: dlg.from, newId: dlg.id, name: dlg.name, description: dlg.desc },
            function (j) { return L.presetCopied(j.preset.name) })
          return
        }
        act({ action: 'update-meta', id: dlg.from, name: dlg.name, description: dlg.desc },
          function () { return L.presetRenamed })
      }

      function kb(n) {
        return n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB'
      }

      var rows = list.map(function (pr) {
        var isCur = pr.id === cur
        var opened = Boolean(openMap[pr.id])
        return h(
          'div',
          { key: pr.id, style: S.pCard(isCur) },
          h(
            'div',
            { style: S.pHead, onClick: function () { toggle(pr.id) }, role: 'button', tabIndex: 0 },
            h('span', { style: S.pCaret(opened) }, '▸'),
            h(
              'div',
              { style: { flex: 1, minWidth: 0 } },
              h(
                'div',
                { style: S.pNameRow },
                h('span', { style: S.pName }, pr.name),
                h(Badge, { S: S, tone: pr.builtin ? 'business' : 'success' },
                  pr.builtin ? L.presetBuiltin : L.presetCustom),
                isCur ? h(Badge, { S: S, tone: 'warn' }, L.presetSelected) : null,
              ),
              pr.desc || pr.description
                ? h('div', { style: S.pDesc }, (pr.desc && (pr.desc[p.lang] || pr.desc.zh)) || pr.description)
                : null,
            ),
            h('span', { style: S.pKb }, kb(pr.bytes)),
            isCur
              ? null
              : h(Btn, { S: S, variant: 'primary', disabled: p.busy, onClick: function (e) {
                  if (e && e.stopPropagation) e.stopPropagation()
                  select(pr.id)
                } }, L.presetSelect),
          ),
          opened
            ? h(
                'div',
                { style: S.pBody },
                h(
                  'div',
                  { style: S.pParts },
                  pr.parts.map(function (part) {
                    return h(
                      'div',
                      { key: part.key, style: S.pPart },
                      h('span', { style: S.pPartLabel }, part.label),
                      h('span', { style: S.pPartVal }, kb(part.bytes)),
                      h('span', { style: S.pPartLines }, part.lines + ' ' + L.presetLines),
                    )
                  }),
                ),
                h(
                  'div',
                  { style: S.pMeta },
                  h('span', { style: S.pMetaKey }, 'id'),
                  h('span', { style: S.pMetaVal }, pr.id),
                  pr.mtime ? h('span', { style: S.pMetaKey }, L.presetUpdated) : null,
                  pr.mtime ? h('span', { style: S.pMetaVal }, pr.mtime.replace('T', ' ').slice(0, 16)) : null,
                ),
                h(
                  'div',
                  { style: S.pActions },
                  h(Btn, { S: S, disabled: p.busy, onClick: function () { askDiff(pr.id) } }, L.presetCompare),
                  h(Btn, { S: S, disabled: p.busy, onClick: function () {
                    setDlg({ kind: 'copy', from: pr.id, id: pr.builtin ? 'my-contract' : pr.id + '-copy',
                      name: pr.builtin ? '' : pr.name + ' ' + L.presetCopySuffix,
                      desc: pr.builtin ? '' : (pr.description || '') })
                  } }, L.presetCopy),
                  pr.builtin ? null : h(Btn, { S: S, disabled: p.busy, onClick: function () {
                    setDlg({ kind: 'rename', from: pr.id, id: pr.id, name: pr.name, desc: pr.description || '' })
                  } }, L.presetRename),
                  pr.builtin ? null : h(Btn, { S: S, disabled: p.busy, onClick: function () {
                    act({ action: 'delete', id: pr.id }, function (j) { return L.presetDeleted(j.deleted) })
                  } }, L.presetDelete),
                ),
              )
            : null,
        )
      })

      return h(
        'div',
        { style: S.presetBarWrap },
        // 整行即按钮：点标题、数字、空白处都能折叠，不用瞄准箭头
        h(
          'button',
          {
            type: 'button',
            style: S.presetHead,
            'aria-expanded': manageOpen,
            onClick: function () { setManageOpen(!manageOpen) },
          },
          h(
            'span',
            { style: S.presetChevron(manageOpen), 'aria-hidden': true },
            h(
              'svg',
              { viewBox: '0 0 16 16', width: 16, height: 16, fill: 'none' },
              h('path', {
                d: 'M6 3.5 10.5 8 6 12.5',
                stroke: 'currentColor',
                strokeWidth: 2,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
              }),
            ),
          ),
          h('span', { style: S.presetHeadTitle }, L.presetManage),
          h('span', { style: S.presetHeadCount }, list.length + ' ' + L.presetCount),
          h('span', { style: S.presetCurHint },
            L.presetActive + ': ' + ((list.find(function (x) { return x.id === cur }) || {}).name || cur)),
        ),
        manageOpen
          ? h('div', { style: S.presetList }, rows.length ? rows : h('div', { style: S.dim }, L.presetEmpty))
          : null,

        dlg
          ? h('div', { style: S.modalWrap, onClick: function (e) { if (e.target === e.currentTarget) setDlg(null) } },
              h('div', { style: S.modal },
                h('div', { style: S.modalTitle }, dlg.kind === 'copy' ? L.presetCopyTitle : L.presetRenameTitle),
                h('input', { style: S.input, placeholder: L.presetIdHint, value: dlg.id || '', disabled: dlg.kind === 'rename',
                  onChange: function (e) { var v = e.target.value; setDlg(function (q) { return Object.assign({}, q, { id: v }) }) } }),
                h('input', { style: S.input, placeholder: L.presetNameHint, value: dlg.name || '',
                  onChange: function (e) { var v = e.target.value; setDlg(function (q) { return Object.assign({}, q, { name: v }) }) } }),
                h('textarea', { style: S.codeBox(3), placeholder: L.presetDescHint, value: dlg.desc || '',
                  onChange: function (e) { var v = e.target.value; setDlg(function (q) { return Object.assign({}, q, { desc: v }) }) } }),
                h('div', { style: Object.assign({}, S.row, { justifyContent: 'flex-end', marginTop: 2 }) },
                  h(Btn, { S: S, onClick: function () { setDlg(null) }, disabled: p.busy }, L.cancel),
                  h(Btn, { S: S, variant: 'primary', onClick: submit, disabled: p.busy }, L.confirm)),
              ),
            )
          : null,

        diff
          ? h('div', { style: S.diffBox },
              h('div', { style: S.diffHead },
                h('span', { style: S.diffTitle }, (diff.a.name || diff.a.id) + '  →  ' + (diff.b.name || diff.b.id)),
                h('span', { style: S.grow }),
                h(Btn, { S: S, onClick: function () { setDiff(null) } }, L.close)),
              Object.keys(diff.parts).map(function (k) {
                var part = diff.parts[k]
                if (!part.added.length && !part.removed.length) return null
                return h('div', { key: k, style: S.diffPart },
                  h('div', { style: S.diffPartName }, k + '.md'),
                  part.added.map(function (l, i) { return h('div', { key: 'a' + i, style: S.diffAdd }, '+ ' + l) }),
                  part.removed.map(function (l, i) { return h('div', { key: 'r' + i, style: S.diffDel }, '- ' + l) }))
              }),
            )
          : null,
      )
    }

    // ── 主面板 ────────────────────────────────────────────────────────────
    function Panel() {
      var S = useMemo(makeStyles, [])

      var langState = useState(function () {
        try {
          var v = window.localStorage.getItem(LANG_KEY)
          return v === 'zh' || v === 'en' ? v : 'en'
        } catch (_) {
          return 'en'
        }
      })
      var lang = langState[0]
      var setLang = langState[1]
      var L = T[lang] || T.en

      var stState = useState(null)
      var st = stState[0]
      var setSt = stState[1]
      var tierState = useState('official')
      var presetState = useState('sashimi')
      var presetId = presetState[0]
      var presetNameState = useState('sashimi')
      var presetName = presetNameState[0]
      var setPresetName = presetNameState[1]
      var setPresetId = presetState[1]
      var tier = tierState[0]
      var setTier = tierState[1]
      var errState = useState(null)
      var err = errState[0]
      var setErr = errState[1]
      var busyState = useState(false)
      var busy = busyState[0]
      var setBusy = busyState[1]
      var actState = useState(false)
      var acting = actState[0]
      var setActing = actState[1]
      var tabState = useState(0)
      var tab = tabState[0]
      var setTab = tabState[1]
      var msgState = useState(null)
      var msg = msgState[0]
      var setMsg = msgState[1]

      var refresh = useCallback(function () {
        setBusy(true)
        call('state', undefined, L)
          .then(function (j) {
            setSt(j.state)
            if (j.tier) setTier(j.tier)
            if (j.preset) setPresetId(j.preset)
            if (j.presetName) setPresetName(j.presetName)
            setErr(null)
          })
          .catch(function (e) {
            setErr(e)
          })
          .then(function () {
            setBusy(false)
          })
      }, [lang])

      useEffect(
        function () {
          refresh()
        },
        [refresh],
      )

      function switchLang(next) {
        setLang(next)
        try {
          window.localStorage.setItem(LANG_KEY, next)
        } catch (_) {}
      }

      function doSwitch(target) {
        if (target === 'sashimi') {
          setActing(true)
          setMsg(null)
          postJSON('apply', {}, L)
            .then(function (j) {
              setMsg({ tone: 'success', text: L.appliedMsg(Math.round(j.afterBytes / 1024)) })
              return refresh()
            })
            .catch(function (e) {
              setMsg({ tone: 'error', text: String(e.message || e) })
            })
            .then(function () {
              setActing(false)
            })
          return
        }
        setActing(true)
        setMsg(null)
        postJSON('revert', {}, L)
          .then(function (j) {
            setMsg({
              tone: j.changed ? 'success' : 'info',
              text: j.changed ? L.reverted : lang === 'zh' ? '当前没有受管块' : 'No managed block present',
            })
            return refresh()
          })
          .catch(function (e) {
            setMsg({ tone: 'error', text: String(e.message || e) })
          })
          .then(function () {
            setActing(false)
          })
      }

      var head = h(
        'div',
        { style: S.top },
        h('div', null, h('h1', { style: S.title }, 'sashimi'), h('div', { style: S.tagline }, L.tagline)),
        h(
          'div',
          { style: S.topRight },
          h(
            'div',
            { style: S.langBox },
            ['en', 'zh'].map(function (code) {
              return h(
                'button',
                { key: code, onClick: function () { switchLang(code) }, style: S.langBtn(lang === code) },
                code === 'en' ? 'EN' : '中文',
              )
            }),
          ),
          h(Btn, { S: S, onClick: refresh, disabled: busy }, busy ? '…' : L.refresh),
        ),
      )

      if (!st && !err) {
        return h(
          'div',
          { style: ROOT },
          h(ThemeVars),
          h('div', { style: S.page }, h('div', { style: S.inner }, head, h('div', { style: S.center }, L.loading))),
        )
      }

      if (err) {
        return h(
          'div',
          { style: ROOT },
          h(ThemeVars),
          h(
            'div',
            { style: S.page },
            h(
              'div',
              { style: S.inner },
              head,
              h(
                'div',
                { style: S.card },
                h('div', { style: S.cardHead }, h('div', { style: S.cardTitle }, lang === 'zh' ? '无法加载' : 'Cannot load')),
                h(
                  'div',
                  { style: S.cardBody },
                  h(Notice, { S: S, tone: 'error' }, String(err.message || err)),
                  h('div', { style: { fontSize: 13.5, color: 'var(--dsw-alias-label-tertiary)', marginTop: 12 } }, L.retryHint),
                  h('div', { style: { marginTop: 14 } }, h(Btn, { S: S, variant: 'primary', onClick: refresh, disabled: busy }, L.retry)),
                ),
              ),
            ),
          ),
        )
      }

      var info = { entries: (st.patchBytes > 0 ? 1 : 0) * 0, bytes: st.patchBytes }
      // 条目数由 Host 侧的 entries 字段给出；没有就退回按体量估
      info.entries = st.entries != null ? st.entries : '-'

      var body = null
      if (tab === 0) body = h(Overview, { st: st, S: S, L: L, lang: lang, tier: tier, preset: presetId, presetName: presetName, onSwitch: doSwitch, switching: acting, onGoto: setTab })
      else if (tab === 1) body = h(ContractTab, { st: st, S: S, L: L, lang: lang, preset: presetId, onSaved: refresh, onPresetChanged: refresh })
      else body = h(TuneTab, { st: st, S: S, L: L, lang: lang, onApplied: refresh })

      return h(
        'div',
        { style: ROOT },
        h(ThemeVars),
        h(
          'div',
          { style: S.page },
          h(
            'div',
            { style: S.inner },
            head,
            h(
              'div',
              { style: S.tabs },
              L.tabs.map(function (label, i) {
                return h('button', { key: i, style: S.tab(tab === i), onClick: function () { setTab(i) } }, label)
              }),
            ),
            h(
              'div',
              { style: S.body },
              body,
              msg ? h(Notice, { S: S, tone: msg.tone }, msg.text) : null,
            ),
          ),
        ),
      )
    }

    function Icon() {
      return h(
        'svg',
        { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', 'aria-hidden': true },
        h('path', {
          d: 'M3 12c3-5 7-7 9-7s6 2 9 7c-3 5-7 7-9 7s-6-2-9-7z',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinejoin: 'round',
        }),
        h('circle', { cx: 12, cy: 12, r: 2.5, fill: 'currentColor' }),
      )
    }

    return {
      inject: ['slots'],
      apply: function (ctx) {
        ctx.slots.inject('sidebar.panellist', function* () {
          yield ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 40, label: 'sashimi' }, Icon)
        })
        ctx.slots.inject('main', function* () {
          yield ctx.slots.register({ name: 'main', key: PANEL_ID }, Panel)
        })
      },
    }
  },
})
