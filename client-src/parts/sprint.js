    function SprintTab (props) {
      const [view, setView] = useState(null)
      const [mastery, setMastery] = useState(null)
      const [tasks, setTasks] = useState(null)
      const [sprint, setSprint] = useState(null)
      const [notice, setNotice] = useState('')
      const [error, setError] = useState(null)
      const [blockMin, setBlockMin] = useState(25)
      const [running, setRunning] = useState(false)
      const [elapsed, setElapsed] = useState(0)
      const plannedSec = blockMin * 60
      const mmss = (sec) => String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0')

      useEffect(() => {
        let alive = true
        Promise.all([getJson(API + '/overview'), getJson(API + '/mastery'), getJson(API + '/tasks'), getJson(API + '/sprint')])
          .then(([overview, masteryData, taskData, sprintData]) => {
            if (!alive) return
            setView(overview); setMastery(masteryData); setTasks(taskData); setSprint(sprintData); setError(null)
          })
          .catch(err => { if (alive) setError(err && err.message ? err.message : String(err)) })
        return () => { alive = false }
      }, [props.refreshKey])

      useEffect(() => {
        if (!running) return undefined
        const timer = setInterval(() => setElapsed(value => value + 1), 1000)
        return () => clearInterval(timer)
      }, [running])

      const reloadSprint = async () => {
        try {
          setSprint(await getJson(API + '/sprint'))
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const postSprint = async (result) => {
        try {
          const out = await postJson(API + '/sprint/record', { targetType: 'free', plannedSec, actualSec: elapsed, result })
          setNotice(out.line)
          setRunning(false)
          if (result !== 'paused') setElapsed(0)
          await reloadSprint()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const days = view && view.daysLeft !== null && view.daysLeft !== undefined ? view.daysLeft : null
      const weak = ((mastery && mastery.points) || [])
        .filter(item => item.mastery !== null && item.mastery < 0.7)
        .sort((left, right) => left.mastery - right.mastery)
        .slice(0, 5)
      const taskList = (tasks && tasks.tasks) || []

      return h('div', null,
        error ? h('div', { style: { ...styles.error, marginTop: 12 } }, error) : null,
        h('div', { style: styles.section },
          h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 14, flexWrap: 'wrap' } },
            h('div', { style: { fontSize: 40, fontWeight: 800, letterSpacing: -1 } }, days === null ? 'D-?' : 'D-' + days),
            h('div', { style: styles.muted }, days === null ? '考试日未设置' : (days <= 30 ? '最后冲刺：只做高频题和错题' : '按计划推进，薄弱点优先')),
            view && view.phase ? h('span', { style: { ...styles.pill, borderColor: 'color-mix(in srgb, var(--hero-primary) 35%, transparent)', color: 'var(--hero-primary)' } }, view.phase.name) : null),
          h('div', { style: styles.legend }, '冲刺逻辑：分低的知识点先补，错题到期先做，其余按计划推进。不做新东西。')),
        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '冲刺学习块（计时）'),
          h('div', { style: styles.legend }, '选一个时长开始计时：完成 / 跳过 / 暂停都会留痕，实际用时进入学习事件与今日冲刺统计。'),
          notice ? h('div', { style: { ...styles.muted, marginTop: 6 } }, notice) : null,
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 } },
            [15, 25, 45].map(min => h('button', {
              key: min,
              style: { ...styles.button, padding: '3px 10px', fontSize: 12, borderColor: blockMin === min ? 'var(--hero-primary)' : undefined },
              onClick: () => { if (!running) { setBlockMin(min); setElapsed(0) } },
            }, min + ' 分钟')),
            h('span', { style: { fontSize: 26, fontWeight: 800, fontVariantNumeric: 'tabular-nums', minWidth: 96, textAlign: 'center' } }, mmss(Math.max(0, plannedSec - elapsed))),
            running
              ? h('button', { style: styles.button, onClick: () => { setRunning(false); postSprint('paused') } }, '暂停并记录')
              : h('button', { style: styles.buttonPrimary, onClick: () => setRunning(true) }, elapsed > 0 ? '继续' : '开始'),
            h('button', { style: { ...styles.button, opacity: elapsed > 0 ? 1 : 0.5 }, onClick: () => { if (elapsed > 0) postSprint('done') } }, '完成'),
            h('button', { style: { ...styles.button, opacity: elapsed > 0 ? 1 : 0.5 }, onClick: () => { if (elapsed > 0) postSprint('skipped') } }, '跳过')),
          sprint ? h('div', { style: { ...styles.muted, marginTop: 8 } }, sprint.line) : null),
        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '高频薄弱点（前 5）'),
          weak.length === 0
            ? h('div', { style: styles.empty }, '还没有可算掌握度的数据，先做一套题或标几条错因。')
            : h('div', { style: { display: 'grid', gap: 8 } },
              weak.map(item => h('div', {
                key: String(item.subject) + '|' + item.point,
                style: { border: '1px solid var(--hero-border, rgba(17,17,17,.08))', borderRadius: 12, padding: '10px 12px', background: 'var(--hero-content, #fff)' },
              },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8 } },
                h('span', { style: { fontWeight: 650 } }, item.point),
                h('span', { style: { ...styles.muted, fontVariantNumeric: 'tabular-nums' } }, Math.round(item.mastery * 100) + '%')),
              h('div', { style: { height: 6, borderRadius: 999, background: 'var(--hero-surface, #f4f4f5)', marginTop: 6, overflow: 'hidden' } },
                h('div', { style: { height: '100%', width: Math.max(3, Math.round(item.mastery * 100)) + '%', background: item.mastery < 0.5 ? '#f31260' : '#f5a524', borderRadius: 999 } })),
              h('div', { style: { ...styles.muted, marginTop: 4 } }, (item.subjectName || item.subject) + ' · 错过 ' + item.wrong + ' 道'))))),
        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '今日一套'),
          taskList.length === 0
            ? h('div', { style: styles.empty }, '今天没有硬任务。可以抽一套卷子（试卷页）或复习到期错题。')
            : h('div', { style: { display: 'grid', gap: 8 } },
              taskList.map(task => h('div', { key: task.id, style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, border: '1px solid var(--hero-border, rgba(17,17,17,.08))', borderRadius: 12, padding: '10px 12px', background: 'var(--hero-content, #fff)' } },
                h('div', null,
                  h('div', { style: { fontWeight: 600 } }, task.title),
                  h('div', { style: styles.muted }, task.detail || '')),
                task.tab ? h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => props.onGoTab && props.onGoTab(task.tab) }, '去做') : null))),
          h('div', { style: { marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' } },
            h('button', { style: styles.button, onClick: () => props.onGoTab && props.onGoTab('mistakes') }, '刷到期错题'),
            h('button', { style: styles.button, onClick: () => props.onGoTab && props.onGoTab('bank') }, '抽一套卷子'),
            h('button', { style: styles.button, onClick: () => props.onGoTab && props.onGoTab('words') }, '过今日单词'))))
    }

    /** 推荐：每天不同的知识点 / 单词 / 一题 / 写作句型 / 热门快讯。 */
    /** 日期分组标签：11.30 */
