    // ── 专注模式（Phase 4）：全屏计时 + 单任务 ───────────────────
    function FocusMode (props) {
      const [open, setOpen] = useState(false)
      const [task, setTask] = useState('')
      const [minutes, setMinutes] = useState(25)
      const [remaining, setRemaining] = useState(0)
      const [running, setRunning] = useState(false)
      const [done, setDone] = useState(false)
      const [saved, setSaved] = useState(false)

      const openPanel = useCallback(() => {
        setOpen(true)
        setTask('')
        setMinutes(25)
        setRemaining(0)
        setRunning(false)
        setDone(false)
        setSaved(false)
      }, [])

      useEffect(() => {
        const handler = (event) => { openPanel(); if (event && event.detail && event.detail.task) setTask(String(event.detail.task).slice(0, 80)) }
        window.addEventListener('dsh-study:focus', handler)
        return () => window.removeEventListener('dsh-study:focus', handler)
      }, [openPanel])

      useEffect(() => {
        if (!running) return undefined
        const id = setInterval(() => setRemaining(prev => Math.max(0, prev - 1)), 1000)
        return () => clearInterval(id)
      }, [running])

      const complete = async () => {
        if (saved) return
        setSaved(true)
        try {
          const result = await postJson(API + '/focus/complete', { minutes: Math.max(1, Math.round(Number(minutes) || 25)), task })
          notify('success', result.line)
        } catch (err) {
          notify('error', '记录专注失败：' + (err && err.message ? err.message : String(err)))
        }
      }

      useEffect(() => {
        if (!open || !running || remaining !== 0) return
        setRunning(false)
        setDone(true)
        complete()
      }, [open, running, remaining])

      if (!open) return null
      const total = Math.max(1, Number(minutes) || 25) * 60
      const elapsed = Math.max(0, total - remaining)
      const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
      const ss = String(remaining % 60).padStart(2, '0')
      const pct = Math.min(100, Math.round((elapsed / total) * 100))
      const setup = remaining === 0 && !done

      return h('div', {
        style: {
          position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(9, 12, 20, .72)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
        },
        role: 'dialog', 'aria-modal': 'true', 'aria-label': '专注模式',
      },
      h('div', {
        style: {
          width: 'min(560px, 100%)', borderRadius: 20, padding: '22px 24px 24px',
          background: 'var(--hero-content, #fff)', border: '1px solid var(--hero-border)',
          boxShadow: '0 20px 60px rgba(0,0,0,.35)',
        },
      },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
        h('div', { style: { fontSize: 15, fontWeight: 700 } }, '专注模式'),
        h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => setOpen(false) }, '关闭')),
      h('div', { style: { fontSize: 13, color: 'var(--hero-muted, #71717a)', marginTop: 6 } }, '一次只做一件事；计时结束自动记一条学习事件。'),
      setup
        ? h('div', { style: { display: 'grid', gap: 10, marginTop: 14 } },
          h(Input, { placeholder: '这一轮做什么（可空），如 复习原码/反码/补码', value: task, onChange: event => setTask(event.target.value) }),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
            [15, 25, 45, 60].map(value => h('button', {
              key: value,
              style: { ...(Number(minutes) === value ? styles.buttonPrimary : styles.button), padding: '4px 12px', fontSize: 12 },
              onClick: () => setMinutes(value),
            }, value + ' 分钟'))),
          h('button', { style: { ...styles.buttonPrimary, marginTop: 4 }, onClick: () => { setRemaining(Math.max(1, Number(minutes) || 25) * 60); setRunning(true); setDone(false) } }, '开始专注'))
        : h('div', { style: { display: 'grid', gap: 14, marginTop: 16, justifyItems: 'center' } },
          h('div', { style: { fontSize: 56, fontWeight: 760, letterSpacing: 2, fontVariantNumeric: 'tabular-nums' } }, mm + ':' + ss),
          h('div', { style: { width: '100%', height: 8, borderRadius: 999, background: 'var(--hero-surface, #f4f4f5)' } },
            h('div', { style: { width: pct + '%', height: '100%', borderRadius: 999, background: 'var(--hero-primary)' } })),
          task ? h('div', { style: { fontSize: 13, color: 'var(--hero-muted, #71717a)' } }, task) : null,
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' } },
            running
              ? h('button', { style: styles.button, onClick: () => setRunning(false) }, '暂停')
              : h('button', { style: styles.buttonPrimary, onClick: () => setRunning(true), disabled: done }, done ? '已完成' : '继续'),
            h('button', { style: styles.button, onClick: () => { setRemaining(0); setRunning(false); setDone(true); complete() } }, '提前完成'),
            h('button', { style: styles.button, onClick: () => { setRemaining(0); setRunning(false); setDone(false); setMinutes(25) } }, '重新开始')))))
    }

