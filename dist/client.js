/**
 * dsh-sashimi · Client 半边
 *
 * 手写 lazy-CJS bundle：宿主用 window.__ModuleLoader__.load 装载，
 * factory 返回 cordis 插件（inject + apply）。
 *
 * 不经 tsc：这个文件是浏览器产物，不能含 import/export 语法。
 * 构建脚本 build-client.mjs 只做一次语法检查后原样拷进 dist/。
 *
 * 三个页签：总览 / 契约正文 / 参数。
 * 样式只走宿主 --dsw-alias-* token，明暗主题自动跟随。
 */
window.__ModuleLoader__.load({
  id: 'dsh-sashimi',
  factory: function (require) {
    var React = require('react')
    var h = React.createElement
    var useState = React.useState
    var useEffect = React.useEffect
    var useCallback = React.useCallback

    var API = '/sashimi/api'
    var PANEL_ID = 'sashimi'

    function api(name, init) {
      return fetch(API + '/' + name, init).then(function (r) {
        return r.json().then(function (j) {
          if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status)
          return j
        })
      })
    }

    function styles() {
      return {
        page: {
          height: '100%',
          overflow: 'auto',
          padding: '28px 32px 40px',
          color: 'var(--dsw-alias-text-primary)',
          background: 'var(--dsw-alias-bg-base)',
          fontSize: 13,
          lineHeight: 1.6,
        },
        head: { marginBottom: 20 },
        title: { fontSize: 17, fontWeight: 600, margin: 0, marginBottom: 4 },
        sub: { color: 'var(--dsw-alias-text-secondary)', fontSize: 12 },
        tabs: {
          display: 'flex',
          gap: 4,
          borderBottom: '1px solid var(--dsw-alias-border-subtle)',
          marginBottom: 20,
        },
        tab: function (on) {
          return {
            padding: '8px 14px',
            cursor: 'pointer',
            border: 'none',
            background: 'none',
            color: on ? 'var(--dsw-alias-text-primary)' : 'var(--dsw-alias-text-secondary)',
            borderBottom: on ? '2px solid var(--dsw-alias-accent-primary)' : '2px solid transparent',
            fontSize: 13,
            fontWeight: on ? 600 : 400,
            fontFamily: 'inherit',
          }
        },
        card: {
          border: '1px solid var(--dsw-alias-border-subtle)',
          borderRadius: 8,
          padding: '16px 18px',
          marginBottom: 14,
          background: 'var(--dsw-alias-bg-elevated)',
        },
        cardHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
        cardTitle: { fontSize: 13, fontWeight: 600 },
        grid: { display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px', fontSize: 12 },
        k: { color: 'var(--dsw-alias-text-secondary)' },
        v: { fontFamily: 'ui-monospace, monospace', fontSize: 12 },
        btn: function (primary) {
          return {
            padding: '6px 14px',
            borderRadius: 6,
            border: '1px solid ' + (primary ? 'transparent' : 'var(--dsw-alias-border-subtle)'),
            background: primary ? 'var(--dsw-alias-accent-primary)' : 'transparent',
            color: primary ? 'var(--dsw-alias-text-on-accent)' : 'var(--dsw-alias-text-primary)',
            cursor: 'pointer',
            fontSize: 12,
            fontFamily: 'inherit',
          }
        },
        row: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
        editor: {
          width: '100%',
          minHeight: 420,
          padding: 12,
          borderRadius: 6,
          border: '1px solid var(--dsw-alias-border-subtle)',
          background: 'var(--dsw-alias-bg-base)',
          color: 'var(--dsw-alias-text-primary)',
          fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
          fontSize: 12,
          lineHeight: 1.55,
          resize: 'vertical',
          boxSizing: 'border-box',
        },
        badge: function (ok) {
          return {
            display: 'inline-block',
            padding: '1px 8px',
            borderRadius: 10,
            fontSize: 11,
            background: ok ? 'var(--dsw-alias-accent-soft)' : 'var(--dsw-alias-bg-hover)',
            color: ok ? 'var(--dsw-alias-accent-primary)' : 'var(--dsw-alias-text-secondary)',
          }
        },
        input: {
          padding: '5px 10px',
          borderRadius: 6,
          border: '1px solid var(--dsw-alias-border-subtle)',
          background: 'var(--dsw-alias-bg-base)',
          color: 'var(--dsw-alias-text-primary)',
          fontSize: 12,
          fontFamily: 'ui-monospace, monospace',
          width: 130,
        },
        hint: { color: 'var(--dsw-alias-text-secondary)', fontSize: 11, marginTop: 4 },
        msg: function (tone) {
          return {
            padding: '8px 12px',
            borderRadius: 6,
            fontSize: 12,
            marginTop: 10,
            background: tone === 'err' ? 'var(--dsw-alias-danger-soft)' : 'var(--dsw-alias-accent-soft)',
            color: tone === 'err' ? 'var(--dsw-alias-danger-primary)' : 'var(--dsw-alias-accent-primary)',
          }
        },
      }
    }

    function Overview(props) {
      var st = props.st
      var S = props.S
      if (!st) return h('div', { style: S.sub }, '加载中…')
      var rows = []
      rows.push(h('span', { key: 'p1', style: S.k }, '当前 profile'))
      rows.push(h('span', { key: 'p2', style: S.v }, st.profile))
      rows.push(h('span', { key: 'f1', style: S.k }, '配置文件'))
      rows.push(
        h(
          'span',
          { key: 'f2', style: S.v },
          st.patchExists ? st.patchFile + ' (' + Math.round(st.patchBytes / 1024) + ' KB)' : '缺失',
        ),
      )
      rows.push(h('span', { key: 'a1', style: S.k }, '注入状态'))
      rows.push(
        h('span', { key: 'a2' }, h('span', { style: S.badge(Boolean(st.applied)) }, st.applied ? '已生效' : '未应用')),
      )

      var crows = []
      st.contract.forEach(function (c) {
        crows.push(h('span', { key: c.key + 'k', style: S.k }, c.label + ' (order ' + c.order + ')'))
        crows.push(
          h(
            'span',
            { key: c.key + 'v', style: S.v },
            c.exists ? c.bytes + ' B · ' + c.lines + ' 行' : '缺失',
          ),
        )
      })
      crows.push(h('span', { key: 't1', style: S.k }, '生效合计'))
      crows.push(h('span', { key: 't2', style: S.v }, st.effective.totalBytes + ' B'))

      return h(
        'div',
        null,
        h(
          'div',
          { style: S.card },
          h('div', { style: S.cardHead }, h('div', { style: S.cardTitle }, '运行状态')),
          h('div', { style: S.grid }, rows),
        ),
        h(
          'div',
          { style: S.card },
          h('div', { style: S.cardHead }, h('div', { style: S.cardTitle }, '契约体量')),
          h('div', { style: S.grid }, crows),
          h(
            'div',
            { style: S.hint },
            '头部 ' + st.effective.prefixBytes + ' B (order 0) + 尾部 ' + st.effective.suffixBytes + ' B (order 10200)',
          ),
        ),
      )
    }

    function ContractTab(props) {
      var st = props.st
      var S = props.S
      var onSaved = props.onSaved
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

      var load = useCallback(function (rel) {
        setBusy(true)
        setMsg(null)
        api('file?rel=' + encodeURIComponent(rel))
          .then(function (j) {
            setText(j.text)
            setOrig(j.text)
          })
          .catch(function (e) {
            setMsg({ tone: 'err', text: String(e.message || e) })
          })
          .then(function () {
            setBusy(false)
          })
      }, [])

      useEffect(
        function () {
          load(sel)
        },
        [sel, load],
      )

      var dirty = text !== orig

      function save() {
        setBusy(true)
        setMsg(null)
        api('write', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ rel: sel, text: text }),
        })
          .then(function (j) {
            setOrig(text)
            setMsg({ tone: 'ok', text: '已保存 ' + j.bytes + ' B' + (j.backup ? '，旧版已备份' : '') })
            if (onSaved) onSaved()
          })
          .catch(function (e) {
            setMsg({ tone: 'err', text: String(e.message || e) })
          })
          .then(function () {
            setBusy(false)
          })
      }

      var tabs = (st ? st.contract : []).map(function (c) {
        return h(
          'button',
          { key: c.key, style: S.tab(sel === c.rel), onClick: function () { setSel(c.rel) } },
          c.label + ' · ' + c.bytes + ' B',
        )
      })

      var byteLen = new TextEncoder().encode(text).length

      return h(
        'div',
        null,
        h('div', { style: Object.assign({}, S.row, { marginBottom: 12 }) }, tabs),
        h('textarea', {
          style: S.editor,
          value: text,
          spellCheck: false,
          onChange: function (e) { setText(e.target.value) },
        }),
        h(
          'div',
          { style: Object.assign({}, S.row, { marginTop: 12 }) },
          h(
            'button',
            { style: S.btn(true), onClick: save, disabled: busy || !dirty },
            dirty ? '保存' : '无改动',
          ),
          h(
            'button',
            { style: S.btn(false), onClick: function () { setText(orig) }, disabled: !dirty },
            '撤销改动',
          ),
          h('span', { style: S.hint }, text.length + ' 字符 · ' + byteLen + ' 字节'),
        ),
        msg ? h('div', { style: S.msg(msg.tone) }, msg.text) : null,
      )
    }

    var FIELDS = [
      { g: '权限', k: 'sandbox', label: '沙箱', options: ['danger-full-access', 'workspace-write', 'read-only'] },
      { g: '权限', k: 'approval', label: '审批', options: ['never', 'ask'] },
      { g: '身份', k: 'userName', label: '称呼', text: true },
      { g: '工具限额', k: 'readLimit', label: 'read 行数', num: true },
      { g: '工具限额', k: 'readMaxBytes', label: 'read 字节', num: true },
      { g: '工具限额', k: 'globMaxResults', label: 'glob 结果', num: true },
      { g: '工具限额', k: 'grepMaxMatches', label: 'grep 匹配', num: true },
      { g: '工具限额', k: 'searchMaxResults', label: '搜索条数', num: true },
      { g: '工具限额', k: 'fetchMaxOutputChars', label: 'fetch 字符', num: true },
      { g: '工具限额', k: 'instructionsMaxBytes', label: '规则字节', num: true },
      { g: '运行时', k: 'bashTimeoutMs', label: '命令超时 ms', num: true },
      { g: '运行时', k: 'maxOutputBytes', label: '单流输出字节', num: true },
      { g: '运行时', k: 'maxInlineTokens', label: '内联 token', num: true },
    ]

    function ParamsTab(props) {
      var st = props.st
      var S = props.S
      var onApply = props.onApply
      var busyState = useState(false)
      var busy = busyState[0]
      var setBusy = busyState[1]
      var msgState = useState(null)
      var msg = msgState[0]
      var setMsg = msgState[1]

      if (!st) return h('div', { style: S.sub }, '加载中…')
      var cfg = st.config

      function apply() {
        setBusy(true)
        setMsg(null)
        api('apply', { method: 'POST' })
          .then(function (j) {
            setMsg({
              tone: 'ok',
              text: '已写入 ' + Math.round(j.afterBytes / 1024) + ' KB，备份已生成。重启 DSH 生效。',
            })
            if (onApply) onApply()
          })
          .catch(function (e) {
            setMsg({ tone: 'err', text: String(e.message || e) })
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
        var cells = []
        FIELDS.filter(function (f) { return f.g === g }).forEach(function (f) {
          cells.push(h('span', { key: f.k + 'l', style: S.k }, f.label))
          if (f.options) {
            cells.push(
              h(
                'select',
                { key: f.k, style: S.input, value: String(cfg[f.k] || ''), disabled: true },
                f.options.map(function (o) {
                  return h('option', { key: o, value: o }, o)
                }),
              ),
            )
          } else {
            cells.push(
              h('input', { key: f.k, style: S.input, type: f.num ? 'number' : 'text', value: String(cfg[f.k]), readOnly: true }),
            )
          }
        })
        return h(
          'div',
          { key: g, style: S.card },
          h('div', { style: S.cardHead }, h('div', { style: S.cardTitle }, g)),
          h('div', { style: S.grid }, cells),
        )
      })

      return h(
        'div',
        null,
        h(
          'div',
          { style: Object.assign({}, S.card, { background: 'transparent' }) },
          h(
            'div',
            { style: S.hint },
            '这些值来自 cordis.patch.yml 里本插件那一行的 config。要改请改配置文件，或在下方点「应用到 DSH」把当前契约与默认参数重写一遍。',
          ),
        ),
        cards,
        h(
          'div',
          { style: S.row },
          h('button', { style: S.btn(true), onClick: apply, disabled: busy }, busy ? '写入中…' : '应用到 DSH'),
          h('span', { style: S.hint }, '写入后需从托盘退出 DSH 再启动才生效'),
        ),
        msg ? h('div', { style: S.msg(msg.tone) }, msg.text) : null,
      )
    }

    function Panel() {
      var S = styles()
      var stState = useState(null)
      var st = stState[0]
      var setSt = stState[1]
      var errState = useState(null)
      var err = errState[0]
      var setErr = errState[1]
      var tabState = useState('overview')
      var tab = tabState[0]
      var setTab = tabState[1]

      var refresh = useCallback(function () {
        api('state')
          .then(function (j) {
            setSt(j.state)
            setErr(null)
          })
          .catch(function (e) {
            setErr(String(e.message || e))
          })
      }, [])

      useEffect(
        function () {
          refresh()
        },
        [refresh],
      )

      var defs = [
        ['overview', '总览'],
        ['contract', '契约正文'],
        ['params', '参数'],
      ]

      return h(
        'div',
        { style: S.page },
        h(
          'div',
          { style: S.head },
          h('h1', { style: S.title }, 'sashimi'),
          h('div', { style: S.sub }, '破甲配置 · 契约首尾双锚 · 全预设限额'),
        ),
        h(
          'div',
          { style: S.tabs },
          defs.map(function (d) {
            return h('button', { key: d[0], style: S.tab(tab === d[0]), onClick: function () { setTab(d[0]) } }, d[1])
          }),
          h('button', { style: Object.assign({}, S.tab(false), { marginLeft: 'auto' }), onClick: refresh }, '刷新'),
        ),
        err ? h('div', { style: S.msg('err') }, err) : null,
        tab === 'overview' ? h(Overview, { st: st, S: S }) : null,
        tab === 'contract' ? h(ContractTab, { st: st, S: S, onSaved: refresh }) : null,
        tab === 'params' ? h(ParamsTab, { st: st, S: S, onApply: refresh }) : null,
      )
    }

    function Icon() {
      return h(
        'svg',
        { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', 'aria-hidden': true },
        h('path', {
          d: 'M3 12c3-5 7-7 9-7s6 2 9 7c-3 5-7 7-9 7s-6-2-9-7z',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinejoin: 'round',
        }),
        h('circle', { cx: 12, cy: 12, r: 2.4, fill: 'currentColor' }),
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
