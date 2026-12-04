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
      const [uploads, setUploads] = useState([])
      const [uploadSelected, setUploadSelected] = useState({})
      const [uploadBusy, setUploadBusy] = useState(false)
      const [dragging, setDragging] = useState(false)
      const fileInput = useRef(null)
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

      const [noticeText, setNoticeText] = useState('')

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

      const toBase64 = async (file) => {
        const buffer = await file.arrayBuffer()
        const bytes = new Uint8Array(buffer)
        let binary = ''
        const chunk = 0x8000
        for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
        return btoa(binary)
      }

      const kindOf = (name) => {
        const ext = (String(name).split('.').pop() || '').toLowerCase()
        if (['json', 'csv'].includes(ext)) return 'questions'
        if (ext === 'txt') return 'words'
        if (['png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(ext)) return 'mistakes'
        return 'resource'
      }

      const addFiles = async (fileList) => {
        const files = Array.from(fileList || []).slice(0, 10)
        if (files.length === 0) return
        setUploadBusy(true)
        setError('')
        const next = []
        for (const file of files) {
          const kind = kindOf(file.name)
          const row = { id: file.name + ':' + file.size + ':' + Math.random().toString(36).slice(2, 7), name: file.name, size: file.size, kind, base64: '', parsed: null, status: 'ok', note: '' }
          try {
            row.base64 = await toBase64(file)
            const parsed = await postJson(API + '/parse/upload', { name: file.name, base64: row.base64 })
            row.parsed = parsed
            row.note = (parsed.meta && parsed.meta.chars ? parsed.meta.chars + ' 字符' : '') + (parsed.meta && parsed.meta.pages ? ' · ' + parsed.meta.pages + ' 页' : '')
          } catch (err) {
            row.status = 'error'
            row.note = err && err.message ? err.message : String(err)
          }
          next.push(row)
        }
        setUploads(prev => [...prev, ...next])
        setUploadSelected(prev => {
          const value = { ...prev }
          for (const row of next) value[row.id] = row.status !== 'error'
          return value
        })
        setUploadBusy(false)
      }

      const applyUploads = async () => {
        const chosen = uploads.filter(row => uploadSelected[row.id])
        if (chosen.length === 0) { setError('没有勾选可导入文件'); return }
        setUploadBusy(true)
        setError('')
        try {
          const lines = []
          for (const row of chosen) {
            try {
              const summary = (row.parsed && row.parsed.blocks ? row.parsed.blocks.map(block => block.text || '').join('\n') : '').slice(0, 800)
              if (row.kind === 'resource') {
                const saved = await postJson(API + '/resources/upload', { name: row.name, base64: row.base64, subject, summary })
                lines.push('✓ ' + row.name + '：' + (saved.line || '已登记资料'))
              } else if (row.kind === 'questions' || row.kind === 'words') {
                const bytes = row.base64 ? Uint8Array.from(atob(row.base64), ch => ch.charCodeAt(0)) : new Uint8Array()
                const text = new TextDecoder('utf-8').decode(bytes)
                const data = await postJson(API + '/import/apply', { items: [{ text, kind: row.kind }], subject })
                lines.push('✓ ' + row.name + '：' + (data.line || '已导入'))
              } else {
                lines.push('✗ ' + row.name + '：错题图片请用下方「路径导入」保持原图归档')
              }
            } catch (err) {
              lines.push('✗ ' + row.name + '：' + (err && err.message ? err.message : String(err)))
            }
          }
          setUploads(prev => prev.map(row => uploadSelected[row.id] ? { ...row, status: lines.some(line => line.startsWith('✗') && line.includes(row.name)) ? 'error' : 'ok' } : row))
          setNoticeText(lines.join('\n'))
          if (typeof props.onImported === 'function') props.onImported()
        } finally {
          setUploadBusy(false)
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
          h('div', { style: styles.muted }, '选择或拖入文件（最多 10 个）：自动识别资料 / 词表(.txt) / 题目(.json/.csv) / 图片；先解析预览，再勾选导入。路径粘贴保留在下方“高级”里。'),
          h('div', {
            style: { border: '1px dashed ' + (dragging ? 'var(--hero-primary)' : 'var(--hero-border)'), borderRadius: 12, padding: '14px 16px', textAlign: 'center', background: dragging ? 'var(--hero-primary-bg, #eef5ff)' : 'var(--hero-bg-soft, #fafafa)', cursor: 'pointer' },
            onClick: () => { if (fileInput.current) fileInput.current.click() },
            onDragOver: event => { event.preventDefault(); setDragging(true) },
            onDragLeave: () => setDragging(false),
            onDrop: event => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files) },
          },
            h('input', { ref: fileInput, type: 'file', multiple: true, style: { display: 'none' }, onChange: event => { addFiles(event.target.files); event.target.value = '' } }),
            h('div', { style: { fontWeight: 600 } }, uploadBusy ? '读取/解析中…' : '点击选择文件，或把文件拖到这里'),
            h('div', { style: { ...styles.muted, marginTop: 4 } }, '支持 pdf / docx / txt / md / csv / json / 图片；PDF 需本机 PyMuPDF，图片需 Windows OCR')),
          uploads.length > 0
            ? h('div', { style: { display: 'grid', gap: 6 } }, uploads.map(row => h('label', { key: row.id, style: { display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12.5 } },
              h('input', { type: 'checkbox', checked: uploadSelected[row.id] === true, disabled: row.status === 'error', onChange: event => setUploadSelected(prev => ({ ...prev, [row.id]: event.target.checked })) }),
              h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)' } }, IMPORT_KIND_TEXT[row.kind] || row.kind),
              h('span', { style: { flex: '1 1 auto', wordBreak: 'break-all' } }, row.name + (row.note ? ' · ' + row.note : '') + (row.parsed && row.parsed.blocks && row.parsed.blocks[0] ? ' — ' + String(row.parsed.blocks[0].text || '').slice(0, 60) : '')),
              h('span', { style: { color: row.status === 'error' ? 'var(--hero-danger, #b91c1c)' : 'var(--hero-success, #15803d)', whiteSpace: 'nowrap' } }, row.status === 'error' ? '失败' : '可导入'))))
            : null,
          noticeText ? h('div', { style: { ...styles.muted, whiteSpace: 'pre-wrap' } }, noticeText) : null,
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } },
            h('button', { style: styles.buttonPrimary, onClick: applyUploads, disabled: uploadBusy || uploads.length === 0 }, uploadBusy ? '处理中…' : '导入选中文件'),
            h('button', { style: styles.button, onClick: () => { setUploads(prev => prev.filter(row => row.status === 'error')); setNoticeText('') } }, '只保留失败项')),
          h('div', { style: { ...styles.legend, marginTop: 4 } }, '高级：粘贴文件绝对路径（错误项可单独重试）'),
          h('div', { style: styles.muted }, '粘贴文件绝对路径，一行一个：自动识别资料 / 词表(.txt) / 题目(.json/.csv) / 错题图片。'),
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

