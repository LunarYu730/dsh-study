    // ── 导入中心（Phase 3）：多文件预览 → 勾选导入 → 失败重试 ──────
    const IMPORT_KIND_TEXT = { resource: '资料', words: '词表', questions: '题目', mistakes: '错题图片' }

    function ImportCenter (props) {
      const [open, setOpen] = useState(false)
      const [paths, setPaths] = useState('')
      const [subject, setSubject] = useState('')
      const [preview, setPreview] = useState(null)
      const [selected, setSelected] = useState({})
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [result, setResult] = useState(null)
      const subjects = props.subjects || []

      const openPanel = useCallback(() => {
        setOpen(true)
        setPreview(null)
        setResult(null)
        setError('')
      }, [])

      useEffect(() => {
        const handler = () => openPanel()
        window.addEventListener('dsh-study:import', handler)
        return () => window.removeEventListener('dsh-study:import', handler)
      }, [openPanel])

      const itemsOf = (value) => String(value).split(/\n/).map(line => line.trim()).filter(Boolean).map(line => ({ path: line }))

      const runPreview = async () => {
        const list = itemsOf(paths)
        if (list.length === 0) { setError('先粘贴至少一个文件路径（一行一个）'); return }
        setBusy(true)
        setError('')
        setResult(null)
        try {
          const data = await postJson(API + '/import/preview', { items: list, subject })
          setPreview(data)
          const next = {}
          ;(data.items || []).forEach(item => { next[item.index] = item.status !== 'error' })
          setSelected(next)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const runApply = async () => {
        const list = itemsOf(paths).filter((item, index) => selected[index])
        if (list.length === 0) { setError('没有勾选可导入项'); return }
        setBusy(true)
        setError('')
        try {
          const data = await postJson(API + '/import/apply', { items: list, subject })
          setResult(data)
          setPreview(null)
          notify('success', data.line)
          if (typeof props.onImported === 'function') props.onImported()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      if (!open) return null
      const statusText = (item) => item.status === 'error' ? '失败' : (item.status === 'confirm' ? '有重复' : '可导入')
      const statusColor = (item) => item.status === 'error' ? 'var(--hero-danger, #b91c1c)' : (item.status === 'confirm' ? 'var(--hero-warn, #b45309)' : 'var(--hero-success, #15803d)')

      return h(Modal, { open: true, title: '导入中心', width: 760, onClose: () => setOpen(false) },
        h('div', { style: { display: 'grid', gap: 10 } },
          h('div', { style: styles.muted }, '粘贴文件绝对路径，一行一个：自动识别资料 / 词表(.txt) / 题目(.json/.csv) / 错题图片。先预览，再导入；失败项可单独重试。'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } },
            h('select', { style: styles.select, value: subject, onChange: event => setSubject(event.target.value) },
              h('option', { value: '' }, '科目（错题/资料用，可空）'),
              subjects.map(item => h('option', { key: item.key, value: item.key }, item.name))),
            h('button', { style: styles.button, onClick: runPreview, disabled: busy }, busy ? '预览中…' : '预览'),
            h('button', { style: styles.buttonPrimary, onClick: runApply, disabled: busy || !preview }, '导入选中'),
            h('span', { style: { ...styles.muted, marginLeft: 'auto' } }, preview ? preview.line : '')),
          h('textarea', {
            style: { ...styles.input, width: '100%', minHeight: 92, fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 12 },
            placeholder: 'C:\\Users\\you\\Desktop\\错题-01.jpg\nC:\\Users\\you\\Desktop\\words.txt\nC:\\Users\\you\\Desktop\\questions.json',
            value: paths,
            onChange: event => setPaths(event.target.value),
          }),
          error ? h('div', { style: styles.error }, error) : null,
          preview
            ? h('div', { style: { display: 'grid', gap: 6 } },
              (preview.items || []).map(item => h('label', { key: item.index, style: { display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5 } },
                h('input', {
                  type: 'checkbox', checked: selected[item.index] === true, disabled: item.status === 'error',
                  onChange: event => setSelected(prev => ({ ...prev, [item.index]: event.target.checked })),
                }),
                h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)' } }, IMPORT_KIND_TEXT[item.kind] || item.kind),
                h('span', { style: { flex: '1 1 auto', wordBreak: 'break-all' } }, item.title + (item.note ? ' · ' + item.note : '')),
                h('span', { style: { color: statusColor(item), whiteSpace: 'nowrap' } }, statusText(item)))))
            : null,
          result
            ? h('div', { style: { display: 'grid', gap: 6 } },
              h('div', null, result.line),
              (result.items || []).map(item => h('div', { key: item.index, style: { fontSize: 12.5 } },
                (item.result && item.result.ok ? '✓ ' : '✗ ') + item.title + '：'
                + (item.result && item.result.ok ? (item.result.line || '已导入') : ((item.result && item.result.error) || item.note)))),
              h('div', { style: { display: 'flex', gap: 8 } },
                h('button', {
                  style: styles.button,
                  onClick: () => {
                    const failed = (result.items || []).filter(item => !item.result || !item.result.ok).map(item => item.path).filter(Boolean)
                    setPaths(failed.join('\n'))
                    setResult(null)
                    setPreview(null)
                  },
                }, '只保留失败项重试'),
                h('button', { style: styles.button, onClick: () => { setPaths(''); setResult(null); setPreview(null) } }, '清空')))
            : null))
    }

