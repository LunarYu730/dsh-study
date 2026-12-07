    function ResourcesTab (props) {
      const subjects = props.subjects || []
      const [cardSubject, setCardSubject] = useState(subjects[0] ? subjects[0].key : 'cs')
      const [resources, setResources] = useState([])
      const [cards, setCards] = useState([])
      const [error, setError] = useState(null)
      const [title, setTitle] = useState('')
      const [file, setFile] = useState('')
      const [summary, setSummary] = useState('')
      const [cardTitle, setCardTitle] = useState('')
      const [cardPoint, setCardPoint] = useState('')
      const [cardBody, setCardBody] = useState('')
      const [folder, setFolder] = useState('')
      const [studyFolder, setStudyFolder] = useState(null)
      const [notice, setNotice] = useState('')
      const [pageInput, setPageInput] = useState('')
      const [paragraphInput, setParagraphInput] = useState('')
      const [quoteInput, setQuoteInput] = useState('')
      const [pointsInput, setPointsInput] = useState('')
      const [chapterInput, setChapterInput] = useState('')
      const [tracePoint, setTracePoint] = useState('')
      const [traceResult, setTraceResult] = useState(null)
      // T01 联网检索 / T02 资料解析
      const [researchStatus, setResearchStatus] = useState(null)
      const [researchQuery, setResearchQuery] = useState('')
      const [researchResults, setResearchResults] = useState([])
      const [researchBusy, setResearchBusy] = useState('')
      const [researchPoint, setResearchPoint] = useState('')
      const [parsePath, setParsePath] = useState('')
      const [parsed, setParsed] = useState(null)
      const [parseBusy, setParseBusy] = useState(false)
      // 资料 / 知识卡列表分组：默认分组，选择记 localStorage，折叠只记本页。
      const [resourcesGroupView, setResourcesGroupView] = useState(() => readGroupView('resources'))
      const [collapsedResourceGroups, setCollapsedResourceGroupsState] = useState(() => readCollapsedGroups('resources'))
      const [collapsedCardGroups, setCollapsedCardGroupsState] = useState(() => readCollapsedGroups('cards'))
      // 折叠状态跨刷新记忆：资料与知识卡分别存
      const makeGroupSetter = (setState, pageKey) => (next) => {
        if (typeof next === 'function') {
          setState(prev => {
            const value = next(prev)
            writeCollapsedGroups(pageKey, value)
            return value
          })
        } else {
          writeCollapsedGroups(pageKey, next)
          setState(next)
        }
      }
      const setCollapsedResourceGroups = makeGroupSetter(setCollapsedResourceGroupsState, 'resources')
      const setCollapsedCardGroups = makeGroupSetter(setCollapsedCardGroupsState, 'cards')
      const changeResourcesGroupView = (next) => { setResourcesGroupView(next); writeGroupView('resources', next) }
      const toggleResourceGroup = (key) => setCollapsedResourceGroups(prev => ({ ...prev, [key]: !prev[key] }))
      const toggleCardGroup = (key) => setCollapsedCardGroups(prev => ({ ...prev, [key]: !prev[key] }))

      const load = useCallback(async () => {
        try {
          const [r, c, s] = await Promise.all([getJson(API + '/resources'), getJson(API + '/cards'), getJson(API + '/study-folder')])
          setResources(r.items || [])
          setCards(c.items || [])
          setStudyFolder(s)
          if (s && s.dir) setFolder(current => current || s.dir)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load])

      const loadResearchStatus = useCallback(async () => {
        try { setResearchStatus(await getJson(API + '/research/status')) } catch { setResearchStatus(null) }
      }, [])
      useEffect(() => { loadResearchStatus() }, [loadResearchStatus])

      const searchResearch = async () => {
        const query = researchQuery.trim()
        if (query === '') return
        setResearchBusy('search')
        try {
          const result = await postJson(API + '/research/search', { query, maxResults: 6 })
          setResearchResults(result.results || [])
          setNotice(result.line || '')
          setError(null)
          await loadResearchStatus()
        } catch (err) { setError(err && err.message ? err.message : String(err)) } finally { setResearchBusy('') }
      }

      const saveResearch = async (item) => {
        setResearchBusy(item.url)
        try {
          const result = await postJson(API + '/research/save', {
            url: item.url, title: item.title, subject: subjects[0] ? subjects[0].key : 'cs', point: researchPoint.trim(), publishedAt: item.publishedAt,
          })
          setNotice(result.line || '')
          setError(null)
          await load()
          await loadResearchStatus()
        } catch (err) { setError(err && err.message ? err.message : String(err)) } finally { setResearchBusy('') }
      }

      const parsePreviewFile = async () => {
        const target = parsePath.trim()
        if (target === '') return
        setParseBusy(true)
        try {
          const result = await postJson(API + '/parse/preview', { path: target })
          setParsed(result)
          setNotice(result.line || '')
          setError(null)
        } catch (err) { setParsed(null); setError(err && err.message ? err.message : String(err)) } finally { setParseBusy(false) }
      }

      const saveParsedResource = async () => {
        if (!parsed) return
        const text = (parsed.blocks || []).map(block => block.text || '').join('\n').slice(0, 800)
        try {
          const result = await postJson(API + '/resources', {
            title: (parsePath.split(/[\\/]/).pop() || '解析资料').replace(/\.[^.]+$/, ''),
            subject: subjects[0] ? subjects[0].key : null,
            sourcePath: parsePath.trim(),
            summary: text.slice(0, 400),
            source: { type: 'user_uploaded', title: parsePath.split(/[\\/]/).pop(), file: parsePath.trim() },
          })
          setNotice(result.line || '已登记资料')
          setParsed(null)
          await load()
        } catch (err) { setError(err && err.message ? err.message : String(err)) }
      }

      // 设定「学习文件夹」：资料/词表只从这里读
      const saveFolder = async () => {
        try {
          const result = await postJson(API + '/study-folder', { dir: folder.trim() })
          setNotice(result.line)
          setError(null)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // 网盘客户端下好文件后，直接指向那个文件夹批量登记
      const importFolder = async () => {
        try {
          const result = await postJson(API + '/resources/folder', folder.trim() === '' ? {} : { dir: folder.trim(), subject: cardSubject })
          setNotice(result.line)
          setFolder('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const addResource = async () => {
        try {
          if (title.trim() === '') throw new Error('先填标题')
          const points = pointsInput.split(/[,，;；、]+/).map(item => item.trim()).filter(Boolean)
          const loc = { page: Number(pageInput) || 0, paragraph: paragraphInput.trim(), quote: quoteInput.trim() }
          const payload = file.trim() !== '' && /^[a-zA-Z]:[\\/]|^\//.test(file.trim())
            ? { title, summary, points, chapter: chapterInput.trim(), ...loc, sourcePath: file.trim() }
            : { title, summary, points, chapter: chapterInput.trim(), ...loc, file: file.trim() }
          await postJson(API + '/resources', payload)
          setTitle(''); setFile(''); setSummary(''); setPointsInput(''); setChapterInput(''); setPageInput(''); setParagraphInput(''); setQuoteInput('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const [selectedIds, setSelectedIds] = useState([])

      const toggleSelected = (id) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(entry => entry !== id) : prev.concat(id)) }
      const toggleSelectAll = () => { setSelectedIds(resources.every(item => selectedIds.includes(item.id)) ? [] : resources.map(item => item.id)) }
      // UX13/UX18：批量删除可撤销（服务端留操作记录）
      const undoOperation = async (operationId) => {
        try {
          const result = await postJson(API + '/operations/undo', { id: operationId })
          notify('success', result.line)
          await load()
        } catch (err) {
          notify('error', '撤销失败：' + (err && err.message ? err.message : String(err)))
        }
      }
      const batchRun = async (action) => {
        if (selectedIds.length === 0) return
        try {
          const result = await postJson(API + '/records/batch', { kind: 'resources', ids: selectedIds, action })
          if (action === 'export') downloadJson('dsh-study-资料.json', result.items)
          if (result.operationId && action !== 'export') {
            notify('success', result.line, {
              duration: 9000,
              action: { label: '撤销', onClick: () => undoOperation(result.operationId) },
            })
          } else {
            notify('success', result.line)
          }
          setSelectedIds([])
          await load()
        } catch (err) {
          notify('error', '批量操作失败：' + (err && err.message ? err.message : String(err)))
        }
      }

      const practiceFrom = async (item) => {
        try {
          const result = await postJson(API + '/resources/practice', { id: item.id })
          notify('success', result.line)
          if (typeof props.onGoTab === 'function') props.onGoTab('practice')
        } catch (err) {
          notify('error', '生成练习失败：' + (err && err.message ? err.message : String(err)))
        }
      }

      const traceResource = async () => {
        try {
          if (tracePoint.trim() === '') throw new Error('先填知识点或关键词')
          setTraceResult(await getJson(API + '/resources/trace?point=' + encodeURIComponent(tracePoint.trim())))
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const openSession = async (kind, id) => {
        try {
          const result = await postJson(API + '/session/import', { kind, id })
          setNotice(result.line)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const removeRow = async (kind, id) => {
        try {
          await postJson(API + '/remove', { kind, id })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const addCard = async () => {
        try {
          if (cardTitle.trim() === '' || cardBody.trim() === '') throw new Error('知识卡要有标题和正文')
          await postJson(API + '/cards', { subject: cardSubject, point: cardPoint, title: cardTitle, body: cardBody, fromChat: true })
          setCardTitle(''); setCardPoint(''); setCardBody('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // 资料分组：一条资料可能挂多个知识点，归到第一个；知识卡用自身 point。
      const resourceGroups = groupedCatalog(resources, subjects, item => (Array.isArray(item.points) && item.points.length > 0 ? item.points[0] : ''))
      const cardGroups = groupedCatalog(cards, subjects)
      const resourceDisplayRows = (() => {
        if (resourcesGroupView !== 'grouped') return resources
        const rows = []
        resourceGroups.forEach(group => {
          rows.push({ __group: group })
          if (!collapsedResourceGroups[group.key]) group.items.forEach(item => rows.push(item))
        })
        return rows
      })()
      const cardDisplayRows = (() => {
        if (resourcesGroupView !== 'grouped') return cards
        const rows = []
        cardGroups.forEach(group => {
          rows.push({ __group: group })
          if (!collapsedCardGroups[group.key]) group.items.forEach(card => rows.push(card))
        })
        return rows
      })()

      return h('div', null,
        error ? h('div', { style: { ...styles.error, marginTop: 12 } }, '资料接口出错：' + error) : null,
        h('div', { style: styles.section },
          h(SectionTitle, null, '资源获取（联网检索 · 只存来源，不自动出题）'),
          researchStatus
            ? h('div', { style: { ...styles.muted, marginBottom: 8 } }, researchStatus.line + (researchStatus.usedToday !== undefined ? '（今日已用 ' + researchStatus.usedToday + '/' + researchStatus.dailyBudget + '）' : ''))
            : null,
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            h('input', { style: { ...styles.input, flex: '1 1 320px' }, placeholder: '检索关键词，如 安徽专升本 2026 英语 考试说明', value: researchQuery, onChange: e => setResearchQuery(e.target.value), onKeyDown: e => { if (e.key === 'Enter') searchResearch() } }),
            h('input', { style: { ...styles.input, width: 180 }, placeholder: '入库知识点（可选）', value: researchPoint, onChange: e => setResearchPoint(e.target.value) }),
            h('button', { style: styles.buttonPrimary, onClick: searchResearch, disabled: researchBusy === 'search' || !researchStatus || !researchStatus.available }, researchBusy === 'search' ? '检索中…' : '检索')),
          researchResults.length > 0
            ? h('div', { style: { display: 'grid', gap: 8, marginTop: 10 } }, researchResults.map(item => h('div', { key: item.url, style: { border: BORDER, borderRadius: 10, padding: '8px 10px' } },
              h('div', { style: { fontWeight: 650 } }, clippedText(item.title || item.url, 90)),
              h('div', { style: { ...styles.muted, fontSize: 12, wordBreak: 'break-all' } }, item.url + (item.publishedAt ? ' · ' + item.publishedAt : '')),
              item.snippet ? h('div', { style: { ...styles.muted, marginTop: 4, fontSize: 12 } }, clippedText(item.snippet, 160)) : null,
              h('div', { style: { marginTop: 6 } }, h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, disabled: researchBusy === item.url, onClick: () => saveResearch(item) }, researchBusy === item.url ? '抓取中…' : '抓正文并保存来源')))))
            : null,
          h('div', { style: { ...styles.legend, marginTop: 10 } }, '解析资料：支持 txt/md/csv/json/docx/pdf/图片（PDF 需 PyMuPDF，图片走 Windows OCR）'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 } },
            h('input', { style: { ...styles.input, flex: '1 1 360px' }, placeholder: '磁盘绝对路径，如 C:/Users/.../英语参考卷.pdf', value: parsePath, onChange: e => setParsePath(e.target.value) }),
            h('button', { style: styles.button, onClick: parsePreviewFile, disabled: parseBusy }, parseBusy ? '解析中…' : '解析预览')),
          parsed
            ? h('div', { style: { ...styles.card, marginTop: 8, padding: '10px 12px' } },
              h('div', { style: { fontWeight: 650 } }, (parsed.kind || '资料') + ' · ' + (parsed.meta && parsed.meta.chars ? parsed.meta.chars + ' 字符' : '') + (parsed.meta && parsed.meta.pages ? ' · ' + parsed.meta.pages + ' 页' : '')),
              h('div', { style: { marginTop: 6, maxHeight: 180, overflow: 'auto', whiteSpace: 'pre-wrap', fontSize: 12 } }, (parsed.blocks || []).slice(0, 8).map((block, index) => (block.text || '').slice(0, 300)).join('\n---\n')),
              h('div', { style: { marginTop: 8 } }, h('button', { style: styles.buttonPrimary, onClick: saveParsedResource }, '登记为资料（复制文件进库根）')))
            : null),

        h('div', { style: styles.section },
          h(SectionTitle, null, '资料'),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '0 0 10px' } },
            h(GroupViewSwitch, { value: resourcesGroupView, onChange: changeResourcesGroupView, label: '资料列表视图' }),
            resourcesGroupView === 'grouped'
              ? h(GroupAllToggle, {
                groups: resourceGroups.concat(cardGroups),
                collapsed: { ...collapsedResourceGroups, ...collapsedCardGroups },
                onChange: (next) => { setCollapsedResourceGroups(next); setCollapsedCardGroups(next) },
              })
              : null,
            h('span', { style: styles.muted }, resourcesGroupView === 'grouped' ? '分组：按科目 · 知识点归类，点组头折叠/展开' : '平铺：按登记顺序显示全部资料')),
          h('div', { style: { display: 'grid', gap: 8, maxWidth: 620 } },
            h('input', { style: styles.input, placeholder: '标题，如 计算机应用基础教程', value: title, onChange: e => setTitle(e.target.value) }),
            h('input', { style: styles.input, placeholder: '磁盘绝对路径（会话里上传的 PDF 可直接贴），会自动复制进 库根/资料/', value: file, onChange: e => setFile(e.target.value) }),
            h('textarea', { style: { ...styles.input, width: '100%', minWidth: 0, height: 60, fontFamily: 'inherit' }, placeholder: '摘要（会话抽完 PDF 后贴进来）', value: summary, onChange: e => setSummary(e.target.value) }),
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('input', { style: { ...styles.input, flex: '1 1 260px' }, placeholder: '关联知识点（逗号分隔，如 原码/反码/补码, 数制转换）', value: pointsInput, onChange: e => setPointsInput(e.target.value) }),
              h('input', { style: { ...styles.input, width: 180 }, placeholder: '章节（如 第 1 章）', value: chapterInput, onChange: e => setChapterInput(e.target.value) })),
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('input', { style: { ...styles.input, width: 100 }, type: 'number', placeholder: '页码', value: pageInput, onChange: e => setPageInput(e.target.value) }),
              h('input', { style: { ...styles.input, width: 140 }, placeholder: '段落（如 第 3 段）', value: paragraphInput, onChange: e => setParagraphInput(e.target.value) }),
              h('input', { style: { ...styles.input, flex: '1 1 240px' }, placeholder: '原句摘录（可空）', value: quoteInput, onChange: e => setQuoteInput(e.target.value) })),
            h('div', null, h('button', { style: styles.buttonPrimary, onClick: addResource }, '登记资料'))),
          h('div', { style: { ...styles.card, marginTop: 12, padding: '12px 14px' } },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' } },
              h('div', { style: { fontWeight: 650 } }, '学习文件夹'),
              h('span', { style: styles.muted }, studyFolder && studyFolder.dir ? (studyFolder.exists ? '已设置 · 存在' : '已设置 · 路径不存在') : '未设置')),
            h('div', { style: styles.legend }, '只从这里读资料和词表；你下载完自己把文件移进来，插件不碰网盘目录。'),
            h('div', { style: { display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' } },
              h('input', {
                style: { ...styles.input, flex: '1 1 320px', minWidth: 200 },
                placeholder: 'D:/BaiduNetdiskDownload/学习资料',
                value: folder,
                onChange: event => setFolder(event.target.value),
              }),
              h('button', { style: styles.button, onClick: saveFolder }, '保存文件夹'),
              h('button', { style: styles.buttonPrimary, onClick: importFolder }, '扫描导入资料')),
            studyFolder && studyFolder.dir
              ? h('div', { style: { ...styles.muted, marginTop: 6, ...styles.mono } }, studyFolder.dir)
              : null),
          notice ? h('div', { style: { ...styles.muted, marginTop: 8 } }, notice) : null,
          selectedIds.length > 0
            ? h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 } },
              h('span', { style: styles.muted }, '已选 ' + selectedIds.length + ' 条'),
              h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => batchRun('export') }, '导出选中'),
              h('button', { style: { ...styles.danger, padding: '2px 10px', fontSize: 12 }, onClick: confirmThen('确定删除选中的 ' + selectedIds.length + ' 条资料？', () => batchRun('delete')) }, '删除选中'),
              h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => setSelectedIds([]) }, '取消选择'))
            : null,
          resources.length === 0
            ? h('div', { style: { ...styles.empty, marginTop: 10 } }, '还没有资料。')
            : h('div', { style: { overflowX: 'auto' } },
              h('table', { style: { ...styles.table, marginTop: 10, tableLayout: 'fixed', minWidth: 680 } },
                h('colgroup', null,
                  h('col', { style: { width: '4%' } }),
                  h('col', { style: { width: '26%' } }),
                  h('col', { style: { width: '15%' } }),
                  h('col', { style: { width: '11%' } }),
                  h('col', { style: { width: '28%' } }),
                  h('col', { style: { width: '16%' } })),
                h('thead', null, h('tr', null,
                h('th', { style: { ...styles.th, width: 34 } },
                  h('input', { type: 'checkbox', checked: resources.length > 0 && resources.every(item => selectedIds.includes(item.id)), onChange: toggleSelectAll, title: '全选' })),
                h('th', { style: styles.th }, '标题'),
                h('th', { style: styles.th }, '知识点 / 章节'),
                h('th', { style: styles.th }, '文件'),
                h('th', { style: styles.th }, '摘要'),
                h('th', { style: styles.th }, '操作'))),
              h('tbody', null, resourceDisplayRows.map(item => item && item.__group
                ? h(GroupTableRow, { key: 'group:' + item.__group.key, group: item.__group, hideEmpty: true, colSpan: 6, unit: ' 份', collapsed: !!collapsedResourceGroups[item.__group.key], extra: h(GroupOtherButton, { onClick: () => setCollapsedResourceGroups(collapsedOthers(resourceGroups, item.__group.key)) }), onToggle: () => toggleResourceGroup(item.__group.key) })
                : h('tr', { key: item.id },
                h('td', { style: { ...styles.td, width: 34 } },
                  h('input', { type: 'checkbox', checked: selectedIds.includes(item.id), onChange: () => toggleSelected(item.id) })),
                h('td', { style: styles.td, title: oneLineText(item.title) },
                  h('div', { style: { fontWeight: 600, lineHeight: 1.45, wordBreak: 'break-word', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, clippedText(item.title, 80))),
                h('td', { style: styles.td },
                  (Array.isArray(item.points) && item.points.length > 0)
                    ? h('div', { style: { display: 'flex', gap: 4, flexWrap: 'wrap' } },
                      item.points.map(point => h('span', { key: point, style: { ...styles.pill, fontSize: 11, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' } }, point)))
                    : h('span', { style: styles.muted }, '—'),
                  item.chapter ? h('div', { style: { ...styles.muted, marginTop: 4 } }, item.chapter) : null),
                h('td', { style: { ...styles.td, ...styles.mono, fontSize: 11, wordBreak: 'break-all', overflowWrap: 'anywhere' }, title: item.file || item.sourcePath || '' },
                  clippedText(item.file || (item.sourcePath ? '外部：' + item.sourcePath : '—'), 60)),
                h('td', { style: styles.td, title: String(item.summary || '') },
                  h('div', { style: { lineHeight: 1.5, wordBreak: 'break-word', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, String(item.summary || '').slice(0, 120))),
                h('td', { style: { ...styles.td, verticalAlign: 'top' } },
                  h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 4 } },
                    h('button', { style: { ...styles.buttonPrimary, padding: '2px 8px', fontSize: 12 }, onClick: () => practiceFrom(item) }, '去练习'),
                    h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => openSession('resources', item.id) }, '在会话里打开'),
                    h('button', { style: { ...styles.danger, padding: '2px 8px', fontSize: 12 }, onClick: confirmThen('确定删除这条资料索引？', () => removeRow('resources', item.id)) }, '删除'))))))))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '资料溯源'),
          h('div', { style: styles.legend }, '按知识点或关键词反查：哪些资料讲到它、命中在哪一节 / 哪段摘要，支撑「每个结论可追溯」。'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            h('input', {
              style: { ...styles.input, flex: '1 1 320px', minWidth: 200 },
              placeholder: '知识点或关键词，如 原码/反码/补码',
              value: tracePoint,
              onChange: e => setTracePoint(e.target.value),
              onKeyDown: event => { if (event.key === 'Enter') traceResource() },
            }),
            h('button', { style: styles.buttonPrimary, onClick: traceResource }, '查资料')),
          traceResult
            ? (traceResult.items && traceResult.items.length > 0
              ? h('div', { style: { display: 'grid', gap: 8, marginTop: 10 } },
                traceResult.items.map(hit => h('div', { key: hit.id, style: { border: BORDER, borderRadius: 10, padding: '10px 12px' } },
                  h('div', { style: { fontWeight: 650 } }, hit.title + (hit.chapter ? ' · ' + hit.chapter : '')),
                  h('div', { style: styles.muted }, '命中：' + hit.matchedBy + (hit.subject ? ' · ' + hit.subject : '') + (hit.page ? ' · 第 ' + hit.page + ' 页' : '') + (hit.paragraph ? ' · ' + hit.paragraph : '') + (hit.quote ? ' · 「' + hit.quote + '」' : '') + (hit.file ? ' · ' + hit.file : '')),
                  hit.snippet ? h('div', { style: { marginTop: 4, fontSize: 13, lineHeight: 1.7 } }, hit.snippet) : null)))
              : h('div', { style: { ...styles.empty, marginTop: 10 } }, traceResult.line || '没有匹配资料'))
            : null),
        h('div', { style: styles.section },
          h(SectionTitle, null, '知识卡'),
          h('div', { style: styles.legend }, '知识卡与上方「资料」共用「分组 / 平铺」选择。'),
          h('div', { style: { display: 'grid', gap: 8, maxWidth: 620 } },
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('select', { style: styles.select, value: cardSubject, onChange: e => setCardSubject(e.target.value) },
                subjects.map(item => h('option', { key: item.key, value: item.key }, item.name))),
              h('input', { style: styles.input, placeholder: '知识点，如 原码/反码/补码', value: cardPoint, onChange: e => setCardPoint(e.target.value) }),
              h('input', { style: styles.input, placeholder: '卡片标题', value: cardTitle, onChange: e => setCardTitle(e.target.value) })),
            h('textarea', { style: { ...styles.input, width: '100%', minWidth: 0, height: 70, fontFamily: 'inherit' }, placeholder: '思路、易错点、例题', value: cardBody, onChange: e => setCardBody(e.target.value) }),
            h('div', null, h('button', { style: styles.buttonPrimary, onClick: addCard }, '存知识卡'))),
          cards.length === 0
            ? h('div', { style: { ...styles.empty, marginTop: 10 } }, '还没有知识卡。')
            : h('div', { style: { display: 'grid', gap: 10, marginTop: 10 } },
              cardDisplayRows.map(card => card && card.__group
                ? h(GroupBar, { key: 'group:' + card.__group.key, group: card.__group, hideEmpty: true, unit: ' 张', collapsed: !!collapsedCardGroups[card.__group.key], extra: h(GroupOtherButton, { onClick: () => setCollapsedCardGroups(collapsedOthers(cardGroups, card.__group.key)) }), onToggle: () => toggleCardGroup(card.__group.key) })
                : h('div', { key: card.id, style: { border: BORDER, borderRadius: 10, padding: '10px 12px' } },
                h('div', { style: { fontWeight: 700 }, title: oneLineText(card.title) }, clippedText(card.title, 80)),
                h('div', { style: styles.muted }, card.subject + ' · ' + card.point),
                h('div', { style: { whiteSpace: 'pre-wrap', marginTop: 6, fontSize: 13 } }, card.body),
                h('div', { style: { marginTop: 8, display: 'flex', gap: 8 } },
                  h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => openSession('cards', card.id) }, '在会话里打开'),
                  h('button', { style: { ...styles.danger, padding: '2px 10px', fontSize: 12 }, onClick: confirmThen('确定删除这张知识卡？', () => removeRow('cards', card.id)) }, '删除')))))))
    }

    const speechSupported = typeof window !== 'undefined'
      && typeof window.speechSynthesis !== 'undefined'
      && typeof window.SpeechSynthesisUtterance !== 'undefined'

    /** 朗读一个英文单词（Web Speech API，Electron 自带，不需要音频文件）。 */
