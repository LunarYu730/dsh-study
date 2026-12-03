    // ── 今天（Phase 2 工作台：一屏回答「现在做什么」）──────────────
    function TodayTab (props) {
      const [data, setData] = useState(null)
      const [error, setError] = useState(null)
      const [busy, setBusy] = useState(false)

      const load = useCallback(async () => {
        setBusy(true)
        try {
          const result = await getJson(API + '/today')
          setData(result)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }, [])

      useEffect(() => { load() }, [load])

      const go = (tab) => { if (typeof props.onGoTab === 'function' && tab) props.onGoTab(tab) }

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

      return h('div', null,
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', marginBottom: 4 } },
          h('div', null,
            h('h2', { style: { margin: 0, fontSize: 22, fontWeight: 760, letterSpacing: -0.3 } }, '今天'),
            h('div', { style: { ...styles.muted, marginTop: 2 } }, meta + (data.profile && data.profile.name ? ' · ' + data.profile.name : ''))),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
            h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)' }, title: '今天已产生多少条学习事件' }, '今日动作 ' + ((data.progress && data.progress.todayActions) || 0)),
            h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)' } }, '待办 ' + tasks.length),
            h('button', { style: { ...styles.button, padding: '4px 12px', fontSize: 12 }, onClick: load, disabled: busy }, busy ? '刷新中…' : '刷新'))),

        // 下一步建议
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

        // 任务卡
        tasks.length === 0
          ? h('div', { style: styles.empty }, '今天没有硬任务。可以按计划推进，或做一组错题复习保持手感。')
          : h('div', { style: { display: 'flex', gap: 12, flexWrap: 'wrap' } },
            tasks.map(task => h('div', { key: task.id, style: cardStyle },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' } },
                h('div', { style: { fontSize: 14, fontWeight: 650, lineHeight: 1.5 } }, task.title),
                h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)', color: 'var(--hero-muted)', whiteSpace: 'nowrap' } }, '约 ' + task.estMin + ' 分钟')),
              h('div', { style: { ...styles.muted, marginTop: 6 } }, task.reason || ''),
              task.detail ? h('div', { style: { fontSize: 12.5, marginTop: 4, opacity: 0.9 } }, task.detail) : null,
              task.finish ? h('div', { style: { ...styles.muted, marginTop: 6 } }, '完成标准：' + task.finish) : null,
              h('div', { style: { marginTop: 10, display: 'flex', gap: 8 } },
                h('button', { style: { ...styles.buttonPrimary, padding: '4px 12px', fontSize: 12 }, onClick: () => go(task.tab) }, '开始'),
                h('button', { style: { ...styles.button, padding: '4px 12px', fontSize: 12 }, onClick: () => go('plan') }, '稍后'))))),
        h('div', { style: { height: 14 } }),

        // 待复习 + 计划提醒
        h('div', { style: { display: 'flex', gap: 12, flexWrap: 'wrap' } },
          h('div', { style: styles.section, flex: '1 1 320px', marginTop: 0 },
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
          h('div', { style: styles.section, flex: '1 1 320px', marginTop: 0 },
            h(SectionTitle, null, '计划提醒'),
            planTasks.length === 0
              ? h('div', { style: styles.muted }, '没有今天或过期的计划任务。')
              : h('div', { style: { display: 'grid', gap: 6 } },
                planTasks.map(task => h('div', { key: task.id, style: { display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13 } },
                  h('span', null, task.label),
                  h('span', { style: { ...styles.muted, color: task.overdue ? 'var(--hero-warn)' : undefined } }, task.overdue ? '已过期' : '今天')))),
            h('button', { style: { ...styles.button, marginTop: 8, padding: '3px 10px', fontSize: 12 }, onClick: () => go('plan') }, '打开计划'))),

        // 最近记录
        h('div', { style: styles.section },
          h(SectionTitle, null, '最近记录'),
          recent.length === 0
            ? h('div', { style: styles.muted }, '还没有学习事件，做完一件事就会出现在这里。')
            : h('div', { style: { display: 'grid', gap: 6 } },
              recent.map((item, index) => h('div', { key: (item.at || '') + index, style: { fontSize: 12.5, display: 'flex', gap: 10 } },
                h('span', { style: { ...styles.muted, minWidth: 120 } }, String(item.at || '').slice(5, 16).replace('T', ' ')),
                h('span', null, item.text || item.action || ''))))),

        // 快捷动作
        h('div', { style: styles.section },
          h(SectionTitle, null, '快捷操作'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            quick.map(action => h('button', { key: action.id, style: styles.button, onClick: () => go(action.tab) }, action.label)))))
    }

