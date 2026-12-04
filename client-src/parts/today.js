    // ── 今天（Phase 2 工作台：一屏回答「现在做什么」）──────────────
    function TodayTab (props) {
      const [data, setData] = useState(null)
      const [dash, setDash] = useState(null)
      const [error, setError] = useState(null)
      const [busy, setBusy] = useState(false)
      const [dialog, setDialog] = useState(null)

      const load = useCallback(async () => {
        setBusy(true)
        try {
          const [result, dashboard] = await Promise.all([getJson(API + '/today'), getJson(API + '/dashboard').catch(() => null)])
          setData(result)
          setDash(dashboard)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }, [])

      useEffect(() => { load() }, [load])

      const go = (tab) => { if (typeof props.onGoTab === 'function' && tab) props.onGoTab(tab) }

      const defer = async (task, mode, reason) => {
        if (!task) return
        try {
          const result = await postJson(API + '/today/feedback', { id: task.id, mode, reason, subject: task.subject })
          notify('success', result.line)
          setDialog(null)
          await load()
        } catch (err) {
          notify('error', '操作失败：' + (err && err.message ? err.message : String(err)))
        }
      }

      const openQuick = (action) => {
        if (!action) return
        if (action.id === 'practice') { go(action.tab); return }
        setDialog({ mode: action.id === 'assessments' ? 'assessment' : (action.id === 'resources' ? 'resource' : 'mistake') })
      }

      if (error) return h(ErrorBlock, { text: '今天接口出错：' + error, onRetry: load })
      if (!data) return h(LoadingBlock, { label: '正在准备今天的安排…' })

      const meta = [data.date, data.weekday, data.daysLeft === null || data.daysLeft === undefined ? '' : 'D-' + data.daysLeft]
        .filter(Boolean).join(' · ')
      const tasks = data.tasks || []
      const planTasks = data.planTasks || []
      const recent = data.recent || []
      const quick = data.quickActions || []
      const cardStyle = {
        flex: '1 1 260px', minWidth: 240, border: '1px solid var(--hero-border, rgba(17,17,17,.1))',
        borderRadius: 'var(--hero-radius, 14px)', background: 'var(--hero-content, #fff)', padding: '12px 14px',
      }

      const renderDashboard = () => {
        if (!dash) return null
        const active = dash.subjects[0] || null
        const card = { border: '1px solid var(--hero-border)', borderRadius: 12, padding: '12px 14px', flex: '1 1 240px', minWidth: 200 }
        const activeRows = active ? h('div', null, h('div', { style: { fontWeight: 650, marginTop: 6 } }, active.name), h('div', { style: styles.muted }, '章节：' + (active.chapter || '未设置')), h('div', { style: styles.muted }, '错题 ' + active.wrong + ' 道 · 知识点 ' + active.measuredPoints + '/' + active.totalPoints)) : h('div', { style: styles.muted }, '先设置章节')
        const abilityRows = dash.subjects.map(subject => h('div', { key: subject.key, style: { display: 'flex', justifyContent: 'space-between', fontSize: 12, marginTop: 4 } }, h('span', null, subject.name), h('span', { style: styles.muted }, subject.ability.label)))
        return h('div', { style: { display: 'flex', gap: 10, flexWrap: 'wrap', margin: '12px 0' } },
          h('div', { style: card }, h('div', { style: { fontWeight: 700 } }, '自学课程'), activeRows),
          h('div', { style: card }, h('div', { style: { fontWeight: 700 } }, '能力等级'), h('div', { style: { fontSize: 26, fontWeight: 800 } }, dash.overallAbility.label), h('div', { style: styles.muted }, dash.overallAbility.hint), h('div', { style: { display: 'grid', gap: 4, marginTop: 6 } }, abilityRows)),
          h('div', { style: card }, h('div', { style: { fontWeight: 700 } }, '学习活跃度'), h('div', { style: { fontSize: 24, fontWeight: 800 } }, dash.streak + ' 天'), h('div', { style: styles.muted }, '近 14 天有动作：' + dash.activity.filter(day => day.count > 0).length + ' 天'))
        )
      }
      return h('div', null,
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', marginBottom: 4 } },
          h('div', null,
            h('h2', { style: { margin: 0, fontSize: 24, fontWeight: 780, letterSpacing: -0.4 } }, (dash && dash.greeting ? dash.greeting + '，' : '') + ((data.profile && data.profile.name && data.profile.name.length <= 10) ? data.profile.name : '同学') + '！'),
            h('div', { style: { ...styles.muted, marginTop: 2 } }, meta + (data.profile && data.profile.name ? ' · ' + data.profile.name : ''))),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
            h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)' }, title: '今天已产生多少条学习事件' }, '今日动作 ' + ((data.progress && data.progress.todayActions) || 0) + ' · 待办 ' + tasks.length + ' · 专注'),
            h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)' } }, '连续 ' + ((dash && dash.streak) || 0) + ' 天'),
            (data.progress && data.progress.skippedToday) ? h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)', color: 'var(--hero-muted)' } }, '已跳过 ' + data.progress.skippedToday) : null,
            h('button', { style: { ...styles.button, padding: '4px 12px', fontSize: 12 }, onClick: () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dsh-study:focus')) } }, '专注'),
            h('button', { style: { ...styles.button, padding: '4px 12px', fontSize: 12 }, onClick: load, disabled: busy }, busy ? '刷新中…' : '刷新'))),

        data.suggestion
          ? h('div', {
            style: {
              margin: '10px 0 14px', padding: '12px 14px', borderRadius: 14,
              border: '1px solid color-mix(in srgb, var(--hero-primary) 35%, transparent)',
              background: 'color-mix(in srgb, var(--hero-primary) 8%, var(--hero-content, #fff))',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap',
            },
          },
          h('div', null,
            h('div', { style: { fontSize: 13.5, fontWeight: 650 } }, data.suggestion.text),
            h('div', { style: { ...styles.muted, marginTop: 2 } }, data.suggestion.reason || '')),
          h('button', { style: styles.buttonPrimary, onClick: () => go(data.suggestion.tab) }, '开始'))
          : null,

        dash ? renderDashboard() : null,
        tasks.length === 0
          ? h('div', { style: styles.empty }, '今天没有硬任务。可以按计划推进，或做一组错题复习保持手感。')
          : h('div', { style: { display: 'flex', gap: 12, flexWrap: 'wrap' } },
            tasks.filter(task => !dash || task.id !== dash.priorityId).map(task => h('div', { key: task.id, style: cardStyle },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' } },
                h('div', { style: { fontSize: 14, fontWeight: 650, lineHeight: 1.5 } }, task.title),
                h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)', color: 'var(--hero-muted)', whiteSpace: 'nowrap' } }, '约 ' + task.estMin + ' 分钟')),
              h('div', { style: { ...styles.muted, marginTop: 6 } }, task.reason || ''),
              task.detail ? h('div', { style: { fontSize: 12.5, marginTop: 4, opacity: 0.9 } }, task.detail) : null,
              task.finish ? h('div', { style: { ...styles.muted, marginTop: 6 } }, '完成标准：' + task.finish) : null,
              h('div', { style: { marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' } },
                h('button', { style: { ...styles.buttonPrimary, padding: '4px 12px', fontSize: 12 }, onClick: () => go(task.tab) }, '开始'),
                h('button', { style: { ...styles.button, padding: '4px 12px', fontSize: 12 }, onClick: () => defer(task, 'later') }, '稍后'),
                h('button', { style: { ...styles.button, padding: '4px 12px', fontSize: 12 }, onClick: () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dsh-study:focus', { detail: { task: task.title } })) } }, '专注'),
                h('button', { style: { ...styles.button, padding: '4px 12px', fontSize: 12 }, onClick: () => setDialog({ kind: 'skip', task }) }, '跳过'))))),
        dash && dash.weakRoutes && dash.weakRoutes.length > 0
          ? h('div', { style: { ...styles.section, marginTop: 12 } },
            h(SectionTitle, null, 'AI 老师课程（按最薄弱知识点生成路线）'),
            h('div', { style: { display: 'grid', gap: 6 } }, dash.weakRoutes.map(route => h('div', { key: route.subject + route.point, style: { display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13 } },
              h('span', null, route.label + ' · ' + route.level + '（' + Math.round(route.mastery * 100) + '%）'),
              h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => go('practice') }, '去练')))))
          : null,
        h('div', { style: { height: 14 } }),

        h('div', { style: { display: 'flex', gap: 12, flexWrap: 'wrap' } },
          h('div', { style: { ...styles.section, flex: '1 1 320px', marginTop: 0 } },
            h(SectionTitle, null, '待复习'),
            h('div', { style: { display: 'flex', gap: 10, flexWrap: 'wrap' } },
              h('div', { style: { flex: '1 1 140px' } },
                h('div', { style: { fontSize: 20, fontWeight: 720 } }, String((data.due && data.due.mistakes) || 0)),
                h('div', { style: styles.muted }, '到期错题'),
                h('button', { style: { ...styles.button, marginTop: 6, padding: '3px 10px', fontSize: 12 }, onClick: () => go('mistakes') }, '去复习')),
              h('div', { style: { flex: '1 1 140px' } },
                h('div', { style: { fontSize: 20, fontWeight: 720 } }, String((data.due && data.due.words) || 0)),
                h('div', { style: styles.muted }, '到期单词'),
                h('button', { style: { ...styles.button, marginTop: 6, padding: '3px 10px', fontSize: 12 }, onClick: () => go('words') }, '去听写')))),
          h('div', { style: { ...styles.section, flex: '1 1 320px', marginTop: 0 } },
            h(SectionTitle, null, '计划提醒'),
            planTasks.length === 0
              ? h('div', { style: styles.muted }, '没有今天或过期的计划任务。')
              : h('div', { style: { display: 'grid', gap: 6 } },
                planTasks.map(task => h('div', { key: task.id, style: { display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13 } },
                  h('span', null, task.label),
                  h('span', { style: { ...styles.muted, color: task.overdue ? 'var(--hero-warn)' : undefined } }, task.overdue ? '已过期' : '今天')))),
            h('button', { style: { ...styles.button, marginTop: 8, padding: '3px 10px', fontSize: 12 }, onClick: () => go('plan') }, '打开计划'))),

        h('div', { style: styles.section },
          h(SectionTitle, null, '最近记录'),
          recent.length === 0
            ? h('div', { style: styles.muted }, '还没有学习事件，做完一件事就会出现在这里。')
            : h('div', { style: { display: 'grid', gap: 6 } },
              recent.map((item, index) => h('div', { key: (item.at || '') + index, style: { fontSize: 12.5, display: 'flex', gap: 10 } },
                h('span', { style: { ...styles.muted, minWidth: 120 } }, String(item.at || '').slice(5, 16).replace('T', ' ')),
                h('span', null, item.text || item.action || ''))))),

        h('div', { style: styles.section },
          h(SectionTitle, null, '快捷操作'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            quick.map(action => h('button', { key: action.id, style: styles.button, onClick: () => openQuick(action) }, action.label)))),
        h(SkipDialog, {
          open: Boolean(dialog && dialog.kind === 'skip'),
          task: dialog ? dialog.task : null,
          onClose: () => setDialog(null),
          onPick: reason => defer(dialog ? dialog.task : null, 'skip', reason),
        }),
        h(QuickForm, {
          open: Boolean(dialog && dialog.mode),
          mode: dialog ? dialog.mode : null,
          subjects: props.subjects || [],
          onClose: () => setDialog(null),
          onDone: () => { setDialog(null); load() },
        }))
    }

    // 跳过原因：写回计划调整，今天不再提示
    function SkipDialog (props) {
      const reasons = [['没时间', '时间不够，顺延'], ['不会', '卡住了，需要补基础'], ['不相关', '今天优先级低']]
      return h(Modal, { open: props.open === true, title: '跳过这项任务', width: 460, onClose: props.onClose },
        h('div', { style: { display: 'grid', gap: 8 } },
          h('div', { style: styles.muted }, props.task ? props.task.title : ''),
          reasons.map(pair => h('button', { key: pair[0], style: { ...styles.button, textAlign: 'left' }, onClick: () => props.onPick(pair[0]) },
            pair[0] + ' · ' + pair[1])),
          h('div', { style: styles.muted }, '跳过会记入计划调整（含原因），今天不再提示。')))
    }

    // 渐进式表单：测评 / 资料 / 错题，两步完成
    function QuickForm (props) {
      const mode = props.mode
      const subjects = props.subjects || []
      const [step, setStep] = useState(0)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [form, setForm] = useState(null)

      useEffect(() => {
        if (!props.open) return
        setStep(0)
        setBusy(false)
        setError('')
        const first = subjects[0] ? subjects[0].key : 'cs'
        if (mode === 'assessment') setForm({ subject: first, kind: 'mini', date: new Date().toISOString().slice(0, 10), choice: '', choiceFull: '', fill: '', fillFull: '', calc: '', calcFull: '', note: '' })
        else if (mode === 'resource') setForm({ subject: first, title: '', summary: '', points: '', chapter: '' })
        else setForm({ subject: first, paths: '', point: '' })
      }, [props.open, mode])

      if (!props.open || !form) return null
      const set = (key, value) => setForm(prev => ({ ...prev, [key]: value }))
      const num = (value) => { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0 }
      const canNext = () => {
        if (mode === 'assessment') return true
        if (mode === 'resource') return String(form.title).trim() !== ''
        return String(form.paths).trim() !== ''
      }
      const submit = async () => {
        setBusy(true)
        setError('')
        try {
          if (mode === 'assessment') {
            const items = [
              (form.choice !== '' || form.choiceFull !== '') ? { type: 'choice', score: num(form.choice), full: num(form.choiceFull) } : null,
              (form.fill !== '' || form.fillFull !== '') ? { type: 'fill', score: num(form.fill), full: num(form.fillFull) } : null,
              (form.calc !== '' || form.calcFull !== '') ? { type: 'calc', score: num(form.calc), full: num(form.calcFull) } : null,
            ].filter(Boolean)
            await postJson(API + '/assessments', { subject: form.subject, kind: form.kind, date: form.date, items, note: form.note })
          } else if (mode === 'resource') {
            await postJson(API + '/resources', {
              subject: form.subject, title: form.title, summary: form.summary, chapter: form.chapter,
              points: String(form.points).split(/[,，\n]/).map(item => item.trim()).filter(Boolean),
            })
          } else {
            const images = String(form.paths).split(/\n/).map(item => item.trim()).filter(Boolean).map(item => ({ path: item }))
            if (images.length === 0) throw new Error('至少填一个图片路径')
            await postJson(API + '/mistakes/import', { subject: form.subject, images, point: form.point })
          }
          notify('success', '已保存')
          props.onDone()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const titles = { assessment: '记录测评', resource: '导入资料', mistake: '添加错题' }
      const subjectSelect = h('select', { style: styles.select, value: form.subject, onChange: event => set('subject', event.target.value) },
        subjects.map(item => h('option', { key: item.key, value: item.key }, item.name)))

      const first = mode === 'assessment'
        ? h('div', { style: { display: 'grid', gap: 8 } },
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            subjectSelect,
            h('select', { style: styles.select, value: form.kind, onChange: event => set('kind', event.target.value) },
              [['mini', '小测'], ['weekly', '周测'], ['phase', '阶段测'], ['mock', '模考'], ['diagnostic', '诊断']].map(pair => h('option', { key: pair[0], value: pair[0] }, pair[1]))),
            h(Input, { type: 'date', value: form.date, onChange: event => set('date', event.target.value) })),
          h('div', { style: styles.muted }, '只填有把握的题型，留空不参与统计。'),
          [['choice', '选择/判断'], ['fill', '填空'], ['calc', '计算']].map(pair => h('div', { key: pair[0], style: { display: 'flex', gap: 8, alignItems: 'center' } },
            h('span', { style: { minWidth: 76, fontSize: 12.5 } }, pair[1]),
            h(Input, { placeholder: '得分', value: form[pair[0]], onChange: event => set(pair[0], event.target.value), style: { width: 84 } }),
            h('span', { style: styles.muted }, '/'),
            h(Input, { placeholder: '满分', value: form[pair[0] + 'Full'], onChange: event => set(pair[0] + 'Full', event.target.value), style: { width: 84 } }))),
          h(Input, { placeholder: '备注（可选）', value: form.note, onChange: event => set('note', event.target.value) }))
        : mode === 'resource'
          ? h('div', { style: { display: 'grid', gap: 8 } },
            h(Input, { placeholder: '资料标题（必填）', value: form.title, onChange: event => set('title', event.target.value) }),
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } }, subjectSelect,
              h(Input, { placeholder: '章节（可选）', value: form.chapter, onChange: event => set('chapter', event.target.value) })),
            h('textarea', { style: { ...styles.input, width: '100%', minHeight: 72 }, placeholder: '摘要（可选）：这本书/讲义讲什么', value: form.summary, onChange: event => set('summary', event.target.value) }),
            h(Input, { placeholder: '关联知识点（逗号分隔，可选）', value: form.points, onChange: event => set('points', event.target.value) }))
          : h('div', { style: { display: 'grid', gap: 8 } },
            subjectSelect,
            h('textarea', { style: { ...styles.input, width: '100%', minHeight: 96 }, placeholder: '图片绝对路径，一行一个（会话里归档过的图片也可以）', value: form.paths, onChange: event => set('paths', event.target.value) }),
            h(Input, { placeholder: '知识点（可选）', value: form.point, onChange: event => set('point', event.target.value) }))

      const confirm = h('div', { style: { display: 'grid', gap: 6 } },
        h('div', null, '确认后写入本地库；失败会保留输入。'),
        h('div', { style: styles.muted }, mode === 'assessment'
          ? '测评：' + form.subject + ' · ' + form.kind + ' · ' + form.date
          : mode === 'resource'
            ? '资料：' + form.title
            : '错题：' + String(form.paths).split(/\n/).filter(item => item.trim() !== '').length + ' 张图片'),
        error ? h('div', { style: styles.error }, error) : null)

      return h(Modal, { open: true, title: titles[mode] || '快速新建', width: 620, onClose: props.onClose },
        h('div', { style: { display: 'grid', gap: 10 } },
          h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
            [0, 1].map(index => h('span', {
              key: index,
              style: { ...styles.pill, borderColor: index === step ? 'var(--hero-primary, #006FEE)' : 'var(--hero-border)', color: index === step ? 'var(--hero-primary, #006FEE)' : 'var(--hero-muted)' },
            }, index === 0 ? '1 填写' : '2 确认'))),
          step === 0 ? first : confirm,
          h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 } },
            step === 0
              ? [h('button', { key: 'cancel', style: styles.button, onClick: props.onClose }, '取消'),
                h('button', { key: 'next', style: styles.buttonPrimary, disabled: !canNext(), onClick: () => setStep(1) }, '下一步')]
              : [h('button', { key: 'back', style: styles.button, onClick: () => setStep(0) }, '上一步'),
                h('button', { key: 'save', style: styles.buttonPrimary, disabled: busy, onClick: submit }, busy ? '保存中…' : '保存')])))
    }
