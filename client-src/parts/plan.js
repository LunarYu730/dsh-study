    function PlanTab (props) {
      const [plan, setPlan] = useState(null)
      const [error, setError] = useState(null)
      const [label, setLabel] = useState('')
      const [reason, setReason] = useState('')

      // 阶段日期与考试日可以自己调，不再只吃档案模板
      const [phaseDraft, setPhaseDraft] = useState({})
      const [examDraft, setExamDraft] = useState('')
      const [draftReady, setDraftReady] = useState(false)
      const [wizardMinutes, setWizardMinutes] = useState(120)
      const [wizardSubjects, setWizardSubjects] = useState('')
      const [wizardPreview, setWizardPreview] = useState(null)
      const [wizardNotice, setWizardNotice] = useState('')
      const [adaptive, setAdaptive] = useState(null)
      const [adaptiveNotice, setAdaptiveNotice] = useState('')
      const [preview, setPreview] = useState(null)

      useEffect(() => {
        if (!plan || draftReady) return
        const next = {}
        for (const phase of plan.phases || []) next[phase.id] = { start: phase.start || '', end: phase.end || '' }
        setPhaseDraft(next)
        setExamDraft(plan.examDate || '')
        setDraftReady(true)
      }, [plan, draftReady])

      const saveSchedule = async () => {
        try {
          const phases = Object.keys(phaseDraft).map(key => ({ id: Number(key), ...phaseDraft[key] }))
          const result = await postJson(API + '/plan', { phases, examDate: examDraft, reason })
          setReason('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const resetSchedule = async () => {
        try {
          await postJson(API + '/plan', { resetPhases: true, resetExam: true, reason: '恢复默认排期' })
          setDraftReady(false)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const patchTask = async (id, patch) => {
        try {
          await postJson(API + '/plan', { updateTasks: [{ id, ...patch }] })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const shiftTask = async (task, days) => {
        const base = task.date ? new Date(task.date + 'T00:00:00') : new Date()
        base.setDate(base.getDate() + days)
        const next = base.toISOString().slice(0, 10)
        await patchTask(task.id, { date: next })
      }

      const removeTask = async (id) => {
        try {
          await postJson(API + '/plan', { removeTasks: [id] })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const [newDate, setNewDate] = useState('')

      const load = useCallback(async () => {
        try {
          const [data, adaptiveData] = await Promise.all([getJson(API + '/plan'), getJson(API + '/plan/adaptive')])
          setPlan(data)
          setAdaptive(adaptiveData)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load, props.refreshKey])

      const addTask = async () => {
        try {
          await postJson(API + '/plan', { addTasks: [{ label, date: newDate }], reason })
          setLabel('')
          setNewDate('')
          setReason('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const toggle = async (id) => {
        try {
          await postJson(API + '/plan', { toggleTasks: [id] })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const applySuggestion = async (id, accept) => {
        try {
          const result = await postJson(API + '/plan/adaptive/apply', { id, accept })
          setAdaptiveNotice(result.line)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const runWizard = async (apply) => {
        try {
          const subjects = wizardSubjects.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
            const parts = line.split(/[|｜\t]/).map(item => item.trim())
            return { book: parts[0] || '', progress: parts.slice(1).join(' · ') }
          })
          const result = await postJson(API + '/plan/generate', {
            examDate: examDraft || (plan && plan.examDate) || '',
            dailyMinutes: Number(wizardMinutes) || 120,
            subjects,
            apply: apply === true,
          })
          setWizardNotice(result.line)
          setWizardPreview(result)
          if (apply === true) await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const phases = (plan && plan.phases) || []
      const tasks = (plan && plan.tasks) || []
      const phaseValue = (id, field) => (phaseDraft[id] && phaseDraft[id][field]) || ''
      const setPhaseValue = (id, field, value) => setPhaseDraft(prev => ({ ...prev, [id]: { ...(prev[id] || {}), [field]: value } }))
      const todayIso = new Date().toLocaleDateString('sv')
      return h('div', null,
        error ? h('div', { style: { ...styles.error, marginTop: 12 } }, '计划接口出错：' + error) : null,
        h('div', { style: styles.section },
          h(SectionTitle, null, '计划向导（按进度自动排周计划）'),
          h('div', { style: styles.legend }, '填考试日 + 每天可用分钟 + 每科“书/资料 | 学到哪”，按 基础→强化→真题→冲刺 切成周任务；生成后仍可在下面逐条改。'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } },
            h('input', { style: { ...styles.input, width: 170 }, type: 'date', value: examDraft, onChange: event => setExamDraft(event.target.value) }),
            h('input', { style: { ...styles.input, width: 130 }, type: 'number', min: 20, max: 720, value: wizardMinutes, onChange: event => setWizardMinutes(event.target.value) }),
            h('span', { style: styles.muted }, '每天分钟')),
          h('textarea', {
            style: { ...styles.input, width: '100%', minWidth: 0, height: 88, fontFamily: 'inherit', marginTop: 8 },
            placeholder: '每行一科：科目书/资料 | 学到哪（例：高数 同济第七版 | 第 3 章，刚开始\n英语 专升本 3500 词 | 背到 1200）',
            value: wizardSubjects,
            onChange: event => setWizardSubjects(event.target.value),
          }),
          h('div', { style: { display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' } },
            h('button', { style: styles.button, onClick: () => runWizard(false) }, '生成预览'),
            h('button', { style: styles.buttonPrimary, onClick: () => runWizard(true) }, '生成并应用'),
            wizardNotice ? h('span', { style: styles.muted }, wizardNotice) : null),
          wizardPreview
            ? h('div', { style: { ...styles.muted, marginTop: 8 } },
              wizardPreview.weeks + ' 周 / ' + wizardPreview.taskCount + ' 项任务 · ' + (wizardPreview.phases || []).map(phase => phase.name + ' ' + phase.weeks + ' 周').join(' · '))
            : null),
        h('div', { style: styles.section },
          h(SectionTitle, null, '排期（可自己调）'),
          h('div', { style: styles.legend }, '这些日期默认来自档案模板；改了只存在本档案的计划里，不影响模板，随时能恢复默认。'),
          h('div', { style: { ...styles.toolbar, marginTop: 0 } },
            h('span', { style: { fontSize: 13 } }, '考试日'),
            h('input', { style: { ...styles.input, minWidth: 165 }, type: 'date', value: examDraft, onChange: event => setExamDraft(event.target.value) }),
            plan && plan.examDate !== plan.examDateDefault
              ? h('span', { style: styles.muted }, '默认 ' + (plan.examDateDefault || '未设置'))
              : null,
            h('input', { style: styles.input, placeholder: '调整原因（可空）', value: reason, onChange: event => setReason(event.target.value) }),
            h('button', { style: styles.buttonPrimary, onClick: saveSchedule }, '保存排期'),
            h('button', { style: styles.button, onClick: resetSchedule }, '恢复默认')),
          h('div', { style: { display: 'grid', gap: 8, marginTop: 12 } },
            phases.map(phase => h('div', { key: phase.id, style: { ...styles.card, display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' } },
              h('div', { style: { minWidth: 140 } },
                h('div', { style: { fontWeight: 600 } }, phase.id + ' · ' + phase.name),
                h('div', { style: styles.muted }, phase.adjusted ? '已调整' : '默认')),
              h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
                h('input', { style: { ...styles.input, minWidth: 148 }, type: 'date', value: phaseValue(phase.id, 'start'), onChange: event => setPhaseValue(phase.id, 'start', event.target.value) }),
                h('span', { style: styles.muted }, '→'),
                h('input', { style: { ...styles.input, minWidth: 148 }, type: 'date', value: phaseValue(phase.id, 'end'), onChange: event => setPhaseValue(phase.id, 'end', event.target.value) })))))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '自适应建议'),
          h('div', { style: styles.legend }, '按门槛 / 到期错题 / 掌握度 / 近 7 天事件 / 计划负载本地算出的调整建议；接受会写进计划，忽略也会留记录。'),
          adaptiveNotice ? h('div', { style: { ...styles.muted, marginTop: 6 } }, adaptiveNotice) : null,
          preview
            ? h('div', { style: { ...styles.card, padding: '10px 12px', marginTop: 8, borderColor: 'color-mix(in srgb, var(--hero-primary) 45%, transparent)' } },
              h('div', { style: { fontWeight: 650 } }, '确认加入计划？'),
              h('div', { style: styles.muted }, '新增任务：' + ((preview.addTasks && preview.addTasks[0] && preview.addTasks[0].label) || '（无）') + ' · 理由：' + preview.reason),
              h('div', { style: { marginTop: 8, display: 'flex', gap: 8 } },
                h('button', { style: styles.buttonPrimary, onClick: () => { const id = preview.id; setPreview(null); applySuggestion(id, true) } }, '确认加入'),
                h('button', { style: styles.button, onClick: () => setPreview(null) }, '取消')))
            : null,
          !adaptive || adaptive.suggestions.length === 0
            ? h('div', { style: styles.empty }, adaptive ? adaptive.line : '正在计算…')
            : h('div', { style: { display: 'grid', gap: 8 } },
              adaptive.suggestions.map(item => h('div', { key: item.id, style: { ...styles.card, padding: '10px 12px' } },
                h('div', { style: { fontWeight: 650 } }, item.title),
                h('div', { style: { ...styles.muted, marginTop: 4, lineHeight: 1.7 } }, item.reason),
                h('div', { style: { marginTop: 8, display: 'flex', gap: 8 } },
                  item.addTasks && item.addTasks.length > 0
                    ? h('button', { style: { ...styles.buttonPrimary, padding: '3px 10px', fontSize: 12 }, onClick: () => setPreview(item) }, '加入计划')
                    : null,
                  h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => applySuggestion(item.id, false) }, '忽略')))),
          adaptive && adaptive.snapshot
            ? h('div', { style: { ...styles.muted, marginTop: 8 } }, '现状：门槛未达 ' + adaptive.snapshot.gatesUnmet + ' 项 · 到期错题 ' + adaptive.snapshot.dueMistakes + ' 道 · 未完成任务 ' + adaptive.snapshot.openTasks + ' 项 · 近 7 天事件 ' + adaptive.snapshot.events7d + ' 个')
            : null)),
        h('div', { style: styles.section },
          h(SectionTitle, null, '任务'),
          h('div', { style: { ...styles.toolbar, marginTop: 0 } },
            h('input', { style: styles.input, placeholder: '新任务，如 高数计算 15 题', value: label, onChange: e => setLabel(e.target.value) }),
            h('input', { style: { ...styles.input, minWidth: 155 }, type: 'date', value: newDate, onChange: e => setNewDate(e.target.value) }),
            h('button', { style: styles.buttonPrimary, onClick: addTask }, '加入')),
          tasks.length === 0
            ? h('div', { style: styles.empty }, '还没有任务。会话里说「今晚排 3 个任务」或在这里手动加。')
            : h('div', { style: { display: 'grid', gap: 8 } },
              tasks.slice().sort((left, right) => String(left.date || '9999-12-31').localeCompare(String(right.date || '9999-12-31'))).map(task => h('div', { key: task.id, style: { display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, flexWrap: 'wrap' } },
                h('input', { type: 'checkbox', checked: task.done === true, onChange: () => toggle(task.id) }),
                h('span', { style: { flex: '1 1 200px', textDecoration: task.done ? 'line-through' : 'none', opacity: task.done ? 0.55 : 1 } }, task.label),
                h('input', {
                  style: { ...styles.input, minWidth: 148 }, type: 'date', value: task.date || '',
                  onChange: event => patchTask(task.id, { date: event.target.value }),
                }),
                task.date && task.date < todayIso && task.done !== true
                  ? h('span', { style: { ...styles.pill, color: 'var(--hero-danger)', borderColor: 'color-mix(in srgb, var(--hero-danger) 45%, transparent)' } }, '已过期')
                  : null,
                h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => shiftTask(task, 1) }, '顺延 1 天'),
                h('button', { style: { ...styles.danger, padding: '3px 10px', fontSize: 12 }, onClick: () => removeTask(task.id) }, '删除'))))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '调整历史'),
          (plan && plan.adjustments && plan.adjustments.length > 0)
            ? h('ul', { style: { margin: 0, paddingLeft: 18 } },
              plan.adjustments.slice(-10).reverse().map((item, index) => h('li', { key: index, style: { fontSize: 13, marginBottom: 4 } },
                h('span', { style: styles.muted }, fmtTime(item.at) + '  '),
                item.reason + '（' + item.before + ' → ' + item.after + '）')))
            : h('div', { style: styles.empty }, '还没有调整记录。')))
    }

    /** 单词：批量录入 + 播放（听写只播放不判分）+ 标记。 */
