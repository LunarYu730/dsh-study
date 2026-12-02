    function FeedTab (props) {
      const t = props.t || ((key, fallback) => fallback)
      const [feed, setFeed] = useState(null)
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState('')
      const [reveal, setReveal] = useState(false)

      const load = useCallback(async (fresh) => {
        try {
          const result = await getJson(API + '/feed' + (fresh ? '?fresh=1' : ''))
          setFeed(result)
          setReveal(false)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load(false) }, [load, props.refreshKey])

      const sendFeedback = async (item, action) => {
        try {
          const result = await postJson(API + '/feed/feedback', {
            itemId: item.id,
            itemType: item.type,
            subject: item.subject || '',
            point: item.point || (item.type === 'point' ? item.title : ''),
            action,
          })
          setNotice(result.line)
          await load(false)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const feedbackRow = (item) => h('div', { style: { marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' } },
        item.reason ? h('span', { style: { ...styles.muted, flex: '1 1 260px' } }, '推荐理由：' + item.reason) : h('span', { style: { flex: '1 1 260px' } }),
        [['irrelevant', '不相关'], ['mastered', '已掌握'], ['later', '稍后']].map(([action, label]) =>
          h('button', {
            key: action,
            style: { ...styles.button, padding: '2px 8px', fontSize: 11 },
            onClick: () => sendFeedback(item, action),
          }, label)))

      const items = (feed && feed.items) || []
      const points = items.filter(item => item.type === 'point')
      const words = items.find(item => item.type === 'words')
      const question = items.find(item => item.type === 'question')
      const pattern = items.find(item => item.type === 'pattern')
      const news = items.filter(item => item.type === 'news')
      const tones = ['#006FEE', '#f31260', '#17c964', '#f5a524', '#9353d3', '#06b7db']

      const cardStyle = { border: '1px solid var(--hero-border, rgba(17,17,17,.08))', borderRadius: 12, padding: '12px 14px', background: 'var(--hero-content, #fff)' }

      return h('div', null,
        error ? h('div', { style: { ...styles.error, marginTop: 12 } }, '推荐接口出错：' + error) : null,
        notice ? h('div', { style: { ...styles.muted, marginTop: 12 } }, notice) : null,
        h('div', { style: styles.section },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' } },
            h('div', { style: styles.sectionTitle }, t('section.feed', '今日推荐') + (feed ? ' · ' + feed.date : '')),
            h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
              h('span', { style: styles.muted }, feed ? (feed.newsOnline ? '含热门快讯' : '离线模式') : '加载中…'),
              h('button', { style: styles.button, onClick: () => load(true) }, t('feed.shuffle', '换一批')))),
          h('div', { style: styles.legend }, '按日期做种子：同一天稳定、第二天自动换一批；知识点取你「薄弱（<70%）」的科目各一个。'),
          h('div', { style: { display: 'grid', gap: 10 } },
            points.map(item => h('div', { key: item.id, style: cardStyle },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 } },
                h('span', { style: { fontSize: 12, color: tones[item.subject.length % tones.length], fontWeight: 650 } }, item.subjectName || item.subject),
                h('span', { style: styles.muted }, item.detail || '')),
              h('div', { style: { fontSize: 17, fontWeight: 720, marginTop: 4, letterSpacing: -0.2 } }, item.title),
              item.brief ? h('div', { style: { fontSize: 13.5, lineHeight: 1.85, marginTop: 8, color: '#3f3f46' } }, item.brief) : null,
              item.steps && item.steps.length > 0
                ? h('ul', { style: { margin: '8px 0 0', paddingLeft: 18 } },
                  item.steps.map((step, index) => h('li', { key: index, style: { fontSize: 13, lineHeight: 1.75, color: 'var(--hero-muted, #52525b)', marginBottom: 4 } }, step)))
                : null,
              feedbackRow(item),
              h('div', { style: { marginTop: 10, display: 'flex', gap: 8 } },
                h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => props.onGoTab && props.onGoTab('mistakes') }, '去看错题'),
                h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => props.onGoTab && props.onGoTab('bank') }, '去练一道')))))),
        words ? h('div', { style: { ...styles.section } },
          h('div', { style: styles.sectionTitle }, words.title),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            words.words.map(word => h('span', { key: word.word, style: { ...styles.pill, borderColor: 'rgba(0,111,238,.35)', color: '#006FEE' } }, word.word + (word.meaning ? ' ' + word.meaning : '')))),
          feedbackRow(words),
          h('div', { style: { marginTop: 10 } },
            h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => props.onGoTab && props.onGoTab('words') }, '去听写'),
            h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12, marginLeft: 8 }, onClick: () => props.onGoTab && props.onGoTab('typing') }, '去打一遍'))) : null,
        question ? h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, question.title),
          h('div', { style: { fontSize: 14, lineHeight: 1.7 } }, question.stem || '（题干为空）'),
          reveal && question.answer ? h('div', { style: { marginTop: 8, padding: '8px 10px', borderRadius: 10, background: 'var(--hero-surface, #f4f4f5)', fontSize: 13 } },
            '答案：' + question.answer + (question.analysis ? ' · ' + question.analysis : '')) : null,
          feedbackRow(question),
          h('div', { style: { marginTop: 10 } },
            h('button', { style: styles.buttonPrimary, onClick: () => setReveal(value => !value) }, reveal ? t('feed.hide', '隐藏答案') : t('feed.answer', '显示答案')),
            h('button', { style: { ...styles.button, marginLeft: 8 }, onClick: () => props.onGoTab && props.onGoTab('bank') }, '去题库'))) : null,
        pattern ? h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, pattern.title),
          h('div', { style: { fontSize: 15, fontStyle: 'italic', lineHeight: 1.9 } }, '“' + pattern.detail + '”'),
          pattern.cn ? h('div', { style: { fontSize: 14, marginTop: 6, color: 'var(--hero-muted, #52525b)' } }, pattern.cn) : null,
          pattern.usage ? h('div', { style: { ...styles.muted, marginTop: 6 } }, '用法：' + pattern.usage) : null,
          pattern.source ? h('div', { style: { ...styles.muted, marginTop: 4 } }, '出处：' + pattern.source) : null,
          feedbackRow(pattern)) : null,        news.length > 0 ? h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '热门快讯'),
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 12 } },
            news.map(item => h('div', {
              key: item.id,
              style: { display: 'flex', flexDirection: 'column', borderRadius: 14, overflow: 'hidden', border: '1px solid var(--hero-border, rgba(17,17,17,.08))', background: 'var(--hero-content, #fff)', boxShadow: '0 1px 2px rgba(17,17,17,.04)', transition: 'transform .16s ease, box-shadow .16s ease' },
            },
            h('div', { style: { position: 'relative' } },
              item.image
                ? h('img', { src: item.image, alt: '', loading: 'lazy', style: { width: '100%', height: 160, objectFit: 'cover', display: 'block' } })
                : h('div', { style: { height: 160, background: 'linear-gradient(135deg,' + tones[(item.tone || 0) % tones.length] + ', rgba(0,0,0,.35))', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: 26, letterSpacing: 2 } }, (item.source || '热')[0]),
              h('span', { style: { position: 'absolute', left: 10, top: 10, padding: '2px 8px', borderRadius: 999, background: 'rgba(17,17,17,.55)', color: '#fff', fontSize: 11, backdropFilter: 'blur(4px)' } }, item.source || '资讯')),
            
            h('div', { style: { padding: '10px 12px 12px', display: 'flex', flexDirection: 'column', gap: 6, flex: '1 1 auto' } },
              h('div', { style: { fontSize: 14.5, fontWeight: 660, lineHeight: 1.6, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, item.title),
              item.summary ? h('div', { style: { ...styles.muted, fontSize: 13, lineHeight: 1.65, display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, item.summary) : null,
              h('div', { style: { display: 'flex', gap: 10, marginTop: 'auto', paddingTop: 4, alignItems: 'center' } },
                h('span', { style: styles.muted }, relTime(item.at)),
                item.url ? h('a', { href: item.url, target: '_blank', rel: 'noreferrer', style: { fontSize: 12, color: 'var(--hero-primary, #006FEE)', textDecoration: 'none' } }, '原文') : null)))))) : null)
    }

    /** 打字练习：拿今日词包练，统计 CPM / 准确率 / 薄弱词（借鉴 monkeytype、keybr）。 */
    /** 统一页头：标题 + 一句说明 + 右侧操作。 */
