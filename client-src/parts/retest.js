    // ── 错题复测（Phase 3 闭环）：抽题 → 自写答案 → 看解析 → 自评回写 ──
    function RetestModal (props) {
      const [open, setOpen] = useState(false)
      const [subject, setSubject] = useState('')
      const [data, setData] = useState(null)
      const [index, setIndex] = useState(0)
      const [answer, setAnswer] = useState('')
      const [revealed, setRevealed] = useState(false)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [graded, setGraded] = useState([])
      const subjects = props.subjects || []

      const openPanel = useCallback(() => {
        setOpen(true)
        setData(null)
        setIndex(0)
        setAnswer('')
        setRevealed(false)
        setGraded([])
        setError('')
      }, [])

      useEffect(() => {
        const handler = () => openPanel()
        window.addEventListener('dsh-study:retest', handler)
        return () => window.removeEventListener('dsh-study:retest', handler)
      }, [openPanel])

      const start = async () => {
        setBusy(true)
        setError('')
        try {
          const result = await postJson(API + '/mistakes/retest/start', { subject: subject || undefined, count: 5 })
          setData(result)
          setIndex(0)
          setAnswer('')
          setRevealed(false)
          setGraded([])
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const grade = async (correct) => {
        const item = data && data.items ? data.items[index] : null
        if (!item) return
        setBusy(true)
        try {
          const result = await postJson(API + '/mistakes/retest/grade', { id: item.id, correct })
          notify(correct ? 'success' : 'warn', result.line)
          const nextGraded = graded.concat({ id: item.id, correct })
          setGraded(nextGraded)
          if (index + 1 < data.items.length) {
            setIndex(index + 1)
            setAnswer('')
            setRevealed(false)
          } else {
            setIndex(data.items.length)
            setData({ ...data, finished: true })
          }
          if (typeof props.onGraded === 'function') props.onGraded()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const close = () => setOpen(false)
      if (!open) return null
      const item = data && data.items ? data.items[index] : null
      const finished = Boolean(data && (data.finished || (data.items && index >= data.items.length)))

      return h(Modal, { open: true, title: '错题复测', width: 640, onClose: close },
        h('div', { style: { display: 'grid', gap: 10 } },
          !data
            ? h('div', { style: { display: 'grid', gap: 10 } },
              h('div', { style: styles.muted }, '按到期优先抽 5 道已入库错题；先自己写答案，再看解析并自评。答对推进复习轮次，答错会更早再出现。'),
              h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
                h('select', { style: styles.select, value: subject, onChange: event => setSubject(event.target.value) },
                  h('option', { value: '' }, '全部科目'),
                  subjects.map(entry => h('option', { key: entry.key, value: entry.key }, entry.name))),
                h('button', { style: styles.buttonPrimary, onClick: start, disabled: busy }, busy ? '抽题中…' : '开始复测')),
              error ? h('div', { style: styles.error }, error) : null)
            : finished
              ? h('div', { style: { display: 'grid', gap: 8 } },
                h('div', { style: { fontSize: 15, fontWeight: 650 } }, '本轮完成'),
                h('div', { style: styles.muted }, '答对 ' + graded.filter(entry => entry.correct).length + ' / ' + graded.length),
                h('div', { style: { display: 'flex', gap: 8 } },
                  h('button', { style: styles.buttonPrimary, onClick: start }, '再来一组'),
                  h('button', { style: styles.button, onClick: close }, '关闭')))
              : h('div', { style: { display: 'grid', gap: 10 } },
                h('div', { style: styles.muted }, '第 ' + (index + 1) + ' / ' + data.items.length + ' 题'
                  + (item.subject ? ' · ' + item.subject : '') + (item.point ? ' · ' + item.point : '')),
                h('div', { style: { fontSize: 14, lineHeight: 1.7, whiteSpace: 'pre-wrap' } }, item.stem),
                h('textarea', {
                  style: { ...styles.input, width: '100%', minHeight: 64 },
                  placeholder: '先自己写答案，再看解析自评', value: answer,
                  disabled: revealed, onChange: event => setAnswer(event.target.value),
                }),
                revealed
                  ? h('div', { style: { display: 'grid', gap: 6, padding: '10px 12px', borderRadius: 10, background: 'var(--hero-surface, #f4f4f5)' } },
                    h('div', null, h('b', null, '参考答案：'), item.answer || '—'),
                    item.analysis ? h('div', null, h('b', null, '解析：'), item.analysis) : null)
                  : h('div', { style: { display: 'flex', gap: 8 } },
                    h('button', { style: styles.button, onClick: () => setRevealed(true), disabled: busy }, '看答案')),
                revealed
                  ? h('div', { style: { display: 'flex', gap: 8 } },
                    h('button', { style: styles.buttonPrimary, onClick: () => grade(true), disabled: busy }, '我答对了'),
                    h('button', { style: styles.button, onClick: () => grade(false), disabled: busy }, '没答对'))
                  : null,
                error ? h('div', { style: styles.error }, error) : null)))
    }

