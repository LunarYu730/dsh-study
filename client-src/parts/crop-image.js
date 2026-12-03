    function CropImg (props) {
      const item = props.item
      const size = props.size || 84
      const src = api(API + '/media?path=' + encodeURIComponent(item.file))
      const crop = item.crop
      const rotation = (((Number(item.rotation) || 0) % 360) + 360) % 360
      const box = { borderRadius: 8, border: BORDER, background: 'var(--hero-content, #fff)' }
      // 有 L2 题图就直接用（已经是裁好的小图），缩略图优先
      if (item.l2) {
        const l2src = api(API + '/media?path=' + encodeURIComponent(item.l2))
        if (size <= 120 && item.thumb) {
          return h('img', {
            src: api(API + '/media?path=' + encodeURIComponent(item.thumb)),
            alt: item.id, loading: 'lazy',
            style: { ...box, width: size, height: size, objectFit: 'cover' },
          })
        }
        return h('img', {
          src: l2src, alt: item.id, loading: 'lazy',
          style: { ...box, maxWidth: size, maxHeight: size, objectFit: 'contain', background: 'var(--hero-content, #fff)' },
        })
      }
      // 整页缩略图支持 90° 旋转（横拍/倒拍摆正）；裁题区是原图坐标，不跟着转
      if (!crop || !item.width || !item.height) {
        const naturalW = item.width || size
        const naturalH = item.height || size
        const quarter = rotation === 90 || rotation === 270
        // 旋转 90/270 后，显示框的宽高互换
        const dispW = quarter ? naturalH : naturalW
        const dispH = quarter ? naturalW : naturalH
        const scale = Math.min(size / dispW, size / dispH)
        const boxW = Math.max(1, Math.round(dispW * scale))
        const boxH = Math.max(1, Math.round(dispH * scale))
        if (rotation === 0 || item.width === null || item.width === undefined) {
          return h('img', {
            src, alt: item.id, loading: 'lazy',
            style: { ...box, width: size, height: size, objectFit: 'cover' },
          })
        }
        return h('div', { style: { ...box, width: boxW, height: boxH, overflow: 'hidden', position: 'relative', display: 'grid', placeItems: 'center' } },
          h('img', {
            src, alt: item.id, loading: 'lazy',
            style: {
              width: Math.round(naturalW * scale), height: Math.round(naturalH * scale),
              maxWidth: 'none', maxHeight: 'none',
              transform: 'rotate(' + rotation + 'deg)', transformOrigin: 'center',
            },
          }))
      }
      const scale = Math.min(size / (crop.w * item.width), size / (crop.h * item.height))
      const boxW = Math.max(1, Math.round(crop.w * item.width * scale))
      const boxH = Math.max(1, Math.round(crop.h * item.height * scale))
      return h('div', { style: { ...box, width: boxW, height: boxH, overflow: 'hidden', position: 'relative' } },
        h('img', {
          src, alt: item.id, loading: 'lazy',
          style: {
            position: 'absolute',
            left: -Math.round(crop.x * item.width * scale),
            top: -Math.round(crop.y * item.height * scale),
            width: Math.round(item.width * scale),
            height: Math.round(item.height * scale),
            maxWidth: 'none', maxHeight: 'none',
          },
        }))
    }

