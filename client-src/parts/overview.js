    function OverviewSection (props) {
      const [view, setView] = useState(null)
      const [tasks, setTasks] = useState(null)
      const [mastery, setMastery] = useState(null)
      const [modules, setModules] = useState(null)
      const [notice, setNotice] = useState('')
      const [error, setError] = useState(null)
      const [editing, setEditing] = useState('')
      const [draft, setDraft] = useState({ chapter: '', status: 'not-started' })
      const [saving, setSaving] = useState(false)

      const exportDoc = async (kind) => {
        try {
          const result = await postJson(API + '/export/' + kind, {})
          setNotice(result.line)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const load = useCallback(async () => {
        try {
          const [data, taskData, masteryData, wordsData, typingData, bankData] = await Promise.all([
            getJson(API + '/overview'), getJson(API + '/tasks'), getJson(API + '/mastery'),
            getJson(API + '/words'), getJson(API + '/typing/stats'), getJson(API + '/questions?limit=1'),
          ])
          setView(data)
          setTasks(taskData)
          setMastery(masteryData)
          setModules({ words: wordsData, typing: typingData, bank: bankData })
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => {
        load()
      }, [load, props.refreshKey])

      const startEdit = (subject) => {
        setEditing(subject.key)
        setDraft({ chapter: subject.chapter || '', status: subject.status || 'not-started' })
      }
      const save = async (subject) => {
        setSaving(true)
        try {
          await postJson(API + '/state', {
            subject: subject.key,
            chapter: draft.chapter,
            status: draft.status,
            source: 'page',
          })
          setEditing('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setSaving(false)
        }
      }

      if (!view) return error
        ? h(ErrorBlock, { text: '总览读取失败：' + error, onRetry: load })
        : h(LoadingBlock, { label: '正在加载总览…' })

      return h('div', null,
        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, props.t ? props.t('section.modules', '能力面板') : '能力面板'),
          h('div', { style: styles.legend }, '四个模块各自独立推进：错题复习、单词听写、打字速度、题库组卷。点卡片右下按钮直达。'),
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 } },
            [
              {
                key: 'mistakes', title: '错题',
                value: ((view && view.dueToday ? view.dueToday.mistakes : 0)) + ' 道到期',
                hint: '看板 / 复习 / 框选拆题', tab: 'mistakes', action: '去复习',
              },
              {
                key: 'words', title: '单词',
                value: (modules && modules.words ? modules.words.deckSize : 0) + ' 词 · 今日包',
                hint: '到期 ' + (modules && modules.words ? modules.words.due : 0) + ' · 全表 ' + (modules && modules.words ? modules.words.total : 0),
                tab: 'words', action: '去听写',
              },
              {
                key: 'typing', title: '打字',
                value: modules && modules.typing && modules.typing.bestCpm !== null ? modules.typing.bestCpm + ' CPM' : '还没练',
                hint: '近 10 次均 ' + (modules && modules.typing && modules.typing.avgCpm !== null ? modules.typing.avgCpm : '—')
                  + ' · 准确率 ' + (modules && modules.typing && modules.typing.avgAccuracy !== null ? Math.round(modules.typing.avgAccuracy * 100) + '%' : '—'),
                tab: 'typing', action: '开练',
              },
              {
                key: 'bank', title: '题库',
                value: (modules && modules.bank ? modules.bank.total : 0) + ' 题',
                hint: '按知识点抽题组卷', tab: 'bank', action: '去组卷',
              },
            ].map(card => h('div', {
              key: card.key,
              style: { border: '1px solid var(--hero-border, rgba(17,17,17,.08))', borderRadius: 12, padding: '12px 14px', background: 'var(--hero-content, #fff)' },
            },
            h('div', { style: { fontSize: 12, color: 'var(--hero-muted, #71717a)', marginBottom: 6 } }, card.title),
            h('div', { style: { fontSize: 18, fontWeight: 700, letterSpacing: -0.2 } }, card.value),
            h('div', { style: { fontSize: 12, color: 'var(--hero-muted, #71717a)', marginTop: 4, minHeight: 18 } }, card.hint),
            h('div', { style: { marginTop: 8, textAlign: 'right' } },
              h('button', {
                style: { ...styles.button, padding: '3px 10px', fontSize: 12 },
                onClick: () => props.onGoTab && props.onGoTab(card.tab),
              }, card.action)))))),

        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '指标口径（可解释）'),
          h('div', { style: styles.legend }, '每个数字都能说明怎么算、样本来自哪里、统计窗口多长；掌握度与达成率的口径如下。'),
          (view && view.metrics
            ? Object.entries(view.metrics).map(([key, item]) => h('div', {
              key,
              style: { fontSize: 12, color: 'color-mix(in srgb, var(--hero-text, #11181C) 78%, transparent)', lineHeight: 1.65, marginTop: 4 },
            }, h('b', { style: { color: 'var(--hero-text, #11181C)' } }, item.definition + '：'), item.formula + '（样本：' + item.sample + '；窗口：' + item.window + '）'))
            : null),
          view && view.events
            ? h('div', { style: { ...styles.muted, marginTop: 8 } },
              '近 ' + view.events.days + ' 天学习事件 ' + view.events.total + ' 个'
              + (Object.keys(view.events.byAction || {}).length > 0
                ? '（' + Object.entries(view.events.byAction).map(([action, count]) => action + ' ' + count).join(' · ') + '）'
                : '（还没有事件：复习/背词/打字/测评后自动记录）'))
            : null),

        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '掌握度与证据'),
          h('div', { style: styles.legend }, '趋势取最近 6 次测评（条形=达成率）；薄弱点取掌握度最低 5 个，证据 id 可回错题本核对。'),
          (view && view.masteryTrend && view.masteryTrend.length > 0)
            ? h('div', { style: { display: 'flex', gap: 10, alignItems: 'flex-end', height: 110, marginTop: 8 } },
              view.masteryTrend.map((item, index) => h('div', { key: index, style: { flex: '0 0 62px', textAlign: 'center' } },
                h('div', { style: { height: 78, display: 'flex', alignItems: 'flex-end' } },
                  h('div', {
                    style: {
                      width: '100%', height: Math.max(4, Math.round((item.rate || 0) * 100)) + '%',
                      background: item.rate >= 0.85 ? '#17c964' : (item.rate >= 0.6 ? '#f5a524' : '#f31260'), borderRadius: 6,
                    },
                    title: item.subject + ' ' + item.kind + ' ' + item.score + '/' + item.target,
                  })),
                h('div', { style: { ...styles.muted, marginTop: 4, fontSize: 11 } }, String(item.date || '').slice(5)),
                h('div', { style: { fontSize: 11 } }, Math.round((item.rate || 0) * 100) + '%'))))
            : h('div', { style: styles.empty }, '还没有测评：录一次阶段/模考后看趋势。'),
          (view && view.weakestPoints && view.weakestPoints.length > 0)
            ? h('div', { style: { display: 'grid', gap: 4, marginTop: 10 } },
              view.weakestPoints.map(item => h('div', { key: item.subject + '|' + item.point, style: { fontSize: 12.5, lineHeight: 1.7 } },
                '· ' + item.point + '（掌握度 ' + Math.round(item.mastery * 100) + '% · ' + item.level + '）'
                + (item.evidence && item.evidence.length > 0 ? ' · 证据 ' + item.evidence.slice(0, 3).join(' / ') : '')
                + (item.lastAt ? ' · ' + String(item.lastAt).slice(0, 10) : ''))))
            : null),
        h('div', { style: { ...styles.row, alignItems: 'stretch' } },
          h('div', { style: { ...styles.card, flex: '1 1 200px' } },
            h('div', { style: styles.cardLabel }, '距考试'),
            h('div', { style: { fontSize: 32, fontWeight: 800, lineHeight: 1.1 } }, view && view.daysLeft !== null && view.daysLeft !== undefined ? 'D-' + view.daysLeft : '—'),
            h('div', { style: styles.muted }, (view && view.examDate ? view.examDate : '考试日未设置'))),
          h('div', { style: { ...styles.card, flex: '1 1 240px' } },
            h('div', { style: styles.cardLabel }, '当前阶段'),
            h('div', { style: styles.cardValue }, view && view.phase ? view.phase.name : '未进入任何阶段'),
            h('div', { style: styles.muted }, view && view.phase ? view.phase.start + ' → ' + view.phase.end : ''),
            view && view.nextPhase ? h('div', { style: styles.muted }, '下一阶段：' + view.nextPhase.name + '（' + view.nextPhase.start + '）') : null),
          h('div', { style: { ...styles.card, flex: '1 1 200px' } },
            h('div', { style: styles.cardLabel }, '今日到期'),
            h('div', { style: styles.cardValue }, (view && view.dueToday ? view.dueToday.mistakes : 0) + ' 道错题'),
            h('div', { style: styles.muted }, '单词 ' + (view && view.dueToday ? view.dueToday.words : 0) + ' 个（未建词表）'),
            h('button', { style: { ...styles.button, marginTop: 6, padding: '2px 8px', fontSize: 12 }, onClick: props.onOpenMistakes }, '去错题页'))),

        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, props.t ? props.t('section.todayTasks', '今日任务') : '今日任务'),
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
            h('span', { style: styles.legend }, '规则引擎按「到期 / 待确认 / 薄弱点 / 门槛」算出来的，不是模型编的。'),
            h('div', { style: { display: 'flex', gap: 8 } },
              h('button', { style: styles.button, onClick: () => exportDoc('mistakes') }, '导出错题本（Word）'),
              h('button', { style: styles.button, onClick: () => exportDoc('weekly') }, '导出周报（Word）'))),
          notice ? h('div', { style: { ...styles.muted, marginBottom: 8 } }, notice) : null,
          (tasks && tasks.tasks && tasks.tasks.length > 0)
            ? h('div', { style: { display: 'grid', gap: 8 } },
              tasks.tasks.map(task => h('div', { key: task.id, style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, border: '1px solid var(--hero-border, rgba(17,17,17,.08))', borderRadius: 10, padding: '10px 12px', background: 'var(--hero-surface, #fbfcfd)' } },
                h('div', null,
                  h('div', { style: { fontWeight: 600 } }, task.title),
                  h('div', { style: styles.muted }, task.detail || '')),
                task.tab ? h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => props.onGoTab && props.onGoTab(task.tab) }, '去做') : null)))
            : h('div', { style: styles.empty }, tasks ? '今天没有硬任务，按计划推进即可' : '正在计算…')),

        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, props.t ? props.t('section.mastery', '知识点掌握度') : '知识点掌握度'),
          h('div', { style: styles.legend }, '本地算的：测评得分率 − 错题惩罚 + 复习稳定性；没数据的点不算 0 分，标「未测」。'),
          mastery && mastery.points && mastery.points.length > 0
            ? h('div', { style: { display: 'grid', gap: 8 } },
              mastery.points.slice(0, 6).map(item => h('div', {
                key: String(item.subject) + '|' + item.point,
                style: { display: 'grid', gridTemplateColumns: 'minmax(120px, 1.3fr) 2fr 58px', gap: 10, alignItems: 'center' },
              },
                h('span', { style: { fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                  item.point + (item.wrong > 0 ? '（错 ' + item.wrong + '）' : '')),
                h('div', { style: { height: 8, background: 'var(--hero-surface, #f4f4f5)', borderRadius: 999, overflow: 'hidden' } },
                  h('div', {
                    style: {
                      width: Math.round((item.mastery === null ? 0 : item.mastery) * 100) + '%', height: '100%', borderRadius: 999,
                      background: item.level === '薄弱' ? '#f31260' : item.level === '不稳' ? '#f5a524' : item.level === '稳' ? '#17c964' : '#d4d4d8',
                    },
                  })),
                h('span', { style: { ...styles.muted, textAlign: 'right' } }, item.mastery === null ? '未测' : Math.round(item.mastery * 100) + '%'))))
            : h('div', { style: styles.empty }, '还没有知识点数据：确认几条错题、录一次测评就会出来。')),

        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, props.t ? props.t('section.subjects', '四科进度') : '四科进度'),
          h('div', { style: styles.legend }, '点卡片可改「学到哪一章 / 状态」；达成率需要测评数据，目前还没有测评，所以显示「未测」而不是编一个数。'),
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 } },
            ((view && view.subjects) || []).map(subject => h('div', { key: subject.key, style: { border: BORDER, borderRadius: 10, padding: '10px 12px', background: 'var(--dsw-surface, #fafafa)' } },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' } },
                h('div', { style: { fontWeight: 700 } }, subject.name),
                h('span', { style: { ...styles.pill, color: SUBJECT_STATUS_COLOR[subject.status] || 'var(--hero-text, #444)' } }, SUBJECT_STATUS_TEXT[subject.status] || subject.status)),
              h('div', { style: { ...styles.muted, marginTop: 4 } }, '章节：' + (subject.chapter || '未填')),
              h('div', { style: styles.muted }, '目标 ' + subject.target + ' / 保底 ' + subject.floor + ' / 满分 ' + subject.full),
              h('div', { style: styles.muted },
                '错题 ' + subject.wrong + ' 条 · 达成率 '
                + (typeof subject.attainment === 'number' ? Math.round(subject.attainment * 100) + '%' : '未测')
                + (subject.attainmentDate ? '（' + subject.attainmentDate + '）' : '')),
              editing === subject.key
                ? h('div', { style: { marginTop: 8 } },
                  h('input', {
                    style: { ...styles.input, width: '100%', minWidth: 0, marginBottom: 6 },
                    placeholder: '章节名，如 函数、极限与连续',
                    value: draft.chapter,
                    onChange: (event) => setDraft({ ...draft, chapter: event.target.value }),
                  }),
                  h('select', {
                    style: { ...styles.select, width: '100%', marginBottom: 6 },
                    value: draft.status,
                    onChange: (event) => setDraft({ ...draft, status: event.target.value }),
                  },
                  h('option', { value: 'not-started' }, '未开始'),
                  h('option', { value: 'learning' }, '进行中'),
                  h('option', { value: 'done' }, '已过完')),
                  h('div', { style: { display: 'flex', gap: 8 } },
                    h('button', { style: styles.buttonPrimary, disabled: saving, onClick: () => save(subject) }, saving ? '保存中…' : '保存'),
                    h('button', { style: styles.button, onClick: () => setEditing('') }, '取消')))
                : h('button', { style: { ...styles.button, marginTop: 8, padding: '2px 8px', fontSize: 12 }, onClick: () => startEdit(subject) }, '编辑进度'))))),

        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '阶段门槛'),
          ((view && view.gates) || []).length === 0
            ? h('div', { style: styles.empty }, '档案里没有配门槛。')
            : h('table', { style: styles.table },
              h('thead', null, h('tr', null,
                h('th', { style: styles.th }, '门槛'),
                h('th', { style: styles.th }, '阶段'),
                h('th', { style: styles.th }, '状态'))),
              h('tbody', null, view.gates.map((gate, index) => h('tr', { key: gate.label + index },
                h('td', { style: styles.td }, gate.label),
                h('td', { style: { ...styles.td, width: 80 } }, String(gate.phase)),
                h('td', { style: { ...styles.td, width: 90 } }, h('span', { style: { ...styles.pill, color: 'var(--hero-muted, #6b7280)' } }, gate.status))))))),

        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '最近动态'),
          ((view && view.recent) || []).length === 0
            ? h('div', { style: styles.empty }, '还没有动态。去错题页看一眼，或在会话里说一句「高数第 1 章学完了」。')
            : h('ul', { style: { margin: 0, paddingLeft: 18 } },
              view.recent.map((item, index) => h('li', { key: index, style: { marginBottom: 4, fontSize: 13 } },
                h('span', { style: styles.muted }, fmtTime(item.at) + '  '),
                item.text)))))
    }

    const KIND_TEXT = { diagnostic: '诊断', phase: '阶段', weekly: '周测', mock: '模考', mini: '小测', chapter: '章节', special: '专项', variant: '变式' }
    const SUMMATIVE_KINDS = ['diagnostic', 'phase', 'mock']
    const CATEGORY_TEXT = { formative: '形成性', summative: '总结性' }
    const categoryOfKind = (kind) => (SUMMATIVE_KINDS.includes(String(kind || '')) ? 'summative' : 'formative')
    const SOURCE_TEXT = {
      official_exam: '官方真题', public_practice: '公开练习',
      ai_generated: 'AI 原创练习', user_uploaded: '用户上传', unknown: '来源待核实',
    }
    const PAPER_STATUS_TEXT = { todo: '未做', done: '已做', graded: '已批改' }
    const TIER_KEYS = ['choice', 'fill', 'calc']
    const TIER_TEXT = { choice: '选择/判断', fill: '填空', calc: '计算' }

