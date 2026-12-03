    function TypingTab (props) {
      const t = props.t || ((key, fallback) => fallback)
      const [queue, setQueue] = useState([])
      const [stats, setStats] = useState(null)
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState('')
      const [running, setRunning] = useState(false)
      const [index, setIndex] = useState(0)
      const [input, setInput] = useState('')
      const [startAt, setStartAt] = useState(0)
      const [tick, setTick] = useState(0)
      const [duration, setDuration] = useState(60)
      const [correctChars, setCorrectChars] = useState(0)
      const [totalChars, setTotalChars] = useState(0)
      const [errors, setErrors] = useState([])
      const [summary, setSummary] = useState(null)
      const inputRef = useRef(null)

      const loadWords = useCallback(async () => {
        try {
          const result = await getJson(API + '/words')
          setQueue((result.items || []).map(item => item.word).filter(Boolean))
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      const loadStats = useCallback(async () => {
        try { setStats(await getJson(API + '/typing/stats')) } catch { /* 统计失败不影响练习 */ }
      }, [])

      useEffect(() => { loadWords(); loadStats() }, [loadWords, loadStats, props.refreshKey])

      useEffect(() => {
        if (!running) return undefined
        const timer = setInterval(() => setTick(value => value + 1), 250)
        return () => clearInterval(timer)
      }, [running])

      const elapsedSec = running ? Math.max(0, (Date.now() - startAt) / 1000) : 0
      const accuracy = totalChars > 0 ? correctChars / totalChars : 1
      const cpm = running ? Math.round((correctChars / Math.max(0.5, elapsedSec)) * 60) : 0
      const progressPct = Math.min(100, Math.round((elapsedSec / duration) * 100))

      const finish = useCallback(async () => {
        if (!running) return
        const seconds = Math.max(1, (Date.now() - startAt) / 1000)
        const cpmValue = Math.round((correctChars / seconds) * 60)
        const accuracyValue = totalChars > 0 ? correctChars / totalChars : 1
        setRunning(false)
        setSummary({ cpm: cpmValue, accuracy: accuracyValue, words: index, durationSec: seconds })
        try {
          const result = await postJson(API + '/typing', {
            mode: 'time', durationSec: seconds, chars: Math.max(1, totalChars),
            correctChars: Math.max(0, correctChars), words: index, errors: errors.slice(-40),
          })
          setNotice(result.line)
          await loadStats()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [running, startAt, correctChars, totalChars, index, errors, loadStats])

      useEffect(() => {
        if (!running) return
        if ((Date.now() - startAt) / 1000 >= duration) finish()
      }, [tick, running, startAt, duration, finish])

      const start = () => {
        if (queue.length === 0) { setError('词表还是空的：先去「单词」页加词'); return }
        setRunning(true); setStartAt(Date.now()); setIndex(0); setInput('')
        setCorrectChars(0); setTotalChars(0); setErrors([]); setSummary(null); setNotice('')
        setTimeout(() => { if (inputRef.current) inputRef.current.focus() }, 0)
      }

      const submitWord = () => {
        if (!running) return
        const expected = String(queue[index % Math.max(1, queue.length)] || '')
        const typed = input
        const same = typed.trim().toLowerCase() === expected.toLowerCase()
        const correct = same ? expected.length : Math.min(expected.length, typed.length)
        setTotalChars(value => value + Math.max(typed.length, expected.length))
        setCorrectChars(value => value + correct)
        if (!same) setErrors(list => [...list, { expected, typed }])
        setInput('')
        setIndex(value => value + 1)
      }

      const target = queue.length > 0 ? String(queue[index % queue.length] || '') : ''
      return h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1.55fr) minmax(0, 1fr)', gap: 14, alignItems: 'start' } },
        error ? h('div', { style: { ...styles.error, marginTop: 12, gridColumn: '1 / -1' } }, error) : null,
        notice ? h('div', { style: { ...styles.muted, marginTop: 8, textAlign: 'center', gridColumn: '1 / -1' } }, notice) : null,
        h('div', { style: styles.section },
          h(PageHeader, { title: t('section.typing', '打字练习'), desc: '拿「今日词包」的词练；空格/回车提交一个词，时间到自动结算，打错的词会进「最常打错」。' }),
          h('div', { style: { textAlign: 'center', padding: '12px 0 8px' } },
            h('div', { style: { fontSize: 34, fontWeight: 750, letterSpacing: 1.5, minHeight: 48 } },
              running ? target : (summary ? '本轮结束' : '准备好就开始')),
            h('div', { style: { ...styles.muted, marginTop: 6, minHeight: 18 } },
              queue.slice(index + 1, index + 5).join(' · '))),
          h('input', {
            ref: inputRef,
            style: { ...styles.input, width: '100%', textAlign: 'center', fontSize: 18, fontFamily: 'ui-monospace, Consolas, monospace' },
            value: input,
            disabled: !running,
            placeholder: running ? '照着上面的词打，空格/回车提交' : '点「开始」',
            onChange: event => setInput(event.target.value),
            onKeyDown: event => {
              if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); submitWord() }
            },
          }),
          h('div', { style: { display: 'flex', gap: 18, justifyContent: 'center', marginTop: 12, flexWrap: 'wrap', fontVariantNumeric: 'tabular-nums', fontSize: 13 } },
            h('span', null, t('typing.time', '时间') + ' ' + Math.floor(elapsedSec) + 's'),
            h('span', null, 'CPM ' + cpm),
            h('span', null, t('typing.accuracy', '准确率') + ' ' + Math.round(accuracy * 100) + '%'),
            h('span', null, '词 ' + index)),
          h('div', { style: { height: 6, borderRadius: 999, background: 'var(--hero-surface, #f4f4f5)', overflow: 'hidden', marginTop: 10 } },
            h('div', { style: { height: '100%', width: progressPct + '%', background: 'var(--hero-primary)', borderRadius: 999, transition: 'width .25s ease' } })),
          h('div', { style: { display: 'flex', gap: 8, justifyContent: 'center', marginTop: 14, flexWrap: 'wrap' } },
            running
              ? h('button', { style: styles.buttonPrimary, onClick: finish }, t('typing.stop', '结束'))
              : h('button', { style: styles.buttonPrimary, onClick: start, disabled: queue.length === 0 }, t('typing.start', '开始')),
            h('button', { style: styles.button, onClick: start }, t('typing.restart', '重来')),
            h('button', { style: styles.button, onClick: loadWords }, t('typing.newWords', '换一组')),
            h('select', { style: styles.select, value: String(duration), onChange: event => setDuration(Number(event.target.value)) },
              [30, 60, 120].map(sec => h('option', { key: sec, value: String(sec) }, sec + 's')))),
          summary
            ? h('div', { style: { marginTop: 12, padding: '10px 12px', borderRadius: 12, background: 'var(--hero-surface, #f4f4f5)', fontSize: 13, textAlign: 'center' } },
              '本轮：' + summary.cpm + ' CPM · 准确率 ' + Math.round(summary.accuracy * 100) + '% · ' + summary.words + ' 词 / ' + Math.round(summary.durationSec) + 's')
            : null),
        h('div', { style: styles.section },
          h(PageHeader, { title: t('typing.stats', '打字统计'), desc: '本地记录，只存在你自己的数据目录里。' }),
          stats && stats.total > 0
            ? h('div', null,
              h('div', { style: styles.row },
                h(Stat, { label: t('typing.best', '最佳'), value: String(stats.bestCpm || 0) + ' CPM' }),
                h(Stat, { label: t('typing.avg', '近 10 次'), value: String(stats.avgCpm || 0) + ' CPM' }),
                h(Stat, { label: t('typing.accuracy', '准确率'), value: Math.round((stats.avgAccuracy || 0) * 100) + '%' }),
                h(Stat, { label: t('typing.total', '总次数'), value: String(stats.total) })),
              stats.weakWords && stats.weakWords.length > 0
                ? h('div', { style: { marginTop: 10 } },
                  h('div', { style: styles.legend }, t('typing.weakest', '最常打错')),
                  h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
                    stats.weakWords.map(item => h('span', { key: item.word, style: { ...styles.pill, borderColor: 'color-mix(in srgb, var(--hero-danger) 40%, transparent)', color: 'var(--hero-danger)' } }, item.word + ' ×' + item.count))))
                : null,
              h('div', { style: { ...styles.muted, marginTop: 10 } }, stats.line))
            : h('div', { style: styles.empty }, '还没有打字记录，完成一轮就会出现在这里。')))
    }

    /** 题库：整卷识别沉淀下来的题目，可按知识点抽题组卷。 */
