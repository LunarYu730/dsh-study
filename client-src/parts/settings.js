    function SettingsTab (props) {
      const [plan, setPlan] = useState(null)
      const [config, setConfig] = useState({ dailyLimit: 20, intervalSec: 4 })
      const [folder, setFolder] = useState('')
      const [notice, setNotice] = useState('')
      const [error, setError] = useState(null)
      const [saving, setSaving] = useState(false)
      const [wizardRows, setWizardRows] = useState('')
      const [wizardDaily, setWizardDaily] = useState(120)
      const [wizardFolder, setWizardFolder] = useState('')
      const [wizardBusy, setWizardBusy] = useState(false)
      const [metrics, setMetrics] = useState(null)
      const [network, setNetwork] = useState(true)

      const load = useCallback(async () => {
        try {
          const [planData, wordData, folderData, healthData, metricsData] = await Promise.all([
            getJson(API + '/plan'),
            getJson(API + '/words/config'),
            getJson(API + '/study-folder'),
            getJson(API + '/health'),
            getJson(API + '/metrics'),
          ])
          setMetrics(metricsData)
          setNetwork(healthData.network !== false)
          setPlan(planData)
          if (wordData && wordData.config) setConfig(wordData.config)
          const currentFolder = (folderData && (folderData.folder || folderData.dir)) || ''
          setFolder(currentFolder)
          if (currentFolder !== '') setWizardFolder(prev => (prev === '' ? currentFolder : prev))
          if (healthData && Array.isArray(healthData.subjects)) {
            setWizardRows(prev => (prev !== '' ? prev : healthData.subjects.map(subject => subject.key + '|' + subject.name + '|150|').join('\n')))
          }
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])
      useEffect(() => { load() }, [load, props.refreshKey])

      const saveNetwork = async () => {
        try {
          const result = await postJson(API + '/settings/network', { enabled: network })
          setNotice(result.line)
          notify('success', result.line)
          setError(null)
        } catch (err) {
          const message = err && err.message ? err.message : String(err)
          setError(message)
          notify('error', '联网设置保存失败：' + message)
        }
      }

      const saveWords = async () => {
        setSaving(true)
        try {
          const result = await postJson(API + '/words/config', {
            dailyLimit: Number(config.dailyLimit) || 20,
            intervalSec: Number(config.intervalSec) || 4,
          })
          setConfig(result.config)
          setNotice(result.line)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setSaving(false)
        }
      }

      const saveExam = async (value) => {
        try {
          const result = await postJson(API + '/profile/update', { examDate: value })
          setNotice(result.line)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // 首次向导：一次配好考试日/科目目标分/学习文件夹，可选直接生成计划
      const runWizard = async (withPlan) => {
        setWizardBusy(true)
        try {
          const subjects = wizardRows.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
            const parts = line.split(/[|｜\t]/).map(item => item.trim())
            return { key: parts[0], name: parts[1] || parts[0], full: Number(parts[2]) || 150, target: Number(parts[3]) || 0 }
          })
          const profileResult = await postJson(API + '/profile/update', {
            examDate: (plan && plan.examDate) || '',
            subjects,
          })
          let folderLine = ''
          if (wizardFolder.trim() !== '') {
            const folderResult = await postJson(API + '/study-folder', { dir: wizardFolder.trim() })
            folderLine = folderResult.line || ''
          }
          let planLine = ''
          if (withPlan) {
            const planResult = await postJson(API + '/plan/generate', {
              examDate: (plan && plan.examDate) || '',
              dailyMinutes: Number(wizardDaily) || 120,
              subjects: subjects.map(subject => ({ key: subject.key, book: subject.name, progress: '' })),
              apply: true,
            })
            planLine = planResult.line || ''
          }
          setNotice([profileResult.line, folderLine, planLine].filter(Boolean).join('；'))
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setWizardBusy(false)
        }
      }

      const backup = async () => {
        try {
          const result = await postJson(API + '/export/backup', {})
          const line = result.line || '已导出备份'
          setNotice(line)
          notify('success', line)
        } catch (err) {
          const message = err && err.message ? err.message : String(err)
          setError(message)
          notify('error', '导出备份失败：' + message)
        }
      }

      return h('div', null,
        error ? h('div', { style: { ...styles.error, marginTop: 12 } }, '设置接口出错：' + error) : null,
        h('div', { style: styles.section },
          h(SectionTitle, null, '首次向导（3 步一次填完）'),
          h('div', { style: styles.legend }, '① 考试日（选好日期）② 每科 key|名称|满分|目标分 ③ 学习文件夹；点一次配好档案，还能顺手生成周计划。'),
          h('div', { style: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 } },
            h('span', { style: styles.muted }, '每天可用分钟'),
            h(Input, {
              style: { width: 100 }, type: 'number', min: 20, max: 720,
              value: wizardDaily, onChange: event => setWizardDaily(event.target.value),
            })),
          h('textarea', {
            style: { ...styles.input, width: '100%', minWidth: 0, height: 96, fontFamily: 'inherit' },
            placeholder: '每行一科：key|名称|满分|目标分（例：math|高等数学|150|85）',
            value: wizardRows, onChange: event => setWizardRows(event.target.value),
          }),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 } },
            h('input', {
              style: { ...styles.input, flex: '1 1 320px', minWidth: 220 },
              placeholder: '学习文件夹（资料/词表放这里，可空）',
              value: wizardFolder, onChange: event => setWizardFolder(event.target.value),
            }),
            h('button', { style: styles.button, onClick: () => runWizard(false), disabled: wizardBusy }, '只保存档案'),
            h('button', { style: styles.buttonPrimary, onClick: () => runWizard(true), disabled: wizardBusy }, wizardBusy ? '生成中…' : '保存并生成计划'))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '学习节奏'),
          h('div', { style: styles.legend }, '每日词包数量与听写播放间隔；改完立即生效，第二天按新设置生成词包。'),
          h('div', { style: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' } },
            h('span', { style: styles.muted }, '每天单词'),
            h('input', {
              style: { ...styles.input, width: 90 }, type: 'number', min: 1, max: 200,
              value: config.dailyLimit,
              onChange: event => setConfig(prev => ({ ...prev, dailyLimit: event.target.value })),
            }),
            h('span', { style: styles.muted }, '播放间隔（秒）'),
            h('input', {
              style: { ...styles.input, width: 90 }, type: 'number', min: 2, max: 15,
              value: config.intervalSec,
              onChange: event => setConfig(prev => ({ ...prev, intervalSec: event.target.value })),
            }),
            h('button', { style: styles.buttonPrimary, onClick: saveWords, disabled: saving }, saving ? '保存中…' : '保存'))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '档案'),
          h('div', { style: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' } },
            h('span', { style: styles.muted }, '考试日'),
            h(Input, {
              style: { width: 170 }, type: 'date',
              value: (plan && plan.examDate) || '',
              onChange: event => setPlan(prev => ({ ...(prev || {}), examDate: event.target.value })),
            }),
            h('button', {
              style: styles.button,
              onClick: () => saveExam((plan && plan.examDate) || ''),
            }, '保存考试日')),
          h('div', { style: styles.legend }, '科目与目标分在新建档案时确定；这里只调考试日，改完计划排期会按新日期重算。')),
        h('div', { style: styles.section },
          h(SectionTitle, null, '学习文件夹'),
          h('div', { style: { fontSize: 13, lineHeight: 1.7 } }, folder || '未设置（资料与词表默认从库根读取）'),
          h('div', { style: styles.legend }, '你自己把下载的资料/词表移进这个文件夹，插件只读不搬。')),
        h('div', { style: styles.section },
          h(SectionTitle, null, '隐私与联网'),
          h('label', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 } },
            h('input', { type: 'checkbox', checked: network, onChange: event => setNetwork(event.target.checked) }),
            '允许联网抓取（快讯 / 文章摘要 / 词表链接）'),
          h('div', { style: styles.legend }, '关闭后只读本地数据；也可设环境变量 DSH_STUDY_OFFLINE=1 全局禁用。公开页导入/词表链接会直接拒绝。'),
          h('div', { style: { marginTop: 8 } }, h(Button, { variant: 'primary', onClick: saveNetwork }, '保存联网设置'))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '运行指标'),
          metrics
            ? h('div', null,
              h('div', { style: styles.muted }, '近 ' + metrics.days + ' 天 ' + metrics.events.total + ' 个学习事件（' + Object.keys(metrics.events.byCategory || {}).length + ' 类）'
                + (metrics.events.lastAt ? ' · 最近 ' + fmtTime(metrics.events.lastAt) : '')),
              h('div', { style: { ...styles.muted, marginTop: 4 } }, '题库 ' + metrics.data.questions.total + ' 题（可组卷 ' + (metrics.data.questions.lifecycle.eligible || 0) + '） · 错题 ' + metrics.data.mistakes + ' · 单词 ' + metrics.data.words.total + '（到期 ' + metrics.data.words.due + '） · 练习 ' + metrics.data.practice.total + ' 组（进行中 ' + metrics.data.practice.active + '）'),
              metrics.events.unknownActions && metrics.events.unknownActions.length > 0
                ? h('div', { style: { ...styles.muted, marginTop: 4, color: 'var(--hero-warn)' } }, '未登记事件名：' + metrics.events.unknownActions.join('、'))
                : null)
            : h('div', { style: styles.muted }, '正在统计…')),
        h('div', { style: styles.section },
          h(SectionTitle, null, '数据'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            h(Button, { onClick: backup }, '导出备份（zip）')),
          h('div', { style: styles.legend }, '备份落在库根下的「备份」目录，含全部索引与 manifest；卸载插件不会删数据。'),
          notice ? h('div', { style: { ...styles.muted, marginTop: 8 } }, notice) : null))
    }

