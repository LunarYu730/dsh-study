    function WordsTab () {
      const [data, setData] = useState(null)
      const [error, setError] = useState(null)
      const [text, setText] = useState('')
      const [notice, setNotice] = useState('')
      const [wordFile, setWordFile] = useState('')
      const [bankUrl, setBankUrl] = useState('')
      const [bank, setBank] = useState(null)
      const [playing, setPlaying] = useState(false)
      const [cursor, setCursor] = useState(0)
      const [reveal, setReveal] = useState(false)
      const [intervalSec, setIntervalSec] = useState(4)
      const [playedCount, setPlayedCount] = useState(0)
      const [groups, setGroups] = useState([])
      const [groupFilter, setGroupFilter] = useState('')
      const [groupNotice, setGroupNotice] = useState('')
      const [practiceMode, setPracticeMode] = useState('spell')
      const [practiceInput, setPracticeInput] = useState('')
      const [practiceNotice, setPracticeNotice] = useState('')
      const [practiceCursor, setPracticeCursor] = useState(0)
      const [practiceSource, setPracticeSource] = useState('today')
      const [bankItems, setBankItems] = useState([])

      const load = useCallback(async () => {
        try {
          const [list, groupData, bankData] = await Promise.all([getJson(API + '/words'), getJson(API + '/words/groups'), getJson(API + '/words/bank')])
          setData(list)
          setGroups((groupData && groupData.groups) || [])
          setBank(bankData)
          if (list.intervalSec) setIntervalSec(list.intervalSec)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load])

      const items = (data && data.items) || []
      const labelOf = (item) => item.group || mmddLabel(item.createdAt) || '未分组'
      const visibleItems = groupFilter === '' ? items : items.filter(item => labelOf(item) === groupFilter)

      const generateGroups = async () => {
        try {
          const result = await postJson(API + '/words/group', {})
          setGroupNotice(result.line)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }
      const currentWord = items[cursor] ? items[cursor].word : ''
      // 播放：每换一个词念一次；朗读失败（没有英文语音包）时给出提示，不再静默
      useEffect(() => {
        if (!playing || currentWord === '') return
        const ok = speakWord(currentWord)
        if (!ok) setError('这台机器没有可用的朗读引擎（Web Speech API 不可用），只能看拼写')
      }, [playing, cursor, currentWord])
      useEffect(() => {
        if (!playing || items.length === 0) return undefined
        const timer = setInterval(() => {
          setCursor(value => (value + 1) % items.length)
          setPlayedCount(value => value + 1)
          setReveal(false)
        }, intervalSec * 1000)
        return () => clearInterval(timer)
      }, [playing, items.length, intervalSec])

      const nextWord = () => {
        if (items.length === 0) return
        setCursor(value => (value + 1) % items.length)
        setPlayedCount(value => value + 1)
        setReveal(false)
      }

      const rebuildDeck = async () => {
        try {
          const result = await postJson(API + '/words/deck', {})
          setNotice(result.line)
          setCursor(0)
          setPlayedCount(0)
          setPlaying(false)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // 导入「词库」：3500 词这类大词表只进词库，不直接污染今日词本
      const importBank = async () => {
        try {
          const result = await postJson(API + '/words/bank/import', {
            path: wordFile.trim(),
            url: bankUrl.trim(),
            source: '词库',
          })
          setNotice(result.line)
          setWordFile('')
          setBankUrl('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // 从词库抽 20 个进「今日词本」，并带上当天分组
      const pickBank = async () => {
        try {
          const result = await postJson(API + '/words/bank/pick', { count: 20 })
          setNotice(result.line)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const addWords = async () => {
        try {
          const lines = text.split(/[\r\n]+/).map(line => line.trim()).filter(Boolean)
          const words = lines.map(line => {
            const parts = line.split(/[\t|,，]+/)
            return { word: parts[0], meaning: parts.slice(1).join(' ') }
          })
          if (words.length === 0) throw new Error('先贴几个单词，一行一个')
          await postJson(API + '/words', { words })
          setText('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const mark = async (id, known) => {
        try {
          await postJson(API + '/words/mark', { id, known })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const removeWord = async (id) => {
        try {
          await postJson(API + '/remove', { kind: 'words', id })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const exportDictation = async () => {
        try {
          const result = await postJson(API + '/export/dictation', { count: 20 })
          setNotice(result.line + ' → ' + result.file)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const current = items[cursor] || null
      const practiceList = practiceSource === 'bank' ? bankItems : items
      const practice = practiceList[practiceCursor] || practiceList[0] || null
      const practiceBlanked = practice && practice.example
        ? String(practice.example).replace(new RegExp(String(practice.word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), '____')
        : ''
      const trimMeaning = (text) => {
        const parts = String(text || '').split(/[；;]/).map(item => item.trim()).filter(Boolean)
        const joined = parts.length > 2 ? parts.slice(0, 2).join('；') : (parts.join('；') || String(text || ''))
        return joined.slice(0, 60)
      }
      const practiceChoices = (() => {
        if (!practice || !practice.meaning) return []
        const others = practiceList
          .filter(item => item.id !== practice.id && item.meaning && item.meaning !== practice.meaning)
          .slice(0, 3)
          .map(item => trimMeaning(item.meaning))
        const list = [trimMeaning(practice.meaning), ...new Set(others)].slice(0, 4)
        const offset = practiceCursor % list.length
        return list.slice(offset).concat(list.slice(0, offset))
      })()
      const nextPractice = () => setPracticeCursor(value => (practiceList.length === 0 ? 0 : (value + 1) % practiceList.length))
      const loadBankPractice = async () => {
        try {
          const data = await getJson(API + '/words/bank?limit=200')
          setBankItems(data.items || [])
          setPracticeSource('bank')
          setPracticeCursor(0)
          setPracticeNotice('')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }
      const submitPractice = async (choice) => {
        if (!practice) return
        try {
          const payload = { id: practice.id, mode: practiceMode }
          if (practiceMode === 'choice') payload.correct = choice === trimMeaning(practice.meaning)
          else payload.answer = practiceInput
          const result = await postJson(API + '/words/check', payload)
          setPracticeNotice(result.line)
          setPracticeInput('')
          await load()
          if (practiceSource === 'bank') {
            const bankData = await getJson(API + '/words/bank?limit=200')
            setBankItems(bankData.items || [])
          }
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }
      return h('div', null,
        error ? h(ErrorBlock, { text: '单词接口出错：' + error, onRetry: load }) : null,
        h('div', { style: styles.section },
          h(SectionTitle, null, '词库（大词表只进这里，不进今日词本）'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 } },
            h('input', {
              style: { ...styles.input, flex: '1 1 280px', minWidth: 200 },
              placeholder: '词表路径：txt / csv / json / .zip / .zpk（百词斩词书备份）',
              value: wordFile,
              onChange: event => setWordFile(event.target.value),
            }),
            h('input', {
              style: { ...styles.input, flex: '1 1 220px', minWidth: 180 },
              placeholder: '或词表下载链接（http/https）',
              value: bankUrl,
              onChange: event => setBankUrl(event.target.value),
            }),
            h('button', { style: styles.buttonPrimary, onClick: importBank }, '导入词库'),
            h('button', { style: styles.button, onClick: loadBankPractice }, '练习词库（不写入今日词本）')),
          bank
            ? h('div', { style: { ...styles.muted, marginBottom: 10 } },
              '词库 ' + bank.total + ' 词 · 未取 ' + bank.unpicked + (bank.sources && bank.sources.length > 0 ? ' · 来源：' + bank.sources.map(item => item.source + ' ' + item.count).join(' / ') : ''))
            : null,
          h(SectionTitle, null, '批量录入（一行一个，可写 word | 释义）→ 进今日词本，用来记录今天背了多少'),
          h('textarea', {
            style: { ...styles.input, width: '100%', minWidth: 0, height: 90, fontFamily: 'inherit' },
            value: text, onChange: e => setText(e.target.value),
          }),
          h('div', { style: { marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
            h('button', { style: styles.buttonPrimary, onClick: addWords }, '加入词表'),
            h('button', { style: styles.button, onClick: exportDictation }, '导出听写纸（Word）'),
            h('span', { style: styles.muted }, '共 ' + (data ? data.total : 0) + ' 词，今日到期 ' + (data ? data.due : 0))),
          notice ? h('div', { style: { ...styles.muted, marginTop: 6 } }, notice) : null),
        h('div', { style: styles.section },
          h(SectionTitle, null, '听写播放（今日词本 · 只放你自己录入的词）'),
          h('div', { style: { ...styles.card, padding: '18px 16px' } },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8, gap: 8, flexWrap: 'wrap' } },
              h('span', { style: styles.muted }, '今日词包 ' + items.length + ' 个'
                + (data && data.rest > 0 ? '（词表共 ' + data.total + '，今天只播这一包）' : '')),
              h('span', { style: { ...styles.muted, fontVariantNumeric: 'tabular-nums' } }, (items.length === 0 ? 0 : cursor + 1) + ' / ' + items.length)),
            h('div', { style: { height: 8, borderRadius: 999, background: 'var(--hero-surface, #eef1f5)', overflow: 'hidden', marginBottom: 16 } },
              h('div', {
                style: {
                  height: '100%', borderRadius: 999, background: 'linear-gradient(90deg,#2563eb,#60a5fa)',
                  width: (items.length === 0 ? 0 : Math.round(((cursor + 1) / items.length) * 100)) + '%',
                  transition: 'width .25s ease',
                },
              })),
            h('div', { style: { textAlign: 'center', padding: '4px 0 12px' } },
              h('div', { style: { fontSize: 30, fontWeight: 750, letterSpacing: 2, minHeight: 42 } }, current ? (reveal ? current.word : '• • •') : '（今天的词都听完了）'),
              h('div', { style: { ...styles.muted, marginTop: 6 } }, reveal && current ? (current.phonetic || '') + ' ' + (current.meaning || '') : '播放时只念词，不显示拼写'),
              h('div', { style: { ...styles.muted, marginTop: 4 } }, current ? '第 ' + ((Number(current.stage) || 0) + 1) + ' 轮 · 答对 ' + ((current.stats && current.stats.right) || 0) + ' 次' : '')),
            h('div', { style: { display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' } },
              h('button', { style: styles.buttonPrimary, onClick: () => setPlaying(value => !value), disabled: items.length === 0 }, playing ? '暂停' : '开始播放'),
              h('button', { style: styles.button, onClick: nextWord, disabled: items.length === 0 }, '下一个'),
              h('button', { style: styles.button, onClick: () => speakWord(currentWord), disabled: !current }, '再念一遍'),
              h('button', { style: styles.button, onClick: () => setReveal(value => !value) }, reveal ? '隐藏拼写' : '显示拼写'),
              h('button', { style: styles.button, onClick: rebuildDeck }, '换一组'),
              h('select', { style: styles.select, value: String(intervalSec), onChange: event => setIntervalSec(Number(event.target.value)) },
                [3, 4, 6, 8].map(sec => h('option', { key: sec, value: String(sec) }, sec + ' 秒'))),
),
            h('div', { style: { display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12, flexWrap: 'wrap' } },
              h('button', { style: styles.button, onClick: () => current && mark(current.id, true) }, '认识 · 推进一轮'),
              h('button', { style: styles.button, onClick: () => current && mark(current.id, false) }, '不认识 · 回第一轮'),
              h('button', { style: styles.button, onClick: () => { setCursor(0); setPlayedCount(0); setReveal(false) } }, '重听本组')),
            h('div', { style: { ...styles.muted, marginTop: 10, textAlign: 'center' } },
              '已听 ' + playedCount + ' 次 · ' + (speechSupported ? '朗读走系统语音' : '当前环境不支持语音朗读')))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '多模式练习'),
          h('div', { style: styles.legend }, '拼写 / 听写 / 例句 / 选择四种模式；今日词本只放你自己录入的词，词库是导入的大词表——两边分开练。'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' } },
            h('span', { style: styles.muted }, '练习来源'),
            h('button', {
              style: { ...styles.button, padding: '2px 10px', fontSize: 12, background: practiceSource === 'today' ? 'var(--hero-primary)' : undefined, color: practiceSource === 'today' ? 'var(--hero-on-primary)' : undefined },
              onClick: () => { setPracticeSource('today'); setPracticeCursor(0); setPracticeNotice('') },
            }, '今日词本（自输入）'),
            h('button', {
              style: { ...styles.button, padding: '2px 10px', fontSize: 12, background: practiceSource === 'bank' ? 'var(--hero-primary)' : undefined, color: practiceSource === 'bank' ? 'var(--hero-on-primary)' : undefined },
              onClick: loadBankPractice,
            }, '词库（导入）')),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' } },
            [['spell', '拼写'], ['dictation', '听写'], ['example', '例句'], ['choice', '选择']].map(([value, label]) => h('button', {
              key: value,
              style: { ...styles.button, padding: '3px 10px', fontSize: 12, background: practiceMode === value ? 'var(--hero-primary)' : undefined, color: practiceMode === value ? 'var(--hero-on-primary)' : undefined },
              onClick: () => { setPracticeMode(value); setPracticeInput(''); setPracticeNotice('') },
            }, label)),
            data && data.modeStats
              ? h('span', { style: styles.muted }, '分模式成绩：' + [['spell', '拼写'], ['dictation', '听写'], ['example', '例句'], ['choice', '选择']].map(([key, label]) => {
                const bucket = data.modeStats[key] || { right: 0, wrong: 0 }
                return label + ' ' + bucket.right + '/' + (bucket.right + bucket.wrong)
              }).join(' · '))
              : null),
          practice
            ? h('div', { style: { ...styles.card, padding: '16px 14px', marginTop: 8 } },
              h('div', { style: styles.muted }, '第 ' + (practiceCursor + 1) + ' / ' + items.length + ' 个 · 第 ' + ((Number(practice.stage) || 0) + 1) + ' 轮'),
              practiceMode === 'spell'
                ? h('div', { style: { fontSize: 22, fontWeight: 700, margin: '6px 0' } }, practice.meaning || '（无释义，按拼写）')
                : null,
              practiceMode === 'dictation'
                ? h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', margin: '6px 0' } },
                  h('button', { style: styles.button, onClick: () => speakWord(practice.word) }, '播放'),
                  h('span', { style: styles.muted }, practice.phonetic || '听发音后拼写'))
                : null,
              practiceMode === 'example'
                ? h('div', { style: { fontSize: 15, lineHeight: 1.8, margin: '6px 0' } }, practiceBlanked || ('（没有例句）' + (practice.meaning || '')))
                : null,
              practiceMode === 'choice'
                ? (practiceChoices.length >= 2
                  ? h('div', null,
                    h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 6, flexWrap: 'wrap' } },
                      h('span', { style: { fontSize: 28, fontWeight: 750, letterSpacing: 0.5 } }, practice.word),
                      practice.phonetic ? h('span', { style: styles.muted }, practice.phonetic) : null,
                      h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => speakWord(practice.word) }, '播放')),
                    h('div', { style: { ...styles.muted, marginTop: 4 } }, '从下面四个释义里选出正确的一个'),
                    h('div', { style: { display: 'grid', gap: 6, marginTop: 8 } },
                      practiceChoices.map(option => h('button', {
                        key: option,
                        style: { ...styles.button, textAlign: 'left', justifyContent: 'flex-start' },
                        onClick: () => submitPractice(option),
                      }, option))))
                  : h('div', { style: styles.empty }, '词里至少要有 2 个带释义的词才能做选择题'))
                : h('div', { style: { display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' } },
                  h('input', {
                    style: { ...styles.input, flex: '1 1 220px', minWidth: 180 },
                    placeholder: practiceMode === 'dictation' ? '听完拼写（回车提交）' : '拼写（回车提交）',
                    value: practiceInput,
                    onChange: event => setPracticeInput(event.target.value),
                    onKeyDown: event => { if (event.key === 'Enter') submitPractice() },
                  }),
                  h('button', { style: styles.buttonPrimary, onClick: () => submitPractice() }, '提交'),
                  h('button', { style: styles.button, onClick: nextPractice }, '下一个')),
              practiceNotice ? h('div', { style: { ...styles.muted, marginTop: 8 } }, practiceNotice) : null)
            : h('div', { style: styles.empty }, '今日词包是空的：先在下面批量录入或从词库取 20 个。')),
        h('div', { style: styles.section },
          h(SectionTitle, null, '词表'),
          h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 } },
            h('button', {
              style: { ...styles.button, padding: '3px 10px', fontSize: 12, background: groupFilter === '' ? 'var(--hero-primary)' : undefined, color: groupFilter === '' ? 'var(--hero-on-primary)' : undefined },
              onClick: () => setGroupFilter(''),
            }, '全部 ' + items.length),
            groups.map(group => h('button', {
              key: group.label,
              style: { ...styles.button, padding: '3px 10px', fontSize: 12, background: groupFilter === group.label ? 'var(--hero-primary)' : undefined, color: groupFilter === group.label ? 'var(--hero-on-primary)' : undefined },
              onClick: () => setGroupFilter(group.label),
            }, group.label + ' · ' + group.count)),
            h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: generateGroups }, '生成今日分组')),
          groupNotice ? h('div', { style: { ...styles.muted, marginBottom: 8 } }, groupNotice) : null,
          visibleItems.length === 0
            ? h('div', { style: styles.empty }, '还没有单词。把阅读里遇到的词贴进来就行。')
            : h('table', { style: styles.table },
              h('thead', null, h('tr', null,
                h('th', { style: styles.th }, '分组'),
                h('th', { style: styles.th }, '单词'),
                h('th', { style: styles.th }, '释义'),
                h('th', { style: styles.th }, '轮次'),
                h('th', { style: styles.th }, '下次'),
                h('th', { style: styles.th }, '标记'))),
              h('tbody', null, visibleItems.map(item => h('tr', { key: item.id },
                h('td', { style: styles.td }, labelOf(item)),
                h('td', { style: styles.td }, h('strong', null, item.word), h('span', { style: styles.muted }, ' ' + (item.phonetic || ''))),
                h('td', { style: styles.td }, item.meaning || '—'),
                h('td', { style: styles.td }, String(item.stage)),
                h('td', { style: styles.td }, item.nextAt || '—'),
                h('td', { style: styles.td },
                  h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => mark(item.id, true) }, '已掌握'),
                  h('button', { style: { ...styles.button, marginLeft: 6, padding: '2px 8px', fontSize: 12 }, onClick: () => mark(item.id, false) }, '易错'),
                  h('button', { style: { ...styles.danger, marginLeft: 6, padding: '2px 8px', fontSize: 12 }, onClick: confirmThen('确定删除这个词？', () => removeWord(item.id)) }, '删除'))))))))
    }





    /** 冲刺模式：倒计时 + 高频薄弱点 + 今日一套。 */
