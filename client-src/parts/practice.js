    const PRACTICE_KIND_TEXT = { fill: '填空', reading: '阅读理解', set: '题组' }

    /** P2-5 互动练习：填空 / 阅读理解 / 题组；本地判分 + 续学。 */
    function PracticeTab (props) {
      const subjects = props.subjects || []
      const [status, setStatus] = useState(null)
      const [papers, setPapers] = useState([])
      const [session, setSession] = useState(null)
      const [question, setQuestion] = useState(null)
      const [pendingNext, setPendingNext] = useState(null)
      const [feedback, setFeedback] = useState(null)
      const [value, setValue] = useState('')
      const [kind, setKind] = useState('fill')
      const [subject, setSubject] = useState('')
      const [count, setCount] = useState('10')
      const [paperId, setPaperId] = useState('')
      const [onlyAudited, setOnlyAudited] = useState(false)
      const [settingsDraft, setSettingsDraft] = useState({ kinds: ['fill', 'reading'], count: 10, subjects: [], onlyAudited: false })
      const [settingsOpen, setSettingsOpen] = useState(false)
      const [settingsBusy, setSettingsBusy] = useState(false)
      const [settingsError, setSettingsError] = useState(null)
      const settingsLoaded = useRef(false)
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState('')
      const [busy, setBusy] = useState(false)
      const [lookup, setLookup] = useState(null)
      const [lexicon, setLexicon] = useState(null)

      const load = useCallback(async () => {
        try {
          const [practiceData, paperData, lexiconData] = await Promise.all([getJson(API + '/practice?limit=10'), getJson(API + '/papers'), getJson(API + '/lexicon?limit=20')])
          setStatus(practiceData)
          setPapers(paperData.items || [])
          setLexicon(lexiconData)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load, props.refreshKey])

      // ROI-5 练习设置：挂载时读一次（只初始化一次），把默认题型/题量/科目/是否只抽已审核题带到工具条
      useEffect(() => {
        if (settingsLoaded.current) return
        settingsLoaded.current = true
        let cancelled = false
        ;(async () => {
          try {
            const data = await getJson(API + '/practice/settings')
            if (cancelled || !data || !data.settings) return
            applySettings(data.settings)
          } catch (err) {
            if (!cancelled) setSettingsError(err && err.message ? err.message : String(err))
          }
        })()
        return () => { cancelled = true }
      }, [])

      const applySettings = (settings) => {
        if (!settings) return
        const nextKinds = Array.isArray(settings.kinds) && settings.kinds.length > 0 ? settings.kinds : ['fill', 'reading']
        const nextSubjects = Array.isArray(settings.subjects) ? settings.subjects : []
        setSettingsDraft({ kinds: nextKinds, count: settings.count || 10, subjects: nextSubjects, onlyAudited: settings.onlyAudited === true })
        setOnlyAudited(settings.onlyAudited === true)
        setKind(current => (nextKinds.includes(current) ? current : nextKinds[0]))
        setCount(String(settings.count || 10))
        setSubject(nextSubjects.length === 1 ? nextSubjects[0] : '')
      }

      const toggleDraftKind = (value) => {
        setSettingsDraft(current => ({
          ...current,
          kinds: current.kinds.includes(value) ? current.kinds.filter(item => item !== value) : [...current.kinds, value],
        }))
      }

      const toggleDraftSubject = (value) => {
        setSettingsDraft(current => ({
          ...current,
          subjects: current.subjects.includes(value) ? current.subjects.filter(item => item !== value) : [...current.subjects, value],
        }))
      }

      const saveSettings = async () => {
        setSettingsBusy(true)
        setSettingsError(null)
        try {
          const result = await postJson(API + '/practice/settings', {
            kinds: settingsDraft.kinds,
            count: Number(settingsDraft.count) || 0,
            subjects: settingsDraft.subjects,
            onlyAudited: settingsDraft.onlyAudited === true,
          })
          applySettings(result.settings)
          setSettingsOpen(false)
          notify('success', result.line || '练习设置已保存')
        } catch (err) {
          setSettingsError(err && err.message ? err.message : String(err))
        } finally {
          setSettingsBusy(false)
        }
      }

      const begin = async (payloadOverride) => {
        setBusy(true)
        setError(null)
        try {
          const payload = payloadOverride || (kind === 'set'
            ? { kind: 'set', paperId: paperId || undefined, onlyAudited }
            : { kind, subject: subject || undefined, count: Number(count) || 10, onlyAudited })
          const result = await postJson(API + '/practice/start', payload)
          setSession(result.session)
          setQuestion(result.question)
          setPendingNext(null)
          setFeedback(null)
          setValue('')
          setNotice(result.line)
          await load()
        } catch (err) {
          const message = err && err.message ? err.message : String(err)
          if (message.indexOf('只抽已审核题') >= 0 || message.indexOf('empty-practice-audited') >= 0) {
            setError(null)
            notify('warn', '只抽已审核题时没有可用题目：去「练习设置」里关闭「只抽已审核题」，或先在题库审核通过一些题。')
          } else {
            setError(message)
          }
        } finally {
          setBusy(false)
        }
      }

      const resume = () => {
        if (!status || !status.active) return
        setSession(status.active)
        setQuestion(status.activeQuestion)
        setPendingNext(null)
        setFeedback(null)
        setValue('')
        setNotice('继续上次练习：第 ' + (status.active.index + 1) + ' / ' + status.active.total + ' 题')
      }

      const submit = async () => {
        if (!session) return
        if (String(value || '').trim() === '') { setError('先写答案再提交'); return }
        setBusy(true)
        setError(null)
        try {
          const result = await postJson(API + '/practice/answer', { id: session.id, answer: value })
          setSession(result.session)
          setPendingNext(result.nextQuestion)
          setFeedback({ correct: result.correct, expected: result.expected, analysis: result.analysis })
          setValue('')
          setNotice(result.line)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const next = () => {
        setFeedback(null)
        setValue('')
        if (pendingNext) {
          setQuestion(pendingNext)
          setPendingNext(null)
        } else {
          setQuestion(null)
        }
      }

      const reset = () => {
        setSession(null)
        setQuestion(null)
        setPendingNext(null)
        setFeedback(null)
        setValue('')
        setError(null)
        setLookup(null)
      }

      // LWT 风格：在文章里点词 → 查义 → 标记生词/在学/已会 → 回收进今日词本
      const sentenceOf = (text, word) => {
        const source = String(text || '')
        const index = source.toLowerCase().indexOf(String(word || '').toLowerCase())
        if (index < 0) return ''
        let start = index
        while (start > 0 && !/[.!?。！？\n]/.test(source[start - 1])) start -= 1
        let end = index
        while (end < source.length && !/[.!?。！？\n]/.test(source[end])) end += 1
        return source.slice(start, Math.min(end + 1, source.length)).trim().slice(0, 300)
      }

      const refreshLexicon = async () => {
        try { setLexicon(await getJson(API + '/lexicon?limit=20')) } catch { /* 保留旧列表 */ }
      }

      const openLookup = async (word) => {
        const context = question && question.passage ? sentenceOf(question.passage, word) : ''
        try {
          const result = await postJson(API + '/lexicon/lookup', {
            word,
            context,
            ...(question && question.passageId ? { passageId: question.passageId } : {}),
            remember: true,
          })
          setLookup(result)
          await refreshLexicon()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const markLookup = async (status) => {
        if (!lookup) return
        try {
          const result = await postJson(API + '/lexicon/mark', {
            word: lookup.word,
            status,
            ...(question && question.passageId ? { passageId: question.passageId } : {}),
            ...(lookup.contexts && lookup.contexts[0] && lookup.contexts[0].text ? { context: lookup.contexts[0].text } : {}),
          })
          setLookup({ ...lookup, status: result.item.status, statusText: result.item.status === 'new' ? '生词' : (result.item.status === 'learning' ? '在学' : '已会') })
          setNotice(result.line)
          await refreshLexicon()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const recycleWord = async (word) => {
        try {
          const result = await postJson(API + '/lexicon/recycle', { word, limit: 1 })
          setNotice(result.line)
          await refreshLexicon()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const recycleBatch = async () => {
        try {
          const result = await postJson(API + '/lexicon/recycle', { limit: 10 })
          setNotice(result.line)
          await refreshLexicon()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const renderPassage = (text) => h('div', { style: { ...styles.muted, marginTop: 8, background: 'var(--hero-surface, #f7f8fa)', padding: '8px 10px', borderRadius: 8, lineHeight: 1.9, whiteSpace: 'pre-wrap' } },
        String(text || '').split(/(\s+)/).map((token, index) => {
          const match = /^([^A-Za-z']*)([A-Za-z][A-Za-z'-]*)([^A-Za-z']*)$/.exec(token)
          if (!match) return token
          return h('span', { key: 'tok' + index },
            match[1],
            h('a', {
              style: { color: 'var(--hero-primary, #0369a1)', cursor: 'pointer', borderBottom: '1px dotted currentColor' },
              title: '点击查词',
              onClick: () => openLookup(match[2]),
            }, match[2]),
            match[3])
        }))

      const active = status && status.active ? status.active : null
      const historyRows = status && Array.isArray(status.sessions) ? status.sessions : []

      const startPanel = h('div', { style: styles.section },
        h(SectionTitle, null, '互动练习'),
        h('div', { style: styles.legend }, '本地判分，不调模型：填空题 / 阅读理解 / 题组（试卷）。作答前不显示答案，完成后写 practice.answer / practice.complete 学习事件；未完成的练习可随时续学。'),
        h('div', { style: { ...styles.toolbar, marginTop: 8 } },
          h('select', { style: styles.select, value: kind, onChange: event => setKind(event.target.value) },
            h('option', { value: 'fill' }, '填空题'),
            h('option', { value: 'reading' }, '阅读理解'),
            h('option', { value: 'set' }, '题组（试卷）')),
          kind === 'set'
            ? h('select', { style: styles.select, value: paperId, onChange: event => setPaperId(event.target.value) },
              h('option', { value: '' }, '最近一张试卷'),
              papers.slice(0, 10).map(paper => h('option', { key: paper.id, value: paper.id }, String(paper.title || paper.id).slice(0, 40))))
            : h('select', { style: styles.select, value: subject, onChange: event => setSubject(event.target.value) },
              h('option', { value: '' }, '全部科目'),
              subjects.map(item => h('option', { key: item.key, value: item.key }, item.name))),
          kind === 'set'
            ? null
            : h('input', { style: { ...styles.input, width: 80 }, type: 'number', min: 1, max: 50, value: count, onChange: event => setCount(event.target.value) }),
          h('button', { style: styles.buttonPrimary, onClick: () => begin(), disabled: busy }, busy ? '准备中…' : '开始练习'),
          active ? h('button', { style: styles.button, onClick: resume }, '继续：' + active.title + '（' + (active.index + 1) + '/' + active.total + '）') : null,
          h('button', { style: styles.button, onClick: () => setSettingsOpen(true) }, onlyAudited ? '练习设置 · 只抽已审核' : '练习设置')),
        !settingsOpen && settingsError ? h('div', { style: { ...styles.error, marginTop: 8 } }, '练习设置读取失败：' + settingsError) : null)

      const feedbackPanel = feedback
        ? h('div', { style: { marginTop: 10, padding: '8px 10px', borderRadius: 8, background: feedback.correct ? 'color-mix(in srgb, var(--hero-success) 15%, var(--hero-content))' : 'color-mix(in srgb, var(--hero-danger) 15%, var(--hero-content))' } },
          h('strong', { style: { color: feedback.correct ? 'var(--hero-success)' : 'var(--hero-danger)' } }, feedback.correct ? '✓ 答对了' : '✗ 答错了'),
          h('div', { style: { marginTop: 4, fontSize: 13 } }, '参考答案：' + (feedback.expected || '—')),
          feedback.analysis ? h('div', { style: { ...styles.muted, marginTop: 2 } }, '解析：' + feedback.analysis) : null)
        : null

      const questionPanel = session && question
        ? h('div', { style: { ...styles.card, marginTop: 12, border: '1px solid color-mix(in srgb, var(--hero-primary) 40%, transparent)' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
            h('strong', null, session.title),
            h('span', { style: styles.muted }, '第 ' + (session.index + 1) + ' / ' + session.total + ' 题 · 已答 ' + session.answered + ' · 正确 ' + session.correct)),
          question.passage
            ? renderPassage(question.passage)
            : null,
          lookup
            ? h('div', { style: { marginTop: 8, padding: '8px 10px', borderRadius: 8, background: 'color-mix(in srgb, var(--hero-primary) 10%, var(--hero-content))', border: '1px solid color-mix(in srgb, var(--hero-primary) 30%, transparent)' } },
              h('div', { style: { display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' } },
                h('strong', null, lookup.word),
                lookup.phonetic ? h('span', { style: styles.muted }, lookup.phonetic) : null,
                h('span', { style: styles.pill }, lookup.statusText || '未收录')),
              h('div', { style: { marginTop: 4 } }, lookup.meaning || '（本地暂无释义，可标记后回收再补）'),
              h('div', { style: { ...styles.muted, marginTop: 2 } },
                (lookup.sources && lookup.sources.length > 0 ? '来源：' + lookup.sources.join(' / ') : '未在本地词库')
                + (lookup.inToday ? ' · 已在今日词本' : '')),
              h('div', { style: { display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' } },
                h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => markLookup('new') }, '生词'),
                h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => markLookup('learning') }, '在学'),
                h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => markLookup('known') }, '已会'),
                h('button', { style: { ...styles.buttonPrimary, padding: '2px 8px', fontSize: 12 }, onClick: () => recycleWord(lookup.word) }, '回收进今日词本'),
                h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => setLookup(null) }, '关闭')))
            : null,
          h('div', { style: { marginTop: 10, fontSize: 15, fontWeight: 600 } }, (question.kind === 'fill' ? '填空：' : '') + question.stem),
          (question.options || []).length > 0
            ? h('div', { style: { display: 'grid', gap: 6, marginTop: 8 } },
              question.options.map((option, index) => {
                const letter = String.fromCharCode(65 + index)
                return h('button', {
                  key: letter,
                  style: { ...styles.button, textAlign: 'left', background: value === letter ? 'var(--hero-primary-soft)' : undefined, borderColor: value === letter ? 'var(--hero-primary)' : undefined },
                  onClick: () => { if (!feedback) setValue(letter) },
                }, letter + '. ' + option)
              }))
            : h('input', {
              style: { ...styles.input, width: '100%', marginTop: 8 },
              placeholder: '写下答案后按 Enter 或点提交',
              value,
              onChange: event => setValue(event.target.value),
              onKeyDown: event => { if (event.key === 'Enter' && !feedback) submit() },
              disabled: Boolean(feedback),
            }),
          feedbackPanel,
          h('div', { style: { marginTop: 10, display: 'flex', gap: 8 } },
            feedback
              ? h('button', { style: styles.buttonPrimary, onClick: next }, pendingNext ? '下一题' : '完成')
              : h('button', { style: styles.buttonPrimary, onClick: submit, disabled: busy || String(value || '').trim() === '' }, busy ? '判分中…' : '提交答案'),
            h('button', { style: styles.button, onClick: reset }, '结束这组')))
        : null

      const donePanel = session && session.status === 'done' && !question
        ? h('div', { style: { ...styles.card, marginTop: 12 } },
          h('strong', null, '这组练习已完成'),
          h('div', { style: { ...styles.muted, marginTop: 6 } }, '正确 ' + session.correct + ' / ' + session.total + ' · 正确率 ' + (session.accuracy ?? 0) + '%'),
          h('div', { style: { marginTop: 8, display: 'flex', gap: 8 } },
            h('button', { style: styles.buttonPrimary, onClick: () => { reset(); begin() } }, '再练一组'),
            h('button', { style: styles.button, onClick: reset }, '关闭')))
        : null

      const activePanel = !session && active
        ? h('div', { style: { ...styles.card, marginTop: 12 } },
          h('strong', null, '上次练习未完成'),
          h('div', { style: { ...styles.muted, marginTop: 4 } }, active.title + ' · 第 ' + (active.index + 1) + ' / ' + active.total + ' 题'),
          h('button', { style: { ...styles.buttonPrimary, marginTop: 8 }, onClick: resume }, '继续练习'))
        : null

      const historyPanel = h('div', { style: styles.section },
        h(SectionTitle, null, '练习记录'),
        historyRows.length === 0
          ? h(EmptyBlock, { text: '还没有练习记录', hint: '先开始一组填空或阅读理解。' })
          : h('div', { style: { overflowX: 'auto', marginTop: 8 } },
            h('table', { style: { ...styles.table, minWidth: 620 } },
              h('thead', null, h('tr', null,
                h('th', { style: styles.th }, '类型'),
                h('th', { style: styles.th }, '标题'),
                h('th', { style: styles.th }, '正确 / 题数'),
                h('th', { style: styles.th }, '正确率'),
                h('th', { style: styles.th }, '状态'),
                h('th', { style: styles.th }, '时间'))),
              h('tbody', null, historyRows.map(item => h('tr', { key: item.id },
                h('td', { style: styles.td }, PRACTICE_KIND_TEXT[item.kind] || item.kind),
                h('td', { style: styles.td }, String(item.title || '').slice(0, 40)),
                h('td', { style: styles.td }, item.correct + ' / ' + item.total),
                h('td', { style: styles.td }, (item.accuracy ?? 0) + '%'),
                h('td', { style: styles.td }, item.status === 'done' ? '已完成' : '进行中'),
                h('td', { style: styles.td }, fmtTime(item.updatedAt))))))))

      const lexiconCounts = (lexicon && lexicon.counts) || { new: 0, learning: 0, known: 0, total: 0 }
      const lexiconRows = lexicon && Array.isArray(lexicon.items) ? lexicon.items : []
      const lexiconPanel = h('div', { style: styles.section },
        h(SectionTitle, null, '上下文生词本'),
        h('div', { style: styles.legend }, '阅读/练习里点词查询会记到这里；标记「生词 / 在学 / 已会」，回收后进入今日词本，用拼写/听写复习。'),
        h('div', { style: { ...styles.muted, marginTop: 4, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' } },
          h('span', null, '生词 ' + lexiconCounts.new + ' · 在学 ' + lexiconCounts.learning + ' · 已会 ' + lexiconCounts.known),
          h('button', { style: { ...styles.buttonPrimary, padding: '2px 10px', fontSize: 12 }, onClick: recycleBatch }, '回收 10 个进今日词本')),
        lexiconRows.length === 0
          ? h(EmptyBlock, { text: '还没有上下文生词', hint: '在阅读理解题的文章里点一个单词试试。' })
          : h('div', { style: { overflowX: 'auto', marginTop: 8 } },
            h('table', { style: { ...styles.table, minWidth: 620 } },
              h('thead', null, h('tr', null,
                h('th', { style: styles.th }, '单词'),
                h('th', { style: styles.th }, '状态'),
                h('th', { style: styles.th }, '释义'),
                h('th', { style: styles.th }, '上下文'),
                h('th', { style: styles.th }, '操作'))),
              h('tbody', null, lexiconRows.map(item => h('tr', { key: item.id },
                h('td', { style: styles.td }, item.word),
                h('td', { style: styles.td }, item.status === 'new' ? '生词' : (item.status === 'learning' ? '在学' : '已会')),
                h('td', { style: styles.td }, item.meaning || '—'),
                h('td', { style: { ...styles.td, maxWidth: 260 } }, String((item.contexts && item.contexts[0] && item.contexts[0].text) || '').slice(0, 60) || '—'),
                h('td', { style: styles.td },
                  h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => recycleWord(item.word) }, '回收'))))))))

      const settingsModal = h(Modal, {
        open: settingsOpen,
        title: '练习设置',
        width: 660,
        onClose: () => setSettingsOpen(false),
        footer: h('div', { style: { display: 'flex', gap: 8, justifyContent: 'flex-end' } },
          h('button', { style: styles.button, onClick: () => setSettingsOpen(false) }, '取消'),
          h('button', { style: styles.buttonPrimary, onClick: saveSettings, disabled: settingsBusy }, settingsBusy ? '保存中…' : '保存')),
      },
      h('div', { style: { display: 'grid', gap: 14 } },
        settingsError ? h('div', { style: styles.error }, '练习设置出错：' + settingsError) : null,
        h('div', null,
          h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '题型（可多选，至少选一个）'),
          h('div', { style: { display: 'flex', gap: 14, flexWrap: 'wrap' } },
            ['fill', 'reading', 'set'].map(value => h('label', { key: value, style: { display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' } },
              h('input', { type: 'checkbox', checked: settingsDraft.kinds.includes(value), onChange: () => toggleDraftKind(value) }),
              PRACTICE_KIND_TEXT[value])))),
        h('div', null,
          h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '默认题量（1-50）'),
          h('input', {
            style: { ...styles.input, width: 120 },
            type: 'number',
            min: 1,
            max: 50,
            value: settingsDraft.count,
            onChange: event => setSettingsDraft(current => ({ ...current, count: event.target.value })),
          })),
        h('div', null,
          h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '来源科目（不选 = 全部科目）'),
          subjects.length === 0
            ? h('div', { style: styles.muted }, '当前档案还没有科目，先在设置里建科目')
            : h('div', { style: { display: 'grid', gap: 6, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' } },
              subjects.map(item => h('label', { key: item.key, style: { display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' } },
                h('input', { type: 'checkbox', checked: settingsDraft.subjects.includes(item.key), onChange: () => toggleDraftSubject(item.key) }),
                item.name)))),
        h('label', { style: { display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' } },
          h('input', { type: 'checkbox', checked: settingsDraft.onlyAudited, onChange: event => setSettingsDraft(current => ({ ...current, onlyAudited: event.target.checked })) }),
          h('span', null, '只抽已审核题（来源更稳，题会少一些）')),
        h('div', { style: styles.muted }, '只抽已审核题时，填空/阅读理解只从「可正式组卷」的题里抽；题组只保留试卷快照里「已审核」的题。')))

      return h('div', null,
        settingsModal,
        error ? h(ErrorBlock, { text: '练习接口出错：' + error, onRetry: load }) : null,
        notice ? h('div', { style: { ...styles.muted, marginTop: 12 } }, notice) : null,
        startPanel,
        questionPanel,
        donePanel,
        activePanel,
        lexiconPanel,
        historyPanel)
    }
