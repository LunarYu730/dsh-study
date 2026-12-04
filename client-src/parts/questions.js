    function QuestionsTab (props) {
      const subjects = props.subjects || []
      const [data, setData] = useState(null)
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState('')
      const [subject, setSubject] = useState('')
      const [keyword, setKeyword] = useState('')
      const [applied, setApplied] = useState('')
      const [title, setTitle] = useState('')
      const [count, setCount] = useState('20')
      const [importUrl, setImportUrl] = useState('')
      const [importText, setImportText] = useState('')
      const [importSubject, setImportSubject] = useState('cs')
      const [importParsed, setImportParsed] = useState(null)
      const [importBusy, setImportBusy] = useState(false)
      const [auditFilter, setAuditFilter] = useState('')
      const [verifyFilter, setVerifyFilter] = useState('')
      const [verifyTarget, setVerifyTarget] = useState(null)
      const [verifyForm, setVerifyForm] = useState({ institution: '', examYear: '', title: '', url: '', file: '' })
      const [verifyBusy, setVerifyBusy] = useState(false)
      const [onlyReviewed, setOnlyReviewed] = useState(false)
      const [editTarget, setEditTarget] = useState(null)
      const [editForm, setEditForm] = useState(null)
      const [editBase, setEditBase] = useState(null)
      const [editBusy, setEditBusy] = useState(false)
      const [transferPreview, setTransferPreview] = useState(null)
      const [viewMode, setViewMode] = useState('compact')
      const [selectedIds, setSelectedIds] = useState([])
      const [detailId, setDetailId] = useState(null)
      const [detailFull, setDetailFull] = useState(null)
      const [operations, setOperations] = useState(null)
      const [operationsOpen, setOperationsOpen] = useState(false)
      const [operationsBusy, setOperationsBusy] = useState(false)
      const sortRef = useRef('')
      // 列表分组：默认「分组」，选择记 localStorage；折叠状态只记在本页内存里。
      const [groupView, setGroupView] = useState(() => readGroupView('questions'))
      const [collapsedGroups, setCollapsedGroupsState] = useState(() => readCollapsedGroups('questions'))
      // 折叠状态跨刷新记忆（按页签存），并兼容全部收起/展开的整对象更新
      const setCollapsedGroups = (next) => {
        if (typeof next === 'function') {
          setCollapsedGroupsState(prev => {
            const value = next(prev)
            writeCollapsedGroups('questions', value)
            return value
          })
        } else {
          writeCollapsedGroups('questions', next)
          setCollapsedGroupsState(next)
        }
      }
      const changeGroupView = (next) => { setGroupView(next); writeGroupView('questions', next) }
      const toggleGroup = (key) => setCollapsedGroups(prev => ({ ...prev, [key]: !prev[key] }))
      const collapseOtherGroups = (keepKey) => setCollapsedGroups(collapsedOthers(groups, keepKey))

      const runImport = async (apply) => {
        setImportBusy(true)
        try {
          const result = await postJson(API + '/questions/import-public', {
            url: importUrl.trim(),
            text: importText,
            subject: importSubject,
            sourceNote: importUrl.trim() !== '' ? '公开网页 ' + importUrl.trim() : '粘贴文本',
            apply: apply === true,
          })
          setImportParsed(result)
          setNotice(result.line)
          if (apply === true) {
            setImportText('')
            await load(applied, subject, auditFilter, verifyFilter)
          }
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setImportBusy(false)
        }
      }

      const load = useCallback(async (nextKeyword, nextSubject, nextAudit, nextVerify) => {
        try {
          const params = []
          if (nextSubject) params.push('subject=' + encodeURIComponent(nextSubject))
          if (nextKeyword) params.push('q=' + encodeURIComponent(nextKeyword))
          if (nextAudit) params.push('audit=' + encodeURIComponent(nextAudit))
          if (nextVerify) params.push('verify=' + encodeURIComponent(nextVerify))
          if (sortRef.current) params.push('sort=' + encodeURIComponent(sortRef.current))
          // ROI-6：列表走字段白名单（只回列表页需要的字段；答案/解析/正文/证据不下发，编辑与详情按 id 补全）
          params.push('fields=list')
          const result = await getJson(API + '/questions' + (params.length > 0 ? '?' + params.join('&') : ''))
          setData(result)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load('', '', '', '') }, [load, props.refreshKey])

      const remove = async (id) => {
        try {
          const result = await postJson(API + '/questions/remove', { id })
          setNotice(result.line)
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const review = async (id, status) => {
        try {
          const result = await postJson(API + '/questions/review', { id, status })
          setNotice(result.line)
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const setLifecycle = async (id, status) => {
        try {
          const result = await postJson(API + '/questions/lifecycle', { id, status })
          setNotice(result.line)
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const checkQuality = async (id) => {
        try {
          const result = await postJson(API + '/questions/quality', { id })
          setNotice(result.line)
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const verifySource = async (id, payload) => {
        setVerifyBusy(true)
        try {
          const result = await postJson(API + '/questions/verify-source', { id, ...payload })
          setNotice(result.line)
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setVerifyBusy(false)
        }
      }

      const openVerifyForm = (item) => {
        setVerifyTarget(item.id)
        setVerifyForm({
          institution: (item.sourceMeta && item.sourceMeta.publisher) || '',
          examYear: (item.sourceMeta && item.sourceMeta.examYear) || '',
          title: (item.sourceMeta && item.sourceMeta.title) || '',
          url: (item.sourceMeta && item.sourceMeta.url) || '',
          file: '',
        })
        setError(null)
      }

      const submitVerify = async () => {
        if (verifyTarget === null) return
        const evidence = {
          institution: verifyForm.institution.trim(),
          examYear: verifyForm.examYear.trim(),
          title: verifyForm.title.trim(),
          url: verifyForm.url.trim(),
          file: verifyForm.file.trim(),
        }
        try {
          await verifySource(verifyTarget, { status: 'verified', official: true, evidence, note: '题库页人工核验' })
          setVerifyTarget(null)
        } catch {
          /* verifySource 已设置 error */
        }
      }

      const build = async () => {
        try {
          const result = await postJson(API + '/questions/paper', {
            title: title.trim() || undefined,
            subject: subject || undefined,
            count: Number(count) || 20,
            auditPolicy: onlyReviewed ? 'verified-only' : undefined,
          })
          setNotice(result.line + '，去「试卷」页可以看到它')
          setTitle('')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // P3-2：题目 JSON/CSV 导入导出（导出文件落到库根/导出，导入先预演再确认）
      const exportBank = async (format) => {
        setImportBusy(true)
        try {
          const result = await getJson(API + '/export/questions?format=' + format)
          setNotice(result.line)
          window.open(API + '/media?path=' + encodeURIComponent(result.file), '_blank')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setImportBusy(false)
        }
      }

      const pickImportFile = async (event) => {
        const file = event.target.files && event.target.files[0]
        event.target.value = ''
        if (!file) return
        try {
          const content = await file.text()
          const format = /\.csv$/i.test(file.name) ? 'csv' : 'json'
          const result = await postJson(API + '/import/questions', { format, text: content, apply: false })
          setTransferPreview({ ...result, content, format, name: file.name })
          setNotice(result.line)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const applyTransfer = async () => {
        if (!transferPreview) return
        setImportBusy(true)
        try {
          const result = await postJson(API + '/import/questions', { format: transferPreview.format, text: transferPreview.content, apply: true })
          setTransferPreview(null)
          setNotice(result.line)
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setImportBusy(false)
        }
      }

      // ROI-6：列表是精简数据，编辑需要的 passage/evidence/math/tech/code 原文按 id 再拉一次；失败退回列表行数据并提示
      const fetchFullQuestion = async (id) => {
        try {
          const full = await getJson(API + '/questions?id=' + encodeURIComponent(id))
          return (full && full.item) || null
        } catch (err) {
          setNotice('完整题目读取失败，已退回列表数据编辑：' + (err && err.message ? err.message : String(err)))
          return null
        }
      }

      // 列表字段白名单（fields=list）不带 options/answer/analysis；打开详情时按 id 补全完整字段（失败退回列表行数据）
      useEffect(() => {
        let alive = true
        if (!detailId) {
          setDetailFull(null)
          return () => { alive = false }
        }
        fetchFullQuestion(detailId).then(full => { if (alive && full) setDetailFull(full) })
        return () => { alive = false }
      }, [detailId])

      // P0-3：编辑题目 = 生成新版本；只提交有变化的字段（后端对无变化返回 400 no-change）
      const openEditForm = async (item) => {
        const full = await fetchFullQuestion(item.id)
        const source = full || item
        setEditBase(source)
        setEditTarget(source.id)
        setEditForm({
          stem: source.stem || '',
          options: (source.options || []).join('\n'),
          answer: source.answer || '',
          analysis: source.analysis || '',
          point: source.point || '',
          difficulty: String(source.difficulty || 3),
          kind: source.kind || 'choice',
          // P2-1b：写作/翻译评分 rubric，一行「评分点|分值|说明」
          rubric: (Array.isArray(source.rubric) ? source.rubric : [])
            .map(entry => entry.point + '|' + entry.points + (entry.detail ? '|' + entry.detail : ''))
            .join('\n'),
          // P2-2：数学独立校验元数据（JSON）
          math: source.math ? JSON.stringify(source.math, null, 2) : '',
          // P2-3：计算机适用版本/知识点依据（JSON）
          tech: source.tech ? JSON.stringify(source.tech, null, 2) : '',
          // P2-4：C 语言代码题编译环境与测试用例（JSON）
          code: source.code ? JSON.stringify(source.code, null, 2) : '',
        })
        setError(null)
      }

      const submitEdit = async () => {
        if (editTarget === null || editForm === null) return
        setEditBusy(true)
        try {
          const current = editBase || items.find(row => row.id === editTarget) || {}
          const rubric = String(editForm.rubric || '').split(/\n+/)
            .map(line => line.trim())
            .filter(Boolean)
            .map(line => {
              const parts = line.split('|').map(part => part.trim())
              const points = Number(parts[1])
              return {
                point: parts[0] || '',
                points: Number.isFinite(points) ? points : 0,
                ...(parts[2] ? { detail: parts[2] } : {}),
              }
            })
            .filter(entry => entry.point !== '' && entry.points > 0)
          // P2-2：数学独立校验元数据（JSON 文本）
          let math = null
          const mathText = String(editForm.math || '').trim()
          if (mathText !== '') {
            try {
              math = JSON.parse(mathText)
            } catch {
              throw new Error('数学独立校验 JSON 格式不对（需要 { answerExpr, samples:[{x, expected}], steps? }）')
            }
          }
          // P2-3：计算机题适用版本/知识点依据（JSON 文本）
          let tech = null
          const techText = String(editForm.tech || '').trim()
          if (techText !== '') {
            try {
              tech = JSON.parse(techText)
            } catch {
              throw new Error('计算机适用版本 JSON 格式不对（需要 { product, version, basis, asOf? }）')
            }
          }
          // P2-4：C 语言代码题编译环境与测试用例（JSON 文本）
          let code = null
          const codeText = String(editForm.code || '').trim()
          if (codeText !== '') {
            try {
              code = JSON.parse(codeText)
            } catch {
              throw new Error('C 语言环境 JSON 格式不对（需要 { standard, compiler, platform, inputs:[{stdin, expected}] }）')
            }
          }
          const candidate = {
            stem: editForm.stem.trim(),
            options: String(editForm.options || '').split(/\n+/).map(line => line.trim()).filter(Boolean),
            answer: editForm.answer.trim(),
            analysis: editForm.analysis.trim(),
            point: editForm.point.trim(),
            difficulty: Number(editForm.difficulty) || 3,
            kind: editForm.kind.trim() || 'choice',
            rubric,
            math,
            tech,
            code,
          }
          const payload = { id: editTarget }
          for (const key of Object.keys(candidate)) {
            const oldValue = current[key] !== undefined ? current[key] : (key === 'options' ? [] : key === 'difficulty' ? 3 : '')
            if (JSON.stringify(oldValue) !== JSON.stringify(candidate[key])) payload[key] = candidate[key]
          }
          if (Object.keys(payload).length === 1) throw new Error('没有修改任何字段')
          const result = await postJson(API + '/questions/edit', payload)
          setNotice(result.line)
          setEditTarget(null)
          setEditForm(null)
          setEditBase(null)
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setEditBusy(false)
        }
      }

      const items = (data && data.items) || []
      const points = (data && data.points) || []
      // 科目顺序 = props.subjects 顺序；知识点按中文排序，空知识点归「未标注知识点」
      const groups = groupedCatalog(items, subjects)
      const subjectName = (key) => {
        const found = subjects.find(entry => entry.key === key)
        return found ? found.name : (key || '—')
      }

      const detailItem = detailId ? ((detailFull && detailFull.id === detailId ? detailFull : items.find(item => item.id === detailId)) || null) : null
      const toggleSelected = (id) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(entry => entry !== id) : prev.concat(id)) }
      // 组头「全选本组」：只把本组题目并入已选，不动其他组
      const selectGroup = (group) => { setSelectedIds(prev => Array.from(new Set(prev.concat(((group && group.items) || []).map(item => item.id))))) }
      const allVisibleSelected = items.length > 0 && items.every(item => selectedIds.includes(item.id))
      const toggleSelectAll = () => { setSelectedIds(allVisibleSelected ? [] : items.map(item => item.id)) }
      // 分组时把「组头 + 组内行」摊平成 tbody 子节点；平铺时就是原列表
      const displayRows = (() => {
        if (groupView !== 'grouped') return items
        const rows = []
        groups.forEach(group => {
          rows.push({ __group: group })
          if (!collapsedGroups[group.key]) group.items.forEach(item => rows.push(item))
        })
        return rows
      })()
      const loadOperations = async () => {
        setOperationsBusy(true)
        try {
          setOperations(await getJson(API + '/operations?limit=20'))
        } catch (err) {
          notify('error', '读取操作记录失败：' + (err && err.message ? err.message : String(err)))
        } finally {
          setOperationsBusy(false)
        }
      }
      const openOperations = () => { setOperationsOpen(true); loadOperations() }
      // UX13/UX18：批量操作可撤销——成功 toast 带「撤销」，操作记录弹层也能撤销
      const undoOperation = async (operationId) => {
        try {
          const result = await postJson(API + '/operations/undo', { id: operationId })
          notify('success', result.line)
          await load(applied, subject, auditFilter, verifyFilter)
          if (operationsOpen) await loadOperations()
        } catch (err) {
          notify('error', '撤销失败：' + (err && err.message ? err.message : String(err)))
        }
      }
      const batchRun = async (action, status) => {
        if (selectedIds.length === 0) return
        try {
          const result = await postJson(API + '/records/batch', { kind: 'questions', ids: selectedIds, action, status })
          if (action === 'export') downloadJson('dsh-study-题库.json', result.items)
          if (result.operationId && (action === 'delete' || action === 'status')) {
            notify('success', result.line, {
              duration: 9000,
              action: { label: '撤销', onClick: () => undoOperation(result.operationId) },
            })
          } else {
            notify('success', result.line)
          }
          setSelectedIds([])
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          notify('error', '批量操作失败：' + (err && err.message ? err.message : String(err)))
        }
      }
      const qualitySummary = (item) => {
        if (!item.quality || !item.quality.checked) return '未校验'
        const issues = (item.quality.issues || []).length
        const warnings = (item.quality.warnings || []).length
        return item.quality.ok ? (warnings > 0 ? '通过 · 待补 ' + warnings : '通过') : '待修 ' + issues
      }
      const auditLabel = { unreviewed: '未审', reviewed: '已审', disputed: '存疑' }
      const verifyLabel = { unverified: '未核验', pending: '待核验', verified: '已核验', rejected: '已拒绝' }
      const lifecycleLabel = { practice: '可练习', pending: '待审核', eligible: '可组卷', disabled: '停用' }
      const compactTable = h('div', { style: { overflowX: 'auto', marginTop: 10 } },
        h('table', { style: { ...styles.table, minWidth: 560 } },
          h('thead', null, h('tr', null,
            h('th', { style: { ...styles.th, width: 34 } },
              h('input', { type: 'checkbox', checked: allVisibleSelected, onChange: toggleSelectAll, title: '全选当前页' })),
            h('th', { style: styles.th }, '题干'),
            h('th', { style: styles.th }, '科目 / 知识点'),
            h('th', { style: styles.th }, '状态'),
            h('th', { style: styles.th }, '更新'),
            h('th', { style: styles.th }, '操作'))),
          h('tbody', null, displayRows.map(item => item && item.__group
            ? h(GroupTableRow, {
              key: 'group:' + item.__group.key, group: item.__group, colSpan: 6, unit: ' 题',
              collapsed: !!collapsedGroups[item.__group.key],
              extra: h('span', { style: { display: 'inline-flex', gap: 6 } },
                h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => selectGroup(item.__group) }, '全选本组'),
                h(GroupOtherButton, { onClick: () => collapseOtherGroups(item.__group.key) })),
              onToggle: () => toggleGroup(item.__group.key),
            })
            : h('tr', { key: item.id },
            h('td', { style: { ...styles.td, width: 34 } },
              h('input', { type: 'checkbox', checked: selectedIds.includes(item.id), onChange: () => toggleSelected(item.id) })),
            h('td', { style: { ...styles.td, maxWidth: 360, cursor: 'pointer' }, onClick: () => setDetailId(item.id), title: oneLineText(item.stem) },
              stemPreview(item.stem),
              item.version
                ? h('span', { style: { ...styles.pill, marginLeft: 6, borderColor: 'color-mix(in srgb, var(--hero-primary) 45%, transparent)', color: 'var(--hero-primary)' } }, 'v' + item.version)
                : null),
            h('td', { style: styles.td },
              h('div', null, subjectName(item.subject)),
              h('div', { style: { fontSize: 11, color: 'var(--hero-muted, #71717a)' } }, item.point || '—')),
            h('td', { style: styles.td },
              h('div', { style: { display: 'flex', gap: 4, flexWrap: 'wrap' } },
                h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)', color: item.audit && item.audit.status === 'reviewed' ? 'var(--hero-success)' : (item.audit && item.audit.status === 'disputed' ? 'var(--hero-warn)' : 'var(--hero-muted)') } },
                  auditLabel[(item.audit && item.audit.status) || 'unreviewed']),
                h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)', color: (item.sourceVerify && item.sourceVerify.status) === 'verified' ? 'var(--hero-success)' : 'var(--hero-muted)' } },
                  verifyLabel[(item.sourceVerify && item.sourceVerify.status) || 'unverified']),
                h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)', color: item.quality && item.quality.checked && !item.quality.ok ? 'var(--hero-warn)' : 'var(--hero-success)' } },
                  qualitySummary(item)))),
            h('td', { style: { ...styles.td, whiteSpace: 'nowrap' } }, String(item.updatedAt || '').slice(0, 10) || '—'),
            h('td', { style: styles.td },
              h('div', { style: { display: 'flex', gap: 6, whiteSpace: 'nowrap' } },
                h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => setDetailId(item.id) }, '详情'),
                h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => openEditForm(item) }, '编辑'))))))))

      const detailDrawer = h(Drawer, { open: detailItem !== null, title: '题目详情', onClose: () => setDetailId(null) },
        detailItem
          ? h('div', { style: { display: 'grid', gap: 10 } },
            h('div', { style: { fontWeight: 600, lineHeight: 1.6, fontSize: 14 } }, detailItem.stem || '（无题干）'),
            Array.isArray(detailItem.options) && detailItem.options.length > 0
              ? h('ol', { style: { margin: 0, paddingLeft: 18 } }, detailItem.options.map((option, index) => h('li', { key: index }, option)))
              : null,
            h('div', null, h('b', null, '答案：'), detailItem.answer || '—'),
            detailItem.analysis ? h('div', null, h('b', null, '解析：'), detailItem.analysis) : null,
            h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 12.5, color: 'var(--hero-muted, #71717a)' } },
              h('div', null, '科目：' + subjectName(detailItem.subject)),
              h('div', null, '知识点：' + (detailItem.point || '—')),
              h('div', null, '题型：' + (detailItem.kind || '—')),
              h('div', null, '难度：' + String(detailItem.difficulty || 3)),
              h('div', null, '来源：' + (SOURCE_TEXT[detailItem.sourceType] || '待核实')),
              h('div', null, '版本：v' + (detailItem.version || 1)),
              h('div', { style: { gridColumn: '1 / -1' } }, '来源说明：' + ((detailItem.source && (detailItem.source.note || detailItem.source.paperId)) || '—')),
              h('div', { style: { gridColumn: '1 / -1' } }, '质量：' + qualitySummary(detailItem) + ' · 生命周期：' + (lifecycleLabel[detailItem.lifecycle] || '可练习'))),
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 } },
              h('button', { style: styles.button, onClick: () => { setDetailId(null); openEditForm(detailItem) } }, '编辑'),
              h('button', { style: styles.button, onClick: () => openVerifyForm(detailItem) }, '核验来源'),
              h('button', { style: styles.button, onClick: () => checkQuality(detailItem.id) }, '校验质量'),
              h('button', { style: styles.danger, onClick: confirmThen('确定删除这道题？删除前会先自动备份题库。', () => { setDetailId(null); remove(detailItem.id) }) }, '删除')),
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 2 } },
              h('span', { style: styles.muted }, '内容审核'),
              h('select', {
                style: styles.select, value: (detailItem.audit && detailItem.audit.status) || 'unreviewed',
                onChange: event => review(detailItem.id, event.target.value),
              },
                h('option', { value: 'unreviewed' }, '未审核'),
                h('option', { value: 'reviewed' }, '已审核'),
                h('option', { value: 'disputed' }, '存疑')),
              h('span', { style: styles.muted }, '生命周期'),
              h('select', {
                style: styles.select, value: detailItem.lifecycle === 'pending' ? 'pending' : (detailItem.lifecycle === 'disabled' ? 'disabled' : 'practice'),
                onChange: event => setLifecycle(detailItem.id, event.target.value),
              },
                h('option', { value: 'practice' }, '可练习'),
                h('option', { value: 'pending' }, '待审核'),
                h('option', { value: 'disabled' }, '停用')),
              h('span', { style: styles.muted }, '来源核验'),
              h('select', {
                style: styles.select, value: (detailItem.sourceVerify && detailItem.sourceVerify.status) || 'unverified',
                onChange: event => { if (event.target.value === 'verified') openVerifyForm(detailItem); else verifySource(detailItem.id, { status: event.target.value }) },
              },
                h('option', { value: 'unverified' }, '未核验'),
                h('option', { value: 'pending' }, '待核验'),
                h('option', { value: 'rejected' }, '已拒绝'),
                h('option', { value: 'verified' }, '已核验…'))))
          : null)

      const OPERATION_KIND_LABEL = { mistakes: '错题', questions: '题目', resources: '资料' }
      const OPERATION_ACTION_LABEL = { delete: '删除', mark: '标记已入库', status: '改生命周期' }
      const operationsModal = h(Modal, {
        open: operationsOpen,
        title: '操作记录（最近 20 条）',
        width: 780,
        onClose: () => setOperationsOpen(false),
      },
      h('div', { style: { display: 'grid', gap: 10 } },
        h('div', { style: styles.legend }, '批量删除 / 标记 / 改生命周期会在这里留一条记录（含操作前的完整快照）；每条只能撤销一次。'),
        operationsBusy && !operations
          ? h(LoadingBlock, { label: '读取操作记录…' })
          : !operations || (operations.items || []).length === 0
            ? h(EmptyBlock, { text: '还没有批量操作记录', hint: '在题库里批量删除或改生命周期之后，可以回到这里一键撤销。' })
            : h('div', { style: { overflowX: 'auto' } },
              h('table', { style: styles.table },
                h('thead', null, h('tr', null,
                  h('th', { style: styles.th }, '时间'),
                  h('th', { style: styles.th }, '对象'),
                  h('th', { style: styles.th }, '操作'),
                  h('th', { style: styles.th }, '数量'),
                  h('th', { style: styles.th }, '状态'),
                  h('th', { style: styles.th }, '撤销'))),
                h('tbody', null, operations.items.map(item => h('tr', { key: item.id },
                  h('td', { style: { ...styles.td, whiteSpace: 'nowrap' } }, String(item.at || '').replace('T', ' ').slice(0, 16) || '—'),
                  h('td', { style: styles.td }, OPERATION_KIND_LABEL[item.kind] || item.kind),
                  h('td', { style: styles.td }, (OPERATION_ACTION_LABEL[item.action] || item.action) + (item.status ? '（' + item.status + '）' : '')),
                  h('td', { style: styles.td }, String(item.count || 0)),
                  h('td', { style: styles.td }, item.undone
                    ? h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)', color: 'var(--hero-muted, #71717a)' } }, '已撤销 ' + String(item.undoneAt || '').slice(0, 10))
                    : h('span', { style: { ...styles.pill, borderColor: 'color-mix(in srgb, var(--hero-success) 45%, transparent)', color: 'var(--hero-success)' } }, '可撤销')),
                  h('td', { style: styles.td }, item.undone
                    ? null
                    : h('button', {
                      style: { ...styles.button, padding: '2px 10px', fontSize: 12 },
                      onClick: () => undoOperation(item.id),
                    }, '撤销'))))))),
        h('div', { style: { display: 'flex', gap: 8, justifyContent: 'flex-end' } },
          h('button', { style: styles.button, onClick: loadOperations, disabled: operationsBusy }, operationsBusy ? '刷新中…' : '刷新'),
          h('button', { style: styles.button, onClick: () => setOperationsOpen(false) }, '关闭'))))

      return h('div', null,
        detailDrawer,
        operationsModal,
        error ? h(ErrorBlock, { text: '题库接口出错：' + error, onRetry: () => load(applied, subject, auditFilter, verifyFilter) }) : null,
        notice ? h('div', { style: { ...styles.muted, marginTop: 12 } }, notice) : null,
        h('div', { style: styles.section },
          h(SectionTitle, null, '公开资料导入（已停用）'),
          h('div', { style: styles.legend }, '公开网页抓取 / 粘贴导入已按用户决策停用（第二轮整改 R2-07）：默认关闭，未经重新授权不启用、不扩展。题目入库请用会话工具 study_question_add，来源会标注为 AI 原创 / 用户上传 / 待核实；官方真题需在题库页人工核验来源。')),
        h('div', { style: styles.section },
          h(SectionTitle, null, '题库'),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', marginTop: -4, marginBottom: 6, flexWrap: 'wrap' } },
            h(GroupViewSwitch, { value: groupView, onChange: changeGroupView, label: '题库列表视图' }),
            groupView === 'grouped' ? h(GroupAllToggle, { groups, collapsed: collapsedGroups, onChange: setCollapsedGroups }) : null,
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => setViewMode(viewMode === 'compact' ? 'full' : 'compact') }, viewMode === 'compact' ? '显示完整列' : '精简列'),
            h('span', { style: styles.muted }, viewMode === 'compact' ? '精简模式：点题干或「详情」打开抽屉，审核/核验/质量在抽屉里操作' : '完整模式：所有列内联编辑'),
            h('span', { style: styles.muted }, groupView === 'grouped' ? '分组：按科目 · 知识点归类，点组头折叠/展开' : '平铺：按接口返回顺序显示')),
          h('div', { style: styles.legend }, '来源类型（官方真题 / 公开练习 / AI 原创练习 / 用户上传 / 待核实）与两种审核分开：「内容审核」只管答案/解析（答案+解析都审过才算已审核，单审一项显示「部分」）；「来源核验」只管来源真实性，官方真题必须人工核验并填写证据。AI 原创不会标成真题。'),
          h('div', { style: { ...styles.muted, marginTop: 4 } },
            '内容审核：未审核 ' + ((data && data.auditCounts && data.auditCounts.unreviewed) || 0)
            + ' · 已审核 ' + ((data && data.auditCounts && data.auditCounts.reviewed) || 0)
            + ' · 存疑 ' + ((data && data.auditCounts && data.auditCounts.disputed) || 0)
            + '　｜　来源核验：未核验 ' + ((data && data.sourceVerifyCounts && data.sourceVerifyCounts.unverified) || 0)
            + ' · 待核验 ' + ((data && data.sourceVerifyCounts && data.sourceVerifyCounts.pending) || 0)
            + ' · 已核验 ' + ((data && data.sourceVerifyCounts && data.sourceVerifyCounts.verified) || 0)
            + ' · 已拒绝 ' + ((data && data.sourceVerifyCounts && data.sourceVerifyCounts.rejected) || 0)),
          h('div', { style: { ...styles.toolbar, marginTop: 0 } },
            h('input', {
              style: styles.input, placeholder: '搜题干 / 知识点（回车）', value: keyword,
              onChange: event => setKeyword(event.target.value),
              onKeyDown: event => { if (event.key === 'Enter') { setApplied(keyword); load(keyword, subject, auditFilter, verifyFilter) } },
            }),
            h('button', { style: styles.buttonPrimary, onClick: () => { setApplied(keyword); load(keyword, subject, auditFilter, verifyFilter) } }, '搜索'),
            applied !== '' ? h('button', { style: styles.button, onClick: () => { setKeyword(''); setApplied(''); load('', subject, auditFilter, verifyFilter) } }, '清空') : null,
            h('select', { style: styles.select, value: subject, onChange: event => { setSubject(event.target.value); load(applied, event.target.value, auditFilter, verifyFilter) } },
              h('option', { value: '' }, '全部科目'),
              subjects.map(entry => h('option', { key: entry.key, value: entry.key }, entry.name))),
            h('select', {
              style: styles.select, value: auditFilter, title: '按内容审核状态筛选',
              onChange: event => { setAuditFilter(event.target.value); load(applied, subject, event.target.value, verifyFilter) },
            },
              h('option', { value: '' }, '内容审核：全部'),
              h('option', { value: 'unreviewed' }, '未审核'),
              h('option', { value: 'reviewed' }, '已审核'),
              h('option', { value: 'disputed' }, '存疑')),
            h('select', {
              style: styles.select, value: verifyFilter, title: '按来源核验状态筛选',
              onChange: event => { setVerifyFilter(event.target.value); load(applied, subject, auditFilter, event.target.value) },
            },
              h('option', { value: '' }, '来源核验：全部'),
              h('option', { value: 'unverified' }, '未核验'),
              h('option', { value: 'pending' }, '待核验'),
              h('option', { value: 'verified' }, '已核验'),
              h('option', { value: 'rejected' }, '已拒绝')),
            h('button', {
              style: styles.button,
              onClick: () => {
                sortRef.current = sortRef.current === 'risk' ? '' : 'risk'
                load(applied, subject, auditFilter, verifyFilter)
              },
            }, sortRef.current === 'risk' ? '风险优先 ✓' : '按风险排序')),
          h('div', { style: { ...styles.toolbar, margin: '10px 0 0' } },
            h('input', { style: styles.input, placeholder: '组卷标题（可空）', value: title, onChange: event => setTitle(event.target.value) }),
            h('input', { style: { ...styles.input, minWidth: 90, width: 90 }, type: 'number', min: 1, value: count, onChange: event => setCount(event.target.value) }),
            h('span', { style: styles.muted }, '题'),
            h('label', { style: { ...styles.muted, display: 'flex', alignItems: 'center', gap: 4 } },
              h('input', { type: 'checkbox', checked: onlyReviewed, onChange: event => setOnlyReviewed(event.target.checked) }),
              '仅用已审核题'),
            h('button', { style: styles.button, onClick: build }, '从题库组卷')),
          h('div', { style: { ...styles.toolbar, margin: '10px 0 0' } },
            h('button', { style: styles.button, onClick: () => exportBank('json'), disabled: importBusy }, '导出 JSON'),
            h('button', { style: styles.button, onClick: () => exportBank('csv'), disabled: importBusy }, '导出 CSV'),
            h('button', { style: styles.button, onClick: openOperations }, '操作记录'),
            h('label', { style: { ...styles.button, display: 'inline-flex', alignItems: 'center', cursor: 'pointer' } },
              importBusy ? '处理中…' : '导入 JSON/CSV',
              h('input', { type: 'file', accept: '.json,.csv,application/json,text/csv', style: { display: 'none' }, onChange: pickImportFile }))),
          transferPreview
            ? h('div', { style: { ...styles.card, marginTop: 8, border: '1px solid color-mix(in srgb, var(--hero-primary) 40%, transparent)' } },
              h('div', { style: styles.cardLabel }, '导入预演「' + transferPreview.name + '」：可导入 ' + transferPreview.valid + ' · 重复 ' + transferPreview.duplicates + ' · 错误 ' + transferPreview.invalid
                + (transferPreview.officialDemoted > 0 ? ' · 官方真题降级 ' + transferPreview.officialDemoted : '')),
              transferPreview.errors && transferPreview.errors.length > 0
                ? h('div', { style: { ...styles.muted, marginTop: 4 } }, transferPreview.errors.map(item => '第 ' + item.row + ' 行：' + item.message).join('；'))
                : null,
              transferPreview.preview && transferPreview.preview.length > 0
                ? h('div', { style: { ...styles.muted, marginTop: 4 } }, '示例：' + transferPreview.preview.map(item => item.subject + '/' + item.kind + ' · ' + item.stem).join('；'))
                : null,
              h('div', { style: { display: 'flex', gap: 8, marginTop: 6 } },
                h('button', { style: styles.buttonPrimary, onClick: applyTransfer, disabled: importBusy || transferPreview.valid === 0 }, importBusy ? '导入中…' : '确认导入'),
                h('button', { style: styles.button, onClick: () => setTransferPreview(null) }, '取消')))
            : null,
          points.length > 0
            ? h('div', { style: { ...styles.muted, marginTop: 10 } }, '按知识点：' + points.slice(0, 8).map(item => item.point + '×' + item.count).join(' · '))
            : null,
          verifyTarget !== null
            ? h('div', { style: { ...styles.card, marginTop: 10, border: '1px solid color-mix(in srgb, var(--hero-primary) 40%, transparent)' } },
              h('div', { style: styles.cardLabel }, '人工核验来源（仅人工操作；证据不全会拒绝）'),
              h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 } },
                h('input', { style: { ...styles.input, minWidth: 200 }, placeholder: '机构/院校（必填）', value: verifyForm.institution, onChange: event => setVerifyForm({ ...verifyForm, institution: event.target.value }) }),
                h('input', { style: { ...styles.input, minWidth: 110, width: 120 }, placeholder: '考试年份（必填）', value: verifyForm.examYear, onChange: event => setVerifyForm({ ...verifyForm, examYear: event.target.value }) }),
                h('input', { style: { ...styles.input, minWidth: 220, flex: '1 1 220px' }, placeholder: '资料标题（必填）', value: verifyForm.title, onChange: event => setVerifyForm({ ...verifyForm, title: event.target.value }) }),
                h('input', { style: { ...styles.input, minWidth: 240, flex: '1 1 240px' }, placeholder: '官方 URL（与原始文件二选一）', value: verifyForm.url, onChange: event => setVerifyForm({ ...verifyForm, url: event.target.value }) }),
                h('input', { style: { ...styles.input, minWidth: 200 }, placeholder: '原始文件标识（可选）', value: verifyForm.file, onChange: event => setVerifyForm({ ...verifyForm, file: event.target.value }) })),
              h('div', { style: { marginTop: 8, display: 'flex', gap: 8 } },
                h('button', { style: styles.buttonPrimary, onClick: submitVerify, disabled: verifyBusy }, verifyBusy ? '核验中…' : '确认核验并标记官方真题'),
                h('button', { style: styles.button, onClick: () => setVerifyTarget(null) }, '取消')))
            : null,
          editTarget !== null && editForm !== null
            ? h('div', { style: { ...styles.card, marginTop: 10, border: '1px solid color-mix(in srgb, var(--hero-primary) 40%, transparent)' } },
              h('div', { style: styles.cardLabel }, '编辑题目（保存为新版本；历史试卷保持原快照，内容变化会把审核打回未审核）'),
              h('textarea', {
                style: { ...styles.input, width: '100%', minWidth: 0, height: 64, fontFamily: 'inherit', marginTop: 6 },
                placeholder: '题干（必填）', value: editForm.stem,
                onChange: event => setEditForm({ ...editForm, stem: event.target.value }),
              }),
              h('textarea', {
                style: { ...styles.input, width: '100%', minWidth: 0, height: 64, fontFamily: 'inherit', marginTop: 6 },
                placeholder: '选项（每行一个；判断题/填空题留空）', value: editForm.options,
                onChange: event => setEditForm({ ...editForm, options: event.target.value }),
              }),
              h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 } },
                h('input', { style: { ...styles.input, minWidth: 220, flex: '1 1 220px' }, placeholder: '答案', value: editForm.answer, onChange: event => setEditForm({ ...editForm, answer: event.target.value }) }),
                h('input', { style: { ...styles.input, minWidth: 160 }, placeholder: '知识点', value: editForm.point, onChange: event => setEditForm({ ...editForm, point: event.target.value }) }),
                h('input', { style: { ...styles.input, width: 90 }, placeholder: '难度 1-5', value: editForm.difficulty, onChange: event => setEditForm({ ...editForm, difficulty: event.target.value }) })),
              h('textarea', {
                style: { ...styles.input, width: '100%', minWidth: 0, height: 48, fontFamily: 'inherit', marginTop: 8 },
                placeholder: '解析', value: editForm.analysis,
                onChange: event => setEditForm({ ...editForm, analysis: event.target.value }),
              }),
              h('textarea', {
                style: { ...styles.input, width: '100%', minWidth: 0, height: 56, fontFamily: 'inherit', marginTop: 8 },
                placeholder: '评分 rubric（写作/翻译用；每行一个：评分点|分值|说明，如 内容切题|10|覆盖题目要求）', value: editForm.rubric,
                onChange: event => setEditForm({ ...editForm, rubric: event.target.value }),
              }),
              h('textarea', {
                style: { ...styles.input, width: '100%', minWidth: 0, height: 84, fontFamily: 'monospace', fontSize: 12, marginTop: 8 },
                placeholder: '数学独立校验（JSON，可空）：{"answerExpr":"2x-1","samples":[{"x":0,"expected":-1},{"x":2,"expected":3}],"steps":["y\'=2x"],"domain":{"min":0,"max":3}}', value: editForm.math,
                onChange: event => setEditForm({ ...editForm, math: event.target.value }),
              }),
              h('textarea', {
                style: { ...styles.input, width: '100%', minWidth: 0, height: 64, fontFamily: 'monospace', fontSize: 12, marginTop: 8 },
                placeholder: '计算机适用版本/依据（JSON，可空）：{"product":"Windows","version":"10","basis":"《大学计算机基础》第 3 章","asOf":"2026-09-01"}', value: editForm.tech,
                onChange: event => setEditForm({ ...editForm, tech: event.target.value }),
              }),
              h('textarea', {
                style: { ...styles.input, width: '100%', minWidth: 0, height: 64, fontFamily: 'monospace', fontSize: 12, marginTop: 8 },
                placeholder: 'C 语言编译环境/测试用例（JSON，可空）：{"standard":"C99","compiler":"GCC 13.2","platform":"Linux x86-64","inputs":[{"stdin":"3","expected":"6"}]}', value: editForm.code,
                onChange: event => setEditForm({ ...editForm, code: event.target.value }),
              }),
              h('div', { style: { marginTop: 8, display: 'flex', gap: 8 } },
                h('button', { style: styles.buttonPrimary, onClick: submitEdit, disabled: editBusy }, editBusy ? '保存中…' : '保存为新版本'),
                h('button', { style: styles.button, onClick: () => { setEditTarget(null); setEditForm(null) } }, '取消')))
            : null,
          selectedIds.length > 0
            ? h('div', {
              style: {
                display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap',
                position: 'sticky', top: 0, zIndex: 6, padding: '6px 10px', borderRadius: 10,
                background: 'var(--hero-content, #fff)', border: '1px solid var(--hero-border)',
                boxShadow: '0 2px 10px rgba(0,0,0,.08)',
              },
            },
            h('span', { style: { ...styles.muted, marginRight: 4 } }, '已选 ' + selectedIds.length + ' 题'),
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => batchRun('status', 'practice') }, '标记可练习'),
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => batchRun('status', 'disabled') }, '标记停用'),
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => batchRun('export') }, '导出选中'),
            h('button', { style: { ...styles.danger, padding: '2px 10px', fontSize: 12 }, onClick: confirmThen('确定删除选中的 ' + selectedIds.length + ' 道题？删除前会自动备份题库。', () => batchRun('delete')) }, '删除选中'),
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => setSelectedIds([]) }, '取消选择'))
            : null,
          items.length === 0
            ? h(EmptyBlock, { text: '题库还是空的', hint: '把整卷图片交给会话，我按题识别后用 study_question_add 批量入库。' })
            : h('div', { style: { overflowX: 'auto', marginTop: 10 } },
              viewMode === 'full' ? h('table', { style: { ...styles.table, minWidth: 720 } },
                h('thead', null, h('tr', null,
                  h('th', { style: styles.th }, '题干'),
                  h('th', { style: styles.th }, '知识点'),
                  h('th', { style: styles.th }, '题型'),
                  h('th', { style: styles.th }, '难度'),
                  h('th', { style: styles.th }, '来源类型'),
                  h('th', { style: styles.th }, '来源核验'),
                  h('th', { style: styles.th }, '内容审核'),
                  h('th', { style: styles.th }, '质量'),
                  h('th', { style: styles.th }, '生命周期'),
                  h('th', { style: styles.th }, '来源'),
                  h('th', { style: styles.th }, '操作'))),
                h('tbody', null, displayRows.map(item => item && item.__group
                  ? h(GroupTableRow, {
                    key: 'group:' + item.__group.key, group: item.__group, colSpan: 11, unit: ' 题',
                    collapsed: !!collapsedGroups[item.__group.key],
                    extra: h(GroupOtherButton, { onClick: () => collapseOtherGroups(item.__group.key) }),
                    onToggle: () => toggleGroup(item.__group.key),
                  })
                  : h('tr', { key: item.id },
                  h('td', { style: { ...styles.td, maxWidth: 320 }, title: oneLineText(item.stem) },
                    stemPreview(item.stem),
                    item.version
                      ? h('span', { style: { ...styles.pill, marginLeft: 6, borderColor: 'color-mix(in srgb, var(--hero-primary) 45%, transparent)', color: 'var(--hero-primary)' }, title: '题目版本（编辑生成新版本）' }, 'v' + item.version)
                      : null),
                  h('td', { style: styles.td }, item.point || '—'),
                  h('td', { style: styles.td }, item.kind || '—'),
                  h('td', { style: styles.td }, String(item.difficulty || 3)),
                  h('td', { style: styles.td },
                    h('span', { style: { ...styles.pill, borderColor: item.sourceType === 'ai_generated' ? 'color-mix(in srgb, var(--hero-warn) 50%, transparent)' : 'color-mix(in srgb, var(--hero-primary) 45%, transparent)', color: item.sourceType === 'ai_generated' ? 'var(--hero-warn)' : 'var(--hero-primary)' } },
                      SOURCE_TEXT[item.sourceType] || '来源待核实')),
                  h('td', { style: styles.td },
                    h('div', { style: { display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' } },
                      h('select', {
                        style: { ...styles.select, padding: '2px 6px', fontSize: 12 },
                        value: (item.sourceVerify && item.sourceVerify.status) || 'unverified',
                        title: '来源核验（人工）：已核验需填写证据',
                        onChange: event => {
                          if (event.target.value === 'verified') openVerifyForm(item)
                          else verifySource(item.id, { status: event.target.value })
                        },
                      },
                        h('option', { value: 'unverified' }, '未核验'),
                        h('option', { value: 'pending' }, '待核验'),
                        h('option', { value: 'rejected' }, '已拒绝'),
                        h('option', { value: 'verified' }, '已核验…')),
                      h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => openVerifyForm(item) }, '核验官方'))),
                  h('td', { style: styles.td },
                    h('div', { style: { display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' } },
                      h('select', {
                        style: { ...styles.select, padding: '2px 6px', fontSize: 12 },
                        value: (item.audit && item.audit.status) || 'unreviewed',
                        title: '内容审核：答案 ' + (item.audit && item.audit.answer === 'reviewed' ? '已审核' : '未审核')
                          + ' · 解析 ' + (item.audit && item.audit.analysis === 'reviewed' ? '已审核' : '未审核')
                          + (item.audit && item.audit.reviewedAt ? ' · 最近审核 ' + String(item.audit.reviewedAt).slice(0, 16).replace('T', ' ') : '')
                          + (item.audit && item.audit.note ? ' · ' + item.audit.note : ''),
                        onChange: event => review(item.id, event.target.value),
                      },
                        h('option', { value: 'unreviewed' }, '未审核'),
                        h('option', { value: 'reviewed' }, '已审核'),
                        h('option', { value: 'disputed' }, '存疑')),
                      item.audit && item.audit.status !== 'reviewed' && (item.audit.answer === 'reviewed' || item.audit.analysis === 'reviewed')
                        ? h('span', { style: { ...styles.pill, borderColor: 'color-mix(in srgb, var(--hero-warn) 50%, transparent)', color: 'var(--hero-warn)' } }, '部分')
                        : null)),
                  h('td', { style: styles.td },
                    item.quality && item.quality.checked
                      ? (() => {
                          const warnings = item.quality.warnings || []
                          const issues = item.quality.issues || []
                          const rubric = Array.isArray(item.rubric) ? item.rubric : []
                          const rubricSum = Math.round(rubric.reduce((sum, entry) => sum + Number(entry.points || 0), 0) * 10) / 10
                          const pass = item.quality.ok
                          const label = !pass ? '待修 ' + issues.length : (warnings.length > 0 ? '通过 · 待补' : '通过')
                          const detail = !pass
                            ? '未过：' + issues.map(issue => issue.message).join('；') + '。未通过不能标记已审核，也不能进入可正式组卷。'
                            : (warnings.length > 0
                              ? '提示：' + warnings.map(warning => warning.message).join('；')
                              : '通过（文章/证据段落/答案/解析齐全）')
                          return h('div', null,
                            h('div', { style: { display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' } },
                              h('span', {
                                style: { ...styles.pill, color: pass ? (warnings.length > 0 ? 'var(--hero-warn)' : 'var(--hero-success)') : 'var(--hero-warn)', borderColor: pass ? (warnings.length > 0 ? 'color-mix(in srgb, var(--hero-warn) 50%, transparent)' : 'color-mix(in srgb, var(--hero-success) 45%, transparent)') : 'color-mix(in srgb, var(--hero-warn) 50%, transparent)' },
                                title: '内容质量校验：' + detail,
                              }, label),
                              h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => checkQuality(item.id) }, '校验')),
                            rubric.length > 0
                              ? h('div', {
                                  style: { fontSize: 11, color: 'var(--hero-warn)', marginTop: 3 },
                                  title: '评分 rubric：' + rubric.map(entry => entry.point + ' ' + entry.points + ' 分' + (entry.detail ? '（' + entry.detail + '）' : '')).join('；'),
                                }, 'rubric ' + rubricSum + ' 分 · ' + rubric.length + ' 点')
                              : null,
                            item.quality.math && item.quality.math.samples > 0
                              ? h('div', {
                                  style: { fontSize: 11, color: 'var(--hero-primary)', marginTop: 3 },
                                  title: '数学独立校验：抽样 ' + item.quality.math.passed + '/' + item.quality.math.samples + ' 一致'
                                    + (item.quality.math.checkedSteps > 0 ? '，推导等式复核 ' + item.quality.math.checkedSteps + ' 步' : ''),
                                }, '抽样 ' + item.quality.math.passed + '/' + item.quality.math.samples)
                              : null,
                            item.quality.tech && (item.quality.tech.product || item.quality.tech.version || item.quality.tech.basis)
                              ? h('div', {
                                  style: { fontSize: 11, color: 'var(--hero-success)', marginTop: 3 },
                                  title: '适用版本/依据：' + [item.quality.tech.product, item.quality.tech.version].filter(Boolean).join(' ')
                                    + (item.quality.tech.basis ? ' · ' + item.quality.tech.basis : '')
                                    + (item.quality.tech.asOf ? ' · 截至 ' + item.quality.tech.asOf : ''),
                                }, '适用 ' + ([item.quality.tech.product, item.quality.tech.version].filter(Boolean).join(' ') || '—')
                                  + (item.quality.tech.basis ? ' · 依据' : ''))
                              : null,
                            item.quality.code && (item.quality.code.standard || item.quality.code.compiler || item.quality.code.platform || (item.quality.code.inputs || []).length > 0)
                              ? h('div', {
                                  style: { fontSize: 11, color: 'var(--hero-primary)', marginTop: 3 },
                                  title: 'C 语言编译环境：' + [item.quality.code.standard, item.quality.code.compiler, item.quality.code.platform].filter(Boolean).join(' · ')
                                    + ((item.quality.code.inputs || []).length > 0
                                      ? ' · 测试用例：' + item.quality.code.inputs.map((entry, entryIndex) => (entryIndex + 1) + ') ' + (entry.stdin ? '输入 ' + entry.stdin + ' → ' : '') + '期望输出 ' + entry.expected).join('；')
                                      : ''),
                                }, [item.quality.code.standard, item.quality.code.compiler].filter(Boolean).join(' · ') || '编译环境'
                                  + ((item.quality.code.inputs || []).length > 0 ? ' · 用例 ' + item.quality.code.inputs.length : ''))
                              : null)
                        })()
                      : h('span', { style: { color: 'var(--hero-muted, #9ca3af)', fontSize: 12 } }, '—')),
                  h('td', { style: styles.td },
                    h('div', { style: { display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' } },
                      h('span', {
                        style: { ...styles.pill, color: item.lifecycle === 'eligible' ? 'var(--hero-success)' : (item.lifecycle === 'disabled' ? 'var(--hero-danger)' : (item.lifecycle === 'pending' ? 'var(--hero-warn)' : 'var(--hero-muted)')), borderColor: 'var(--hero-border, rgba(0,0,0,.12))' },
                        title: '生命周期：可练习 / 待审核 / 可正式组卷 / 停用（可正式组卷只能由内容审核 + 来源合规自动产生）'
                          + (item.quality && item.quality.checked && !item.quality.ok ? '。本题未过英语质量闸门，不能进入可正式组卷' : ''),
                      }, ({ practice: '可练习', pending: '待审核', eligible: '可正式组卷', disabled: '停用' })[item.lifecycle] || '可练习'),
                      item.lifecycle === 'eligible'
                        ? null
                        : h('select', {
                          style: { ...styles.select, padding: '2px 6px', fontSize: 12 },
                          value: item.lifecycle === 'pending' ? 'pending' : (item.lifecycle === 'disabled' ? 'disabled' : 'practice'),
                          onChange: event => setLifecycle(item.id, event.target.value),
                        },
                          h('option', { value: 'practice' }, '可练习'),
                          h('option', { value: 'pending' }, '待审核'),
                          h('option', { value: 'disabled' }, '停用')))),
                  h('td', { style: styles.td }, (item.source && item.source.note) || (item.source && item.source.paperId) || '—'),                  h('td', { style: styles.td },
                    h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
                      h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => openEditForm(item) }, '编辑'),
                      h('button', { style: { ...styles.danger, padding: '3px 10px', fontSize: 12 }, onClick: confirmThen('确定删除这道题？删除前会先自动备份题库。', () => remove(item.id)) }, '删除'))))))) : compactTable)))
    }

    /** 资料 + 知识卡。 */
