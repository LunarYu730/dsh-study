    function ProfileBar (props) {
      const [profiles, setProfiles] = useState(null)
      const [open, setOpen] = useState(false)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const [form, setForm] = useState({ id: '', name: '', template: 'zhuan-sheng-ben-anhui-cs', examDate: '', libraryRoot: '' })

      const load = useCallback(async () => {
        try {
          setProfiles(await getJson(API + '/profiles'))
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load])
      // 宿主重载后服务可能还没起来：失败后自动重试一次，避免红条长期残留
      useEffect(() => {
        if (!error) return undefined
        const timer = setTimeout(() => { load() }, 4000)
        return () => clearTimeout(timer)
      }, [error, load])

      const switchTo = async (id) => {
        if (!id || !profiles || id === profiles.active) return
        setBusy(true)
        try {
          await postJson(API + '/profiles/switch', { id })
          window.location.reload()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
          setBusy(false)
        }
      }

      const create = async () => {
        setBusy(true)
        try {
          await postJson(API + '/profiles', form)
          window.location.reload()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
          setBusy(false)
        }
      }

      return h('div', null,
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
          h('span', { style: styles.muted }, '档案'),
          h('select', {
            style: { ...styles.select, minWidth: 180 },
            value: profiles ? profiles.active : '',
            disabled: busy || !profiles,
            onChange: (event) => switchTo(event.target.value),
          }, ((profiles && profiles.items) || []).map(item => h('option', { key: item.id, value: item.id }, item.name + (item.examDate ? '（' + item.examDate + '）' : '')))),
          h('button', { style: styles.button, onClick: () => setOpen(value => !value) }, open ? '收起' : '新建档案'),
          h('button', { style: styles.button, onClick: props.onRefresh, disabled: props.busy }, props.busy ? '刷新中…' : '刷新')),
        open
          ? h('div', { style: { ...styles.card, marginTop: 10, maxWidth: 560 } },
            h('div', { style: styles.cardLabel }, '新建档案（不影响现有档案的数据）'),
            h('div', { style: { display: 'grid', gap: 8, marginTop: 8 } },
              h('input', { style: styles.input, placeholder: 'id：小写字母数字连字符，如 kaoyan-2027', value: form.id, onChange: e => setForm({ ...form, id: e.target.value }) }),
              h('input', { style: styles.input, placeholder: '显示名，如 2027 考研', value: form.name, onChange: e => setForm({ ...form, name: e.target.value }) }),
              h('select', { style: styles.select, value: form.template, onChange: e => setForm({ ...form, template: e.target.value }) },
                ['zhuan-sheng-ben-anhui-cs', 'kaoyan-generic', 'cet4', 'final-exam'].map(id => h('option', { key: id, value: id }, id))),
              h('input', { style: styles.input, type: 'date', value: form.examDate, onChange: e => setForm({ ...form, examDate: e.target.value }) }),
              h('input', { style: styles.input, placeholder: '库根目录，如 C:/Users/你/Desktop/edu/错题集', value: form.libraryRoot, onChange: e => setForm({ ...form, libraryRoot: e.target.value }) }),
              h('div', null, h('button', { style: styles.buttonPrimary, onClick: create, disabled: busy }, busy ? '创建中…' : '创建并切换'))))
          : null,
        error ? h('div', { style: { ...styles.error, marginTop: 8 } }, error) : null)
    }


    /** 兜底：页面任何渲染异常都显示错误信息，而不是整页空白。 */
    class PageBoundary extends React.Component {
      constructor (props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError (error) {
        return { error }
      }

      componentDidCatch (error, info) {
        try { console.error('[dsh-study] render error', error, info) } catch { /* 忽略 */ }
      }

      render () {
        if (this.state.error) {
          return h('div', { style: { padding: 24, fontFamily: 'Inter, sans-serif' } },
            h('div', { style: { fontSize: 16, fontWeight: 700, marginBottom: 8 } }, '页面渲染出错（已兜底，不再是白屏）'),
            h('div', { style: { fontSize: 13, color: 'var(--hero-danger)', whiteSpace: 'pre-wrap' } },
              String(this.state.error && this.state.error.message ? this.state.error.message : this.state.error)),
            h('button', {
              style: { marginTop: 12, padding: '6px 14px', borderRadius: 999, border: '1px solid var(--hero-primary, #006FEE)', background: 'var(--hero-primary, #006FEE)', color: 'var(--hero-on-primary, #fff)', cursor: 'pointer' },
              onClick: () => this.setState({ error: null }),
            }, '重试'))
        }
        return this.props.children
      }
    }

    const StudyPageSafe = (props) => h(PageBoundary, null, h(StudyPage, props))

