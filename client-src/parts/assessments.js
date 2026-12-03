    function AssessmentsTab (props) {
      const subjects = props.subjects || []
      const [report, setReport] = useState(null)
      const [rows, setRows] = useState([])
      const [error, setError] = useState(null)
      const [subject, setSubject] = useState(subjects[0] ? subjects[0].key : 'cs')
      const [kind, setKind] = useState('weekly')
      const [date, setDate] = useState(todayStr())
      const [scores, setScores] = useState({ choice: ['', ''], fill: ['', ''], calc: ['', ''] })
      const [saving, setSaving] = useState(false)
      const [remediateBusy, setRemediateBusy] = useState(false)
      const [remediateNote, setRemediateNote] = useState('')

      const load = useCallback(async () => {
        try {
          const [rep, list] = await Promise.all([
            getJson(API + '/assessments/report'),
            getJson(API + '/assessments?limit=20'),
          ])
          setReport(rep)
          setRows(list.items || [])
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load])

      const remediate = async () => {
        setRemediateBusy(true)
        setRemediateNote('')
        try {
          const result = await postJson(API + '/assessments/remediate', { subject: subject || undefined })
          setRemediateNote(result.line)
          notify('success', result.line)
        } catch (err) {
          const message = err && err.message ? err.message : String(err)
          setRemediateNote(message)
          notify('error', '补救生成失败：' + message)
        } finally {
          setRemediateBusy(false)
        }
      }

      const submit = async () => {
        setSaving(true)
        try {
          const items = TIER_KEYS
            .map(type => ({ type, score: Number(scores[type][0]) || 0, full: Number(scores[type][1]) || 0 }))
            .filter(item => item.full > 0)
          if (items.length === 0) throw new Error('至少填一个题型的满分')
          await postJson(API + '/assessments', { subject, kind, date, items })
          setScores({ choice: ['', ''], fill: ['', ''], calc: ['', ''] })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setSaving(false)
        }
      }

      const attainment = (report && report.attainment) || {}
      const gates = (report && report.gates) || []
      const subjectOptions = subjects.length > 0
        ? subjects.map(item => ({ key: item.key, label: item.name }))
        : Object.keys(attainment).map(key => ({ key, label: key }))

      return h('div', null,
        error ? h('div', { style: { ...styles.error, marginTop: 12 } }, '测评接口出错：' + error) : null,
        h('div', { style: styles.section },
          h(SectionTitle, null, '录一次测评'),
          h('div', { style: { ...styles.toolbar, marginTop: 0 } },
            h('select', { style: styles.select, value: subject, onChange: e => setSubject(e.target.value) },
              subjectOptions.length === 0
                ? h('option', { value: 'cs' }, 'cs')
                : subjectOptions.map(item => h('option', { key: item.key, value: item.key }, item.label))),
            h('select', { style: styles.select, value: kind, onChange: e => setKind(e.target.value) },
              ['diagnostic', 'phase', 'weekly', 'mock', 'mini'].map(value => h('option', { key: value, value }, KIND_TEXT[value] + '（' + CATEGORY_TEXT[categoryOfKind(value)] + '）'))),
            h('input', { type: 'date', style: styles.input, value: date, onChange: e => setDate(e.target.value) })),
          h('div', { style: { display: 'grid', gap: 8, maxWidth: 520 } },
            TIER_KEYS.map(type => h('div', { key: type, style: { display: 'flex', alignItems: 'center', gap: 8 } },
              h('span', { style: { width: 88, fontSize: 13, opacity: 0.75 } }, TIER_TEXT[type]),
              h('input', {
                style: { ...styles.input, minWidth: 80, width: 90 }, placeholder: '得分', value: scores[type][0],
                onChange: e => setScores({ ...scores, [type]: [e.target.value, scores[type][1]] }),
              }),
              h('span', { style: styles.muted }, '/'),
              h('input', {
                style: { ...styles.input, minWidth: 80, width: 90 }, placeholder: '满分', value: scores[type][1],
                onChange: e => setScores({ ...scores, [type]: [scores[type][0], e.target.value] }),
              })))),
          h('div', { style: { marginTop: 10 } },
            h('button', { style: styles.buttonPrimary, onClick: submit, disabled: saving }, saving ? '保存中…' : '保存测评'))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '达成率与门槛'),
          h('div', { style: styles.legend }, '达成率只取总结性测评（诊断/阶段/模考）；形成性（小测/周测）只记录过程与错因，不参与门槛。'),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 } },
            h('button', { style: styles.button, onClick: remediate, disabled: remediateBusy }, remediateBusy ? '生成中…' : '按最薄弱点生成补救任务'),
            remediateNote ? h('span', { style: styles.muted }, remediateNote) : null),
          report && report.categories
            ? h('div', { style: { ...styles.muted, marginBottom: 8 } }, '已录：总结性 ' + report.categories.summative + ' 次 · 形成性 ' + report.categories.formative + ' 次')
            : null,
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 } },
            Object.keys(attainment).map(key => {
              const row = attainment[key]
              return h('div', { key, style: styles.card },
                h('div', { style: styles.cardLabel }, key),
                h('div', { style: styles.cardValue }, row ? Math.round(row.rate * 100) + '%' : '未测'),
                h('div', { style: styles.muted }, row ? row.score + ' / 目标 ' + row.target + '（' + row.date + '）' : '还没有测评'))
            })),
          gates.length === 0
            ? null
            : h('table', { style: { ...styles.table, marginTop: 12 } },
              h('thead', null, h('tr', null,
                h('th', { style: styles.th }, '门槛'),
                h('th', { style: styles.th }, '当前'),
                h('th', { style: styles.th }, '状态'))),
              h('tbody', null, gates.map((gate, index) => h('tr', { key: gate.label + index },
                h('td', { style: styles.td }, gate.label),
                h('td', { style: { ...styles.td, width: 90 } }, gate.current === null ? '—' : (gate.unit === 'rate' ? Math.round(gate.current * 100) + '%' : gate.current)),
                h('td', { style: { ...styles.td, width: 80 } },
                  h('span', { style: { ...styles.pill, color: gate.status === '通过' ? 'var(--hero-success)' : (gate.status === '未达' ? 'var(--hero-danger)' : 'var(--hero-muted)') } }, gate.status))))))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '历史测评'),
          rows.length === 0
            ? h('div', { style: styles.empty }, '还没有测评记录。上方录一次就有达成率了。')
            : h('table', { style: styles.table },
              h('thead', null, h('tr', null,
                h('th', { style: styles.th }, '日期'),
                h('th', { style: styles.th }, '科目'),
                h('th', { style: styles.th }, '类型'),
                h('th', { style: styles.th }, '类别'),
                h('th', { style: styles.th }, '得分'),
                h('th', { style: styles.th }, '按题型'))),
              h('tbody', null, rows.map(row => h('tr', { key: row.id },
                h('td', { style: styles.td }, row.date),
                h('td', { style: styles.td }, subjectLabel(subjects, row.subject)),
                h('td', { style: styles.td }, KIND_TEXT[row.kind] || row.kind),
                h('td', { style: styles.td },
                  h('span', {
                    style: {
                      ...styles.pill,
                      color: categoryOfKind(row.kind) === 'summative' ? 'var(--hero-primary)' : 'var(--hero-muted)',
                      borderColor: categoryOfKind(row.kind) === 'summative' ? 'color-mix(in srgb, var(--hero-primary) 45%, transparent)' : undefined,
                    },
                  }, CATEGORY_TEXT[categoryOfKind(row.kind)])),
                h('td', { style: styles.td }, row.totalScore + ' / ' + row.fullScore),
                h('td', { style: { ...styles.td, ...styles.muted } }, (row.items || []).map(item => item.type + ' ' + item.score + '/' + item.full).join(' · ') || '—')))))))
    }

    /** 试卷：登记、状态、录分（录分生成测评）。 */
