    function DetailPanel (props) {
      const item = props.item
      const [editing, setEditing] = useState(false)
      const [draft, setDraft] = useState({})
      const [saving, setSaving] = useState(false)
      const [pickMode, setPickMode] = useState(false)
      const [explain, setExplain] = useState(null)
      const [explainMode, setExplainMode] = useState('full')
      const [resTrace, setResTrace] = useState(null)
      const [tutor, setTutor] = useState(null)
      const [tutorNotice, setTutorNotice] = useState('')

      // 换一条错题就退出编辑态，避免把上一题的草稿写到这一题上
      useEffect(() => {
        setEditing(false)
        setDraft({})
        setPickMode(false)
        setTutorNotice('')
        if (props.onEnsureL2) props.onEnsureL2(item)
      }, [item ? item.id : ''])

      useEffect(() => {
        let alive = true
        if (!item || !item.id) return undefined
        getJson(API + '/tutor/status?id=' + encodeURIComponent(item.id))
          .then(data => { if (alive) setTutor(data.tutor) })
          .catch(() => { if (alive) setTutor(null) })
        return () => { alive = false }
      }, [item ? item.id : ''])

      if (!item) return null
      const review = reviewText(item)
      const tutorModeText = { explain: '讲透', socratic: '引导', variant: '变式' }
      const tutorOutcomeText = (value) => {
        const outcome = String(value || '').split('/')[1]
        return outcome === 'mastered' ? '已掌握' : outcome === 'need-help' ? '仍需帮助' : ''
      }
      const sendTutor = async (outcome) => {
        try {
          const result = await postJson(API + '/tutor/feedback', { id: item.id, outcome, mode: (tutor && tutor.lastMode) || 'explain' })
          setTutorNotice(result.line)
          const data = await getJson(API + '/tutor/status?id=' + encodeURIComponent(item.id))
          setTutor(data.tutor)
        } catch (err) {
          setTutorNotice('回写失败：' + (err && err.message ? err.message : String(err)))
        }
      }
      const rotation = (((Number(item.rotation) || 0) % 360) + 360) % 360
      const field = (label, value) => [
        h('div', { key: label + '-k', style: styles.key }, label),
        h('div', { key: label + '-v', style: { whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, value === null || value === undefined || value === '' ? '—' : String(value)),
      ]
      const startEdit = () => {
        setDraft({
          stem: item.stem || '',
          studentAnswer: item.studentAnswer || item.myAnswer || '',
          rightAnswer: item.rightAnswer || '',
          analysis: item.analysis || '',
          point: item.point || '',
          sourceNote: (item.source && item.source.note) || '',
          verdict: item.verdict || 'uncertain',
          type: item.type || '',
          errorReason: item.errorReason || '',
        })
        setEditing(true)
      }
      const loadExplain = async (mode) => {
        setExplainMode(mode)
        setExplain(null)
        try {
          const suffix = mode === 'guide' ? '&hint=1' : ''
          const result = await getJson(API + '/mistakes/explain?id=' + encodeURIComponent(item.id) + suffix)
          setExplain(result)
        } catch (err) {
          setExplain({ error: err && err.message ? err.message : String(err) })
        }
      }
      const save = async () => {
        setSaving(true)
        try {
          await props.onSave(item, draft)
          setEditing(false)
        } finally {
          setSaving(false)
        }
      }
      const editor = (label, key, multiline) => h('div', { key: 'ed-' + key, style: { marginTop: 10 } },
        h('div', { style: { ...styles.muted, marginBottom: 3 } }, label),
        multiline
          ? h('textarea', {
            value: draft[key] || '', rows: 3,
            style: { ...styles.input, width: '100%', minWidth: 0, resize: 'vertical', fontFamily: 'inherit' },
            onChange: (event) => setDraft({ ...draft, [key]: event.target.value }),
          })
          : h('input', {
            value: draft[key] || '',
            style: { ...styles.input, width: '100%', minWidth: 0 },
            onChange: (event) => setDraft({ ...draft, [key]: event.target.value }),
          }))
      const chooser = (label, key, options, labelOf) => h('div', { key: 'ed-' + key, style: { marginTop: 10 } },
        h('div', { style: { ...styles.muted, marginBottom: 3 } }, label),
        h('select', {
          value: draft[key] || '', style: { ...styles.select, width: '100%' },
          onChange: (event) => setDraft({ ...draft, [key]: event.target.value }),
        }, options.map(value => h('option', { key: value, value }, value === '' ? '（空）' : labelOf(value)))))

      return h('aside', { className: 'dsh-study-panel', style: styles.panel },
        h('div', { style: styles.panelHead },
          h('h2', { style: styles.drawerTitle }, editing ? '编辑错题' : '错题详情'),
          h('button', { style: styles.button, onClick: props.onClose }, '关闭')),
        h('div', { style: { padding: '6px 0 14px' } },
          pickMode && !item.crop
            ? h(CropPicker, { item, onSplit: props.onSplit })
            : h('div', { style: { display: 'flex', justifyContent: 'center' } }, h(CropImg, { item, size: 360 }))),
        h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } },
          h('span', { style: { ...styles.pill, color: VERDICT_COLOR[item.verdict] || 'var(--hero-text, #444)' } }, VERDICT_TEXT[item.verdict] || '待确认'),
          h('span', { style: { ...styles.pill, color: STATUS_COLOR[item.status] || 'var(--hero-text, #444)' } }, STATUS_TEXT[item.status] || item.status),
          item.gradedBy ? h('span', { style: styles.muted }, '判定来源：' + item.gradedBy) : null),
        editing
          ? h('div', null,
            editor('题干', 'stem', true),
            editor('你的答案', 'studentAnswer', false),
            editor('正确答案', 'rightAnswer', true),
            editor('解析', 'analysis', true),
            editor('知识点', 'point', false),
            editor('来源说明', 'sourceNote', false),
            chooser('判定', 'verdict', VERDICT_OPTIONS, (value) => VERDICT_TEXT[value] || value),
            chooser('题型', 'type', TYPE_OPTIONS, (value) => TYPE_TEXT[value] || value),
            chooser('错误原因', 'errorReason', ERROR_OPTIONS, (value) => ERROR_TEXT[value] || value),
            h('div', { style: { marginTop: 16, display: 'flex', gap: 8 } },
              h('button', { style: styles.buttonPrimary, onClick: save, disabled: saving }, saving ? '保存中…' : '保存'),
              h('button', { style: styles.button, onClick: () => setEditing(false) }, '取消')))
          : h('div', null,
            h('div', { style: styles.kv },
              field('题干', item.stem),
              field('你的答案', item.studentAnswer || item.myAnswer),
              field('正确答案', item.rightAnswer),
              field('解析', item.analysis),
              field('知识点', item.point),
              field('来源说明', item.source && item.source.note), 
              field('题型', item.type ? (TYPE_TEXT[item.type] || item.type) : null),
              field('错误原因', item.errorReason ? (ERROR_TEXT[item.errorReason] || item.errorReason) : null),
              field('空白类型', item.subtype ? (SUBTYPE_TEXT[item.subtype] || item.subtype) : null),
              field('置信度', typeof item.confidence === 'number' ? item.confidence : null),
              field('复习', review.text),
              field('来源', item.crop ? '裁题区（同一页面的 ' + item.id + '）' : '整页归档'),
              field('文件', item.file),
              field('入库时间', fmtTime(item.createdAt))),
            explain
              ? h('div', { style: { marginTop: 14, padding: '12px 14px', borderRadius: 12, background: 'var(--hero-surface, #f4f4f5)', fontSize: 13, lineHeight: 1.8 } },
                explain.error
                  ? '讲解失败：' + explain.error
                  : h('div', null,
                    h('div', { style: { fontWeight: 650, marginBottom: 4 } }, (explainMode === 'guide' ? '引导模式 · ' : explainMode === 'variant' ? '变式模式 · ' : '讲解模式 · ') + (explain.line || '')),
                    explain.reason ? h('div', { style: styles.muted }, explain.reason) : null,
                    explainMode !== 'variant' ? h('div', { style: { marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' } },
                      [1, 2, 3].map(level => h('button', {
                        key: level,
                        style: { ...styles.button, padding: '2px 8px', fontSize: 11 },
                        onClick: async () => {
                          try {
                            const result = await getJson(API + '/mistakes/explain?id=' + encodeURIComponent(item.id) + '&hint=' + level)
                            setExplain(result)
                          } catch (err) {
                            setExplain({ error: err && err.message ? err.message : String(err) })
                          }
                        },
                      }, '提示 ' + level))) : null,
                    explainMode !== 'variant' && explain.hints && explain.hints.length > 0 && explain.hintLevel > 0
                      ? h('ul', { style: { margin: '8px 0 0', paddingLeft: 18 } },
                        explain.hints.slice(0, explain.hintLevel).map((hint, index) => h('li', { key: index, style: { marginBottom: 4 } }, hint)))
                      : null,
                    explainMode === 'full' && explain.steps && explain.steps.length > 0
                      ? h('ul', { style: { margin: '8px 0 0', paddingLeft: 18 } }, explain.steps.map((step, index) => h('li', { key: index }, step)))
                      : null,
                    explainMode !== 'guide' && explain.variants && explain.variants.length > 0
                      ? h('div', { style: { marginTop: 8 } },
                        h('div', { style: { fontWeight: 600 } }, '同知识点变式题（题库）'),
                        explain.variants.map(variant => h('div', { key: variant.id, style: { ...styles.muted, marginTop: 2 } }, '· ' + variant.stem + (variant.kind ? '（' + variant.kind + '）' : ''))))
                      : null,
                    explainMode === 'full' && explain.cards && explain.cards.length > 0
                      ? h('div', { style: { marginTop: 8 } }, explain.cards.map(card => h('div', { key: card.id }, '知识卡：' + card.title + ' — ' + String(card.body || '').slice(0, 120))))
                      : null))
              : null,
            resTrace
              ? h('div', { style: { marginTop: 10, padding: '10px 12px', borderRadius: 10, background: 'var(--hero-surface, #f4f4f5)', fontSize: 13, lineHeight: 1.7 } },
                h('div', { style: { fontWeight: 650 } }, '资料溯源：' + (resTrace.line || '')),
                resTrace.items && resTrace.items.length > 0
                  ? resTrace.items.map(hit => h('div', { key: hit.id, style: { marginTop: 4 } },
                    '· ' + hit.title + (hit.chapter ? '（' + hit.chapter + '）' : '') + ' · 命中：' + hit.matchedBy + (hit.snippet ? ' — ' + hit.snippet : '') + (hit.file ? ' · ' + hit.file : '')))
                  : (resTrace.items ? h('div', { style: styles.muted }, '没有匹配资料：先到「资料」页登记讲义并填关联知识点。') : null))
              : null,
            h('div', { style: { marginTop: 12, padding: '10px 12px', borderRadius: 10, background: 'var(--hero-surface, #f4f4f5)', fontSize: 12.5, lineHeight: 1.8 } },
              h('span', { style: { fontWeight: 650 } }, 'AI 老师闭环'),
              h('span', { style: styles.muted },
                tutor && (tutor.lastMode || tutor.lastResult)
                  ? ' · 上次：' + (tutorModeText[tutor.lastMode] || '未记录') + '（' + fmtTime(tutor.lastAt) + '）' + (tutor.lastResult ? ' · 结果：' + (tutorOutcomeText(tutor.lastResult) || tutor.lastResult) : ' · 还没回写结果')
                  : ' · 点下方「讲透它 / 引导我 / 只出变式」可在本地展开（不跳会话）'),
              h('div', { style: { marginTop: 6, display: 'flex', gap: 8, flexWrap: 'wrap' } },
                h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => sendTutor('mastered') }, '已掌握（复习 +1）'),
                h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => sendTutor('need-help') }, '仍需帮助（回第 1 轮）')),
              tutorNotice ? h('div', { style: { ...styles.muted, marginTop: 4 } }, tutorNotice) : null),
            h('div', { style: { marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('button', { style: styles.buttonPrimary, onClick: () => props.onReview(item) }, '复习一轮'),
              h('button', { style: styles.button, onClick: startEdit }, '编辑'),
              h('button', {
                style: styles.button,
                onClick: async () => {
                  try {
                    setExplain(null)
                    const result = await getJson(API + '/mistakes/explain?id=' + encodeURIComponent(item.id))
                    setExplain(result)
                  } catch (err) {
                    setExplain({ error: err && err.message ? err.message : String(err) })
                  }
                },
              }, 'AI 讲解（本地）'),
              h('button', {
                style: styles.button,
                onClick: async () => {
                  const point = String(item.point || '').trim()
                  if (point === '') {
                    setResTrace({ line: '这条错题没有知识点，先在编辑里补上再查资料', items: [] })
                    return
                  }
                  try {
                    setResTrace(await getJson(API + '/resources/trace?point=' + encodeURIComponent(point)))
                  } catch (err) {
                    setResTrace({ line: '查询失败：' + (err && err.message ? err.message : String(err)), items: [] })
                  }
                },
              }, '查资料'),
              item.crop
                ? null
                : h('button', { style: styles.button, onClick: () => setPickMode(value => !value) }, pickMode ? '退出框选' : '框选拆题'),
              (Number(item.review && item.review.stage) || 0) > 0
                ? h('button', { style: styles.button, onClick: () => props.onReset(item) }, '重置复习')
                : null,
              item.status === 'done'
                ? null
                : h('button', { style: styles.button, onClick: () => props.onSave(item, { status: 'done' }) }, '确认入库'),
              h('button', { style: styles.button, onClick: () => loadExplain('full') }, '讲透它'),
              h('button', { style: styles.button, onClick: () => loadExplain('guide') }, '引导我'),
              h('button', { style: styles.button, onClick: () => loadExplain('variant') }, '只出变式'),
              h('button', { style: styles.danger, onClick: confirmThen('确定删除这条错题？删除后不可撤销。', () => props.onRemove('mistakes', item.id)) }, '删除'),
              item.crop
                ? h('span', { style: styles.muted }, '（裁题区不支持旋转，需重新拆分）')
                : h('button', { style: styles.button, onClick: () => props.onSave(item, { rotation: (rotation + 90) % 360 }) }, '旋转 90°' + (rotation === 0 ? '' : '（当前 ' + rotation + '°）')))))
    }

    const SUBJECT_STATUS_TEXT = { 'not-started': '未开始', learning: '进行中', done: '已过完' }
    const SUBJECT_STATUS_COLOR = { 'not-started': 'var(--hero-muted, #6b7280)', learning: 'var(--hero-warn)', done: 'var(--hero-success)' }

    /** 总览（SPEC 5.1）：倒计时 + 阶段、四科进度、门槛、今日到期、最近动态。 */
