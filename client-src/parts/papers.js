    function PapersTab (props) {
      const subjects = props.subjects || []
      const [rows, setRows] = useState([])
      const [error, setError] = useState(null)
      const [gradingId, setGradingId] = useState('')
      const [notice, setNotice] = useState('')
      const [total, setTotal] = useState('')
      const [blueprint, setBlueprint] = useState(null)
      const [genBusy, setGenBusy] = useState(false)
      const [generated, setGenerated] = useState(null)
      const [preview, setPreview] = useState('')
      const [genSubject, setGenSubject] = useState('all')
      const [genStrict, setGenStrict] = useState(false)
      const [genTemplate, setGenTemplate] = useState('exam')
      const [bpAudit, setBpAudit] = useState(null)
      const [mockPaperId, setMockPaperId] = useState('')

      const load = useCallback(async () => {
        try {
          // ROI-6：列表只要摘要（不带 sections 快照）；录分只用 id/fullScore，不需要完整卷
          const [list, blueprintData, auditData] = await Promise.all([getJson(API + '/papers?summary=1'), getJson(API + '/papers/blueprint'), getJson(API + '/blueprints/audit')])
          setBlueprint(blueprintData)
          setBpAudit(auditData)
          setRows(list.items || [])
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load])

      const openSession = async (id) => {
        try { const result = await postJson(API + '/session/import', { kind: 'papers', id }); setNotice(result.line) }
        catch (err) { setError(err && err.message ? err.message : String(err)) }
      }
      const removePaper = async (id) => {
        try { await postJson(API + '/remove', { kind: 'papers', id }); await load() }
        catch (err) { setError(err && err.message ? err.message : String(err)) }
      }

      const setStatus = async (id, status) => {
        try {
          await postJson(API + '/papers/status', { id, status })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // 按考纲蓝图在插件内组卷：直接出 Word + 在线预览，不跳会话
      const generateByBlueprint = async () => {
        setGenBusy(true)
        try {
          const result = await postJson(API + '/papers/generate', { ...(genSubject === 'all' ? {} : { subject: genSubject }), strict: genStrict === true, template: genTemplate })
          setGenerated(result)
          setNotice(result.line)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setGenBusy(false)
        }
      }

      // P3-2：试卷 JSON/CSV 导出
      const exportPapers = async (format) => {
        try {
          const result = await getJson(API + '/export/papers?format=' + format)
          setNotice(result.line)
          window.open(API + '/media?path=' + encodeURIComponent(result.file), '_blank')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const exportTemplate = async (id, template) => {
        try {
          const result = await postJson(API + '/papers/docx', { id, template })
          setNotice(result.line)
          window.open(result.fileUrl, '_blank')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const grade = async (paper) => {
        try {
          const score = Number(total)
          if (!Number.isFinite(score) || score < 0) throw new Error('先填总分')
          await postJson(API + '/papers/grade', {
            id: paper.id,
            totalScore: score,
            items: [{ type: 'overall', score, full: paper.fullScore }],
          })
          setGradingId('')
          setTotal('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      return h('div', null,
        mockPaperId ? h(MockExam, { paperId: mockPaperId, onClose: () => setMockPaperId('') }) : null,
        preview
          ? h('div', { style: { position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(17,17,17,.45)', display: 'flex', padding: 24 } },
            h('div', { style: { flex: '1 1 auto', background: 'var(--hero-content, #fff)', borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column' } },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid #eee' } },
                h('strong', null, '试卷预览'),
                h('button', { style: styles.button, onClick: () => setPreview('') }, '关闭')),
              h('iframe', { src: preview, style: { flex: '1 1 auto', border: 'none', width: '100%' } })))
          : null,
        notice ? h('div', { style: { ...styles.muted, marginTop: 12 } }, notice) : null,
      error ? h('div', { style: { ...styles.error, marginTop: 12 } }, '试卷接口出错：' + error) : null,
        h('div', { style: styles.section },
          h(SectionTitle, null, '按考纲组卷（安徽专升本 · 合肥大学计算机） · 客户端 ' + CLIENT_VERSION),
          blueprint
            ? h('div', { style: styles.legend }, blueprint.label + ' · 满分 ' + blueprint.total + '：' + blueprint.subjects.map(subject => subject.name + ' ' + subject.full).join(' / '))
            : null,
          blueprint ? h('div', { style: { ...styles.muted, marginTop: 4 } },
            '考试年份 ' + (blueprint.examYear || '未注明') + ' · 考纲 ' + (blueprint.syllabusVersion || '未注明'),
            (blueprint.sourceRefs || []).slice(0, 3).map(ref => h('a', { key: ref.url, href: ref.url, target: '_blank', rel: 'noreferrer', style: { color: 'var(--hero-primary)', fontSize: 12, marginLeft: 8 } }, ref.title))) : null,
          blueprint ? h('div', { style: { ...styles.muted, marginTop: 4 } }, blueprint.note || '') : null,
          bpAudit && bpAudit.problems && bpAudit.problems.length > 0
            ? h('div', { style: { ...styles.muted, marginTop: 4, color: 'var(--hero-warn)' } }, '蓝图校验：' + bpAudit.problems.join('；'))
            : (bpAudit ? h('div', { style: { ...styles.muted, marginTop: 4 } }, '蓝图校验通过 · 考试年份 ' + (bpAudit.examYear || '未注明') + ' · 依据 ' + ((bpAudit.sourceRefs || []).length) + ' 条') : null),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 } },
            h('select', { style: styles.select, value: genSubject, onChange: event => setGenSubject(event.target.value) },
              h('option', { value: 'all' }, '全科（600 分）'),
              h('option', { value: 'english' }, '英语（150 分）'),
              h('option', { value: 'math' }, '高等数学（150 分）'),
              h('option', { value: 'cs' }, '计算机专业基础（150 分）'),
              h('option', { value: 'c' }, 'C 语言（150 分）')),
            h('select', { style: styles.select, value: genTemplate, onChange: event => setGenTemplate(event.target.value) },
              h('option', { value: 'exam' }, '真实考试模板（无答案）'),
              h('option', { value: 'daily' }, '日常训练模板（带答案解析）'),
              h('option', { value: 'answer' }, '答案解析模板')),
            h('label', { style: { fontSize: 12, display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' } },
              h('input', { type: 'checkbox', checked: genStrict, onChange: event => setGenStrict(event.target.checked) }),
              '缺题即取消（不改卷面结构）'),
            h('button', { style: styles.buttonPrimary, onClick: generateByBlueprint, disabled: genBusy }, genBusy ? '组卷中…' : '生成这张卷（Word）'),
            h('button', { style: styles.button, onClick: () => exportPapers('json') }, '导出试卷 JSON'),
            h('button', { style: styles.button, onClick: () => exportPapers('csv') }, '导出 CSV')),
          generated
            ? h('div', { style: { ...styles.muted, marginTop: 8 } },
              generated.paper.title + ' · ' + generated.paper.itemCount + ' 题 · 实得 ' + generated.paper.realScore + ' 分' + (generated.paper.gapCount > 0 ? '（缺 ' + generated.paper.gapCount + ' 题）' : ''),
              generated.paper.gaps && generated.paper.gaps.length > 0
                ? h('div', { style: { ...styles.muted, marginTop: 4, color: 'var(--hero-warn)' } },
                  '缺题明细：' + generated.paper.gaps.map(gap => gap.subjectName + '·' + gap.section + ' 缺 ' + gap.missing).join('；'))
                : null,
              h('div', { style: { display: 'flex', gap: 10, marginTop: 6, flexWrap: 'wrap', alignItems: 'center' } },
                h('button', { style: styles.buttonPrimary, onClick: () => setPreview(generated.previewUrl) }, '在线预览'),
                h('a', { href: generated.fileUrl, download: '', style: { ...styles.button, textDecoration: 'none', display: 'inline-block' } }, '下载 Word'),
                h('span', { style: styles.muted }, generated.paper.file || '')),
              h('div', { style: { display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap', alignItems: 'center' } },
                h('span', { style: styles.muted }, '重新导出模板：'),
                h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => exportTemplate(generated.paper.id, 'exam') }, '真实考试'),
                h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => exportTemplate(generated.paper.id, 'daily') }, '日常训练'),
                h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => exportTemplate(generated.paper.id, 'answer') }, '答案解析')),
              generated.paper.coverage
                ? h('div', { style: { ...styles.muted, marginTop: 4 } }, '覆盖：知识点 ' + Object.keys(generated.paper.coverage.points || {}).length + ' 个 · 难度 易 ' + (generated.paper.coverage.difficulty.easy || 0) + ' / 中 ' + (generated.paper.coverage.difficulty.medium || 0) + ' / 难 ' + (generated.paper.coverage.difficulty.hard || 0))
                : null,
              h('div', { style: { ...styles.muted, marginTop: 4 } }, '预览在插件内打开；Word 下载后用本地 Word 打开（也在库根/出卷/下）。'))
            : null),
        h('div', { style: styles.section },
          h(SectionTitle, null, '试卷'),
          h('div', { style: styles.legend }, '按考纲组卷直接出 Word；这里可预览/下载/录分，录分会在测评页生成一条记录。'),
          rows.length === 0
            ? h('div', { style: styles.empty }, '还没有试卷。会话里说「出一张计基周测卷」即可，我会调 study_paper_save 登记。')
            : h('table', { style: styles.table },
              h('thead', null, h('tr', null,
                h('th', { style: styles.th }, '卷名'),
                h('th', { style: styles.th }, '科目'),
                h('th', { style: styles.th }, '类型'),
                h('th', { style: styles.th }, '题数'),
                h('th', { style: styles.th }, '状态'),
                h('th', { style: styles.th }, '操作'))),
              h('tbody', null, rows.map(paper => h('tr', { key: paper.id },
                h('td', { style: styles.td }, paper.title),
                h('td', { style: styles.td }, subjectLabel(subjects, paper.subject)),
                h('td', { style: styles.td }, KIND_TEXT[paper.kind] || paper.kind),
                h('td', { style: styles.td }, String(paper.itemCount || 0)),
                h('td', { style: styles.td }, h('span', { style: { ...styles.pill, color: paper.status === 'graded' ? 'var(--hero-success)' : 'var(--hero-warn)' } }, PAPER_STATUS_TEXT[paper.status] || paper.status)),
                h('td', { style: styles.td },
                  paper.status === 'todo' ? h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => setStatus(paper.id, 'done') }, '标已做') : null,
                  paper.status === 'graded' ? h('span', { style: styles.muted }, '已生成测评') : null,
                  gradingId === paper.id
                    ? h('span', { style: { marginLeft: 6 } },
                      h('input', { style: { ...styles.input, width: 70, minWidth: 0 }, placeholder: '总分', value: total, onChange: e => setTotal(e.target.value) }),
                      h('button', { style: { ...styles.buttonPrimary, marginLeft: 6, padding: '2px 8px', fontSize: 12 }, onClick: () => grade(paper) }, '存'))
                    : h('button', { style: { ...styles.button, marginLeft: 6, padding: '2px 8px', fontSize: 12 }, onClick: () => { setGradingId(paper.id); setTotal('') } }, '录分'),
                  paper.kind === 'blueprint'
                    ? h('button', { style: { ...styles.button, marginLeft: 6, padding: '2px 8px', fontSize: 12 }, onClick: () => setPreview(API + '/papers/preview?id=' + encodeURIComponent(paper.id)) }, '预览')
                    : null,
                  paper.file
                    ? h('a', { href: API + '/media?path=' + encodeURIComponent(paper.file), download: '', style: { ...styles.button, textDecoration: 'none', marginLeft: 6, padding: '2px 8px', fontSize: 12 } }, 'Word')
                    : null,
                  h('button', { style: { ...styles.button, marginLeft: 6, padding: '2px 8px', fontSize: 12 }, onClick: () => setMockPaperId(paper.id) }, '模考'),
                  h('button', { style: { ...styles.danger, marginLeft: 6, padding: '2px 8px', fontSize: 12 }, onClick: confirmThen('确定删除这张试卷？', () => removePaper(paper.id)) }, '删除'))))))))
    }

    /** 计划：阶段时间线 + 任务勾选 + 调整历史。 */
