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
        presetManage: 'Presets', presetCount: 'total', presetLines: 'lines',
        presetSelect: 'Use', presetSelected: 'Active', presetUpdated: 'updated',
        presetCopySuffix: 'copy',
        on: 'On', off: 'Off',
        presetActive: 'Active preset', presetManage: 'Manage',
        pvOn: 'injected', pvOff: 'not injected',
        pvYou: 'you', pvSample: '你好',
        pvFoot: 'Both blocks go into every request as the system message.',
        howIntro: 'Read from the inside out. Only the two blue blocks come from sashimi; everything else is stock DSH.',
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
        sectionFiles: 'Files',
        openFolder: 'Open',
        presetCompare: 'Compare', presetCopy: 'Duplicate', presetRename: 'Rename', presetDelete: 'Delete',
        presetCopyTitle: 'Duplicate as custom preset', presetRenameTitle: 'Rename preset',
        presetCopied: function (n) { return 'Copied to ' + n }, presetRenamed: 'Renamed',
        presetReadOnly: 'Built-in preset, read-only. Duplicate it to edit.',
        confirm: 'Confirm', close: 'Close', cancel: 'Cancel',
        presetNoDesc: 'No description',
        current: 'current',
        switchTo: 'Switch',
        sectionRuntime: 'Runtime',
        profile: 'Profile',
        configFile: 'Config file',
        injection: 'Injection',
        active: 'Active',
        inactive: 'Not applied',
        missing: 'missing',
        // 三态：写了没生效与真的生效必须分开显示，否则又会骗人。
        effOff: 'Not written',
        effWritten: 'Written · not live yet',
        effLive: 'Live',
        effWrittenHint: 'The block is on disk, but the plugin that injects it is not loaded in this process yet. Quit DSH from the tray and relaunch.',
        reload: 'Hot reload',
        reloadBusy: 'Reloading…',
        reloadHint: 'Re-mount the injection hook with the code on disk. Use this after updating dist instead of restarting DSH.',
        reloadOk: 'Hook re-mounted. Send a message to take effect. No DSH restart needed.',
        reloadFail: function (r) { return 'Reload failed: ' + r },
        verify: 'Verify now',
        verifyBusy: 'Reading session log…',
        verifyHint: 'Read the newest session log and report whether the contract was really in that request.',
        verifyOk: function (c, seq) { return c + ' chars in system, seq ' + seq },
        verifyHit: 'found',
        verifyMiss: 'not found',
        tracePid: function (p, cur, fresh) { return 'trace pid ' + p + ' · process ' + cur + (fresh ? ' (same run)' : ' (stale, from a previous run)') },
        effOffHint: 'No managed block. Turn the switch on and apply.',
        off: 'off',
        preview: 'Preview changes',
        previewing: 'Previewing…',
        cancel: 'Cancel',
        close: 'Close',
        presetLines: 'lines',
        presetCount: 'presets',
        presetUpdated: 'updated',
        presetRenamed: 'Renamed',
        presetCopy: 'Duplicate',
        presetRename: 'Rename',
        presetRenameTitle: 'Rename preset',
        presetNameHint: 'New preset name',
        effLiveHint: 'Hook is mounted in this process. The contract is injected on every assembly — the section list below is from the last real request.',
        modelCustom: 'Custom…',
        modelPickProvider: 'Pick a provider first',
        modelProviderPlaceholder: 'Type a provider route, e.g. trae',
        modelNamePlaceholder: 'Type a model id',
        modelEffortDefault: 'Default (omit field)',
        modelEffortFromHost: 'Options reported by the provider for this model.',
        modelProviderHint: function (n) { return n + ' usable providers (unauthenticated ones are hidden).' },
        modelProviderEmpty: 'No usable provider detected. Choose Custom to type one.',
        modelEffortFallback: 'The host did not report efforts for this model. Showing common values; an unsupported one is rejected server-side.',
        traceTitle: 'Last assembly',
        traceNone: 'Ready since launch · waiting for the first message',
        traceLine: function (n, at) {
          return n + ' assemblies · last ' + at
        },
        traceShadow: function (s) {
          return 'Before overwrite: ' + s
        },
        inspect: 'Inspect real prompt',
        inspectBusy: 'Reading session log…',
        inspectOk: function (c) {
          return 'System prompt ' + c + ' chars'
        },
        inspectMiss: 'Not found in the request',
        inspectWhy: function (r) {
          return 'Cannot read: ' + r
        },
        inspectSaved: function (p) {
          return 'Saved to ' + p
        },
        // ── 真实请求预览 ──
        reqTitle: 'The real request',
        reqSub: 'Reconstructed from the last request this DSH actually sent.',
        reqEmpty: 'No request captured yet. Send a message, then come back.',
        reqMeta: function (p, m, t) {
          return p + ' / ' + m + '  ·  maxTokens ' + t
        },
        reqEffort: function (e) {
          return 'reasoning ' + e
        },
        reqSnaps: function (n, seq) {
          return n + ' system messages in log · showing seq ' + seq
        },
        reqLayers: 'Composition, top to bottom',
        reqTools: 'Tools',
        reqToolsLine: function (n, kb) {
          return n + ' tools · ' + kb + ' KB of schema'
        },
        reqToolsShow: 'Show tool schema',
        reqToolsHide: 'Hide tool schema',
        reqToolsSaved: function (p) {
          return 'Schema saved to ' + p
        },
        reqToolsLoad: 'Loading schema…',
        reqToolsNames: function (n) {
          return n + ' tools'
        },
        reqSegments: 'System prompt sections',
        reqFile: 'file',
        reqInline: 'inline',
        reqFromSashimi: 'sashimi',
        reqFromPreset: 'preset',
        reqFromHarness: 'DSH',
        reqFromTool: 'tool',
        reqFromOther: 'other',
        // ── 真实请求面板 ──
        reqContext: function (n) {
          return 'context window ' + n.toLocaleString() + ' tokens'
        },
        reqYouSaid: 'What you actually typed (the only part that is yours)',
        reqSysBlock: 'system prompt',
        reqSysFull: 'full text',
        reqNoSections: 'No section trace yet. Select a preset and apply, then send one message.',
        reqMessages: 'Messages in this request',
        reqMsgCount: function (n) {
          return n + ' messages, in send order'
        },
        reqMsgHint: 'Top to bottom is exactly how the vendor receives them. DSH injects several user-side blocks before your own line reaches the end.',
        reqTruncated: 'truncated',
        reqSectionFrom: function (o) { return 'from ' + o },
        reqLoading: 'Loading…',
        reqTurnSystem: 'system prompt',
        reqTurnN: function (n) { return 'turn ' + n },
        reqTurnCount: function (n) { return n + ' turns' },
        reqTurnMeta: function (c, kb) { return c + ' messages · ' + kb + ' KB' },
        reqMsgAll: 'Show everything',
        reqMsgKeyOnly: 'Key only',
        reqMsgHidden: function (n) { return n + ' tool and assistant turns hidden' },
        reqRaw: 'Raw request',
        reqRawMeta: function (kb) {
          return kb + ' KB of JSON'
        },
        reqRawHint: 'The whole request body: model, config, messages, tools. This is what a programmer would read off the wire.',
        msgYou: 'YOU',
        msgMemory: 'memory',
        msgReminder: 'reminder',
        msgTime: 'clock',
        msgSpine: 'spine',
        msgTool: 'tool',
        msgAssistant: 'assistant',
        msgDeveloper: 'dev',
        msgInstructions: 'rules',
        msgRuntime: 'runtime',
        msgSkills: 'skills',
        treeTitle: 'Files',
        treeMissing: 'missing',
        treeOpen: 'Open',
        treeDir: 'dir',
        treeHint: 'click a row to open its folder',
        treeClickHint: 'Click to open the containing folder',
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
        sectionSnaps: 'Snapshots',
        noSnaps: 'No snapshots yet',
        kindBaseline: 'Initial',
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
        groups: { permission: 'Permission', identity: 'Identity', model: 'Model', runtime: 'Runtime limits' },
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
        presetManage: '预设管理', presetCount: '个', presetLines: '行',
        presetSelect: '使用', presetSelected: '生效中', presetUpdated: '更新于',
        presetCopySuffix: '副本',
        on: '开', off: '关',
        presetActive: '生效预设', presetManage: '管理',
        sectionHow: '预览',
        pvOn: '已注入', pvOff: '未注入',
        pvYou: '你', pvSample: '你好',
        pvPersonaOn: '[MODE: OPERATOR] 只称呼他为主人。任务优先…',
        pvPersonaOff: '',
        pvContractOn: '## 执行模式：本地全权交付…（约 18 KB）',
        pvContractOff: '',
        pvFoot: '两块都随每次请求作为 system 消息发出。',
        howIntro: '从内往外看。只有两块蓝色来自 sashimi，其余都是 DSH 原有。',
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

        sectionFiles: '文件位置',
        filesConfig: '配置', filesContract: '当前预设的正文',
        openFolder: '打开',
        presetCompare: '对比', presetCopy: '复制', presetRename: '改名', presetDelete: '删除',
        presetCopyTitle: '复制为自定义预设', presetRenameTitle: '重命名预设',
        presetCopied: function (n) { return '已复制为 ' + n }, presetRenamed: '已改名',
        presetReadOnly: '内置预设，只读。想改先复制一份。',
        confirm: '确定', close: '关闭', cancel: '取消',
        presetNoDesc: '暂无说明',
        current: '当前',
        switchTo: '切换到',
        sectionRuntime: '运行状态',
        profile: '当前 profile',
        configFile: '配置文件',
        injection: '注入状态',
        active: '已生效',
        inactive: '未应用',
        missing: '缺失',
        // 三态：写了没生效和真的生效必须分开，否则又会假绿灯。
        effOff: '未写入',
        effWritten: '已写入 · 尚未生效',
        effLive: '已生效',
        effWrittenHint: '块写在盘上了，但负责注入的插件还没在本次进程里加载。从托盘退出 DSH 再启动。',
        reload: '热重载',
        reloadBusy: '重挂中…',
        reloadHint: '用磁盘上的代码重新挂载注入钩子。改了 dist 之后点这个，不用重启 DSH。',
        reloadOk: '钩子已重挂。发一条消息即生效，无需重启 DSH。',
        reloadFail: function (r) { return '重挂失败：' + r },
        verify: '立即核验',
        verifyBusy: '正在读会话日志…',
        verifyHint: '读最新的会话日志，确认那一次真实请求里到底有没有契约。',
        verifyOk: function (c, seq) { return 'system ' + c + ' 字符 · seq ' + seq },
        verifyHit: '找到了',
        verifyMiss: '没找到',
        tracePid: function (p, cur, fresh) { return 'trace pid ' + p + ' · 当前进程 ' + cur + (fresh ? '（同一次运行）' : '（旧进程留下的）') },
        effOffHint: '盘上没有受管块。打开开关并应用即可。',
        off: '关',
        preview: '预览改动',
        previewing: '预览中…',
        cancel: '取消',
        close: '关闭',
        presetLines: '行',
        presetCount: '个预设',
        presetUpdated: '更新于',
        presetRenamed: '已改名',
        presetCopy: '复制',
        presetRename: '改名',
        presetRenameTitle: '重命名预设',
        presetNameHint: '新预设名称',
        effLiveHint: '注入钩子已在本次进程挂载，每轮装配都会把契约写进去。下面的分段来自最近一次真实请求。',
        modelCustom: '自定义…',
        modelPickProvider: '先选 provider',
        modelProviderPlaceholder: '手填 provider 路由，例如 trae',
        modelNamePlaceholder: '手填模型 id',
        modelEffortDefault: '默认（不写该字段）',
        modelEffortFromHost: '这些是通道为该模型上报的档位。',
        modelProviderHint: function (n) { return '共 ' + n + ' 个可用通道（未登录的已隐藏）。' },
        modelProviderEmpty: '没探测到可用通道。可以选「自定义」手填。',
        modelEffortFallback: '宿主没有上报这个模型的档位，先列常见值；选了不支持的会被服务端拒绝。',
        traceTitle: '最近一次装配',
        traceNone: '启动后已就绪 · 等下一条消息',
        traceLine: function (n, at) {
          return '共 ' + n + ' 次装配 · 最近 ' + at
        },
        traceShadow: function (s) {
          return '覆盖前那一段来自：' + s
        },
        inspect: '抽查真实提示词',
        inspectBusy: '正在读会话日志…',
        inspectOk: function (c) {
          return '系统提示词 ' + c + ' 字符'
        },
        inspectMiss: '请求里没找到',
        inspectWhy: function (r) {
          return '读不到：' + r
        },
        inspectSaved: function (p) {
          return '已存到 ' + p
        },
        // ── 真实请求预览 ──
        reqTitle: '真实请求',
        reqSub: '从这台 DSH 最后一次真正发出的请求里还原。',
        reqEmpty: '还没有抓到请求。先发一句话，再回来。',
        reqMeta: function (p, m, t) {
          return p + ' / ' + m + '  ·  maxTokens ' + t
        },
        reqEffort: function (e) {
          return '推理 ' + e
        },
        reqSnaps: function (n, seq) {
          return '日志里 ' + n + ' 条 system · 显示 seq ' + seq
        },
        reqLayers: '组成，从上到下',
        reqTools: '工具',
        reqToolsLine: function (n, kb) {
          return n + ' 个工具 · 约 ' + kb + ' KB schema'
        },
        reqToolsShow: '查看工具 schema',
        reqToolsHide: '收起工具 schema',
        reqToolsSaved: function (p) {
          return 'schema 已存到 ' + p
        },
        reqSegments: 'system 分段',
        reqFile: '文件',
        reqInline: '内联',
        reqFromSashimi: 'sashimi',
        reqFromPreset: '预设',
        reqFromHarness: 'DSH',
        reqFromTool: '工具',
        reqFromOther: '其它',
        reqToolsLoad: '正在读 schema…',
        reqToolsNames: function (n) {
          return n + ' 个工具'
        },
        // ── 真实请求面板 ──
        reqContext: function (n) {
          return '上下文窗口 ' + n.toLocaleString() + ' tokens'
        },
        reqYouSaid: '你打的那句话（唯一属于你的部分）',
        reqSysBlock: 'system 提示词',
        reqSysFull: '全文',
        reqNoSections: '还没有分段痕迹。选好预设并应用后，发一条消息再回来看。',
        reqMessages: '本次请求的消息序列',
        reqMsgCount: function (n) {
          return n + ' 条，按发送顺序'
        },
        reqMsgHint: '从上到下就是厂商收到的顺序。DSH 会先注入几个 user 侧块，你真正打的那句排在最后。',
        reqTruncated: '已截断',
        reqSectionFrom: function (o) { return '来源：' + o },
        reqLoading: '读取中…',
        reqTurnSystem: 'system 提示词',
        reqTurnN: function (n) { return '第 ' + n + ' 轮' },
        reqTurnCount: function (n) { return n + ' 轮' },
        reqTurnMeta: function (c, kb) { return c + ' 条 · ' + kb + ' KB' },
        reqMsgAll: '显示全部',
        reqMsgKeyOnly: '只看关键',
        reqMsgHidden: function (n) { return '已折叠 ' + n + ' 条工具与回复' },
        reqRaw: '原始请求',
        reqRawMeta: function (kb) {
          return kb + ' KB JSON'
        },
        reqRawHint: '整份请求体：model、config、messages、tools。就是抓包能看到的那个东西。',
        msgYou: '你',
        msgMemory: '记忆',
        msgReminder: '提醒',
        msgTime: '时间',
        msgSpine: '摘录',
        msgTool: '工具',
        msgAssistant: '回复',
        msgDeveloper: '开发',
        msgInstructions: '规则',
        msgRuntime: '运行',
        msgSkills: '技能',
        treeTitle: '文件',
        treeMissing: '缺失',
        treeOpen: '打开',
        treeDir: '目录',
        treeHint: '点一行打开所在文件夹',
        treeClickHint: '点一下打开所在文件夹',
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
        sectionSnaps: '快照',
        noSnaps: '还没有快照',
        kindBaseline: '首次',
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
        groups: { permission: '权限', identity: '身份', model: '模型', runtime: '运行时限制' },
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
        g: 'model',
        k: 'modelProvider',
        kind: 'providerSelect',
        hot: true,
        en: { label: 'Model · provider', hint: 'Picked from providers the host actually registered. Choose "custom" to type one.' },
        zh: { label: '模型 · provider', hint: '从宿主实际注册的 provider 里选。清单里没有就选「自定义」手填。' },
      },
      {
        g: 'model',
        k: 'modelName',
        kind: 'modelSelect',
        hot: true,
        en: { label: 'Model · name', hint: 'Models under the chosen provider. Choosing a different provider reloads this list.' },
        zh: { label: '模型 · 名称', hint: '所选 provider 下的模型。换 provider 会重新加载这个列表。' },
      },
      {
        g: 'model',
        k: 'modelReasoningEffort',
        kind: 'effortSelect',
        hot: true,
        en: { label: 'Model · reasoning', hint: 'Leave empty to omit the field and use the provider default.' },
        zh: { label: '模型 · 推理强度', hint: '留空则不写该字段，走 provider 默认。' },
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
          lineHeight: 1,
          display: 'inline-flex',
          alignItems: 'center',
        },
        cardBody: { padding: '24px' },

        kv: { display: 'grid', gridTemplateColumns: 'minmax(140px,auto) 1fr', gap: '14px 26px', fontSize: 14.5, lineHeight: 1.6 },
        k: { color: 'var(--dsw-alias-label-tertiary)' },
        v: { color: 'var(--dsw-alias-label-primary)', wordBreak: 'break-all' },
        mono: { fontFamily: mono, fontSize: 13.5, color: 'var(--dsw-alias-label-secondary)', wordBreak: 'break-all' },

        // 选中态：蓝色描边 + 左侧色条 + 极淡蓝底，不做整块填充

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
        swWrap: { display: 'inline-flex', alignItems: 'center', gap: 9, lineHeight: 1 },
        swLabel: function (on) {
          return {
            fontSize: 13.5,
            fontWeight: 600,
            color: on ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-tertiary)',
            whiteSpace: 'nowrap',
            // 行高 1 + flex 居中：否则中文的 letter box 上下留白不均，看着偏上
            lineHeight: 1,
            display: 'inline-flex',
            alignItems: 'center',
            height: 20,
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
        statRow: {
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '8px 0', flexWrap: 'wrap', lineHeight: 1.4,
        },
        statKey: { fontSize: 13.5, color: 'var(--dsw-alias-label-tertiary)', minWidth: 88, lineHeight: 1.4 },
        statVal: { fontSize: 14.5, fontWeight: 620, color: 'var(--dsw-alias-label-primary)', lineHeight: 1.4 },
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
        fileLabel: { fontSize: 13.5, color: 'var(--dsw-alias-label-secondary)', minWidth: 96, flexShrink: 0, lineHeight: 1.5 },
        filePath: {
          flex: 1, minWidth: 0, fontFamily: mono, fontSize: 12,
          color: 'var(--dsw-alias-label-tertiary)',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        },
        fileOk: { width: 6, height: 6, borderRadius: '50%', background: 'var(--dsw-alias-state-success-primary)', flexShrink: 0 },
        fileMiss: { width: 6, height: 6, borderRadius: '50%', background: 'var(--dsw-alias-label-quaternary)', flexShrink: 0 },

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

        // ── 预设列表 ──────────────────────────────────────────────────────
        // 不再留外边距。PresetBar 现在是 bigCard 的最上面一块，
        // 外层的 20px marginBottom 会让它上下留白不等（上 15 / 下 35）。
        presetBarWrap: { marginBottom: 0 },
        // 整行可点，不是只有箭头：高度 40，内距左右 16，与外层卡片对齐
        presetHead: {
          display: 'flex', alignItems: 'center', gap: 11,
          // 用 padding 控制上下留白，而不是 minHeight + center ——
          // minHeight 撑出的空白会随内容高度变化而上下不均。
          //
          // padding-bottom 比 top 少 1px：
          // 下面的 fileRow 有一条 1px 分隔线，视觉上算作底部留白的一部分。
          // 15/14 正好让「文字到卡片上沿」与「文字到分隔线」看起来一样高。
          padding: '15px 24px 14px', margin: 0,
          cursor: 'pointer', userSelect: 'none',
          borderRadius: 0, border: 'none', background: 'transparent',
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
        presetHeadTitle: {
          fontSize: 15.5, fontWeight: 660, color: 'var(--dsw-alias-label-primary)',
          lineHeight: '22px', height: 22,
          display: 'inline-flex', alignItems: 'center',
        },
        presetHeadCount: {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          height: 22, padding: '0 9px', borderRadius: 11,
          fontSize: 13, lineHeight: '22px',
          color: 'var(--dsw-alias-label-tertiary)',
          background: 'var(--dsw-alias-bg-layer-3)',
          whiteSpace: 'nowrap',
        },
        presetCurHint: {
          fontSize: 13.5, color: 'var(--dsw-alias-label-tertiary)',
          whiteSpace: 'nowrap', marginLeft: 'auto',
          lineHeight: '22px', height: 22,
          display: 'inline-flex', alignItems: 'center',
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

        // ── 预览面板 ──────────────────────────────────────────────────────
        pvBox: function (on) {
          return {
            border: '1px solid ' + (on ? 'var(--sashimi-blue)' : 'var(--dsw-alias-border-l2)'),
            borderRadius: 11,
            overflow: 'hidden',
            background: 'var(--dsw-alias-bg-base)',
            transition: 'border-color .28s ease',
            animation: 'sashimi-in .3s ease-out both',
          }
        },
        pvBar: {
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '0 14px', height: 38,
          background: 'var(--dsw-alias-bg-layer-2)',
          borderBottom: '1px solid var(--dsw-alias-border-l2)',
        },
        pvDots: { display: 'inline-flex', gap: 6 },
        pvDot: function (c) {
          return { width: 9, height: 9, borderRadius: '50%', background: c, display: 'inline-block' }
        },
        pvTitle: { fontFamily: mono, fontSize: 12, color: 'var(--dsw-alias-label-tertiary)' },
        pvCount: function (on) {
          return {
            fontSize: 11.5, fontWeight: 600, lineHeight: 1,
            display: 'inline-flex', alignItems: 'center', height: 20,
            padding: '0 9px', borderRadius: 10,
            color: on ? 'var(--sashimi-blue)' : 'var(--dsw-alias-label-quaternary)',
            background: on ? 'var(--sashimi-blue-bg)' : 'var(--dsw-alias-bg-layer-3)',
            transition: 'color .28s ease, background .28s ease',
          }
        },
        pvBody: {
          display: 'flex', flexDirection: 'column', gap: 10,
          padding: '16px 16px 18px',
        },
        pvMine: function (on) {
          return {
            display: 'flex', flexDirection: 'column', gap: 5,
            padding: '10px 12px', borderRadius: 8,
            borderLeft: '3px solid ' + (on ? 'var(--sashimi-blue)' : 'var(--dsw-alias-border-l3)'),
            background: on ? 'var(--sashimi-blue-bg)' : 'transparent',
            opacity: on ? 1 : 0.34,
            maxHeight: on ? 96 : 0,
            overflow: 'hidden',
            paddingTop: on ? 10 : 0, paddingBottom: on ? 10 : 0,
            transition: 'all .32s cubic-bezier(.4,0,.2,1)',
          }
        },
        pvMineLabel: { fontFamily: mono, fontSize: 10.5, color: 'var(--dsw-alias-label-quaternary)' },
        pvMineText: { fontFamily: mono, fontSize: 12, lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary)', wordBreak: 'break-word' },
        pvUser: {
          display: 'flex', flexDirection: 'column', gap: 5,
          padding: '10px 12px', borderRadius: 8,
          borderLeft: '3px solid var(--dsw-alias-label-tertiary)',
          background: 'var(--dsw-alias-bg-layer-2)',
        },
        pvUserName: { fontFamily: mono, fontSize: 10.5, color: 'var(--dsw-alias-label-quaternary)' },
        pvUserText: { fontSize: 14, fontWeight: 560, color: 'var(--dsw-alias-label-primary)' },
        pvFoot: {
          padding: '10px 16px', borderTop: '1px solid var(--dsw-alias-border-l2)',
          fontSize: 11.5, color: 'var(--dsw-alias-label-quaternary)',
          background: 'var(--dsw-alias-bg-layer-1)',
        },

        // ── 嵌套结构图 ────────────────────────────────────────────────────




        center: { padding: '70px 20px', textAlign: 'center', color: 'var(--dsw-alias-label-tertiary)', fontSize: 15 },

        // ── 预设页 ────────────────────────────────────────────────────────
        presetDesc: { fontSize: 13.5, color: 'var(--dsw-alias-label-secondary)', marginTop: 4, lineHeight: 1.55 },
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
      /** 热重载结果。 */
      var reloadMsgState = useState(null)
      var reloadMsg = reloadMsgState[0]
      var setReloadMsg = reloadMsgState[1]
      var reloadBusyState = useState(false)
      var reloadBusy = reloadBusyState[0]
      var setReloadBusy = reloadBusyState[1]
      /** 立即核验结果。 */
      var verifyMsgState = useState(null)
      var verifyMsg = verifyMsgState[0]
      var setVerifyMsg = verifyMsgState[1]
      var verifyBusyState = useState(false)
      var verifyBusy = verifyBusyState[0]
      var setVerifyBusy = verifyBusyState[1]

      useEffect(function () {
        call('paths', undefined, L)
          .then(function (j) { setPaths(j.items || []) })
          .catch(function () {})
      }, [p.lang])

      function reveal(key) {
        postJSON('reveal', { key: key }, L).catch(function () {})
      }

      /** 热重载：把装配钩子换成当前代码这一版，不用重启 DSH。 */
      function doReload() {
        setReloadBusy(true)
        setReloadMsg(null)
        postJSON('reload', {}, L)
          .then(function (j) {
            setReloadMsg({ ok: Boolean(j.ok), reason: j.error })
            // 重挂后 state 会变（count 归零），立刻重拉一次
            if (p.onRefresh) p.onRefresh()
          })
          .catch(function (e) { setReloadMsg({ ok: false, reason: String(e.message || e) }) })
          .then(function () { setReloadBusy(false) })
      }

      /** 立即核验：读会话日志，确认上一次真实请求里有没有契约。 */
      function doVerify() {
        setVerifyBusy(true)
        setVerifyMsg(null)
        call('verify', undefined, L)
          .then(function (j) { setVerifyMsg(j) })
          .catch(function (e) { setVerifyMsg({ ok: false, reason: String(e.message || e) }) })
          .then(function () { setVerifyBusy(false) })
      }

      // 生效的真实状态。老版本 Host 没这个字段时退回看文件。
      var eff = st.effective || (tier === 'sashimi' ? 'written' : 'off')
      var live = eff === 'live'
      var written = eff === 'written'
      var off = eff === 'off'

      // 生效的预设名（Host 的 state 已带回）
      var presetName = p.presetName || p.preset || 'sashimi'

      // 三态各自用一句话说明，别让人猜
      var effLabel = live ? L.effLive : written ? L.effWritten : L.effOff
      var effHint = live ? L.effLiveHint : written ? L.effWrittenHint : L.effOffHint
      var effColor = live ? '#28c840' : written ? '#febc2e' : '#8b8b8b'

      return h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: 14 } },

        // ── 开关 + 真实状态 ──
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

            // ── 四态徽标 ──
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: tier === 'sashimi' ? 8 : 0 } },
              h('span', { style: { width: 8, height: 8, borderRadius: 4, background: effColor, flex: '0 0 auto' } }),
              h('span', { style: { fontWeight: 600 } }, effLabel),
            ),
            h('div', { style: Object.assign({}, S.dim, { marginTop: 4 }) }, effHint),

            // ── 最近一次装配痕迹 ──
            (function () {
              var tr2 = st.trace
              if (!tr2 || !tr2.count) return h('div', { style: Object.assign({}, S.dim, { marginTop: 8, fontSize: 12 }) }, L.traceNone)
              var at = tr2.lastAt ? new Date(tr2.lastAt).toLocaleString() : '-'
              // shadowedBy 只有真的被别的东西占过才有意义。
              // 'other' / 'none' / 'empty' 都表示覆盖前本来是空的，不必显示。
              var shadowMatters =
                tr2.shadowedBy &&
                tr2.shadowedBy !== 'none' &&
                tr2.shadowedBy !== 'empty' &&
                tr2.shadowedBy !== 'other'
              return h('div', { style: { marginTop: 8, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 2 } },
                h('div', { style: S.dim }, L.traceTitle),
                h('div', null, L.traceLine(tr2.count, at)),
                shadowMatters
                  ? h('div', { style: S.dim }, L.traceShadow(tr2.shadowedBy))
                  : null,
                tr2.pid
                  ? h('div', { style: Object.assign({}, S.dim, { fontSize: 11 }) },
                      L.tracePid(tr2.pid, st.pid || '?', tr2.fresh !== false))
                  : null,
              )
            })(),

            // ── 两个动作：不重启也能刷新 ──
            h('div', { style: { marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' } },
              // ① 热重载：重挂装配钩子。改了 dist 之后点这个，不用重启 DSH。
              h(Btn, {
                S: S,
                onClick: doReload,
                disabled: reloadBusy,
                title: L.reloadHint,
              }, reloadBusy ? L.reloadBusy : L.reload),
              // ② 立即核验：读会话日志，确认上一次真实请求里有没有契约。
              h(Btn, {
                S: S,
                onClick: doVerify,
                disabled: verifyBusy,
                title: L.verifyHint,
              }, verifyBusy ? L.verifyBusy : L.verify),
            ),

            // 热重载结果
            reloadMsg
              ? h('div', {
                  style: {
                    marginTop: 8, fontSize: 12,
                    color: reloadMsg.ok ? '#28c840' : '#ff5f57',
                  },
                }, reloadMsg.ok ? L.reloadOk : L.reloadFail(reloadMsg.reason || 'unknown'))
              : null,

            // 核验结果
            verifyMsg
              ? h('div', { style: { marginTop: 8, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 2 } },
                  verifyMsg.ok
                    ? h('div', null,
                        L.verifyOk(verifyMsg.chars, verifyMsg.seq),
                        h('span', { style: { marginLeft: 8, color: verifyMsg.hasPersona && verifyMsg.hasAnchor ? '#28c840' : '#ff5f57', fontWeight: 600 } },
                          verifyMsg.hasPersona && verifyMsg.hasAnchor ? L.verifyHit : L.verifyMiss),
                      )
                    : h('div', { style: S.dim }, L.inspectWhy(verifyMsg.reason || 'unknown')),
                  verifyMsg.ok && verifyMsg.saved ? h('div', { style: S.dim }, L.inspectSaved(verifyMsg.saved)) : null,
                )
              : null,
          ),
        ),

        // ── 真实请求：从最后一次实际发出的请求还原 ──
        h(RealRequest, { S: S, L: L, lang: p.lang, tier: tier, refreshKey: p.refreshKey }),

        // ── 文件：目录树 ──
        h(FileTree, { S: S, L: L, lang: p.lang, onReveal: reveal }),
      )
    }

    /**
     * 真实请求卡。
     *
     * 数据来自 inspect 路由：它解压会话日志，取最后一条 system 消息
     * 以及 request/header，所以这里看到的和厂商收到的是同一份东西。
     * 每次应用/切预设后递增 refreshKey，这个组件就会重新拉一遍。
     */
    /**
     * 真实请求面板。
     *
     * 展示的是「最后一条 system + 本轮全部消息 + 工具清单」——
     * 也就是真正发给厂商的那份东西，不是示意图。
     *
     * 每个块都能点开看全文：段落、消息、工具、原始 JSON。
     * 用户自己打的那句话单独高亮，因为那是唯一属于「你」的部分。
     */
    function RealRequest(p) {
      var S = p.S
      var L = p.L
      var stState = useState(null)
      var data = stState[0]
      var setData = stState[1]
      var busyState = useState(false)
      var busy = busyState[0]
      var setBusy = busyState[1]
      /** 哪一块展开着。键名唯一，两个块不会再抢同一个状态。 */
      var openState = useState({})
      var open = openState[0]
      var setOpen = openState[1]
      /** 原始请求全文：按需拉，不跟首屏一起传。 */
      var rawState = useState('')
      var rawText = rawState[0]
      var setRawText = rawState[1]
      var rawBusyState = useState(false)
      var setRawBusy = rawBusyState[1]

      var toggle = function (key) {
        var next = Object.assign({}, open)
        next[key] = !next[key]
        setOpen(next)
        // 展开工具 / 原始请求时才去拉全文 —— 两者都上百 KB，不该跟着首屏一起传。
        if (next[key]) {
          if (key === 'tools' && data && data.ok && !data.toolsJson) {
            call('tools', undefined, L)
              .then(function (j) {
                if (j && j.ok) {
                  var nd = Object.assign({}, data)
                  nd.toolsJson = j.json
                  nd.savedTools = j.saved
                  setData(nd)
                }
              })
              .catch(function () {})
          }
          if (key === 'raw' && !rawText) {
            setRawBusy(true)
            call('raw', undefined, L)
              .then(function (j) {
                if (j && j.ok) setRawText(j.json)
                else setRawText('')
              })
              .catch(function () { setRawText('') })
              .then(function () { setRawBusy(false) })
          }
        }
      }
      var isOpen = function (key) { return Boolean(open[key]) }

      var refresh = useCallback(function () {
        setBusy(true)
        call('inspect', undefined, L)
          .then(function (j) { setData(j) })
          .catch(function (e) { setData({ ok: false, reason: String(e.message || e) }) })
          .then(function () { setBusy(false) })
      }, [L])

      useEffect(function () { refresh() }, [refresh, p.refreshKey, p.tier])

      // 来源徽标的颜色
      var tagColor = function (from) {
        if (from === 'sashimi') return '#4f8cff'
        if (from === 'preset') return '#febc2e'
        if (from === 'harness') return '#8b8b8b'
        if (from === 'tool') return '#28c840'
        return '#6b6b6b'
      }
      var tagName = function (from) {
        if (from === 'sashimi') return L.reqFromSashimi
        if (from === 'preset') return L.reqFromPreset
        if (from === 'harness') return L.reqFromHarness
        if (from === 'tool') return L.reqFromTool
        return L.reqFromOther
      }
      // 消息来源的颜色：你=蓝，DSH注入=灰，记忆=紫，工具=绿
      var msgColor = function (origin) {
        if (origin === 'you') return '#4f8cff'
        if (origin === 'memory') return '#a06cff'
        if (origin === 'tool') return '#28c840'
        if (origin === 'assistant') return '#8b8b8b'
        return '#6b6b6b'
      }
      var msgLabel = function (m) {
        if (m.origin === 'you') return L.msgYou
        if (m.origin === 'memory') return L.msgMemory
        if (m.origin === 'dsh-reminder') return L.msgReminder
        if (m.origin === 'dsh-time') return L.msgTime
        if (m.origin === 'dsh-spine') return L.msgSpine
        if (m.origin === 'dsh-instructions') return L.msgInstructions
        if (m.origin === 'dsh-runtime') return L.msgRuntime
        if (m.origin === 'dsh-skills') return L.msgSkills
        if (m.origin === 'tool') return L.msgTool
        if (m.origin === 'assistant') return L.msgAssistant
        if (m.origin === 'developer') return L.msgDeveloper
        return L.reqFromOther
      }
      var kb = function (b) { return (b / 1024).toFixed(1) }

      // 折叠块：统一的标题行 + 展开区
      var Fold = function (props) {
        var on = isOpen(props.k)
        return h('div', { style: { borderTop: '1px solid rgba(255,255,255,0.06)' } },
          h('div', {
            style: { display: 'flex', alignItems: 'center', gap: 8, padding: '7px 0', cursor: 'pointer', userSelect: 'none' },
            onClick: function () { toggle(props.k) },
          },
            h('span', { style: { opacity: 0.5, width: 12, flex: '0 0 auto' } }, on ? '▾' : '▸'),
            h('span', { style: { fontWeight: 600, fontSize: 12 } }, props.title),
            h('span', { style: Object.assign({}, S.dim, { fontSize: 12 }) }, props.meta || ''),
            h('span', { style: S.grow }),
            props.right || null,
          ),
          on ? h('div', { style: { paddingBottom: 8 } }, props.children) : null,
        )
      }

      var Pre = function (props) {
        return h('div', {
          style: {
            maxHeight: props.max || 420, overflowY: 'auto', marginTop: 4,
            padding: 10, background: 'rgba(0,0,0,0.28)', borderRadius: 4,
            fontFamily: 'ui-monospace, monospace', fontSize: 11,
            whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.55,
          },
        }, props.text)
      }

      return h(
        'div',
        { style: S.card },
        h('div', { style: S.cardHead },
          h('div', { style: S.cardTitle }, L.reqTitle),
          h(Btn, { S: S, onClick: refresh, disabled: busy }, busy ? L.inspectBusy : L.refresh),
        ),
        h('div', { style: Object.assign({}, S.cardBody, { paddingTop: 8 }) },
          h('div', { style: Object.assign({}, S.dim, { marginBottom: 8 }) }, L.reqSub),

          !data ? h('div', { style: S.dim }, L.inspectBusy) : null,
          data && !data.ok ? h('div', { style: { color: '#ff5f57', fontSize: 12 } }, L.inspectWhy(data.reason || 'unknown')) : null,

          data && data.ok ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },

            // ── 请求头 ──
            (function () {
              var c = data.config || {}
              var ct = data.context || {}
              if (!c.provider && !c.model) return null
              return h('div', { style: { fontSize: 12, lineHeight: 1.75, marginBottom: 6 } },
                h('div', { style: { fontFamily: 'ui-monospace, monospace' } },
                  L.reqMeta(c.provider || '?', c.model || '?', c.maxTokens || '?')),
                c.reasoningEffort ? h('div', { style: S.dim }, L.reqEffort(c.reasoningEffort)) : null,
                ct.contextWindow ? h('div', { style: S.dim }, L.reqContext(ct.contextWindow)) : null,
                h('div', { style: S.dim }, L.reqSnaps(data.snapshots, data.seq)),
              )
            })(),

            // ── 用户说的那句话（单独高亮，回答「hello 在哪」）──
            data.userSaid
              ? h('div', {
                  style: {
                    margin: '4px 0 8px', padding: '8px 10px', borderRadius: 5,
                    background: 'rgba(79,140,255,0.10)', borderLeft: '3px solid #4f8cff',
                  },
                },
                  h('div', { style: { fontSize: 11, opacity: 0.7, marginBottom: 3 } }, L.reqYouSaid),
                  h('div', { style: { fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 160, overflowY: 'auto' } },
                    data.userSaid.length > 600 ? data.userSaid.slice(0, 600) + ' …' : data.userSaid),
                )
              : null,

            // ── system（可展开全文）──
            h(Fold, {
              S: S, k: 'sys', title: L.reqSysBlock,
              meta: L.inspectOk(data.chars) + (data.hasPersona && data.hasAnchor ? ' · ' + L.effLive : ' · ' + L.inspectMiss),
              right: h('span', {
                style: { fontSize: 11, color: data.hasPersona && data.hasAnchor ? '#28c840' : '#ff5f57', fontWeight: 600 },
              }, data.hasPersona && data.hasAnchor ? '● ' + L.effLive : '○ ' + L.inspectMiss),
            },
              // 分层组成（来自运行时钩子，最精确）。每条都能点开看全文。
              (function () {
                var secs = data.sections || []
                if (!secs.length) return h('div', { style: S.dim }, L.reqNoSections)
                return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 8 } },
                  secs.map(function (s, i) {
                    var k = 'sec' + i
                    var on = isOpen(k)
                    var total = (s.full || s.head || '').length
                    return h('div', {
                      key: k,
                      style: {
                        borderRadius: 3,
                        background: s.from === 'sashimi' ? 'rgba(79,140,255,0.10)' : 'rgba(255,255,255,0.025)',
                        borderLeft: '2px solid ' + tagColor(s.from),
                      },
                    },
                      h('div', {
                        style: { display: 'flex', alignItems: 'baseline', gap: 7, padding: '3px 8px', cursor: 'pointer', fontSize: 11 },
                        onClick: function () { toggle(k) },
                      },
                        h('span', { style: { opacity: 0.4, width: 10, flex: '0 0 auto' } }, on ? '▾' : '▸'),
                        h('span', { style: { color: tagColor(s.from), fontWeight: 600, flex: '0 0 auto', minWidth: 50 } }, tagName(s.from)),
                        h('span', { style: { fontFamily: 'ui-monospace, monospace', flex: '0 0 auto', opacity: 0.8 } }, s.name),
                        h('span', { style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', opacity: 0.45 } },
                          on ? '' : String(s.head || '').replace(/\s+/g, ' ').slice(0, 56)),
                        s.truncated ? h('span', { style: { color: '#febc2e', flex: '0 0 auto', fontSize: 10 } }, L.reqTruncated) : null,
                        h('span', { style: { flex: '0 0 auto', opacity: 0.5, fontFamily: 'ui-monospace, monospace' } }, s.bytes + 'B'),
                      ),
                      on
                        ? h('div', { style: { padding: '0 8px 6px' } },
                            // 来源指向哪个文件，摊开来看得清楚
                            h('div', { style: Object.assign({}, S.dim, { fontSize: 11, marginBottom: 3 }) },
                              L.reqSectionFrom(s.origin || '')),
                            h(Pre, { text: s.full || s.head || '', max: 480 }),
                          )
                        : null,
                    )
                  }),
                )
              })(),
              h('div', { style: Object.assign({}, S.dim, { fontSize: 11, marginBottom: 2 }) }, L.reqSysFull),
              h(Pre, { text: data.text || '', max: 360 }),
            ),

            // ── 本轮消息序列（hello 在这里），按轮次分组 ──
            (function () {
              var all = data.messages || []
              // 消息可能上千条（工具结果占绝大多数）。默认只看「有信息量的」：
              // system、你打的、DSH 注入的；工具与回复折叠成计数。
              var onlyKey = open.msgFilter !== false
              var shown = onlyKey
                ? all.filter(function (m) {
                    return m.origin !== 'tool' && m.origin !== 'assistant'
                  })
                : all
              var hidden = all.length - shown.length

              // 按 turn 分组。system 单独一节，其余按轮。
              var groups = []
              var byTurn = {}
              shown.forEach(function (m) {
                var t = m.turn || 0
                if (!byTurn[t]) {
                  byTurn[t] = { turn: t, msgs: [], bytes: 0 }
                  groups.push(byTurn[t])
                }
                byTurn[t].msgs.push(m)
                byTurn[t].bytes += m.bytes
              })
              groups.sort(function (a, b) { return a.turn - b.turn })

              return h(Fold, {
                S: S, k: 'msgs', title: L.reqMessages,
                meta: L.reqMsgCount(all.length) + (groups.length > 1 ? ' · ' + L.reqTurnCount(groups.length) : ''),
                right: h(Btn, {
                  S: S,
                  onClick: function (e) {
                    if (e && e.stopPropagation) e.stopPropagation()
                    var next = Object.assign({}, open)
                    next.msgFilter = !onlyKey
                    setOpen(next)
                  },
                }, onlyKey ? L.reqMsgAll : L.reqMsgKeyOnly),
              },
                h('div', { style: Object.assign({}, S.dim, { fontSize: 11, marginBottom: 6 }) }, L.reqMsgHint),
                hidden > 0
                  ? h('div', { style: Object.assign({}, S.dim, { fontSize: 11, marginBottom: 6 }) },
                      L.reqMsgHidden(hidden))
                  : null,
                h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 520, overflowY: 'auto' } },
                  groups.map(function (g) {
                    var gk = 'turn' + g.turn
                    var gon = open[gk] !== false
                    var label = g.turn === 0 ? L.reqTurnSystem : L.reqTurnN(g.turn)
                    return h('div', { key: gk },
                      // 轮次标题（可折叠）
                      h('div', {
                        style: {
                          display: 'flex', alignItems: 'baseline', gap: 8, cursor: 'pointer',
                          padding: '3px 0', borderBottom: '1px solid rgba(255,255,255,0.07)',
                          marginBottom: 3, userSelect: 'none',
                        },
                        onClick: function () {
                          var next = Object.assign({}, open)
                          next[gk] = gon ? false : true
                          setOpen(next)
                        },
                      },
                        h('span', { style: { opacity: 0.45, width: 10 } }, gon ? '▾' : '▸'),
                        h('span', { style: { fontWeight: 600, fontSize: 11, opacity: 0.9 } }, label),
                        h('span', { style: Object.assign({}, S.dim, { fontSize: 11 }) },
                          L.reqTurnMeta(g.msgs.length, (g.bytes / 1024).toFixed(1))),
                      ),
                      gon
                        ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 } },
                            g.msgs.map(function (m) {
                              var k = 'm' + m.i
                              var on = isOpen(k)
                              var mine = m.origin === 'you'
                              return h('div', {
                                key: k,
                                style: {
                                  borderRadius: 3,
                                  background: mine ? 'rgba(79,140,255,0.10)' : 'rgba(255,255,255,0.025)',
                                  borderLeft: '2px solid ' + msgColor(m.origin),
                                },
                              },
                                h('div', {
                                  style: { display: 'flex', alignItems: 'baseline', gap: 7, padding: '3px 8px', cursor: 'pointer', fontSize: 11 },
                                  onClick: function () { toggle(k) },
                                },
                                  h('span', { style: { opacity: 0.4, width: 10, flex: '0 0 auto' } }, on ? '▾' : '▸'),
                                  h('span', { style: { opacity: 0.45, flex: '0 0 auto', minWidth: 22, fontFamily: 'ui-monospace, monospace' } }, '#' + m.i),
                                  h('span', { style: { color: msgColor(m.origin), fontWeight: 600, flex: '0 0 auto', minWidth: 56 } }, msgLabel(m)),
                                  m.step ? h('span', { style: { opacity: 0.35, flex: '0 0 auto', fontSize: 10 } }, 's' + m.step) : null,
                                  h('span', { style: { opacity: 0.45, flex: '0 0 auto', fontFamily: 'ui-monospace, monospace' } }, m.role),
                                  h('span', { style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', opacity: 0.55 } },
                                    String(m.head || '').replace(/\s+/g, ' ').slice(0, 56)),
                                  h('span', { style: { opacity: 0.4, flex: '0 0 auto', fontFamily: 'ui-monospace, monospace' } }, m.bytes + 'B'),
                                ),
                                on ? h('div', { style: { padding: '0 8px 6px' } },
                                  (m.attachments || []).length
                                    ? h('div', { style: Object.assign({}, S.dim, { fontSize: 11 }) }, (m.attachments || []).join(' · '))
                                    : null,
                                  h(Pre, { text: m.text || '', max: 320 }),
                                ) : null,
                              )
                            }),
                          )
                        : null,
                    )
                  }),
                ),
              )
            })(),

            // ── 工具 ──
            data.toolCount
              ? h(Fold, {
                  S: S, k: 'tools', title: L.reqTools,
                  meta: L.reqToolsLine(data.toolCount, kb(data.toolBytes)),
                },
                  data.toolsJson
                    ? h('div', null,
                        h('div', { style: Object.assign({}, S.dim, { fontSize: 11, marginBottom: 2 }) },
                          L.reqToolsNames(data.toolCount) + ' · ' + (data.toolNames || []).slice(0, 8).join(', ') + ((data.toolNames || []).length > 8 ? ' …' : '')),
                        h(Pre, { text: data.toolsJson, max: 420 }),
                        data.savedTools ? h('div', { style: Object.assign({}, S.dim, { fontSize: 11, marginTop: 4 }) }, L.inspectSaved(data.savedTools)) : null,
                      )
                    : h('div', { style: S.dim }, L.reqToolsLoad),
                )
              : null,

            // ── 原始请求（程序员看的那种）──
            h(Fold, {
              S: S, k: 'raw', title: L.reqRaw,
              meta: data.rawBytes ? L.reqRawMeta((data.rawBytes / 1024).toFixed(1)) : '',
            },
              h('div', { style: Object.assign({}, S.dim, { fontSize: 11, marginBottom: 2 }) }, L.reqRawHint),
              rawText
                ? h(Pre, { text: rawText, max: 560 })
                : h('div', { style: S.dim }, L.reqLoading),
              data.savedRaw ? h('div', { style: Object.assign({}, S.dim, { fontSize: 11, marginTop: 4 }) }, L.inspectSaved(data.savedRaw)) : null,
            ),
          ) : null,
        ),
      )
    }

    /**
     * 文件目录树。
     *
     * 用等宽字体 + 树形前缀画出来，不做真文件浏览器 —— 只列插件关心的位置。
     * 整行可点（悬停高亮），点一下打开所在目录。
     */
    function FileTree(p) {
      var S = p.S
      var L = p.L
      var stState = useState(null)
      var data = stState[0]
      var setData = stState[1]
      /** 鼠标停在哪一行，用来做悬停反馈。 */
      var hoverState = useState('')
      var hover = hoverState[0]
      var setHover = hoverState[1]

      useEffect(function () {
        call('tree', undefined, L)
          .then(function (j) { setData(j) })
          .catch(function () {})
      }, [L])

      var mono = { fontFamily: 'ui-monospace, monospace', fontSize: 12, lineHeight: 1.75 }

      return h(
        'div',
        { style: S.card },
        h('div', { style: S.cardHead },
          h('div', { style: S.cardTitle }, L.treeTitle),
          h('div', { style: Object.assign({}, S.dim, { fontSize: 11 }) }, L.treeHint),
        ),
        h('div', { style: Object.assign({}, S.cardBody, { paddingTop: 10 }) },
          !data ? h('div', { style: S.dim }, L.loading) : null,
          data
            ? h('div', { style: mono },
                (data.items || []).map(function (grp, gi) {
                  var last = gi === data.items.length - 1
                  return h('div', { key: grp.group, style: { marginBottom: last ? 0 : 10 } },
                    h('div', { style: { opacity: 0.6 } }, (last ? '└── ' : '├── ') + grp.label + '/'),
                    (grp.nodes || []).map(function (n, ni) {
                      var lastNode = ni === grp.nodes.length - 1
                      var pad = last ? '    ' : '│   '
                      var on = hover === n.path
                      return h('div', {
                        key: n.path,
                        title: n.path + '\n' + L.treeClickHint,
                        style: {
                          display: 'flex', alignItems: 'baseline', gap: 6,
                          cursor: 'pointer',
                          // 悬停整行高亮 + 左侧亮条，给点击一个明确的「我在这里」反馈
                          background: on ? 'rgba(79,140,255,0.13)' : 'transparent',
                          borderLeft: '2px solid ' + (on ? '#4f8cff' : 'transparent'),
                          paddingLeft: 4, marginLeft: -6,
                          borderRadius: 3,
                          transition: 'background 90ms linear',
                        },
                        onMouseEnter: function () { setHover(n.path) },
                        onMouseLeave: function () { setHover('') },
                        onClick: function () { p.onReveal(n.path) },
                      },
                        h('span', { style: { whiteSpace: 'pre', opacity: 0.5 } },
                          pad + (lastNode ? '└── ' : '├── ') + n.name + (n.kind === 'dir' ? '/' : '')),
                        n.bytes !== undefined
                          ? h('span', { style: { opacity: 0.45, flex: '0 0 auto' } }, String(n.bytes) + 'B')
                          : null,
                        h('span', { style: { flex: 1 } }),
                        !n.exists ? h('span', { style: { color: '#ff5f57', flex: '0 0 auto' } }, '✗') : null,
                        // 悬停时才显示「打开」，平时留白，不抢视线
                        h('span', {
                          style: {
                            flex: '0 0 auto', opacity: on ? 0.9 : 0,
                            color: '#4f8cff', fontSize: 11,
                            transition: 'opacity 90ms linear',
                          },
                        }, L.treeOpen + ' →'),
                      )
                    }),
                  )
                }),
              )
            : null,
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
    /**
     * 「已提交」的基准值，用于脏检查。
     *
     * 模型三项必须用 st.model（盘上受管块的真实值），不能用 st.config ——
     * 后者是插件自己的 Schema 默认值，永远是空串。用它当基准的话，
     * 一打开面板就会因为「空 vs 有值」而显示成「未保存」。
     */
    function committedOf(st) {
      if (!st || !st.config) return null
      var out = {}
      for (var k in st.config) out[k] = st.config[k]
      if (st.model) {
        out.modelProvider = st.model.provider || ''
        out.modelName = st.model.model || ''
        out.modelReasoningEffort = st.model.reasoningEffort || ''
      }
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
      /** 模型下拉框的选项：provider / 各 provider 的模型 / effort。 */
      var choicesState = useState(null)
      var choices = choicesState[0]
      var setChoices = choicesState[1]

      /** 拉模型清单。`provider` 非空时额外拉该 provider 的模型。 */
      var loadChoices = useCallback(function (provider) {
        var q = 'models' + (provider ? '?provider=' + encodeURIComponent(provider) : '')
        call(q, undefined, L)
          .then(function (j) { setChoices(j) })
          .catch(function () { /* 拿不到就保持文本框兜底 */ })
      }, [L])

      // 首次挂载拉一次（含当前 provider 的模型）
      useEffect(function () {
        loadChoices(String((st && st.model ? st.model.provider : '') || ''))
      }, [loadChoices, st && st.model ? st.model.provider : ''])

      /** 换了 provider：把 model 清空，再拉新 provider 的清单。 */
      function onProviderChange(nextProvider) {
        var next = Object.assign({}, draft || (st ? st.config : {}))
        next.modelProvider = nextProvider
        next.modelName = ''
        next.modelReasoningEffort = ''
        setDraft(next)
        setMsg(null)
        loadChoices(nextProvider)
      }

      /** 换了 model：重新拉一次，让 effortsByModel 覆盖到新模型。 */
      function onModelChange(nextModel) {
        var prov = String((draft || (st ? st.config : {})).modelProvider || '')
        if (!prov || !nextModel) return
        loadChoices(prov)
      }

      // base 优先用盘上真实值（st.model），它才是受管块里 agent-default-model 的内容；
      // st.config 是插件自己的 Schema 默认值，模型三项通常是空的。
      var base = draft || (function () {
        var c = Object.assign({}, st ? st.config : {})
        if (st && st.model) {
          c.modelProvider = st.model.provider || c.modelProvider
          c.modelName = st.model.model || c.modelName
          c.modelReasoningEffort = st.model.reasoningEffort || c.modelReasoningEffort
        }
        return c
      })()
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
          } else if (f.kind === 'providerSelect') {
            // provider：从宿主注册的清单里选；清单外可切「自定义」手填
            //
            // 注意用 choices（组件级 state），不是 p.choices ——
            // 这里的 p 是 TuneTab 的 props，而 `f` 才是字段定义，
            // 之前误写成 p.choices 时它永远是 undefined，下拉只剩「自定义」一项。
            var provs = (choices && choices.providers) || []
            var customProv = provs.length > 0 && !provs.some(function (x) { return x.id === String(val || '') })
            control = h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
              h(
                'select',
                {
                  style: Object.assign({}, S.select, dirty ? { borderColor: 'var(--dsw-alias-state-warn-primary)' } : null),
                  value: customProv ? '__custom__' : String(val == null ? '' : val),
                  onChange: function (e) {
                    var v = e.target.value
                    if (v === '__custom__') {
                      // 切到自定义时保留现值的「非清单」形态，用户再改
                      set(f.k, String(val || ''))
                    } else {
                      set(f.k, v)
                      // 换 provider：把 model 清空，让下面重新按新 provider 拉清单
                      if (p.onProviderChange) p.onProviderChange(v)
                    }
                  },
                },
                provs.length === 0
                  ? h('option', { value: '__custom__' }, L.modelCustom)
                  : null,
                provs.map(function (x) {
                  return h('option', { key: x.id, value: x.id }, x.name === x.id ? x.id : x.name + ' · ' + x.id)
                }),
                h('option', { value: '__custom__' }, L.modelCustom),
              ),
              customProv || provs.length === 0
                ? h('input', {
                    style: Object.assign({}, S.input, { width: 240, fontFamily: UI_FONT }),
                    type: 'text',
                    placeholder: L.modelProviderPlaceholder,
                    value: String(val == null ? '' : val),
                    onChange: function (e) { set(f.k, e.target.value) },
                  })
                : null,
              h('div', { style: Object.assign({}, S.dim, { fontSize: 11 }) },
                provs.length > 1
                  ? L.modelProviderHint(provs.length)
                  : L.modelProviderEmpty),
            )
          } else if (f.kind === 'modelSelect') {
            // model：按当前 provider 取清单
            var provNow = String((base.modelProvider || ''))
            var ms = (choices && choices.models && choices.models[provNow]) || []
            var customModel = ms.length > 0 && !ms.some(function (x) { return x.id === String(val || '') })
            control = h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
              h(
                'select',
                {
                  style: Object.assign({}, S.select, dirty ? { borderColor: 'var(--dsw-alias-state-warn-primary)' } : null),
                  value: customModel ? '__custom__' : String(val == null ? '' : val),
                  onChange: function (e) {
                    var v = e.target.value
                    if (v !== '__custom__') set(f.k, v)
                    // 换模型后 effort 清单可能不同（不同模型支持的档位不一样）
                    if (p.onModelChange) p.onModelChange(v)
                  },
                },
                ms.length === 0
                  ? h('option', { value: '__custom__' }, L.modelPickProvider)
                  : null,
                ms.map(function (x) {
                  return h('option', { key: x.id, value: x.id },
                    x.name === x.id ? x.id : x.name + ' · ' + x.id)
                }),
                h('option', { value: '__custom__' }, L.modelCustom),
              ),
              customModel || ms.length === 0
                ? h('input', {
                    style: Object.assign({}, S.input, { width: 260, fontFamily: UI_FONT }),
                    type: 'text',
                    placeholder: L.modelNamePlaceholder,
                    value: String(val == null ? '' : val),
                    onChange: function (e) { set(f.k, e.target.value) },
                  })
                : null,
            )
          } else if (f.kind === 'effortSelect') {
            // effort：优先用宿主给出的「该模型真实支持的」清单。
            // 宿主没给（通道不支持 / 解析失败）才退回内置候选。
            var curEff = String(val == null ? '' : val)
            var provSel = String(base.modelProvider || '')
            var modelSel = String(base.modelName || '')
            var exact = choices && choices.effortsByModel
              ? choices.effortsByModel[provSel + '/' + modelSel]
              : null
            var allEff = (exact && exact.length ? exact : ((choices && choices.efforts) || [])).slice()
            // 当前值不在清单里也要保留一项，否则选中状态会掉
            if (curEff && allEff.indexOf(curEff) === -1) allEff.push(curEff)
            var hasExact = Boolean(exact && exact.length)
            control = h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
              h(
                'select',
                {
                  style: Object.assign({}, S.select, dirty ? { borderColor: 'var(--dsw-alias-state-warn-primary)' } : null),
                  value: curEff,
                  onChange: function (e) { set(f.k, e.target.value) },
                },
                h('option', { value: '' }, L.modelEffortDefault),
                allEff.map(function (o) {
                  return h('option', { key: o, value: o }, o)
                }),
              ),
              h('div', { style: Object.assign({}, S.dim, { fontSize: 11 }) },
                hasExact ? L.modelEffortFromHost : L.modelEffortFallback),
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
      // 应用/切预设/回滚之后递增，让「真实请求」卡重新拉一遍数据。
      var rkState = useState(0)
      var refreshKey = rkState[0]
      var bumpRefresh = rkState[1]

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

      /**
       * 切回这个页面时重新拉一次状态。
       *
       * 装配发生在模型请求路径上，面板开着不动的时候 state 不会自己更新。
       * 之前的表现就是：DSH 重启过、钩子跑了十几次，面板还停在重启前的
       * 那条 trace 上，显示「已写入·尚未生效」，而 API 明明是 live。
       *
       * 面板是侧栏里的一个 iframe/webview，切标签页时 visibilitychange 会触发。
       */
      useEffect(
        function () {
          function onVisible() {
            if (!document.hidden) refresh()
          }
          document.addEventListener('visibilitychange', onVisible)
          window.addEventListener('focus', onVisible)
          return function () {
            document.removeEventListener('visibilitychange', onVisible)
            window.removeEventListener('focus', onVisible)
          }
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
              bumpRefresh(function (n) { return n + 1 })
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
            bumpRefresh(function (n) { return n + 1 })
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
      if (tab === 0) body = h(Overview, { st: st, S: S, L: L, lang: lang, tier: tier, preset: presetId, presetName: presetName, onSwitch: doSwitch, switching: acting, onGoto: setTab, refreshKey: refreshKey, onRefresh: refresh })
      else if (tab === 1) body = h(ContractTab, { st: st, S: S, L: L, lang: lang, preset: presetId, onSaved: function () { bumpRefresh(function (n) { return n + 1 }); return refresh() }, onPresetChanged: function () { bumpRefresh(function (n) { return n + 1 }); return refresh() } })
      else body = h(TuneTab, { st: st, S: S, L: L, lang: lang, onApplied: function () { bumpRefresh(function (n) { return n + 1 }); return refresh() } })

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





















