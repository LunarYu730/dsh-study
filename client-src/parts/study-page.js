    function StudyPage () {
      const [health, setHealth] = useState(null)
      const [list, setList] = useState(null)
      const [error, setError] = useState(null)
      const [busy, setBusy] = useState(false)
      const [mounted, setMounted] = useState(null)
      const [roundTrip, setRoundTrip] = useState(null)
      const [query, setQuery] = useState('')
      const [appliedQuery, setAppliedQuery] = useState('')
      const [subject, setSubject] = useState('')
      const [statusFilter, setStatusFilter] = useState('')
      const [selected, setSelected] = useState(null)
      const [notice, setNotice] = useState('')
      const [tab, setTab] = useState('today')
      // ROI 3：折叠状态持久化（宽屏 >980px 生效；≤980px 按钮由 CSS 隐藏）
      const [navCollapsed, setNavCollapsed] = useState(() => {
        try { return localStorage.getItem('dsh-study-nav-collapsed') === '1' } catch { return false }
      })
      // ROI 3：已访问过的页签保持挂载（切走只 display:none，不卸载）；LRU 上限 10 个
      const [visited, setVisited] = useState(['today'])
      // ROI 3：按页签记滚动位置（window 整页滚动 + .dsh-study-layout 内部滚动都兼容）
      const scrollMemory = useRef({})
      const lastTabRef = useRef('today')
      const readScroll = (key) => {
        const entry = scrollMemory.current[key] || { window: 0, layout: 0 }
        try {
          const layout = typeof document === 'undefined' ? null : document.querySelector('.dsh-study-layout')
          entry.window = typeof window === 'undefined' ? 0 : (window.scrollY || 0)
          entry.layout = layout ? layout.scrollTop : 0
        } catch { /* 读不到滚动位置就记 0 */ }
        scrollMemory.current[key] = entry
      }
      const writeScroll = (key) => {
        const entry = scrollMemory.current[key]
        if (!entry) return
        try { if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') window.scrollTo(0, entry.window || 0) } catch { /* 忽略 */ }
        try {
          const layout = typeof document === 'undefined' ? null : document.querySelector('.dsh-study-layout')
          if (layout) layout.scrollTop = entry.layout || 0
        } catch { /* 忽略 */ }
      }
      useEffect(() => {
        setVisited(prev => {
          const next = prev.filter(key => key !== tab).concat(tab)
          while (next.length > 10) {
            const index = next.findIndex(key => key !== tab)
            if (index < 0) break
            next.splice(index, 1)
          }
          if (next.length === prev.length && next.every((key, index) => key === prev[index])) return prev
          return next
        })
      }, [tab])
      useEffect(() => {
        const previous = lastTabRef.current
        readScroll(previous)
        lastTabRef.current = tab
        const restore = () => writeScroll(tab)
        let frame = 0
        let inner = 0
        try {
          if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
            frame = window.requestAnimationFrame(() => { inner = window.requestAnimationFrame(restore) })
          } else {
            restore()
          }
        } catch { restore() }
        return () => {
          try {
            if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
              if (frame) window.cancelAnimationFrame(frame)
              if (inner) window.cancelAnimationFrame(inner)
            }
          } catch { /* 忽略 */ }
        }
      }, [tab])
      const toggleNav = useCallback(() => {
        setNavCollapsed(prev => {
          const next = !prev
          try { localStorage.setItem('dsh-study-nav-collapsed', next ? '1' : '0') } catch { /* 隐私模式忽略 */ }
          return next
        })
      }, [])
      const [refreshKey, setRefreshKey] = useState(0)
      const [l2Tried, setL2Tried] = useState({})

      const load = useCallback(async (nextQuery, nextSubject, nextStatus) => {
        setBusy(true)
        setError(null)
        const startedAt = Date.now()
        const q = nextQuery === undefined ? appliedQuery : nextQuery
        const s = nextSubject === undefined ? subject : nextSubject
        const st = nextStatus === undefined ? statusFilter : nextStatus
        try {
          const nextHealth = await getJson(API + '/health')
          setHealth(nextHealth)
          setRoundTrip(Date.now() - startedAt)
          setRefreshKey(key => key + 1)
          if (q !== '') {
            const found = await getJson(API + '/mistakes/search?limit=20&q=' + encodeURIComponent(q) + (s ? '&subject=' + encodeURIComponent(s) : ''))
            // 已拆页的整页记录不再出现在搜索结果里：它的每道题都是独立记录
            const hits = found.items.filter(item => !item.splitAt)
            setList({ items: hits, total: hits.length, search: true })
          } else {
            const rows = await getJson(API + '/mistakes?limit=100&hideSplit=1' + (s ? '&subject=' + encodeURIComponent(s) : '') + (st ? '&status=' + encodeURIComponent(st) : ''))
            setList(rows)
          }
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }, [appliedQuery, subject, statusFilter])

      useEffect(() => {
        let alive = true
        load('', '')
        postJson(API + '/client/mount', {
          slot: 'main',
          userAgent: typeof navigator === 'undefined' ? '' : String(navigator.userAgent || '').slice(0, 180),
        })
          .then(result => { if (alive) setMounted(result) })
          .catch(() => {})
        return () => { alive = false }
      }, [])

      const runSearch = () => {
        setAppliedQuery(query)
        setNotice(query === '' ? '' : '搜索：' + query)
        load(query, subject)
      }

      // 命令面板跳转：切页签；带 query 时顺手在当前查询框里搜一次（错题/题库可复用）
      const goTab = useCallback((nextTab, payload) => {
        if (!nextTab) return
        setTab(nextTab)
        if (payload && payload.query) {
          setQuery(payload.query)
          setAppliedQuery(payload.query)
          setNotice('搜索：' + payload.query)
          load(payload.query)
        }
      }, [load])

      const changeSubject = (value) => {
        setSubject(value)
        load(appliedQuery, value)
      }

      const review = async (item) => {
        try {
          const result = await postJson(API + '/mistakes/review', { id: item.id })
          setNotice('已推进到第 ' + result.stage + ' 轮，下次 ' + result.nextAt)
          if (selected && selected.id === item.id) setSelected(result.item)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const resetReview = async (item) => {
        try {
          const result = await postJson(API + '/mistakes/review', { id: item.id, reset: true })
          setNotice('复习已归零：第 ' + result.stage + ' 轮，下次 ' + result.nextAt)
          setSelected(result.item)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const save = async (item, patch) => {
        try {
          const result = await postJson(API + '/mistakes/update', { id: item.id, ...patch })
          setNotice('已保存：' + item.id)
          setSelected(result.item)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // HeroUI 的 Tabs（solid 变体）：灰色胶囊底 + 白色选中块
      const [mistakesView, setMistakesView] = useState('board')
      // 列表视图分组（看板视图不动）：默认分组，选择记 localStorage，折叠只记本页。
      const [mistakesGroupView, setMistakesGroupView] = useState(() => readGroupView('mistakes'))
      const [collapsedMistakeGroups, setCollapsedMistakeGroupsState] = useState(() => readCollapsedGroups('mistakes'))
      const setCollapsedMistakeGroups = (next) => {
        if (typeof next === 'function') {
          setCollapsedMistakeGroupsState(prev => {
            const value = next(prev)
            writeCollapsedGroups('mistakes', value)
            return value
          })
        } else {
          writeCollapsedGroups('mistakes', next)
          setCollapsedMistakeGroupsState(next)
        }
      }
      const changeMistakesGroupView = (next) => { setMistakesGroupView(next); writeGroupView('mistakes', next) }
      const toggleMistakeGroup = (key) => setCollapsedMistakeGroups(prev => ({ ...prev, [key]: !prev[key] }))
      const collapseOtherMistakeGroups = (keepKey) => setCollapsedMistakeGroups(collapsedOthers(mistakeGroups, keepKey))
      const [mistakeSelect, setMistakeSelect] = useState(false)
      const [mistakeSelected, setMistakeSelected] = useState([])
      const toggleMistake = (id) => { setMistakeSelected(prev => prev.includes(id) ? prev.filter(entry => entry !== id) : prev.concat(id)) }
      // UX13/UX18：批量删除 / 标记后可以一键撤销（服务端留操作记录）
      const undoOperation = async (operationId) => {
        try {
          const result = await postJson(API + '/operations/undo', { id: operationId })
          notify('success', result.line)
          await load(appliedQuery, subject, statusFilter)
        } catch (err) {
          notify('error', '撤销失败：' + (err && err.message ? err.message : String(err)))
        }
      }
      const batchMistakes = async (action) => {
        if (mistakeSelected.length === 0) return
        try {
          const result = await postJson(API + '/records/batch', { kind: 'mistakes', ids: mistakeSelected, action })
          if (action === 'export') downloadJson('dsh-study-错题.json', result.items)
          if (result.operationId && action !== 'export') {
            notify('success', result.line, {
              duration: 9000,
              action: { label: '撤销', onClick: () => undoOperation(result.operationId) },
            })
          } else {
            notify('success', result.line)
          }
          setMistakeSelected([])
          setMistakeSelect(false)
          await load(appliedQuery, subject, statusFilter)
        } catch (err) {
          notify('error', '批量操作失败：' + (err && err.message ? err.message : String(err)))
        }
      }
      // 中英切换：字典从 /locale 取，缺键回落中文
      const [lang, setLang] = useState(() => {
        try { return localStorage.getItem('dsh-study-lang') || 'zh' } catch { return 'zh' }
      })
      const [dict, setDict] = useState({})
      useEffect(() => {
        let alive = true
        getJson(API + '/locale?lang=' + encodeURIComponent(lang))
          .then(result => { if (alive) setDict(result.dict || {}) })
          .catch(() => { if (alive) setDict({}) })
        try { localStorage.setItem('dsh-study-lang', lang) } catch { /* 隐私模式忽略 */ }
        return () => { alive = false }
      }, [lang])
      const t = (key, fallback) => (dict && dict[key]) || fallback

      const TAB_KEYS = ['today', 'inbox', 'overview', 'feed', 'sprint', 'mistakes', 'assessments', 'papers', 'plan', 'words', 'resources', 'bank', 'practice', 'typing', 'settings']
      const focusTab = (key) => {
        setTab(key)
        if (typeof document === 'undefined') return
        const node = document.getElementById('dsh-study-tab-' + key)
        if (node && typeof node.focus === 'function') node.focus()
      }
      const moveTab = (key, step) => {
        const index = TAB_KEYS.indexOf(key)
        if (index < 0) return
        const next = TAB_KEYS[(index + step + TAB_KEYS.length) % TAB_KEYS.length]
        focusTab(next)
      }

      const tabButton = (key, label) => h('button', {
        key,
        id: 'dsh-study-tab-' + key,
        role: 'tab',
        'aria-selected': tab === key,
        'aria-controls': 'dsh-study-panel-' + key,
        title: label,
        'aria-label': label,
        tabIndex: tab === key ? 0 : -1,
        onKeyDown: (event) => {
          const handler = {
            ArrowDown: () => moveTab(key, 1),
            ArrowRight: () => moveTab(key, 1),
            ArrowUp: () => moveTab(key, -1),
            ArrowLeft: () => moveTab(key, -1),
            Home: () => focusTab(TAB_KEYS[0]),
            End: () => focusTab(TAB_KEYS[TAB_KEYS.length - 1]),
          }[event.key]
          if (handler) {
            event.preventDefault()
            handler()
          }
        },
        style: {
          border: '1px solid transparent',
          background: tab === key ? 'var(--hero-content, #fff)' : 'transparent',
          color: tab === key ? 'var(--hero-text, #11181C)' : 'var(--hero-muted, #71717a)',
          borderRadius: 10,
          padding: '8px 12px',
          width: '100%',
          textAlign: 'left',
          justifyContent: 'flex-start',
          fontSize: 13,
          fontWeight: tab === key ? 600 : 500,
          cursor: 'pointer',
          boxShadow: tab === key ? '0 1px 2px rgba(0,0,0,.08), 0 2px 6px rgba(17,17,17,.06)' : 'none',
          transition: 'background .15s ease, color .15s ease',
        },
        onClick: () => setTab(key),
      },
        h('span', { className: 'dsh-study-nav__label' }, label),
        h('span', { className: 'dsh-study-nav__badge', 'aria-hidden': 'true' }, Array.from(String(label))[0] || label))

      // 详情打开时按需生成 L2 + 缩略图（用浏览器画布编码，宿主只负责落盘）
      const ensureL2 = async (item) => {
        if (!item || item.l2 || l2Tried[item.id]) return
        setL2Tried(prev => ({ ...prev, [item.id]: true }))
        try {
          await makeVariants(item)
          setNotice('已生成 L2 题图与缩略图：' + item.id)
          await load()
        } catch (err) {
          setNotice('L2 生成跳过：' + (err && err.message ? err.message : String(err)))
        }
      }

      const openInSession = async (kind, id, mode) => {
        try {
          const result = await postJson(API + '/session/import', { kind, id, mode })
          setNotice(result.line)
          // 讲透/引导：等模型回复落盘后，把讲解回写到错题解析里（联网靠会话，回写靠这里）
          if (kind === 'mistakes' && id) {
            let written = false
            for (let attempt = 0; attempt < 40 && !written; attempt += 1) {
              await new Promise(resolve => setTimeout(resolve, 3000))
              try {
                const latest = await getJson(API + '/session/latest?id=' + encodeURIComponent(result.sessionId))
                if (latest.reply && latest.reply.length > 40) {
                  const baseItem = selected && selected.id === id ? selected : null
                  const base = baseItem && baseItem.analysis ? String(baseItem.analysis) : ''
                  const merged = (base ? base + '\n\n' : '') + '【AI 讲解】\n' + latest.reply.slice(0, 4000)
                  await postJson(API + '/mistakes/update', { id, analysis: merged })
                  setNotice('已把 AI 讲解写回这条错题（约 ' + latest.reply.length + ' 字）')
                  await load()
                  written = true
                }
              } catch { /* 还没生成好，继续等 */ }
            }
            if (!written) setNotice('讲解已生成在会话里，但还没落盘；稍后到会话里查看，或重试一次')
          }
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const removeRecord = async (kind, id) => {
        try {
          const result = await postJson(API + '/remove', { kind, id })
          setNotice(result.line)
          setSelected(null)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const splitFromPanel = async (newId) => {
        setNotice(newId ? '已拆出 ' + newId + '，可以点它继续编辑题干' : '已拆分')
        setSelected(null)
        await load()
        if (newId) setTab('mistakes')
      }

      const counts = health && health.mistakes ? health.mistakes : { total: 0, bySubject: {}, byStatus: {}, dueReview: 0 }
      const subjectText = useMemo(() => {
        const entries = Object.entries(counts.bySubject || {})
        return entries.length === 0 ? '—' : entries.map(([key, value]) => key + ' ' + value).join(' · ')
      }, [counts.bySubject])

      const navGroups = [
        ['今日', [['today', t('tab.today', '今天')], ['inbox', '收件箱'], ['overview', t('tab.overview', '总览')], ['feed', t('tab.feed', '推荐')], ['sprint', t('tab.sprint', '冲刺')]]],
        ['学习', [['plan', t('tab.plan', '计划')], ['words', t('tab.words', '单词')], ['practice', '练习'], ['typing', t('tab.typing', '打字')]]],
        ['题目', [['mistakes', t('tab.mistakes', '错题')], ['bank', t('tab.bank', '题库')], ['resources', t('tab.resources', '资料')]]],
        ['测试', [['assessments', t('tab.assessments', '测评')], ['papers', t('tab.papers', '试卷')]]],
        ['系统', [['settings', '设置']]],
      ]
      const navItems = navGroups.map(group => h('div', { key: group[0], style: { marginTop: 4 } },
        h('div', { className: 'dsh-study-nav__group-title', style: { padding: '4px 10px 2px', fontSize: 10.5, letterSpacing: .8, fontWeight: 650, color: 'var(--hero-muted, #71717a)' }, 'aria-hidden': 'true' }, group[0]),
        group[1].map(tab => tabButton(tab[0], tab[1]))))

      // ROI 3：切页不卸载 —— 访问过的页签保留挂载，只用 display 控制显隐；未访问的返回 null（子组件不渲染=不发请求）
      const keepPanel = (key, node) => (visited.includes(key)
        ? h('div', { key, className: 'dsh-study-keepalive', style: { display: tab === key ? '' : 'none' } }, node)
        : null)

      // 错题列表分组：看板视图保持原样；列表视图按「科目 → 知识点」归类
      const mistakeAll = (list && list.items) || []
      const mistakeGroups = groupedCatalog(mistakeAll, (health && health.subjects) || [])
      const mistakeDisplayRows = (() => {
        if (mistakesView !== 'list' || mistakesGroupView !== 'grouped') return mistakeAll
        const rows = []
        mistakeGroups.forEach(group => {
          rows.push({ __group: group })
          if (!collapsedMistakeGroups[group.key]) group.items.forEach(item => rows.push(item))
        })
        return rows
      })()

      return h('div', { className: 'dsh-study-root', style: styles.shell },
        h('style', null, PAGE_CSS),
        h('div', { className: 'dsh-study-layout', style: { ...styles.root, display: 'flex', gap: 18, alignItems: 'flex-start', background: 'radial-gradient(1200px 480px at 12% -8%, color-mix(in srgb, var(--hero-primary) 10%, transparent), transparent 62%), radial-gradient(900px 420px at 96% 0%, color-mix(in srgb, var(--dsw-alias-state-success-primary, #17c964) 10%, transparent), transparent 60%), var(--dsw-alias-bg-base, #f7f8fa)', borderRadius: 20, padding: 16 } },
        h('aside', { className: 'dsh-study-nav' + (navCollapsed ? ' dsh-study-nav--collapsed' : ''), style: { flex: navCollapsed ? '0 0 64px' : '0 0 178px', position: 'sticky', top: 8, display: 'flex', flexDirection: 'column', gap: 6, padding: '12px 10px', borderRadius: 16, background: 'color-mix(in srgb, var(--hero-content) 86%, transparent)', border: '1px solid var(--hero-border, rgba(17,17,17,.08))' } },
          h('div', { className: 'dsh-study-nav__head', style: { padding: '0 4px 8px', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 } },
            h('div', { className: 'dsh-study-nav__brand', style: { minWidth: 0 } },
              h('div', { style: { fontSize: 17, fontWeight: 780, letterSpacing: -0.2 } }, t('app.name', '学习')),
              h('div', { style: { fontSize: 11, color: 'var(--hero-muted, #71717a)', marginTop: 2 } }, health ? health.profileName : '正在连接宿主…')),
            h('button', {
              className: 'dsh-study-nav__toggle',
              type: 'button',
              title: navCollapsed ? '展开页签栏（显示文字）' : '收起页签栏（只保留首字徽标）',
              'aria-label': navCollapsed ? '展开页签栏' : '收起页签栏',
              'aria-expanded': !navCollapsed,
              onClick: toggleNav,
              style: { ...styles.button, padding: '2px 8px', fontSize: 11.5, lineHeight: 1.4, flex: '0 0 auto', whiteSpace: 'nowrap' },
            }, navCollapsed ? '展开 ›' : '收起 ‹')),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 }, role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': t('app.name', '学习') + ' 页签' }, navItems)),
          h('div', { className: 'dsh-study-content', style: { flex: '1 1 auto', minWidth: 0 } },
            h('div', { style: styles.sub }, health ? '库根 ' + health.libraryRoot + (health.libraryExists ? '' : '（目录还不存在）') + ' · v' + health.version : ''),
            h('div', { style: { marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
              h(ProfileBar, { busy, onRefresh: () => load() }),
              h('button', {
                style: { ...styles.button, padding: '4px 12px', fontSize: 12 },
                title: '导入资料 / 词表 / 题目 / 错题图片',
                onClick: () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dsh-study:import')) },
              }, '导入'),
              h('button', {
                style: { ...styles.button, padding: '4px 12px', fontSize: 12 },
                title: '打开命令面板（Ctrl/⌘+K）',
                onClick: () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dsh-study:command')) },
              }, '⌘K 命令'),
              h('div', { style: { display: 'inline-flex', gap: 2, padding: 3, background: 'var(--hero-surface, #f4f4f5)', borderRadius: 999 } },
                [['zh', '中文'], ['en', 'English']].map(pair => h('button', {
                  key: pair[0],
                  style: {
                    border: '1px solid transparent', borderRadius: 999, padding: '4px 12px', fontSize: 12, cursor: 'pointer',
                    background: lang === pair[0] ? 'var(--hero-content, #fff)' : 'transparent',
                    color: lang === pair[0] ? 'var(--hero-text, #11181C)' : 'var(--hero-muted, #71717a)',
                    fontWeight: lang === pair[0] ? 600 : 500,
                    boxShadow: lang === pair[0] ? '0 1px 2px rgba(0,0,0,.08)' : 'none',
                  },
                  onClick: () => setLang(pair[0]),
                }, pair[1])))),
            h('div', { style: { height: 10 } }),
            !health && !error ? h(LoadingBlock, { label: '正在连接宿主…' }) : null,
            error ? h(ErrorBlock, { text: 'API 不可用：' + error, onRetry: () => load() }) : null,
        keepPanel('today', h('div', { id: 'dsh-study-panel-today', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-today' }, h(TodayTab, { onGoTab: setTab, subjects: (health && health.subjects) || [] }))),
        keepPanel('inbox', h('div', { id: 'dsh-study-panel-inbox', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-inbox' }, h(InboxTab, { refreshKey, onGoTab: (key) => setTab(key) }))),
        keepPanel('overview', h('div', { id: 'dsh-study-panel-overview', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-overview' },
          h(OverviewSection, { refreshKey, onOpenMistakes: () => setTab('mistakes'), onGoTab: (key) => setTab(key), t }))),
        keepPanel('feed', h('div', { id: 'dsh-study-panel-feed', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-feed' }, h(FeedTab, { refreshKey, t, onGoTab: (key) => setTab(key) }))),
        keepPanel('sprint', h('div', { id: 'dsh-study-panel-sprint', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-sprint' }, h(SprintTab, { refreshKey, onGoTab: (key) => setTab(key) }))),
        tab === 'mistakes' ? h('div', { id: 'dsh-study-panel-mistakes', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-mistakes' },
        h('div', { style: styles.row },
          h(Stat, { label: '错题总数', value: String(counts.total), hint: '含已拆页的逐题记录' }),
          h(Stat, { label: '今日到期', value: String(counts.dueReview || 0), hint: '复习到期的错题' }),
          h(Stat, { label: '按科目', value: subjectText }),
          h(Stat, { label: '待识别', value: String((counts.byStatus && counts.byStatus.pending) || 0) }),
          h(Stat, {
            label: '页面挂载 beacon', value: mounted ? '已上报' : '未上报',
            hint: mounted ? '第 ' + mounted.count + ' 次 · ' + fmtTime(mounted.at) : 'POST /client/mount',
          })),
        h('div', { style: styles.toolbar },
          h('input', {
            style: styles.input, placeholder: '搜索题干 / 知识点（回车）', value: query,
            onChange: (event) => setQuery(event.target.value),
            onKeyDown: (event) => { if (event.key === 'Enter') runSearch() },
          }),
          h('button', { style: styles.buttonPrimary, onClick: runSearch }, '搜索'),
          appliedQuery !== '' ? h('button', { style: styles.button, onClick: () => { setQuery(''); setAppliedQuery(''); setNotice(''); load('', subject) } }, '清空') : null,
          h('select', { style: styles.select, value: subject, onChange: (event) => changeSubject(event.target.value) },
            h('option', { value: '' }, '全部科目'),
            ((health && health.subjects) || []).map(s => h('option', { key: s.key, value: s.key }, s.name))),
          h('label', { style: { display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 } },
            h('input', {
              type: 'checkbox',
              checked: statusFilter === 'pending',
              // 原生 checkbox 在深色主题里是黑块；这里自己画白底方块
              style: {
                appearance: 'none', WebkitAppearance: 'none', width: 15, height: 15, margin: 0,
                borderRadius: 4, cursor: 'pointer',
                border: '1px solid ' + (statusFilter === 'pending' ? 'var(--hero-primary, #1f6feb)' : 'var(--hero-border, #9aa4b2)'),
                background: statusFilter === 'pending' ? 'var(--hero-primary, #1f6feb)' : 'var(--hero-content, #fff)',
                boxShadow: statusFilter === 'pending' ? 'inset 0 0 0 3px var(--hero-content, #fff)' : 'none',
              },
              onChange: (event) => {
                const value = event.target.checked ? 'pending' : ''
                setStatusFilter(value)
                load(appliedQuery, subject, value)
              },
            }),
            '只看待确认'),
          h('button', { style: styles.button, onClick: () => load(), disabled: busy }, busy ? '刷新中…' : '刷新'),
          h('button', { style: styles.button, onClick: () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dsh-study:retest')) } }, '复测'),
          h('button', { style: styles.button, onClick: () => { setMistakeSelect(!mistakeSelect); setMistakeSelected([]) } }, mistakeSelect ? '退出选择' : '选择'),
          mistakesView === 'list'
            ? h(GroupViewSwitch, { value: mistakesGroupView, onChange: changeMistakesGroupView, label: '错题列表视图' })
            : null,
          mistakesView === 'list' && mistakesGroupView === 'grouped'
            ? h(GroupAllToggle, { groups: mistakeGroups, collapsed: collapsedMistakeGroups, onChange: setCollapsedMistakeGroups })
            : null,
          h('div', { style: { display: 'inline-flex', gap: 2, padding: 3, background: 'var(--hero-surface, #f4f4f5)', borderRadius: 999 } },
            ['board', 'list'].map(kind => h('button', {
              key: kind,
              style: {
                border: '1px solid transparent', borderRadius: 999, padding: '4px 12px', fontSize: 12, cursor: 'pointer',
                background: mistakesView === kind ? 'var(--hero-content, #fff)' : 'transparent',
                color: mistakesView === kind ? 'var(--hero-text, #11181C)' : 'var(--hero-muted, #71717a)',
                fontWeight: mistakesView === kind ? 600 : 500,
                boxShadow: mistakesView === kind ? '0 1px 2px rgba(0,0,0,.08)' : 'none',
              },
              onClick: () => setMistakesView(kind),
            }, kind === 'board' ? '看板' : '列表'))),

          h('span', { style: styles.muted }, roundTrip === null ? '' : 'health ' + roundTrip + ' ms' + (health ? ' · v' + health.version : ''))),
        notice ? h('div', { style: { ...styles.muted, marginBottom: 6 } }, notice) : null,
        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, appliedQuery === '' ? '错题（最近 100 条）' : '搜索结果（' + ((list && list.items) || []).length + ' 条）'),
          h('div', { style: styles.legend },
            '判定口径：老师判错 = 图上有红叉或订正笔迹（就是这题你做错了，信老师）；AI 判错 = 图上没标记但我独立算出来和你不一样；做对 = 没标记且和我一致（默认不入错题本）；待确认 = 字迹或答案读不准；空白·不会 = 空着不会，入库时必须配解析。点任意一行看详情。'),
          mistakeSelect
            ? h('div', {
              style: {
                display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8,
                position: 'sticky', top: 0, zIndex: 6, padding: '6px 10px', borderRadius: 10,
                background: 'var(--hero-content, #fff)', border: '1px solid var(--hero-border)', boxShadow: '0 2px 10px rgba(0,0,0,.08)',
              },
            },
            h('span', { style: { ...styles.muted, marginRight: 4 } }, '已选 ' + mistakeSelected.length + ' 条'),
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, disabled: mistakeSelected.length === 0, onClick: () => batchMistakes('mark') }, '标记已入库'),
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, disabled: mistakeSelected.length === 0, onClick: () => batchMistakes('export') }, '导出选中'),
            h('button', { style: { ...styles.danger, padding: '2px 10px', fontSize: 12 }, disabled: mistakeSelected.length === 0, onClick: () => { if (window.confirm('确定删除选中的 ' + mistakeSelected.length + ' 条错题？图片也会一起删除。')) batchMistakes('delete') } }, '删除选中'),
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => { setMistakeSelect(false); setMistakeSelected([]) } }, '取消'))
            : null,
          !list || list.items.length === 0
            ? h('div', { style: styles.empty },
              appliedQuery !== '' ? '没搜到。换个关键词，或清空搜索看全部。'
                : '还没有逐题记录。流程：会话读页面图 → 按题框出裁题区 → POST /dsh-study/api/mistakes/split 生成逐题记录 → 回显确认。')
            : mistakesView === 'board'
              ? h('div', { className: 'dsh-board' }, (() => {
                const items = (list && list.items) || []
                const today = new Date().toLocaleDateString('sv')
                const bucketOf = (item) => item.status === 'pending' ? 'todo' : (item.review && item.review.nextAt && item.review.nextAt <= today ? 'due' : 'done')
                const columns = [
                  { key: 'todo', title: '待确认', hint: '还没回显或没确认入库' },
                  { key: 'due', title: '待复习', hint: '复习到期了' },
                  { key: 'done', title: '已完成', hint: '已入库，未到期' },
                ]
                const subjName = (key) => {
                  const found = ((health && health.subjects) || []).find(entry => entry.key === key)
                  return found ? found.name : (key || '—')
                }
                return columns.map(col => {
                  const columnItems = items.filter(item => bucketOf(item) === col.key)
                  return h('div', { key: col.key, style: { background: 'var(--hero-surface, #f4f4f5)', borderRadius: 16, padding: 12, minHeight: 140 } },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, padding: '0 2px' } },
                      h('span', { style: { fontWeight: 650, fontSize: 13 } }, col.title),
                      h('span', { style: { fontSize: 12, color: 'var(--hero-muted, #71717a)' } }, String(columnItems.length))),
                    h('div', { style: { display: 'grid', gap: 8 } },
                      columnItems.length === 0
                        ? h('div', { style: { fontSize: 12, color: 'var(--hero-muted, #71717a)', padding: '10px 2px' } }, col.hint)
                        : columnItems.map(item => h('div', {
                          key: item.id,
                          className: 'dsh-board-card',
                          onClick: () => (mistakeSelect ? toggleMistake(item.id) : setSelected(item)),
                          style: {
                            background: 'var(--hero-content, #fff)', border: '1px solid var(--hero-border, rgba(17,17,17,.08))',
                            borderRadius: 12, padding: '10px 12px', cursor: 'pointer',
                            boxShadow: '0 1px 2px rgba(0,0,0,.04)',
                          },
                        },
                        h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' } },
                          mistakeSelect
                            ? h('input', { type: 'checkbox', checked: mistakeSelected.includes(item.id), onChange: () => toggleMistake(item.id), onClick: event => event.stopPropagation() })
                            : null,
                          h('span', { style: { fontSize: 11, fontWeight: 600, padding: '1px 8px', borderRadius: 999, background: 'var(--hero-primary-soft, #e6f1fe)', color: 'var(--hero-primary, #006FEE)' } }, subjName(item.subject)),
                          h('span', { style: { fontSize: 11, color: VERDICT_COLOR[item.verdict] || 'var(--hero-muted, #71717a)' } }, VERDICT_TEXT[item.verdict] || '待确认')),
                        h('div', {
                          style: {
                            fontSize: 13, lineHeight: 1.5, color: 'var(--hero-text, #11181C)',
                            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                          },
                        }, item.stem || '（只有题图）'),
                        h('div', { style: { fontSize: 11, color: 'var(--hero-muted, #71717a)', marginTop: 6 } },
                          item.crop ? '已拆题' : '整页', ' · ',
                          item.review && item.review.nextAt ? '下次 ' + item.review.nextAt : '未安排复习')))
                    ))
                })
              })())
              : h('div', { style: { overflowX: 'auto' } },
              h('table', { style: { ...styles.table, minWidth: 560 } },
                h('thead', null, h('tr', null,
                  h('th', { style: styles.th }, '题图'),
                  h('th', { style: styles.th }, '题目'),
                  h('th', { style: styles.th }, '判定'),
                  h('th', { style: styles.th }, '复习'),
                  h('th', { style: styles.th }, '入库时间'))),
                h('tbody', null, mistakeDisplayRows.map(item => item && item.__group
                  ? h(GroupTableRow, { key: 'group:' + item.__group.key, group: item.__group, colSpan: mistakeSelect ? 6 : 5, unit: ' 条', collapsed: !!collapsedMistakeGroups[item.__group.key], extra: h(GroupOtherButton, { onClick: () => collapseOtherMistakeGroups(item.__group.key) }), onToggle: () => toggleMistakeGroup(item.__group.key) })
                  : h(MistakeRow, {
                  key: item.id, item, onOpen: setSelected, onReview: review,
                  selectionMode: mistakeSelect, selectedIds: mistakeSelected, onToggle: (row) => toggleMistake(row.id),
                })))))),
        health && health.hostsSeen && health.hostsSeen.length > 0
          ? h('div', { style: { ...styles.muted, marginTop: 18 } }, '见过的 Host：' + health.hostsSeen.join(' , '))
          : null) : null,
        keepPanel('assessments', h('div', { id: 'dsh-study-panel-assessments', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-assessments' }, h(AssessmentsTab, { subjects: (health && health.subjects) || [] }))),
        keepPanel('papers', h('div', { id: 'dsh-study-panel-papers', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-papers' }, h(PapersTab, { subjects: (health && health.subjects) || [], refreshKey }))),
        keepPanel('plan', h('div', { id: 'dsh-study-panel-plan', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-plan' }, h(PlanTab, { refreshKey }))),
        keepPanel('words', h('div', { id: 'dsh-study-panel-words', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-words' }, h(WordsTab, {}))),
        keepPanel('resources', h('div', { id: 'dsh-study-panel-resources', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-resources' }, h(ResourcesTab, { subjects: (health && health.subjects) || [], refreshKey, onGoTab: setTab }))),
        keepPanel('bank', h('div', { id: 'dsh-study-panel-bank', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-bank' }, h(QuestionsTab, { subjects: (health && health.subjects) || [], refreshKey }))),
        keepPanel('practice', h('div', { id: 'dsh-study-panel-practice', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-practice' }, h(PracticeTab, { subjects: (health && health.subjects) || [], refreshKey }))),
        keepPanel('typing', h('div', { id: 'dsh-study-panel-typing', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-typing' }, h(TypingTab, { refreshKey, t }))),
        keepPanel('settings', h('div', { id: 'dsh-study-panel-settings', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-settings' }, h(SettingsTab, { refreshKey }))),
        h(ToastHost),
        h(CommandPalette, { onNavigate: goTab }),
        h(ImportCenter, { subjects: (health && health.subjects) || [], onImported: () => { setRefreshKey(key => key + 1); load() } }),
        h(RetestModal, { subjects: (health && health.subjects) || [], onGraded: () => load() }),
        h(FocusMode),
        selected
          ? h('div', {
            className: 'dsh-study-detail',
            style: {
              position: 'fixed', top: 56, left: 236, right: 0, bottom: 0, zIndex: 60,
              background: 'var(--dsw-alias-bg-base, #f4f5f7)', overflowY: 'auto', padding: '18px 22px 48px',
            },
          },
          h('div', {
            style: {
              maxWidth: 900, margin: '0 auto', background: 'var(--hero-content, #fff)',
              borderRadius: 16, padding: '18px 22px 28px', boxShadow: '0 1px 3px rgba(17,17,17,.06)',
            },
          }, h(DetailPanel, { item: selected, onClose: () => setSelected(null), onReview: review, onSave: save, onReset: resetReview, onEnsureL2: ensureL2, onSplit: splitFromPanel, onOpenSession: openInSession, onRemove: removeRecord })))
          : null)))
    }

