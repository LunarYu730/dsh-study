    // ── 命令面板（Phase 1B / C-01+C-02）────────────────────────────
    // Ctrl/⌘+K 打开；动作注册表 + 最近使用 + /search 聚合；键盘上下/Esc/Enter。
    // 输入法组合期（isComposing）一律不拦键，避免中文回车误执行。
    const CMD_RECENT_KEY = 'dsh-study.command.recent'

    function readCmdRecent () {
      try {
        const raw = window.localStorage.getItem(CMD_RECENT_KEY)
        const parsed = JSON.parse(raw || '[]')
        return Array.isArray(parsed) ? parsed.filter(item => typeof item === 'string').slice(0, 5) : []
      } catch (error) { return [] }
    }

    function rememberCmd (id) {
      try {
        const next = [id].concat(readCmdRecent().filter(item => item !== id)).slice(0, 5)
        window.localStorage.setItem(CMD_RECENT_KEY, JSON.stringify(next))
        return next
      } catch (error) { return [] }
    }

    function CommandPalette (props) {
      const [open, setOpen] = useState(false)
      const [query, setQuery] = useState('')
      const [cursor, setCursor] = useState(0)
      const [results, setResults] = useState(null)
      const [loading, setLoading] = useState(false)
      const [recent, setRecent] = useState(readCmdRecent)
      const [helpOpen, setHelpOpen] = useState(false)
      const inputRef = useRef(null)
      const restoreRef = useRef(null)
      const navigate = props.onNavigate

      const close = useCallback(() => {
        setOpen(false)
        setQuery('')
        setCursor(0)
        setResults(null)
        setLoading(false)
        const node = restoreRef.current
        restoreRef.current = null
        if (node && typeof node.focus === 'function') { try { node.focus() } catch (error) {} }
      }, [])

      const show = useCallback(() => {
        if (typeof document !== 'undefined') restoreRef.current = document.activeElement
        setOpen(true)
        setQuery('')
        setCursor(0)
        setResults(null)
      }, [])

      useEffect(() => {
        const onKey = (event) => {
          if (event.isComposing) return
          if ((event.ctrlKey || event.metaKey) && String(event.key || '').toLowerCase() === 'k') {
            event.preventDefault()
            if (open) close(); else show()
            return
          }
          if (event.key === 'Escape' && open && !helpOpen) { event.preventDefault(); close() }
        }
        const onOpen = () => show()
        window.addEventListener('keydown', onKey)
        window.addEventListener('dsh-study:command', onOpen)
        return () => {
          window.removeEventListener('keydown', onKey)
          window.removeEventListener('dsh-study:command', onOpen)
        }
      }, [open, helpOpen, close, show])

      useEffect(() => { if (open && inputRef.current) inputRef.current.focus() }, [open])

      // 250ms 防抖；关闭后丢弃迟到的响应，避免覆盖新状态
      useEffect(() => {
        if (!open) return undefined
        const text = query.trim()
        if (text === '') { setResults(null); setLoading(false); return undefined }
        let alive = true
        setLoading(true)
        const timer = setTimeout(() => {
          getJson(API + '/search?q=' + encodeURIComponent(text) + '&limit=5')
            .then(data => { if (alive) { setResults(data); setLoading(false) } })
            .catch(() => { if (alive) { setResults({ groups: [] }); setLoading(false) } })
        }, 250)
        return () => { alive = false; clearTimeout(timer) }
      }, [open, query])

      const actions = useMemo(() => {
        const go = (tab, payload) => () => { if (typeof navigate === 'function') navigate(tab, payload || null) }
        return [
          { id: 'nav:overview', label: '总览', hint: '页面', keywords: 'overview 首页 指标', run: go('overview') },
          { id: 'nav:inbox', label: '收件箱', hint: '页面', keywords: 'inbox 收件箱 待办 聚合', run: go('inbox') },
          { id: 'nav:feed', label: '推荐', hint: '页面', keywords: 'feed 推荐 快讯', run: go('feed') },
          { id: 'nav:sprint', label: '冲刺', hint: '页面', keywords: 'sprint 冲刺 计时', run: go('sprint') },
          { id: 'nav:plan', label: '计划', hint: '页面', keywords: 'plan 计划 周计划', run: go('plan') },
          { id: 'nav:words', label: '单词', hint: '页面', keywords: 'words 单词 听写 背词', run: go('words') },
          { id: 'nav:practice', label: '练习', hint: '页面', keywords: 'practice 练习 做题', run: go('practice') },
          { id: 'nav:typing', label: '打字', hint: '页面', keywords: 'typing 打字', run: go('typing') },
          { id: 'nav:mistakes', label: '错题', hint: '页面', keywords: 'mistakes 错题 复习', run: go('mistakes') },
          { id: 'nav:bank', label: '题库', hint: '页面', keywords: 'bank questions 题库 组卷', run: go('bank') },
          { id: 'nav:resources', label: '资料', hint: '页面', keywords: 'resources 资料 讲义', run: go('resources') },
          { id: 'nav:assessments', label: '测评', hint: '页面', keywords: 'assessment 测评 分数', run: go('assessments') },
          { id: 'nav:papers', label: '试卷', hint: '页面', keywords: 'papers 试卷 出卷', run: go('papers') },
          { id: 'nav:settings', label: '设置', hint: '页面', keywords: 'settings 设置 档案 备份', run: go('settings') },
          { id: 'act:practice', label: '开始练习', hint: '动作', keywords: 'practice start 做题 练习', run: go('practice') },
          { id: 'act:mistakes', label: '添加错题（导入图片）', hint: '动作', keywords: 'mistake add import 错题 图片', run: go('mistakes') },
          { id: 'act:resources', label: '导入资料', hint: '动作', keywords: 'resource import 资料 登记', run: go('resources') },
          { id: 'act:assessments', label: '记录测评', hint: '动作', keywords: 'assessment 测评 录分', run: go('assessments') },
          { id: 'act:import', label: '导入中心（多文件）', hint: '动作', keywords: 'import 导入 资料 词表 题目 图片', run: () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dsh-study:import')) } },
          { id: 'act:help', label: '键盘快捷键', hint: '帮助', keywords: 'help shortcut 键盘 快捷键 帮助', run: () => setHelpOpen(true) },
        ]
      }, [navigate])

      const filteredActions = useMemo(() => {
        const text = query.trim().toLowerCase()
        const picked = actions.filter(action => text === '' || (action.label + ' ' + (action.keywords || '')).toLowerCase().indexOf(text) >= 0)
        if (text !== '') return picked
        const order = new Map(recent.map((id, index) => [id, index]))
        return picked.slice().sort((left, right) => (order.has(left.id) ? order.get(left.id) : 99) - (order.has(right.id) ? order.get(right.id) : 99))
      }, [actions, query, recent])

      const rows = useMemo(() => {
        const list = []
        filteredActions.forEach(action => list.push({
          id: action.id, label: action.label, meta: action.hint, group: query.trim() === '' && recent.includes(action.id) ? '最近使用' : '命令', run: action.run,
        }))
        const groups = (results && Array.isArray(results.groups)) ? results.groups : []
        groups.forEach(group => (group.items || []).forEach(item => list.push({
          id: group.type + ':' + item.id,
          label: item.title || '（无标题）',
          meta: [group.label, item.subject, item.meta].filter(Boolean).join(' · '),
          group: group.label,
          run: () => {
            if (typeof navigate !== 'function') return
            if (group.type === 'mistakes' || group.type === 'cards') navigate('mistakes', { query: item.title })
            else navigate(group.tab, { query: item.title })
          },
        })))
        return list
      }, [filteredActions, results, navigate, query, recent])

      useEffect(() => { setCursor(0) }, [query, results])

      const activeIndex = rows.length === 0 ? -1 : Math.min(cursor, rows.length - 1)
      const groups = []
      rows.forEach((row, index) => {
        const last = groups[groups.length - 1]
        if (last && last.title === row.group) last.items.push({ row, index })
        else groups.push({ title: row.group, items: [{ row, index }] })
      })

      const runRow = (row) => {
        setRecent(rememberCmd(row.id))
        close()
        try { row.run() } catch (error) { notify('error', '命令执行失败：' + (error && error.message ? error.message : String(error))) }
      }

      const help = h(Modal, { open: helpOpen, title: '键盘快捷键', width: 520, onClose: () => setHelpOpen(false) },
        h('div', { style: { display: 'grid', gap: 8 } },
          [['Ctrl / ⌘ + K', '打开或关闭命令面板'], ['↑ / ↓', '选择命令或搜索结果'], ['Enter', '执行选中项'], ['Esc', '关闭面板'],
            ['Tab / Shift+Tab', '在页签之间移动（页面内）']].map(pair => h('div', { key: pair[0], style: { display: 'flex', justifyContent: 'space-between', gap: 16 } },
            h('span', null, pair[1]), h('span', { className: 'dsh-cmd__kbd' }, pair[0])))))

      if (!open) return help

      return h('div', null,
        h('div', { className: 'dsh-cmd-overlay', onMouseDown: (event) => { if (event.target === event.currentTarget) close() } },
          h('div', { className: 'dsh-cmd', role: 'dialog', 'aria-modal': 'true', 'aria-label': '命令面板' },
            h('input', {
              ref: inputRef, className: 'dsh-cmd__input', value: query,
              placeholder: '搜索错题 / 题库 / 资料 / 单词，或输入命令…', 'aria-label': '搜索或命令',
              onChange: (event) => setQuery(event.target.value),
              onKeyDown: (event) => {
                if (event.isComposing) return
                if (event.key === 'ArrowDown') { event.preventDefault(); setCursor(activeIndex < 0 ? 0 : (activeIndex + 1) % rows.length) }
                else if (event.key === 'ArrowUp') { event.preventDefault(); setCursor(activeIndex < 0 ? 0 : (activeIndex - 1 + rows.length) % rows.length) }
                else if (event.key === 'Enter') { event.preventDefault(); const row = rows[activeIndex]; if (row) runRow(row) }
                else if (event.key === 'Escape') { event.preventDefault(); close() }
              },
            }),
            h('div', { className: 'dsh-cmd__list', role: 'listbox' },
              groups.length === 0
                ? h('div', { className: 'dsh-cmd__empty' }, loading ? '搜索中…' : '没有匹配的命令或结果。试试「错题」「资料」，或直接输入关键词。')
                : groups.map(group => h('div', { key: group.title },
                  h('div', { className: 'dsh-cmd__group' }, group.title),
                  group.items.map(entry => h('button', {
                    key: entry.row.id,
                    type: 'button',
                    role: 'option',
                    'aria-selected': entry.index === activeIndex,
                    className: 'dsh-cmd__item' + (entry.index === activeIndex ? ' dsh-cmd__item--active' : ''),
                    onMouseEnter: () => setCursor(entry.index),
                    onClick: () => runRow(entry.row),
                  },
                  h('b', null, entry.row.label),
                  h('span', { className: 'dsh-cmd__meta' }, entry.row.meta || ''))))),
              loading ? h('div', { className: 'dsh-cmd__empty' }, '搜索中…') : null),
            h('div', { className: 'dsh-cmd__foot' },
              h('span', { className: 'dsh-cmd__kbd' }, 'Ctrl/⌘ K'),
              h('span', null, '打开'),
              h('span', { className: 'dsh-cmd__kbd' }, '↑ ↓'),
              h('span', null, '选择'),
              h('span', { className: 'dsh-cmd__kbd' }, 'Enter'),
              h('span', null, '执行'),
              h('span', { className: 'dsh-cmd__kbd' }, 'Esc'),
              h('span', null, '关闭'),
              results ? h('span', { style: { marginLeft: 'auto' } }, '搜索 ' + (results.tookMs || 0) + ' ms') : null))),
        help)
    }
