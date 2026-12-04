    // ── 模考严格模式（ROI 5 · 第一步）：按试卷快照计时作答，交卷本地自动判分 ─────
    const MOCK_KIND_TEXT = { choice: '单选', judge: '判断', fill: '填空', cloze: '完形', read: '阅读', calc: '计算', proof: '证明', program: '编程', translation: '翻译', writing: '写作', short: '简答' }

    /** 秒 → mm:ss。 */
    function mockClock (seconds) {
      const safe = Math.max(0, Math.round(Number(seconds) || 0))
      return String(Math.floor(safe / 60)).padStart(2, '0') + ':' + String(safe % 60).padStart(2, '0')
    }

    /** 选择题/判断题的选项：选择题用 A/B/C/D 作值；判断题没给选项时默认「正确/错误」。 */
    function mockChoicesOf (question) {
      const options = Array.isArray(question.options) ? question.options : []
      if (options.length > 0) return options.map((option, index) => ({ value: String.fromCharCode(65 + index), label: String(option) }))
      if (String(question.kind || '') === 'judge') return [{ value: '正确', label: '正确' }, { value: '错误', label: '错误' }]
      return []
    }

    /** 模考：全屏浮层 + 倒计时 + 题目列表 + 交卷结果（答案与判分都在服务端，页面只收题面）。 */
    function MockExam (props) {
      const paperId = String(props.paperId || '')
      const [session, setSession] = useState(null)
      const [answers, setAnswers] = useState({})
      const [remaining, setRemaining] = useState(0)
      const [loading, setLoading] = useState(true)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const [result, setResult] = useState(null)
      const [autoTried, setAutoTried] = useState(false)
      const [runKey, setRunKey] = useState(0)
      // 主观题人工评分：每题得分（字符串，提交时转数字）与保存中状态
      const [manualScores, setManualScores] = useState({})
      const [gradeBusy, setGradeBusy] = useState(false)
      const submitLock = useRef(false)

      // 打开即取题；「再考一次」用 runKey 重开一场（旧场次留在服务端记录里）
      useEffect(() => {
        let alive = true
        submitLock.current = false
        setSession(null)
        setAnswers({})
        setResult(null)
        setManualScores({})
        setGradeBusy(false)
        setError(null)
        setAutoTried(false)
        setRemaining(0)
        setLoading(true)
        const payload = { paperId }
        if (Number.isFinite(Number(props.durationMin)) && Number(props.durationMin) > 0) payload.durationMin = Number(props.durationMin)
        postJson(API + '/mock/start', payload)
          .then(data => {
            if (!alive) return
            // 先定倒计时再挂 session：避免 0 秒瞬间触发自动交卷
            setRemaining(Math.max(0, Math.round((Number(data.durationMin) || 0) * 60)))
            setSession(data)
            notify('success', '开始模考《' + data.title + '》：' + data.itemCount + ' 题 / ' + data.durationMin + ' 分钟')
          })
          .catch(err => {
            if (alive) setError(err && err.message ? err.message : String(err))
          })
          .finally(() => {
            if (alive) setLoading(false)
          })
        return () => { alive = false }
      }, [paperId, props.durationMin, runKey])

      // 倒计时（交卷后停表）
      useEffect(() => {
        if (!session || result) return undefined
        const timer = setInterval(() => setRemaining(value => (value > 0 ? value - 1 : 0)), 1000)
        return () => clearInterval(timer)
      }, [session, result])

      const submit = useCallback(async (auto) => {
        if (!session || result || submitLock.current) return
        submitLock.current = true
        setBusy(true)
        setError(null)
        try {
          const data = await postJson(API + '/mock/submit', { id: session.id, answers })
          setResult(data)
          setManualScores({})
          notify(data.manualCount > 0 ? 'warn' : 'success', data.line)
        } catch (err) {
          submitLock.current = false
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }, [session, result, answers])

      // 主观题人工评分：把每题输入框的分数（留空按 0）提交到 /mock/grade，成功后用返回的总分刷新结果面板
      const saveGrade = useCallback(async () => {
        if (!session || !result || gradeBusy) return
        const questions = Array.isArray(result.manualQuestions) ? result.manualQuestions : []
        const scores = {}
        for (const question of questions) {
          const raw = manualScores[question.id]
          scores[question.id] = raw === undefined || raw === null || String(raw).trim() === '' ? 0 : Number(raw)
        }
        setGradeBusy(true)
        setError(null)
        try {
          const data = await postJson(API + '/mock/grade', { id: session.id, scores })
          setResult(current => (current ? { ...current, ...data, graded: true } : data))
          setManualScores(current => {
            const next = { ...current }
            for (const question of questions) {
              const raw = next[question.id]
              next[question.id] = raw === undefined || raw === null || String(raw).trim() === '' ? 0 : Number(raw)
            }
            return next
          })
          notify('success', data.line)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setGradeBusy(false)
        }
      }, [session, result, gradeBusy, manualScores])

      // 倒计时到 0 自动交卷（autoTried 防止失败后无限重试）
      useEffect(() => {
        if (!session || result || busy || loading || autoTried) return
        if (remaining > 0) return
        setAutoTried(true)
        submit(true)
      }, [remaining, session, result, busy, loading, autoTried, submit])

      const close = useCallback(async () => {
        if (session && !result) {
          const ok = typeof window !== 'undefined' && typeof window.confirm === 'function'
            ? window.confirm('还没交卷，关闭后这场模考会作废（不计成绩）。确定关闭？')
            : true
          if (!ok) return
          try { await postJson(API + '/mock/abandon', { id: session.id }) } catch { /* 作废失败也允许关窗口 */ }
        }
        if (typeof props.onClose === 'function') props.onClose()
      }, [session, result, props.onClose])

      useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') { event.preventDefault(); close() } }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [close])

      const restart = () => { submitLock.current = false; setRunKey(key => key + 1) }
      const change = (questionId, value) => setAnswers(current => ({ ...current, [questionId]: value }))
      const locked = Boolean(result) || busy || remaining === 0 || loading

      const groups = useMemo(() => {
        const out = []
        let current = null
        for (const question of (session && Array.isArray(session.questions) ? session.questions : [])) {
          const key = String(question.subject || '') + '|' + String(question.section || '')
          if (!current || current.key !== key) {
            current = { key, subject: String(question.subject || ''), section: String(question.section || ''), points: question.points, items: [] }
            out.push(current)
          }
          current.items.push(question)
        }
        return out
      }, [session])

      const renderQuestion = (question) => {
        const value = answers[question.id] === undefined || answers[question.id] === null ? '' : String(answers[question.id])
        const choices = mockChoicesOf(question)
        const kind = String(question.kind || '')
        let control = null
        if ((kind === 'choice' || kind === 'judge') && choices.length > 0) {
          control = h('div', { style: { display: 'grid', gap: 6, marginTop: 8 } },
            choices.map(choice => h('label', {
              key: choice.value,
              style: {
                display: 'flex', gap: 8, alignItems: 'flex-start', padding: '6px 10px', borderRadius: 10, fontSize: 13,
                border: '1px solid ' + (value === choice.value ? 'var(--hero-primary)' : 'var(--hero-border)'),
                background: value === choice.value ? 'var(--hero-primary-soft)' : 'transparent',
                cursor: locked ? 'default' : 'pointer',
              },
            },
            h('input', {
              type: 'radio', name: 'mock-' + question.id, value: choice.value,
              checked: value === choice.value, disabled: locked,
              onChange: () => change(question.id, choice.value),
              style: { marginTop: 3 },
            }),
            h('span', null, (choice.value.length === 1 ? choice.value + '. ' : '') + choice.label))))
        } else if (kind === 'fill' || kind === 'cloze') {
          control = h('input', {
            style: { ...styles.input, width: '100%', marginTop: 8 },
            value, placeholder: '填空作答（多空可用 | 分隔）', disabled: locked,
            onChange: event => change(question.id, event.target.value),
          })
        } else {
          control = h('textarea', {
            style: { ...styles.input, width: '100%', minHeight: 76, marginTop: 8, fontFamily: 'inherit', resize: 'vertical' },
            value, placeholder: '在这里作答（交卷后待人工判分）', disabled: locked,
            onChange: event => change(question.id, event.target.value),
          })
        }
        return h('div', { key: question.id, style: { borderTop: '1px dashed var(--hero-border)', paddingTop: 12, marginTop: 12 } },
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' } },
            h('strong', { style: { fontSize: 13 } }, String(question.no) + '.'),
            h('span', { style: styles.pill }, MOCK_KIND_TEXT[kind] || kind || '题目'),
            h('span', { style: styles.muted }, String(question.points) + ' 分')),
          question.passage
            ? h('div', { style: { ...styles.muted, marginTop: 6, background: 'var(--hero-surface, #f7f8fa)', padding: '8px 10px', borderRadius: 8, lineHeight: 1.9, whiteSpace: 'pre-wrap' } }, question.passage)
            : null,
          h('div', { style: { marginTop: 6, fontSize: 14, lineHeight: 1.7, whiteSpace: 'pre-wrap' } }, question.stem),
          control)
      }

      // 人工题清单：优先用交卷响应里的 manualQuestions（含参考答案/解析），老响应退回 manualIds + 本地题目
      const manualQuestions = result && Array.isArray(result.manualQuestions)
        ? result.manualQuestions
        : (result && Array.isArray(result.manualIds)
            ? result.manualIds.map(id => {
              const hit = ((session && session.questions) || []).find(question => question.id === id) || {}
              return { id, no: hit.no, stem: hit.stem, kind: hit.kind, points: hit.points, expected: hit.answer, analysis: hit.analysis }
            })
            : [])
      const manualScoreValue = (id) => {
        const local = manualScores[id]
        if (local !== undefined) return String(local)
        if (result && result.manualScores && result.manualScores[id] !== undefined) return String(result.manualScores[id])
        return ''
      }

      const resultPanel = result
        ? h('div', null,
          h('div', { style: { display: 'flex', gap: 20, alignItems: 'baseline', flexWrap: 'wrap' } },
            h('div', null,
              h('div', { style: styles.cardLabel }, result.graded ? '总分' : '自动判分'),
              h('div', { style: { fontSize: 30, fontWeight: 750, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' } }, String(result.totalScore) + ' / ' + String(result.graded ? result.fullScore : result.autoFullScore))),
            h('div', { style: { display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'baseline' } },
              h('span', { style: { color: 'var(--hero-success)', fontWeight: 650 } }, '对 ' + String(result.correctCount)),
              h('span', { style: { color: 'var(--hero-danger)', fontWeight: 650 } }, '错 ' + String(result.wrongCount)),
              h('span', { style: styles.muted }, result.graded ? '主观已评 ' + String(result.manualCount) : '待人工 ' + String(result.manualCount)))),
          h('div', { style: { ...styles.muted, marginTop: 6 } },
            result.graded
              ? '整卷满分 ' + String(result.fullScore) + ' 分 · 自动 ' + String(result.autoScore) + ' + 主观 ' + String(result.manualScore) + ' = 总分 ' + String(result.totalScore) + ' 分 · ' + (result.line || '')
              : '整卷满分 ' + String(result.fullScore) + ' 分 · 主观题不计入自动分，需人工批改 · ' + (result.line || '')),
          result.wrong && result.wrong.length > 0
            ? h('div', { style: styles.section },
              h('div', { style: styles.sectionTitle }, '错题 ' + String(result.wrong.length) + ' 道'),
              h('div', { style: { overflowX: 'auto' } },
                h('table', { style: styles.table },
                  h('thead', null, h('tr', null,
                    h('th', { style: styles.th }, '题号'),
                    h('th', { style: styles.th }, '题干'),
                    h('th', { style: styles.th }, '你的答案'),
                    h('th', { style: styles.th }, '正确答案'),
                    h('th', { style: styles.th }, '解析'))),
                  h('tbody', null, result.wrong.map(row => h('tr', { key: row.id },
                    h('td', { style: styles.td }, String(row.no)),
                    h('td', { style: { ...styles.td, maxWidth: 320 } }, String(row.stem || '').slice(0, 80)),
                    h('td', { style: styles.td }, row.given === '' || row.given === undefined ? '（空）' : String(row.given)),
                    h('td', { style: styles.td }, String(row.expected || '—')),
                    h('td', { style: { ...styles.td, maxWidth: 260 } }, String(row.analysis || '—').slice(0, 120))))))))
            : null,
          manualQuestions.length > 0
            ? h('div', { style: styles.section },
              h('div', { style: styles.sectionTitle }, '主观题人工评分 ' + String(manualQuestions.length) + ' 道'),
              h('div', { style: { ...styles.muted, marginBottom: 8 } },
                result.graded ? '已保存评分，可修改后重新保存。' : '按每题分值给分（0 ~ 该题分值），保存后计入总分。'),
              manualQuestions.map(question => h('div', {
                key: question.id,
                style: { borderTop: '1px dashed var(--hero-border)', paddingTop: 10, marginTop: 10 },
              },
              h('div', { style: { display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' } },
                h('strong', { style: { fontSize: 13 } }, String(question.no) + '.'),
                h('span', { style: styles.pill }, MOCK_KIND_TEXT[question.kind] || '主观题'),
                h('span', { style: styles.muted }, '满分 ' + String(question.points) + ' 分')),
              h('div', { style: { marginTop: 4, fontSize: 13, lineHeight: 1.6, whiteSpace: 'pre-wrap' } }, String(question.stem || '').slice(0, 120)),
              h('div', { style: { ...styles.muted, marginTop: 4 } }, '参考答案：' + (String(question.expected || '').trim() || '—')),
              h('div', { style: { ...styles.muted, marginTop: 2 } }, '解析：' + (String(question.analysis || '').trim() || '—')),
              h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 } },
                h('span', { style: styles.muted }, '得分'),
                h('input', {
                  type: 'number', min: 0, max: question.points, step: '0.5',
                  style: { ...styles.input, width: 90, padding: '3px 8px', fontSize: 13 },
                  value: manualScoreValue(question.id),
                  disabled: gradeBusy,
                  onChange: event => setManualScores(current => ({ ...current, [question.id]: event.target.value })),
                }),
                h('span', { style: styles.muted }, '/ ' + String(question.points) + ' 分')))),
              h('button', {
                style: { ...styles.buttonPrimary, marginTop: 10 },
                onClick: saveGrade,
                disabled: gradeBusy,
              }, gradeBusy ? '保存中…' : (result.graded ? '重新保存评分' : '保存评分')))
            : null,
          h('div', { style: { display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' } },
            h('button', { style: styles.buttonPrimary, onClick: restart }, '再考一次'),
            h('button', { style: styles.button, onClick: close }, '关闭')))
        : null

      const examPanel = session && !result
        ? h('div', null, groups.map(group => h('div', { key: group.key, style: { marginBottom: 20 } },
          h('div', { style: { display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap', marginTop: 4 } },
            h('div', { style: { fontSize: 15, fontWeight: 700 } }, (group.subject ? group.subject + ' · ' : '') + (group.section || '题目')),
            h('span', { style: styles.muted }, '每题 ' + String(group.points) + ' 分 · ' + String(group.items.length) + ' 题')),
          group.items.map(question => renderQuestion(question)))))
        : null

      return h('div', {
        style: { position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(17,17,17,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 },
        onClick: close,
        role: 'presentation',
      },
      h('div', {
        role: 'dialog', 'aria-modal': 'true', 'aria-label': '模考严格模式',
        onClick: event => event.stopPropagation(),
        style: { width: 'min(960px, 96vw)', maxHeight: '85vh', display: 'flex', flexDirection: 'column', background: 'var(--hero-content, #fff)', color: 'var(--hero-text, #11181C)', borderRadius: 16, border: '1px solid var(--hero-border)', boxShadow: '0 16px 48px rgba(0,0,0,.32)', overflow: 'hidden' },
      },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 18px', borderBottom: '1px solid var(--hero-border)' } },
        h('div', { style: { minWidth: 0, flex: '1 1 260px' } },
          h('div', { style: { fontSize: 17, fontWeight: 700 } }, (result ? '模考结果 · ' : '模考严格模式 · ') + (session ? session.title : '准备中')),
          h('div', { style: styles.muted }, session
            ? (String(session.itemCount) + ' 题 · 限时 ' + String(session.durationMin) + ' 分钟' + (result ? ' · 已交卷' : ' · 到点自动交卷'))
            : (loading ? '正在取题…' : ''))),
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
          result
            ? null
            : h('span', {
              title: '剩余时间',
              style: { ...styles.pill, fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: remaining <= 60 ? 'var(--hero-danger)' : 'var(--hero-text)' },
            }, mockClock(remaining)),
          result
            ? null
            : h('button', { style: styles.buttonPrimary, onClick: () => submit(false), disabled: busy || !session || remaining === 0 }, busy ? '交卷中…' : '交卷'),
          h('button', { style: styles.button, onClick: close }, result ? '关闭' : '放弃'))),
      h('div', { style: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '14px 18px 24px' } },
        error ? h('div', { style: styles.error }, '模考出错：' + error) : null,
        loading ? h('div', { style: styles.empty }, '正在生成模考试卷…') : null,
        resultPanel,
        examPanel)))
    }
