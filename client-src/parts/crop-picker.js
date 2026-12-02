    function CropPicker (props) {
      const item = props.item
      const src = api(API + '/media?path=' + encodeURIComponent(item.file))
      const [box, setBox] = useState(null)
      const [start, setStart] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)

      const norm = (event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        return {
          x: Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1),
          y: Math.min(Math.max((event.clientY - rect.top) / rect.height, 0), 1),
        }
      }
      const down = (event) => { event.preventDefault(); setStart(norm(event)); setBox(null) }
      const move = (event) => {
        if (!start) return
        const point = norm(event)
        setBox({
          x: Math.min(start.x, point.x), y: Math.min(start.y, point.y),
          w: Math.abs(point.x - start.x), h: Math.abs(point.y - start.y),
        })
      }
      const up = () => setStart(null)
      const split = async () => {
        if (!box || box.w < 0.02 || box.h < 0.01) { setError('框太小，重新拖一个'); return }
        setBusy(true)
        try {
          const result = await postJson(API + '/mistakes/split', {
            file: item.file, subject: item.subject,
            items: [{ crop: box }],
          })
          if (props.onSplit) props.onSplit(result.ids && result.ids[0] ? result.ids[0] : null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      return h('div', null,
        h('div', {
          style: { position: 'relative', userSelect: 'none', cursor: 'crosshair', lineHeight: 0 },
          onMouseDown: down, onMouseMove: move, onMouseUp: up, onMouseLeave: up,
        },
          h('img', { src, alt: item.id, draggable: false, style: { width: '100%', display: 'block', borderRadius: 8, border: BORDER } }),
          box
            ? h('div', {
              style: {
                position: 'absolute', left: (box.x * 100) + '%', top: (box.y * 100) + '%',
                width: (box.w * 100) + '%', height: (box.h * 100) + '%',
                border: '2px solid #2563eb', background: 'rgba(37,99,235,.15)', pointerEvents: 'none',
              },
            })
            : null),
        h('div', { style: { ...styles.muted, marginTop: 6 } }, '在图上按住拖一个框，圈住一道题'),
        box ? h('div', { style: { ...styles.mono, marginTop: 4 } },
          'x ' + box.x.toFixed(3) + ' · y ' + box.y.toFixed(3) + ' · w ' + box.w.toFixed(3) + ' · h ' + box.h.toFixed(3)) : null,
        error ? h('div', { style: { ...styles.error, marginTop: 8 } }, error) : null,
        h('div', { style: { marginTop: 10, display: 'flex', gap: 8 } },
          h('button', { style: styles.buttonPrimary, onClick: split, disabled: busy || !box }, busy ? '拆分中…' : '拆出这道题'),
          h('button', { style: styles.button, onClick: () => setBox(null) }, '重框')))
    }

