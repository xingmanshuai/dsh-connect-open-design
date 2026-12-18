// dsh-connect-open-design — browser half.
// 1) A floating pill in shell.overlay (top-right): active account + 5h quota,
//    with an interactive hover card.
// 2) A Settings → OpenDesign section: account cards, quota bars, add/remove account.
window.__ModuleLoader__.load({
  id: 'dsh-connect-open-design',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const SECTION_ID = 'dsh-connect-open-design'
    const DRAG_KEY = 'dsh-connect-open-design:pill-offset'

    function endpoint(pathname) {
      return new URL(pathname.replace(/^\//, ''), document.baseURI).toString()
    }

    function toNum(value) {
      const n = Number(value)
      return Number.isFinite(n) ? n : 0
    }

    function num(value) {
      const n = Number(value)
      return Number.isFinite(n) ? n.toLocaleString('en-US') : String(value ?? '—')
    }

    function pctUsed(w) {
      const limit = toNum(w?.limitCredits)
      return limit > 0 ? Math.max(0, Math.min(100, (toNum(w?.usedCredits) / limit) * 100)) : 0
    }

    function formatTime(iso) {
      if (!iso) return '未开始'
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return '—'
      const now = new Date()
      const pad = (v) => String(v).padStart(2, '0')
      const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
      if (d.toDateString() === now.toDateString()) return hm
      if (d.getFullYear() === now.getFullYear()) return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hm}`
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hm}`
    }

    function formatCountdown(iso) {
      if (!iso) return ''
      const ms = new Date(iso).getTime() - Date.now()
      if (!Number.isFinite(ms)) return ''
      if (ms <= 0) return '即将重置'
      const mins = Math.floor(ms / 60000)
      const d = Math.floor(mins / 1440)
      const hh = Math.floor((mins % 1440) / 60)
      const mm = mins % 60
      if (d > 0) return `${d}d${hh}h 后重置`
      if (hh > 0) return `${hh}h${mm}m 后重置`
      if (mm > 0) return `${mm}m 后重置`
      return '不到 1 分钟重置'
    }

    function pickWindow(quota, seconds) {
      if (!quota || !Array.isArray(quota.windows)) return null
      return quota.windows.find((w) => Number(w.durationSeconds) === seconds) || null
    }

    const WINDOWS = [
      { seconds: 18000, title: '5 小时额度' },
      { seconds: 604800, title: '7 天额度' },
    ]

    const PILL_STYLE = {
      position: 'fixed', top: 60, right: 16, zIndex: 9998, pointerEvents: 'auto',
      display: 'inline-flex', alignItems: 'center', gap: 10,
      padding: '4px 10px', borderRadius: 999,
      background: 'var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1, rgba(30,30,30,0.85)))',
      color: 'var(--dsw-alias-label-primary, inherit)',
      border: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.35))',
      boxShadow: '0 4px 14px rgba(0,0,0,0.18)',
      fontSize: 11, lineHeight: 1.4, whiteSpace: 'nowrap', outline: 'none', cursor: 'grab',
      touchAction: 'none', userSelect: 'none',
    }

    const DRAG_PAD = 8
    function clampDrag(x, y, base, vw, vh) {
      const minX = DRAG_PAD - base.left
      const maxX = Math.max(minX, vw - DRAG_PAD - base.left - base.width)
      const minY = DRAG_PAD - base.top
      const maxY = Math.max(minY, vh - DRAG_PAD - base.top - base.height)
      return {
        x: Math.min(Math.max(x, minX), maxX),
        y: Math.min(Math.max(y, minY), maxY),
      }
    }

    const BTN = {
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4,
      height: 28, padding: '0 12px', borderRadius: 8, font: 'inherit', fontSize: 12, cursor: 'pointer',
      color: 'var(--dsw-alias-label-primary, inherit)',
      background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.15))',
      border: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.35))',
    }
    const BTN_DISABLED = Object.assign({}, BTN, { opacity: 0.55, cursor: 'default' })
    const LINK_BTN = {
      background: 'none', border: 'none', padding: 0, font: 'inherit', fontSize: 12,
      color: 'var(--dsw-alias-brand-primary, #3b82f6)', cursor: 'pointer', textDecoration: 'underline',
    }
    const CARD_BORDER = '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.3))'
    const ERROR_COLOR = 'var(--dsw-alias-state-error-primary, #d9534f)'

    function toneColor(w) {
      if (!w) return null
      const limit = toNum(w.limitCredits)
      if (limit <= 0) return null
      const remainPct = (toNum(w.remainingCredits) / limit) * 100
      if (remainPct <= 10 || toNum(w.remainingCredits) <= 0) return ERROR_COLOR
      if (remainPct <= 30) return 'var(--dsw-alias-state-warn-primary, #d98600)'
      return 'var(--dsw-alias-brand-primary, #3b82f6)'
    }

    function WindowBlock({ w, title }) {
      if (!w) return null
      const used = pctUsed(w)
      const fill = toneColor(w) || 'var(--dsw-alias-brand-primary, #3b82f6)'
      return h('div', { style: { marginTop: 8 } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 12 } },
          h('strong', null, title),
          h('span', { style: { opacity: 0.75 } }, `剩 ${(100 - used).toFixed(1)}%`)),
        h('div', { style: { marginTop: 3 } },
          `剩余 ${num(w.remainingCredits)} / ${num(w.limitCredits)} credits`),
        h('div', {
          role: 'progressbar',
          'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(used),
          style: { height: 4, marginTop: 4, borderRadius: 2, overflow: 'hidden', background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.25))' },
        }, h('div', { style: { height: '100%', width: `${used}%`, background: fill } })),
        h('div', { style: { marginTop: 3, opacity: 0.75, fontSize: 11 } },
          `已用 ${num(w.usedCredits)} · 窗口 ${formatTime(w.windowStart)} → ${formatTime(w.resetsAt)} · ${formatCountdown(w.resetsAt)}`))
    }

    function OpenDesignIcon(props) {
      const size = typeof props?.size === 'number' ? props.size : 20
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true, style: { display: 'block' } },
        h('rect', { x: 3, y: 3, width: 18, height: 18, rx: 5, fill: 'currentColor', opacity: 0.16 }),
        h('path', { d: 'M8 16V8h4a4 4 0 0 1 0 8H8', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }


    const ALERT_KEY = 'dsh-connect-open-design:quota-alerts'

    function quotaAlert(state) {
      try {
        const q = state?.quota || state?.accounts?.find((a) => a.id === state.active)?.quota
        const five = pickWindow(q, 18000)
        if (!five) return null
        const limit = toNum(five.limitCredits)
        const remain = toNum(five.remainingCredits)
        if (!limit) return null
        const pct = (remain / limit) * 100
        if (pct > 10) return null
        const level = remain <= 0 ? 'empty' : 'low'
        const key = `${state.active}|${five.resetsAt || five.windowStart || ''}`
        const seen = JSON.parse(localStorage.getItem(ALERT_KEY) || '{}')
        if (seen[key] === level) return null
        seen[key] = level
        localStorage.setItem(ALERT_KEY, JSON.stringify(seen))
        const reset = formatTime(five.resetsAt)
        const text = level === 'empty'
          ? `OpenDesign 5h 额度已用完（${state.active}）· ${reset} 重置${state.autoSwitch === false ? '；可在 设置 → OpenDesign 切换账号' : '；自动换号已开启'}`
          : `OpenDesign 5h 额度快用完：剩余 ${num(remain)} / ${num(limit)}（${pct.toFixed(0)}%）· ${reset} 重置`
        return { text, level }
      } catch {
        return null
      }
    }

    function HistorySparkline({ samples }) {
      const cutoff = Date.now() - 24 * 3600 * 1000
      const data = (Array.isArray(samples) ? samples : []).filter((s) => s && s.fiveLimit > 0 && s.fiveRemaining != null && s.t >= cutoff)
      if (data.length < 2) return null
      const chartW = 360
      const chartH = 34
      const points = data.map((s, i) => {
        const x = (i / (data.length - 1)) * chartW
        const ratio = Math.max(0, Math.min(1, s.fiveRemaining / s.fiveLimit))
        const y = chartH - ratio * chartH
        return `${x.toFixed(1)},${y.toFixed(1)}`
      }).join(' ')
      return h('div', { style: { marginTop: 8, paddingTop: 8, borderTop: CARD_BORDER } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: 11, opacity: 0.75, marginBottom: 2 } },
          h('span', null, '5h 剩余 · 近 24 小时'),
          h('span', null, `${data.length} 个采样点`)),
        h('svg', { viewBox: `0 0 ${chartW} ${chartH}`, preserveAspectRatio: 'none', style: { display: 'block', width: '100%', height: chartH } },
          h('polyline', { fill: 'none', stroke: 'var(--dsw-alias-brand-primary, #3b82f6)', strokeWidth: 1.5, strokeLinejoin: 'round', strokeLinecap: 'round', points })))
    }

    function QuotaCapsule() {
      const [state, setState] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [loginBusy, setLoginBusy] = React.useState(null)
      const [loginError, setLoginError] = React.useState(null)
      const [error, setError] = React.useState(null)
      const [hover, setHover] = React.useState(false)
      const [pos, setPos] = React.useState(null)
      const [drag, setDrag] = React.useState(() => {
        try {
          const v = JSON.parse(localStorage.getItem(DRAG_KEY) || 'null')
          return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: v.x, y: v.y } : { x: 0, y: 0 }
        } catch { return { x: 0, y: 0 } }
      })
      const [toast, setToast] = React.useState(null)
      const [, setTick] = React.useState(0)
      const [history, setHistory] = React.useState([])
      const anchorRef = React.useRef(null)
      const closeTimer = React.useRef(null)
      const dragRef = React.useRef(null)
      const hasState = state !== null
      const logins = Array.isArray(state?.logins) ? state.logins : []

      const load = React.useCallback(async () => {
        try {
          const res = await fetch(endpoint('plugins/dsh-connect-open-design/state'), { cache: 'no-store' })
          const data = await res.json()
          if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`)
          setState(data)
          setError(null)
          const alert = quotaAlert(data)
          if (alert) setToast(alert)
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e))
        }
      }, [])

      React.useEffect(() => {
        void load()
        const timer = setInterval(() => { void load() }, 60000)
        return () => { clearInterval(timer) }
      }, [load])

      React.useEffect(() => {
        if (!logins.length) return undefined
        const timer = setInterval(() => { void load() }, 2000)
        return () => { clearInterval(timer) }
      }, [logins.length, load])

      React.useEffect(() => {
        const timer = setInterval(() => setTick((v) => v + 1), 30000)
        return () => clearInterval(timer)
      }, [])

      React.useEffect(() => {
        if (!hover || !state?.active) return undefined
        let cancelled = false
        fetch(`${endpoint('plugins/dsh-connect-open-design/history')}?id=${encodeURIComponent(state.active)}`, { cache: 'no-store' })
          .then((r) => r.json())
          .then((d) => { if (!cancelled) setHistory(Array.isArray(d?.samples) ? d.samples : []) })
          .catch(() => { if (!cancelled) setHistory([]) })
        return () => { cancelled = true }
      }, [hover, state?.active])

      React.useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current) }, [])

      React.useEffect(() => {
        if (!toast) return undefined
        const timer = setTimeout(() => setToast(null), 12000)
        return () => clearTimeout(timer)
      }, [toast])

      React.useEffect(() => {
        if (!hover) return undefined
        const place = () => {
          const r = anchorRef.current?.getBoundingClientRect()
          if (!r) return
          const width = Math.min(390, window.innerWidth - 16)
          const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
          if (r.top > window.innerHeight / 2) setPos({ left, width, bottom: Math.max(8, window.innerHeight - r.top + 8) })
          else setPos({ left, width, top: r.bottom + 8 })
        }
        place()
        window.addEventListener('resize', place)
        return () => { window.removeEventListener('resize', place) }
      }, [hover, drag.x, drag.y])

      React.useLayoutEffect(() => {
        if (!hasState) return undefined
        const clampToViewport = () => {
          const el = anchorRef.current
          if (!el) return
          setDrag((d) => {
            const rect = el.getBoundingClientRect()
            const base = { left: rect.left - d.x, top: rect.top - d.y, width: rect.width, height: rect.height }
            const next = clampDrag(d.x, d.y, base, window.innerWidth, window.innerHeight)
            if (next.x === d.x && next.y === d.y) return d
            try { localStorage.setItem(DRAG_KEY, JSON.stringify(next)) } catch {}
            return next
          })
        }
        clampToViewport()
        window.addEventListener('resize', clampToViewport)
        return () => { window.removeEventListener('resize', clampToViewport) }
      }, [hasState])

      React.useEffect(() => {
        const onMove = (e) => {
          const d = dragRef.current
          if (!d || (e.pointerId != null && d.pointerId != null && e.pointerId !== d.pointerId)) return
          const dx = e.clientX - d.sx
          const dy = e.clientY - d.sy
          if (!d.moved) {
            if (Math.abs(dx) + Math.abs(dy) <= 3) return
            d.moved = true
            setHover(false)
          }
          const next = clampDrag(d.x0 + dx, d.y0 + dy, d.base, window.innerWidth, window.innerHeight)
          if (next.x === d.x && next.y === d.y) return
          d.x = next.x
          d.y = next.y
          setDrag(next)
        }
        const onUp = (e) => {
          const d = dragRef.current
          if (!d) return
          if (e && e.pointerId != null && d.pointerId != null && e.pointerId !== d.pointerId) return
          dragRef.current = null
          try { d.captureEl?.releasePointerCapture?.(d.pointerId) } catch {}
          if (d.moved) { try { localStorage.setItem(DRAG_KEY, JSON.stringify({ x: d.x, y: d.y })) } catch {} }
        }
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
        window.addEventListener('pointercancel', onUp)
        return () => {
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onUp)
          window.removeEventListener('pointercancel', onUp)
        }
      }, [])

      function openHover() {
        if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null }
        setHover(true)
      }
      function scheduleClose() {
        if (closeTimer.current) clearTimeout(closeTimer.current)
        closeTimer.current = setTimeout(() => { setHover(false); closeTimer.current = null }, 250)
      }

      async function switchTo(id) {
        if (!state || busy || id === state.active) return
        setBusy(true)
        try {
          const res = await fetch(`${endpoint('plugins/dsh-connect-open-design/switch')}?id=${encodeURIComponent(id)}`, { method: 'POST' })
          const data = await res.json()
          if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`)
          setState(data)
          setError(null)
          const alert = quotaAlert(data)
          if (alert) setToast(alert)
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e))
        } finally {
          setBusy(false)
        }
      }

      async function refreshAll() {
        if (busy) return
        setBusy(true)
        try {
          const res = await fetch(endpoint('plugins/dsh-connect-open-design/refresh'), { method: 'POST' })
          const data = await res.json()
          if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`)
          setState(data)
          setError(null)
          const alert = quotaAlert(data)
          if (alert) setToast(alert)
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e))
        } finally {
          setBusy(false)
        }
      }

      async function startBrowserLogin() {
        if (busy || loginBusy) return
        setLoginBusy('start')
        setLoginError(null)
        try {
          const res = await fetch(endpoint('plugins/dsh-connect-open-design/login-start'), { method: 'POST' })
          const data = await res.json()
          if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`)
          await load()
        } catch (e) {
          setLoginError(e instanceof Error ? e.message : String(e))
        } finally {
          setLoginBusy(null)
        }
      }

      async function cancelBrowserLogin(id) {
        if (loginBusy) return
        setLoginBusy(id)
        setLoginError(null)
        try {
          const res = await fetch(`${endpoint('plugins/dsh-connect-open-design/login-cancel')}?id=${encodeURIComponent(id)}`, { method: 'POST' })
          const data = await res.json()
          if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`)
          await load()
        } catch (e) {
          setLoginError(e instanceof Error ? e.message : String(e))
        } finally {
          setLoginBusy(null)
        }
      }

      async function deleteAccount(id) {
        if (busy) return
        if (!window.confirm(`删除账号 ${id}？会把它移到 ~/.dsh/open-design/removed/。`)) return
        setBusy(true)
        try {
          const res = await fetch(`${endpoint('plugins/dsh-connect-open-design/remove-account')}?id=${encodeURIComponent(id)}`, { method: 'POST' })
          const data = await res.json()
          if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`)
          setState(data)
          setError(null)
          const alert = quotaAlert(data)
          if (alert) setToast(alert)
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e))
        } finally {
          setBusy(false)
        }
      }

      function onPointerDown(e) {
        if (e.button !== 0) return
        if (e.target && typeof e.target.closest === 'function' && e.target.closest('button')) return
        const el = e.currentTarget
        const rect = el.getBoundingClientRect()
        dragRef.current = {
          sx: e.clientX, sy: e.clientY,
          x0: drag.x, y0: drag.y,
          x: drag.x, y: drag.y,
          base: { left: rect.left - drag.x, top: rect.top - drag.y, width: rect.width, height: rect.height },
          moved: false, pointerId: e.pointerId, captureEl: el,
        }
        try { el.setPointerCapture?.(e.pointerId) } catch {}
      }

      if (error && !state) {
        return h('span', { style: PILL_STYLE }, `OpenDesign 额度不可用: ${error}`)
      }
      if (!state) return h('span', { style: PILL_STYLE }, 'OpenDesign …')

      const active = state.accounts?.find((a) => a.id === state.active)
      const quota = state.quota || active?.quota || null
      const five = pickWindow(quota, 18000)
      const week = pickWindow(quota, 604800)
      const name = active?.name || state.active || '—'
      const accounts = Array.isArray(state.accounts) ? state.accounts : []
      const canSwitch = accounts.length > 1
      const tone = toneColor(five)

      const items = []
      if (canSwitch) {
        items.push(h('button', {
          key: 'account', type: 'button',
          onClick: () => { const idx = accounts.findIndex((a) => a.id === state.active); const next = accounts[(idx + 1) % accounts.length]; void switchTo(next.id) },
          disabled: busy,
          title: '点击切换 OpenDesign 账号',
          style: { background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'inherit', cursor: busy ? 'default' : 'pointer', textDecoration: 'underline dotted', textUnderlineOffset: 2 },
        }, `OpenDesign · ${name}${busy ? ' …' : ' ⇄'}`))
      } else {
        items.push(h('span', { key: 'account' }, `OpenDesign · ${name}`))
      }

      if (five) {
        items.push(h('span', { key: 'five', style: { display: 'inline-flex', alignItems: 'center', gap: 5 } },
          tone ? h('span', { style: { color: tone, fontSize: 10 } }, '●') : null,
          `5h 剩余 ${num(five.remainingCredits)}/${num(five.limitCredits)} · ${formatCountdown(five.resetsAt)}`))
      } else if (quota?.error) {
        items.push(h('span', { key: 'err', style: { opacity: 0.65 } }, `额度获取失败: ${quota.error}`))
      } else if (quota && quota.tier == null && !(quota.windows?.length)) {
        items.push(h('span', { key: 'none', style: { opacity: 0.75 } }, `未订阅 Coding Plan${quota.balanceUsd != null ? ` · 钱包 $${quota.balanceUsd}` : ''}`))
      } else {
        items.push(h('span', { key: 'none', style: { opacity: 0.65 } }, '无 5h 额度窗口'))
      }

      const caption = [
        `OpenDesign · ${name}`,
        five ? `5h 剩余 ${num(five.remainingCredits)}/${num(five.limitCredits)}` : '',
        week ? `7d 剩余 ${num(week.remainingCredits)}/${num(week.limitCredits)}` : '',
        quota?.tier ? `Coding Plan ${quota.tier}` : '',
        '悬停查看详情，可拖动',
      ].filter(Boolean).join(' · ')

      const wrapper = h('span', {
        ref: anchorRef,
        tabIndex: 0,
        role: 'group',
        'aria-label': caption,
        onMouseEnter: openHover,
        onMouseLeave: scheduleClose,
        onFocus: openHover,
        onBlur: scheduleClose,
        onKeyDown: (e) => { if (e.key === 'Escape') setHover(false) },
        onPointerDown,
        style: Object.assign({}, PILL_STYLE, {
          borderColor: tone && five ? tone : PILL_STYLE.borderColor,
          transform: `translate(${drag.x}px, ${drag.y}px)`,
          cursor: 'grab',
        }),
      }, ...items)

      let overlay = null
      if (hover && pos) {
        const card = h('div', {
          onMouseEnter: openHover,
          onMouseLeave: scheduleClose,
          style: Object.assign({
            position: 'fixed', left: pos.left, width: pos.width, zIndex: 10000, pointerEvents: 'auto',
            boxSizing: 'border-box', padding: '12px 14px', borderRadius: 12, textAlign: 'left',
            background: 'var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1, #222))',
            color: 'var(--dsw-alias-label-primary, inherit)',
            border: CARD_BORDER,
            boxShadow: '0 12px 32px rgba(0,0,0,0.24)',
            fontFamily: 'inherit', fontSize: 12, lineHeight: 1.55, whiteSpace: 'normal',
          }, pos.top !== undefined ? { top: pos.top } : { bottom: pos.bottom }),
        },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 } },
          h('strong', { style: { fontSize: 13 } }, 'OpenDesign'),
          h('span', { style: { opacity: 0.75 } }, quota?.tier ? `Coding Plan · ${quota.tier}` : 'Coding Plan')),
        active ? h('div', { style: { marginTop: 2, opacity: 0.85 } }, [active.name, active.email].filter(Boolean).join(' · ')) : null,
        active?.workspaceName ? h('div', { style: { opacity: 0.65, fontSize: 11 } }, `Workspace: ${active.workspaceName}`) : null,
        quota?.error ? h('div', { style: { marginTop: 6, color: ERROR_COLOR } }, `额度获取失败: ${quota.error}`) : null,
        quota && quota.tier == null && !(quota.windows?.length) && !quota.error
          ? h('div', { style: { marginTop: 6, opacity: 0.8 } }, `此账号未订阅 Coding Plan${quota.balanceUsd != null ? ` · 钱包 $${quota.balanceUsd}` : ''}`)
          : null,
        quota && !quota.error ? WINDOWS.map(({ seconds, title }) => h(WindowBlock, { key: seconds, w: pickWindow(quota, seconds), title })) : null,
        quota && !quota.error ? h('div', { style: { marginTop: 8, opacity: 0.75, fontSize: 11 } },
          [
            quota.balanceUsd != null ? `钱包 $${quota.balanceUsd}` : '',
            quota.generatedAt ? `更新于 ${formatTime(quota.generatedAt)}` : '',
          ].filter(Boolean).join(' · ')) : null,
        h(HistorySparkline, { samples: history }),
        accounts.length > 1 ? h('div', { style: { marginTop: 8, paddingTop: 8, borderTop: CARD_BORDER } },
          h('div', { style: { opacity: 0.75, fontSize: 11, marginBottom: 2 } }, '全部账号（点击切换）'),
          ...accounts.map((a) => {
            const w5 = pickWindow(a.quota, 18000)
            const isActive = a.id === state.active
            return h('div', { key: a.id, style: { display: 'flex', alignItems: 'center', gap: 6 } },
              h('button', {
                type: 'button', disabled: busy || isActive,
                onClick: () => { void switchTo(a.id) },
                style: {
                  flex: 1, display: 'flex', justifyContent: 'space-between', gap: 10, textAlign: 'left',
                  background: 'none', border: 'none', padding: '2px 0', font: 'inherit', fontSize: 12,
                  color: 'inherit', cursor: isActive ? 'default' : 'pointer', opacity: isActive ? 1 : 0.8,
                },
              },
                h('span', null, `${isActive ? '● ' : '○ '}${a.name || a.id}`),
                h('span', null, w5 ? `5h 剩 ${num(w5.remainingCredits)}/${num(w5.limitCredits)}` : (a.error || a.quota?.error || (a.quota ? '未订阅' : '—')))),
              a.id !== 'default'
                ? h('button', { type: 'button', disabled: busy, onClick: () => { void deleteAccount(a.id) }, title: '删除这个账号', style: Object.assign({}, LINK_BTN, { color: ERROR_COLOR, fontSize: 11 }) }, '删除')
                : null)
          })) : null,
        h('div', { style: { marginTop: 8, paddingTop: 8, borderTop: CARD_BORDER, display: 'flex', flexDirection: 'column', gap: 6 } },
          ...logins.map((l) => h('div', {
            key: l.id,
            style: { display: 'flex', flexDirection: 'column', gap: 4, padding: '6px 8px', borderRadius: 8, background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.12))' },
          },
            h('div', { style: { fontWeight: 600, fontSize: 12 } }, `等待浏览器登录 · ${l.id}`),
            l.url
              ? h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', style: { color: 'var(--dsw-alias-brand-primary, #3b82f6)', wordBreak: 'break-all', fontSize: 11 } }, l.url)
              : h('div', { style: { opacity: 0.65, fontSize: 11 } }, '正在生成登录链接…'),
            l.code ? h('div', { style: { fontSize: 11 } }, 'Code: ', h('code', { style: { userSelect: 'all' } }, l.code)) : null,
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 10 } },
              l.url ? h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', style: Object.assign({}, LINK_BTN, { textDecoration: 'none' }) }, '在浏览器打开') : null,
              h('button', {
                type: 'button', disabled: !!loginBusy,
                onClick: () => { void cancelBrowserLogin(l.id) },
                style: Object.assign({}, LINK_BTN, { opacity: loginBusy ? 0.55 : 1 }),
              }, loginBusy === l.id ? '取消中…' : '取消登录')))),
          loginError ? h('div', { style: { color: ERROR_COLOR, fontSize: 11, whiteSpace: 'pre-wrap' } }, loginError) : null,
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 } },
            logins.length === 0
              ? h('button', {
                type: 'button', disabled: busy || !!loginBusy, title: '用浏览器登录另一个 OpenDesign / Vela 账号',
                onClick: () => { void startBrowserLogin() },
                style: Object.assign({}, LINK_BTN, { opacity: busy || loginBusy ? 0.55 : 1 }),
              }, loginBusy === 'start' ? '正在生成登录链接…' : '添加账号（浏览器登录）')
              : h('span', { style: { opacity: 0.55, fontSize: 11 } }, '登录完成后自动出现在账号列表'),
            h('button', {
              type: 'button', disabled: busy || !!loginBusy,
              onClick: () => { void refreshAll() },
              style: Object.assign({}, LINK_BTN, { opacity: busy || loginBusy ? 0.55 : 1 }),
            }, busy ? '刷新中…' : '刷新')),
          h('div', { style: { opacity: 0.55, fontSize: 11 } }, '设置 → OpenDesign 可管理账号')))
        if (ReactDOM && typeof ReactDOM.createPortal === 'function') overlay = ReactDOM.createPortal(card, document.body)
      }

      const toastNode = toast ? h('div', {
        role: 'status',
        onClick: () => setToast(null),
        style: {
          position: 'fixed', top: 104, left: '50%', transform: 'translateX(-50%)', zIndex: 10001,
          maxWidth: 'min(620px, 90vw)', padding: '10px 16px', borderRadius: 12,
          border: `1px solid ${toast.level === 'empty' ? ERROR_COLOR : 'var(--dsw-alias-state-warn-primary, #d98600)'}`,
          background: 'var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1, #222))',
          color: 'var(--dsw-alias-label-primary, inherit)',
          boxShadow: '0 10px 28px rgba(0,0,0,0.22)', fontSize: 12, lineHeight: 1.5, cursor: 'pointer',
        },
      }, toast.text) : null

      return h(React.Fragment, null, wrapper, overlay, toastNode)
    }

    function SettingsPage() {
      const [state, setState] = React.useState(null)
      const [error, setError] = React.useState(null)
      const [busy, setBusy] = React.useState(null)
      const [, setTick] = React.useState(0)

      const load = React.useCallback(async () => {
        try {
          const res = await fetch(endpoint('plugins/dsh-connect-open-design/state'), { cache: 'no-store' })
          const data = await res.json()
          if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`)
          setState(data)
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e))
        }
      }, [])

      React.useEffect(() => {
        void load()
        const timer = setInterval(() => { void load() }, 5000)
        return () => { clearInterval(timer) }
      }, [load])

      React.useEffect(() => {
        const timer = setInterval(() => setTick((v) => v + 1), 30000)
        return () => clearInterval(timer)
      }, [])

      async function post(pathname, query) {
        const res = await fetch(endpoint(pathname) + (query ? `?${query}` : ''), { method: 'POST' })
        const data = await res.json()
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`)
        return data
      }

      async function run(label, fn) {
        setBusy(label)
        setError(null)
        try {
          const data = await fn()
          if (data && Array.isArray(data.accounts)) setState(data)
          else await load()
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e))
        } finally { setBusy(null) }
      }

      const doSwitch = (id) => run(`switch:${id}`, () => post('plugins/dsh-connect-open-design/switch', `id=${encodeURIComponent(id)}`))
      const doRefresh = () => run('refresh', () => post('plugins/dsh-connect-open-design/refresh'))
      const doAdd = () => run('login', () => post('plugins/dsh-connect-open-design/login-start'))
      const doCancel = (id) => run(`cancel:${id}`, () => post('plugins/dsh-connect-open-design/login-cancel', `id=${encodeURIComponent(id)}`))
      const doRemove = (id) => {
        if (!window.confirm(`移除账号 ${id}？会把它移到 ~/.dsh/open-design/removed/。`)) return
        void run(`remove:${id}`, () => post('plugins/dsh-connect-open-design/remove-account', `id=${encodeURIComponent(id)}`))
      }

      const accounts = state?.accounts || []
      const logins = state?.logins || []

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 18, padding: '4px 0 28px', fontSize: 13, lineHeight: 1.6, color: 'var(--dsw-alias-label-primary, inherit)' } },
        h('div', null,
          h('h2', { style: { margin: 0, fontSize: 18, fontWeight: 600 } }, 'OpenDesign'),
          h('p', { style: { margin: '2px 0 0', opacity: 0.7 } }, 'OpenDesign API 模型 provider · 多账号 · Coding Plan 5 小时额度')),
        error ? h('div', { style: { color: ERROR_COLOR, fontSize: 12, whiteSpace: 'pre-wrap' } }, error) : null,
        !state ? h('div', { style: { opacity: 0.65 } }, '加载中…') : null,
        state ? h('label', { style: { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' } },
          h('input', {
            type: 'checkbox', checked: state.autoSwitch !== false, disabled: !!busy,
            onChange: (e) => { void run('auto-switch', () => post('plugins/dsh-connect-open-design/auto-switch', `enabled=${e.target.checked ? '1' : '0'}`)) },
          }),
          h('span', null, '5h 额度用尽时自动切换到下一个有额度的账号')) : null,
        state ? h('section', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
            h('h3', { style: { margin: 0, fontSize: 14, fontWeight: 600 } }, `账号（${accounts.length}）`),
            h('button', { type: 'button', onClick: () => { void doRefresh() }, disabled: !!busy, style: busy ? BTN_DISABLED : BTN }, busy === 'refresh' ? '刷新中…' : '刷新额度')),
          ...accounts.map((a) => {
            const isActive = a.id === state.active
            const w5 = pickWindow(a.quota, 18000)
            const w7 = pickWindow(a.quota, 604800)
            return h('div', { key: a.id, style: { border: CARD_BORDER, borderRadius: 12, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 4 } },
              h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 } },
                h('strong', { style: { fontSize: 14 } }, a.name || a.id),
                h('span', { style: { opacity: 0.7 } }, a.email || ''),
                isActive ? h('span', { style: { fontSize: 11, padding: '1px 8px', borderRadius: 999, background: 'var(--dsw-alias-brand-primary, #3b82f6)', color: '#fff' } }, '当前') : null,
                h('span', { style: { fontSize: 11, opacity: 0.75 } }, a.quota?.tier ? `Coding Plan · ${a.quota.tier}` : '未订阅 Coding Plan')),
              Array.isArray(a.workspaces) && a.workspaces.length > 1
                ? h('label', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, opacity: 0.85 } },
                    h('span', { style: { opacity: 0.7 } }, 'Workspace'),
                    h('select', {
                      value: a.workspaceId || '', disabled: !!busy,
                      onChange: (e) => { const wid = e.target.value; void run(`workspace:${a.id}`, () => post('plugins/dsh-connect-open-design/set-workspace', `id=${encodeURIComponent(a.id)}&workspaceId=${encodeURIComponent(wid)}`)) },
                      style: { font: 'inherit', fontSize: 12, color: 'inherit', background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.15))', border: CARD_BORDER, borderRadius: 6, padding: '1px 6px' },
                    }, ...a.workspaces.map((w) => h('option', { key: w.id, value: w.id }, `${w.name}${w.isDefault ? '（默认）' : ''}${w.role && w.role !== 'owner' ? ` · ${w.role}` : ''}`))))
                : (a.workspaceName ? h('div', { style: { opacity: 0.65, fontSize: 12 } }, `Workspace · ${a.workspaceName}`) : null),
              a.error ? h('div', { style: { color: ERROR_COLOR, fontSize: 12 } }, a.error) : null,
              a.quota?.error ? h('div', { style: { color: ERROR_COLOR, fontSize: 12 } }, `额度: ${a.quota.error}`) : null,
              a.quota && !a.quota.error ? h(WindowBlock, { w: w5, title: '5 小时额度' }) : null,
              a.quota && !a.quota.error ? h(WindowBlock, { w: w7, title: '7 天额度' }) : null,
              a.quota && !a.quota.error && a.quota.tier == null && !(a.quota.windows?.length)
                ? h('div', { style: { opacity: 0.7, fontSize: 12 } }, `此账号未订阅 Coding Plan${a.quota.balanceUsd != null ? ` · 钱包 $${a.quota.balanceUsd}` : ''}`) : null,
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 } },
                !isActive ? h('button', { type: 'button', onClick: () => { void doSwitch(a.id) }, disabled: !!busy, style: busy ? BTN_DISABLED : BTN }, busy === `switch:${a.id}` ? '切换中…' : '使用此账号') : null,
                h('button', { type: 'button', disabled: !!busy, onClick: () => { const name = window.prompt('账号显示名', a.name || a.id); if (name && name.trim()) void run(`rename:${a.id}`, () => post('plugins/dsh-connect-open-design/rename-account', `id=${encodeURIComponent(a.id)}&name=${encodeURIComponent(name.trim())}`)) }, style: LINK_BTN }, '重命名'),
                a.id !== 'default' ? h('button', { type: 'button', onClick: () => doRemove(a.id), disabled: !!busy, style: Object.assign({}, LINK_BTN, { color: ERROR_COLOR }) }, '删除账号') : h('span', { style: { opacity: 0.45, fontSize: 11 } }, '默认账号不可删除'),
                a.quota?.balanceUsd != null ? h('span', { style: { marginLeft: 'auto', opacity: 0.6, fontSize: 11 } }, `钱包 $${a.quota.balanceUsd}`) : null))
          })) : null,
        state ? h('section', { style: { border: CARD_BORDER, borderRadius: 12, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 } },
          h('h3', { style: { margin: 0, fontSize: 14, fontWeight: 600 } }, '添加账号'),
          h('div', { style: { opacity: 0.7, fontSize: 12 } }, '用 Open Design 的 vela 登录流程在浏览器里登录另一个 Vela 账号。登录态放在独立目录，不影响当前账号。'),
          ...logins.map((l) => h('div', { key: l.id, style: { display: 'flex', flexDirection: 'column', gap: 4, padding: '8px 10px', borderRadius: 8, background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.12))' } },
            h('div', { style: { fontWeight: 600 } }, `等待浏览器登录 · ${l.id}`),
            l.url ? h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', style: { color: 'var(--dsw-alias-brand-primary, #3b82f6)', wordBreak: 'break-all', fontSize: 12 } }, l.url) : h('div', { style: { opacity: 0.65 } }, '正在生成登录链接…'),
            l.code ? h('div', null, 'Code: ', h('code', { style: { userSelect: 'all' } }, l.code)) : null,
            h('div', { style: { display: 'flex', gap: 10, alignItems: 'center' } },
              l.url ? h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', style: Object.assign({}, BTN, { textDecoration: 'none' }) }, '在浏览器打开') : null,
              h('button', { type: 'button', onClick: () => { void doCancel(l.id) }, disabled: !!busy, style: LINK_BTN }, '取消登录')))),
          logins.length === 0 ? h('div', null,
            h('button', { type: 'button', onClick: () => { void doAdd() }, disabled: !!busy, style: busy === 'login' ? BTN_DISABLED : BTN }, busy === 'login' ? '正在生成登录链接…' : '添加账号（浏览器登录）')) : null,
          h('div', { style: { opacity: 0.55, fontSize: 11 } }, '登录完成后账号会自动出现在上面的列表（约 5 秒内轮询）。')) : null,
        state ? h('div', { style: { opacity: 0.55, fontSize: 11 } }, `账号表: ~/.dsh/open-design/accounts.json · 模型目录 ${state.models ?? '?'} 个 · 额度来自 Vela Coding Plan preflight · 每 5 秒刷新`) : null)
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'dsh-connect-open-design-quota',
          order: 30,
          label: 'OpenDesign 额度',
        }, QuotaCapsule))
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: SECTION_ID,
          order: 40,
          label: 'OpenDesign',
        }, SettingsPage))
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: SECTION_ID,
          order: 40,
          label: 'OpenDesign',
        }, OpenDesignIcon))
      },
    }
  },
})
