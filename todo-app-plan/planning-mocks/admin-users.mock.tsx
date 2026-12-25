import { useEffect, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { defineMock } from '@planning/kit'
import type { OptionValues, PointAnswers } from '@planning/kit'

// ---------- fake data (all invented) ----------
type Method = 'google' | 'password' | 'magic' | { passkeys: number }
type U = {
  id: string; name: string; email: string; methods: Method[]
  owned: number; member: number; joined: string; seen: string
  quota?: number; admin?: boolean; bannedUntil?: string; newThisWeek?: boolean; me?: boolean
}
const seed: U[] = [
  { id: 'u1', name: 'Ryan Le', email: 'ryan@example.test', methods: ['google', { passkeys: 2 }], owned: 4, member: 2, joined: 'Mar 3, 2026', seen: 'Just now', admin: true, me: true },
  { id: 'u2', name: 'Anna Berg', email: 'anna.berg@example.test', methods: ['google'], owned: 3, member: 4, joined: 'Mar 9, 2026', seen: '2h ago', admin: true },
  { id: 'u3', name: 'Minh Tran', email: 'minh@example.test', methods: ['password', { passkeys: 1 }], owned: 2, member: 1, joined: 'Apr 14, 2026', seen: 'Yesterday' },
  { id: 'u4', name: 'Priya Nair', email: 'priya.nair@example.test', methods: ['magic'], owned: 1, member: 0, joined: 'May 2, 2026', seen: '3 days ago' },
  { id: 'u5', name: 'Tomas Ruiz', email: 'tomas@example.test', methods: ['password'], owned: 0, member: 0, joined: 'Jun 21, 2026', seen: 'Never' },
  { id: 'u6', name: 'Chloe Martin', email: 'chloe.martin@example.test', methods: ['google', 'password'], owned: 2, member: 3, quota: 20, joined: 'Jul 30, 2026', seen: '5 days ago' },
  { id: 'u7', name: 'Dmitri Volkov', email: 'dmitri@example.test', methods: ['password'], owned: 2, member: 1, joined: 'Sep 8, 2026', seen: '3 weeks ago', bannedUntil: 'Dec 20, 2026' },
  { id: 'u8', name: 'Sofia Alvarez', email: 'sofia.a@example.test', methods: ['magic', { passkeys: 1 }], owned: 5, member: 2, joined: 'Nov 17, 2026', seen: '1h ago' },
  { id: 'u9', name: 'Kenji Mori', email: 'kenji@example.test', methods: ['google'], owned: 1, member: 1, joined: 'Nov 28, 2026', seen: 'Today', newThisWeek: true },
  { id: 'u10', name: 'Hana Osei', email: 'hana.osei@example.test', methods: ['password'], owned: 1, member: 0, joined: 'Dec 1, 2026', seen: 'Today', newThisWeek: true },
]

// ---------- styles (tokens from src/client/index.css) ----------
const ink900 = '#0b2a24'
const brand500 = '#14b8a6', brand600 = '#0d9488', brand700 = '#0f766e'
const canvas = '#f4f6f5', line = '#e3e8e6'
const s900 = '#0f172a', s700 = '#334155', s600 = '#475569', s500 = '#64748b', s400 = '#94a3b8', s300 = '#cbd5e1'
const red = '#dc2626'
const sans = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'
const mono = '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace'
const eyebrow: CSSProperties = { fontFamily: mono, fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase' }
const tBtn: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 8, borderRadius: 8, border: `1px solid ${line}`, background: '#fff', padding: '8px 12px', fontFamily: 'inherit', fontSize: 14, color: s900, cursor: 'pointer' }
const ghost: CSSProperties = { border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit' }
const truncate: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const field: CSSProperties = { width: '100%', boxSizing: 'border-box', borderRadius: 8, border: `1px solid ${line}`, padding: '8px 12px', fontSize: 14, fontFamily: 'inherit', outline: 'none', background: '#fff' }
const thStyle: CSSProperties = { ...eyebrow, fontSize: 10, letterSpacing: '0.1em', fontWeight: 500, color: s500, textAlign: 'left', padding: '10px 12px', background: '#f8fafc' }

const P = {
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  search: 'M21 21l-4.35-4.35M11 18a7 7 0 100-14 7 7 0 000 14z',
  ban: 'M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636',
  check: 'M5 13l4 4L19 7',
  trash: 'M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16',
  shield: 'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  logout: 'M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1',
  eye: 'M15 12a3 3 0 11-6 0 3 3 0 016 0zM2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z',
  warn: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  user: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z',
  chevron: 'M19 9l-7 7-7-7',
}
const Ico = ({ d, size = 16, sw = 1.8 }: { d: string; size?: number; sw?: number }) => (
  <svg width={size} height={size} fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
)
const Avatar = ({ name, size = 32 }: { name: string; size?: number }) => (
  <span style={{ width: size, height: size, borderRadius: 99, background: 'rgba(20,184,166,0.1)', color: brand700, fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{name.slice(0, 2).toUpperCase()}</span>
)
const pill = (bg: string, fg: string): CSSProperties => ({ borderRadius: 99, padding: '2px 8px', fontSize: 11, fontWeight: 500, background: bg, color: fg, whiteSpace: 'nowrap', display: 'inline-block' })
const Badge = ({ children, bg, fg }: { children: ReactNode; bg: string; fg: string }) => (
  <span style={{ ...pill(bg, fg), fontFamily: mono, fontSize: 10, letterSpacing: '0.05em', textTransform: 'uppercase' }}>{children}</span>
)
const methodLabel = (m: Method) => (m === 'google' ? 'Google' : m === 'password' ? 'Password' : m === 'magic' ? 'Magic link' : `Passkey ×${m.passkeys}`)
const Methods = ({ list }: { list: Method[] }) => (
  <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 4 }}>
    {list.map((m) => <span key={methodLabel(m)} style={pill('#f1f5f9', s600)}>{methodLabel(m)}</span>)}
  </span>
)
const StatusBadge = ({ u }: { u: U }) =>
  u.bannedUntil ? <Badge bg="#fef2f2" fg={red}>Banned until {u.bannedUntil}</Badge> : <Badge bg="rgba(20,184,166,0.1)" fg={brand600}>Active</Badge>
const AdminBadge = () => <Badge bg="#fffbeb" fg="#b45309">Admin</Badge>

const DEFAULT_QUOTA = 5
type ActionKey = 'setQuota' | 'ban' | 'unban' | 'delete' | 'makeAdmin' | 'removeAdmin' | 'revoke' | 'impersonate'
type Pending = { action: ActionKey; user: U }

const useNarrow = () => {
  const [w, setW] = useState(typeof window === 'undefined' ? 1200 : window.innerWidth)
  useEffect(() => {
    const f = () => setW(window.innerWidth)
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  return w < 640
}

// ---------- stage ----------
const App = ({ v, a }: { v: OptionValues; a: PointAnswers }) => {
  const entry = v.O1 as string
  const stats = v.O2 === 'on'
  const narrowMode = v.O4 as string
  const banMode = v.O5 as string
  const d1 = a.D1 ?? 'role'
  const d2 = a.D2 ?? 'delete-all'
  const d5 = a.D5 ?? 'owned'
  const d6 = a.D6 ?? 'disabled'
  const limitOf = (u: U) => u.quota ?? DEFAULT_QUOTA
  const usedOf = (u: U) => (d5 === 'both' ? u.owned + u.member : u.owned)

  const [users, setUsers] = useState<U[]>(seed)
  const [q, setQ] = useState('')
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [reason, setReason] = useState('')
  const [duration, setDuration] = useState('7')
  const [quotaInput, setQuotaInput] = useState('5')
  const [toast, setToast] = useState('')
  const [preview, setPreview] = useState(false)
  const [acct, setAcct] = useState(false)
  const winNarrow = useNarrow()
  const narrow = preview || winNarrow

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(''), 3000)
    return () => clearTimeout(id)
  }, [toast])

  const shown = users.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q.trim().toLowerCase()))
  const bannedCount = users.filter((u) => u.bannedUntil).length
  const newCount = users.filter((u) => u.newThisWeek).length
  const canRoleChange = d1 === 'role'

  type Item = { key: ActionKey; label: string; icon: string; danger?: boolean; sep?: boolean }
  const itemsFor = (u: U): Item[] => {
    const out: Item[] = []
    if (v.O3c && canRoleChange) out.push(u.admin ? { key: 'removeAdmin', label: 'Remove admin', icon: P.shield } : { key: 'makeAdmin', label: 'Make admin', icon: P.shield })
    if (v.O3d) out.push({ key: 'revoke', label: 'Sign out everywhere', icon: P.logout })
    if (v.O3e) out.push({ key: 'impersonate', label: 'Impersonate', icon: P.eye })
    out.push({ key: 'setQuota', label: 'Set quota…', icon: P.user })
    if (v.O3a) out.push(u.bannedUntil ? { key: 'unban', label: 'Unban', icon: P.check, sep: out.length > 0 } : { key: 'ban', label: 'Ban…', icon: P.ban, danger: true, sep: out.length > 0 })
    if (v.O3b) out.push({ key: 'delete', label: 'Delete user…', icon: P.trash, danger: true, sep: true })
    return out
  }

  const apply = (p: Pending) => {
    const { action, user } = p
    const upd = (f: (u: U) => U) => setUsers((us) => us.map((x) => (x.id === user.id ? f(x) : x)))
    if (action === 'setQuota') {
      const n = Math.max(0, Math.floor(Number(quotaInput)) || 0)
      upd((x) => ({ ...x, quota: n }))
      setToast(`${user.name} can now own ${n} list${n === 1 ? '' : 's'}.`)
    } else if (action === 'ban') {
      const until = banMode === 'simple' || duration === 'forever' ? 'forever' : ({ '1': 'Dec 3, 2026', '7': 'Dec 9, 2026', '30': 'Jan 1, 2027' } as Record<string, string>)[duration]
      upd((x) => ({ ...x, bannedUntil: until }))
      setToast(`${user.name} banned. Their sessions ended.`)
    } else if (action === 'unban') { upd((x) => ({ ...x, bannedUntil: undefined })); setToast(`${user.name} unbanned.`) }
    else if (action === 'delete') { setUsers((us) => us.filter((x) => x.id !== user.id)); setToast(`${user.name} deleted.`) }
    else if (action === 'makeAdmin') { upd((x) => ({ ...x, admin: true })); setToast(`${user.name} is now an admin.`) }
    else if (action === 'removeAdmin') { upd((x) => ({ ...x, admin: false })); setToast(`${user.name} is no longer an admin.`) }
    else if (action === 'revoke') setToast(`${user.name} signed out on every device.`)
    else setToast(`Mock only: would sign you in as ${user.name}.`)
    setPending(null); setReason(''); setDuration('7')
  }
  const choose = (action: ActionKey, user: U) => {
    setMenuFor(null)
    if (action === 'unban' || action === 'revoke' || action === 'impersonate') return apply({ action, user })
    if (action === 'setQuota') setQuotaInput(String(limitOf(user)))
    setPending({ action, user })
  }

  // ----- confirm dialog (mirrors ConfirmDialog.tsx) -----
  const dialogEl = (() => {
    if (!pending) return null
    const { action, user } = pending
    const danger = action === 'ban' || action === 'delete'
    const qn = Number(quotaInput)
    const qOk = quotaInput.trim() !== '' && Number.isInteger(qn) && qn >= 0 && qn <= 1000
    const lists = user.owned
    const deleteBody = d2 === 'delete-all'
      ? <>This permanently deletes {user.name}, all {lists} list{lists === 1 ? '' : 's'} they own (including any shared with others) and every todo in them. Their memberships in other lists are removed. This can’t be undone.</>
      : <>This permanently deletes {user.name} and the lists they own that nobody else is on. Lists shared with others are handed to the longest-standing editor. Their memberships in other lists are removed. This can’t be undone.</>
    const copy: Record<string, { title: string; body: ReactNode; cta: string }> = {
      setQuota: { title: `Set list quota for ${user.name}`, body: <>How many lists they may own. Default is 5. Lists they already own are never deleted.</>, cta: 'Save' },
      ban: { title: `Ban ${user.name}?`, body: banMode === 'full' ? <>They’re signed out right away and can’t sign in until the ban ends.</> : <>They’re signed out right away and can’t sign in again, ever, until you unban them.</>, cta: 'Ban user' },
      delete: { title: `Delete ${user.name}?`, body: deleteBody, cta: 'Delete user' },
      makeAdmin: { title: `Make ${user.name} an admin?`, body: <>They’ll be able to ban, delete and promote other users.</>, cta: 'Make admin' },
      removeAdmin: { title: `Remove admin from ${user.name}?`, body: <>They keep their account and lists but lose access to this page.</>, cta: 'Remove admin' },
    }
    const c = copy[action]
    return (
      <div onClick={() => setPending(null)} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(6,32,27,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, boxSizing: 'border-box' }}>
        <div role="alertdialog" aria-labelledby="ad-title" onClick={(e) => e.stopPropagation()} style={{ background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 20px 50px rgba(0,0,0,0.3)', width: '100%', maxWidth: 384, maxHeight: '92vh', overflowY: 'auto', boxSizing: 'border-box' }}>
          <div style={{ width: 40, height: 40, borderRadius: 99, background: danger ? '#fef2f2' : 'rgba(20,184,166,0.1)', color: danger ? red : brand600, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}><Ico d={danger ? P.warn : P.shield} size={20} /></div>
          <h2 id="ad-title" style={{ margin: 0, fontSize: 18, fontWeight: 600, overflowWrap: 'anywhere' }}>{c.title}</h2>
          <div style={{ margin: '4px 0 0', fontSize: 14, color: s600 }}>{c.body}</div>
          {action === 'setQuota' && (
            <label style={{ marginTop: 14, display: 'block', fontSize: 13, fontWeight: 500, color: s700 }}>List limit
              <input type="number" min={0} max={1000} value={quotaInput} onChange={(e) => setQuotaInput(e.target.value)} style={{ ...field, marginTop: 4, minHeight: 40 }} />
              <span style={{ display: 'block', marginTop: 4, fontSize: 12, fontWeight: 400, color: s500 }}>Default is 5. Lists they already own are never deleted.</span>
            </label>
          )}
          {action === 'ban' && banMode === 'full' && (
            <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
              <label style={{ fontSize: 13, fontWeight: 500, color: s700 }}>Reason (shown only to admins)
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="e.g. Spam sign-ups" style={{ ...field, marginTop: 4, resize: 'vertical' }} />
              </label>
              <label style={{ fontSize: 13, fontWeight: 500, color: s700 }}>Duration
                <select value={duration} onChange={(e) => setDuration(e.target.value)} style={{ ...field, marginTop: 4 }}>
                  <option value="1">1 day</option><option value="7">7 days</option><option value="30">30 days</option><option value="forever">Forever</option>
                </select>
              </label>
            </div>
          )}
          <div style={{ marginTop: 20, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button style={{ ...tBtn, fontWeight: 500, color: s700, padding: '8px 14px' }} onClick={() => setPending(null)}>Cancel</button>
            <button autoFocus disabled={action === 'setQuota' && !qOk} style={{ ...tBtn, fontWeight: 500, background: danger ? red : brand600, color: '#fff', border: 'none', padding: '8px 14px', opacity: action === 'setQuota' && !qOk ? 0.4 : 1 }} onClick={() => apply(pending)}>{c.cta}</button>
          </div>
        </div>
      </div>
    )
  })()

  // ----- row menu -----
  const Menu = ({ u }: { u: U }) => {
    const items = itemsFor(u)
    const open = menuFor === u.id
    return (
      <div style={{ position: 'relative' }}>
        <button aria-label={`Actions for ${u.name}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setMenuFor(open ? null : u.id)} style={{ ...ghost, border: `1px solid ${open ? brand500 : line}`, borderRadius: 8, padding: 8, color: s500, display: 'flex', background: '#fff' }}><Ico d={P.dots} sw={3} /></button>
        {open && (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 9 }} onClick={() => setMenuFor(null)} />
            <div role="menu" style={{ position: 'absolute', right: 0, top: 'calc(100% + 4px)', zIndex: 10, width: 210, background: '#fff', border: `1px solid ${line}`, borderRadius: 10, boxShadow: '0 10px 30px rgba(0,0,0,0.15)', padding: 4 }}>
              {items.length === 0 && <div style={{ padding: '8px 10px', fontSize: 13, color: s400 }}>No actions enabled</div>}
              {u.me && items.length > 0 && <div style={{ padding: '6px 10px', fontSize: 11, color: s400 }}>This is you. Pick carefully.</div>}
              {items.map((it) => (
                <div key={it.key}>
                  {it.sep && <div style={{ height: 1, background: line, margin: '4px 0' }} />}
                  <button role="menuitem" onClick={() => choose(it.key, u)} style={{ ...ghost, width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 6, fontSize: 14, textAlign: 'left', color: it.danger ? red : s700, minHeight: 40 }}><Ico d={it.icon} />{it.label}</button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    )
  }

  const NameCell = ({ u }: { u: U }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
      <Avatar name={u.name} />
      <div style={{ minWidth: 0, lineHeight: 1.25 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 500 }}>
          <span style={truncate}>{u.name}{u.me && <span style={{ color: s400, fontWeight: 400 }}> (you)</span>}</span>
          {u.admin && <AdminBadge />}
        </div>
        <div style={{ ...truncate, fontSize: 12, color: s500 }}>{u.email}</div>
      </div>
    </div>
  )

  const QuotaText = ({ u }: { u: U }) => {
    const over = usedOf(u) >= limitOf(u)
    return <span style={{ fontFamily: mono, fontSize: 13, color: over ? red : s700, fontWeight: over ? 600 : 400 }}>{usedOf(u)} / {limitOf(u)}</span>
  }
  const listsText = (u: U) => <><b style={{ fontWeight: 600 }}>{u.owned}</b> owned · {u.member} member</>

  const tableEl = (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: narrow ? 840 : undefined }}>
      <thead><tr>
        <th style={thStyle}>USER</th><th style={thStyle}>SIGN-IN</th><th style={thStyle}>LISTS</th><th style={thStyle}>QUOTA</th><th style={thStyle}>JOINED</th><th style={thStyle}>LAST SEEN</th><th style={thStyle}>STATUS</th><th style={{ ...thStyle, width: 52 }} aria-label="Actions" />
      </tr></thead>
      <tbody>
        {shown.map((u) => (
          <tr key={u.id} style={{ borderTop: `1px solid ${line}`, opacity: u.bannedUntil ? 0.75 : 1 }}>
            <td style={{ padding: '10px 12px', maxWidth: 260 }}><NameCell u={u} /></td>
            <td style={{ padding: '10px 12px' }}><Methods list={u.methods} /></td>
            <td style={{ padding: '10px 12px', whiteSpace: 'nowrap', color: u.owned === 0 && u.member === 0 ? s400 : s700 }}>{listsText(u)}</td>
            <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}><QuotaText u={u} /></td>
            <td style={{ padding: '10px 12px', whiteSpace: 'nowrap', color: s600 }}>{u.joined}</td>
            <td style={{ padding: '10px 12px', whiteSpace: 'nowrap', color: s600 }}>{u.seen}</td>
            <td style={{ padding: '10px 12px' }}><StatusBadge u={u} /></td>
            <td style={{ padding: '10px 12px' }}><Menu u={u} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  const cardsEl = (
    <div>
      {shown.map((u, i) => (
        <div key={u.id} style={{ borderTop: i ? `1px solid ${line}` : 'none', padding: 14, opacity: u.bannedUntil ? 0.75 : 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0 }}><NameCell u={u} /></div>
            <Menu u={u} />
          </div>
          <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 12px', fontSize: 13, alignItems: 'center' }}>
            <span style={{ ...eyebrow, letterSpacing: '0.1em', color: s400 }}>Sign-in</span><Methods list={u.methods} />
            <span style={{ ...eyebrow, letterSpacing: '0.1em', color: s400 }}>Lists</span><span>{listsText(u)}</span>
            <span style={{ ...eyebrow, letterSpacing: '0.1em', color: s400 }}>Quota</span><span><QuotaText u={u} /></span>
            <span style={{ ...eyebrow, letterSpacing: '0.1em', color: s400 }}>Joined</span><span style={{ color: s600 }}>{u.joined}</span>
            <span style={{ ...eyebrow, letterSpacing: '0.1em', color: s400 }}>Seen</span><span style={{ color: s600 }}>{u.seen}</span>
            <span style={{ ...eyebrow, letterSpacing: '0.1em', color: s400 }}>Status</span><span><StatusBadge u={u} /></span>
          </div>
        </div>
      ))}
    </div>
  )

  const limitMsg = `You've reached your limit of ${DEFAULT_QUOTA} lists. Delete one or ask the admin for more.`
  const quotaPreview = (
    <div style={{ background: '#fff', border: `1px solid ${line}`, borderRadius: 12, padding: '14px 18px', maxWidth: 900 }}>
      <div style={{ ...eyebrow, color: s400 }}>What a user at their limit sees · D6</div>
      <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        {d6 === 'disabled' ? (
          <>
            <button style={{ ...tBtn, background: brand600, color: '#fff', border: 'none', fontWeight: 500 }}>New list</button>
            <div style={{ background: '#fff', border: `1px solid ${line}`, borderRadius: 12, padding: 16, width: 300, boxShadow: '0 10px 30px rgba(0,0,0,0.12)' }}>
              <div style={{ fontSize: 16, fontWeight: 600 }}>New list</div>
              <input disabled placeholder="List name" style={{ ...field, marginTop: 10, opacity: 0.6 }} />
              <p style={{ margin: '8px 0 0', fontSize: 13, color: '#b45309' }}>{limitMsg}</p>
              <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button style={{ ...tBtn, color: s700 }}>Cancel</button>
                <button disabled style={{ ...tBtn, background: brand600, color: '#fff', border: 'none', opacity: 0.4, cursor: 'not-allowed' }}>Create</button>
              </div>
            </div>
          </>
        ) : (
          <div style={{ border: `1px solid ${line}`, borderRadius: 10, padding: '10px 14px', fontSize: 13, color: '#b45309', background: '#fffbeb', maxWidth: 380 }}>{limitMsg}</div>
        )}
      </div>
    </div>
  )

  const statTile = (label: string, value: number) => (
    <div style={{ flex: 1, minWidth: 100, background: '#fff', border: `1px solid ${line}`, borderRadius: 12, padding: '12px 16px' }}>
      <div style={{ ...eyebrow, color: s500 }}>{label}</div>
      <div style={{ marginTop: 4, fontSize: 24, fontWeight: 600 }}>{value}</div>
    </div>
  )

  const page = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flex: '1 1 auto' }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Users</h2>
          <span style={{ fontFamily: mono, fontSize: 12, color: s400 }}>{q ? `${shown.length} of ${users.length}` : users.length}</span>
        </div>
        <div style={{ position: 'relative', flex: narrow ? '1 1 100%' : '0 1 280px' }}>
          <span style={{ position: 'absolute', left: 10, top: 11, color: s400, display: 'flex' }}><Ico d={P.search} /></span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" aria-label="Search users" style={{ ...field, paddingLeft: 34, minHeight: 40 }} />
        </div>
      </div>
      {stats && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {statTile('Total users', users.length)}{statTile('New this week', newCount)}{statTile('Banned', bannedCount)}
        </div>
      )}
      <div style={{ background: '#fff', border: `1px solid ${line}`, borderRadius: 12, overflow: 'hidden' }}>
        {shown.length === 0
          ? <div style={{ padding: '40px 20px', textAlign: 'center', fontSize: 14, color: s400 }}>No users match “{q}”.</div>
          : narrow && narrowMode === 'cards' ? cardsEl
          : <div style={{ overflowX: 'auto', paddingBottom: 56, marginBottom: -56 }}>{tableEl}</div>}
      </div>
    </div>
  )

  const navLink = (label: string, active?: boolean) => (
    <span style={{ padding: '6px 10px', borderRadius: 8, fontSize: 13, fontWeight: 500, background: active ? 'rgba(20,184,166,0.1)' : 'transparent', color: active ? brand700 : s600 }}>{label}</span>
  )

  // small header preview reflecting O1
  const headerEl = (
    <header style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10, borderBottom: `1px solid ${line}`, background: '#fff', padding: '10px 16px', flexWrap: 'wrap' }}>
      <div style={{ lineHeight: 1.1 }}>
        <div style={{ ...eyebrow, fontWeight: 600, color: brand600 }}>TaskFlow</div>
        <div style={{ fontSize: 16, fontWeight: 600 }}>{entry === 'tab' ? 'Admin' : 'Users'}</div>
      </div>
      <nav style={{ display: 'flex', gap: 2, marginLeft: 8 }}>
        {navLink('Lists')}{navLink('Board')}{entry === 'tab' && navLink('Admin', true)}
      </nav>
      <span style={{ flex: 1 }} />
      <span style={{ fontFamily: mono, fontSize: 11, color: s400 }}>/admin</span>
      <button aria-haspopup="menu" aria-expanded={acct} onClick={() => setAcct(!acct)} style={{ ...ghost, display: 'inline-flex', alignItems: 'center', gap: 6, border: `1px solid ${acct ? brand500 : line}`, borderRadius: 8, padding: '4px 8px', fontSize: 13 }}>
        <Avatar name="Ryan Le" size={24} /><Ico d={P.chevron} size={14} />
      </button>
      {acct && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 9 }} onClick={() => setAcct(false)} />
          <div role="menu" style={{ position: 'absolute', right: 16, top: 'calc(100% - 4px)', zIndex: 10, width: 220, background: '#fff', border: `1px solid ${line}`, borderRadius: 10, boxShadow: '0 10px 30px rgba(0,0,0,0.15)', padding: 4 }}>
            <div style={{ padding: '6px 10px', fontSize: 12, color: s500 }}>ryan@example.test</div>
            <div style={{ height: 1, background: line, margin: '4px 0' }} />
            <div style={{ padding: '8px 10px', fontSize: 14, color: s700 }}>Account &amp; security</div>
            {entry === 'menu' && (
              <button role="menuitem" onClick={() => setAcct(false)} style={{ ...ghost, width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 6, fontSize: 14, textAlign: 'left', color: brand700, fontWeight: 500, background: 'rgba(20,184,166,0.06)' }}><Ico d={P.shield} />Admin <span style={{ marginLeft: 'auto', fontSize: 10, color: s400 }}>admins only</span></button>
            )}
            <div style={{ padding: '8px 10px', fontSize: 14, color: s700 }}>Sign out</div>
          </div>
        </>
      )}
    </header>
  )

  const notes: ReactNode[] = [
    <><b>Backend</b>: Better Auth admin plugin (<code>listUsers</code>, <code>banUser</code>/<code>unbanUser</code>, <code>setRole</code>, <code>removeUser</code>, <code>revokeUserSessions</code>). One migration adds <code>user.role</code>, <code>user.banned</code>, <code>user.banReason</code>, <code>user.banExpires</code>, <code>session.impersonatedBy</code>.</>,
    <><b>Access</b>: {d1 === 'role' ? <>admin = <code>user.role = 'admin'</code>; the first admin is promoted once with a <code>wrangler d1 execute</code> command (local and prod).</> : <>admin = email in the <code>ADMIN_EMAILS</code> secret. No DB change, but Make/Remove admin can’t exist (it is hidden in the menu).</>} <code>/admin</code> is hidden from non-admins and the API rechecks on every call.</>,
    <><b>Entry</b>: {entry === 'menu' ? <>an “Admin” item in the account menu (admins only), no change to the view switcher.</> : <>an “Admin” tab next to the existing views in the switcher (admins only).</>}</>,
    <><b>Quota</b>: <code>user.list_quota</code> (default 5); creating a list when {d5 === 'owned' ? 'owned' : 'owned + member'} count is at the limit returns 403. Existing lists are never deleted.</>,
    <><b>Narrow</b>: {narrowMode === 'cards' ? 'rows collapse to stacked cards below 640px.' : 'the table keeps its columns and scrolls sideways below 640px.'}</>,
  ]

  const ctl: CSSProperties = { ...tBtn, padding: '5px 10px', fontSize: 12 }
  const frame: CSSProperties = preview
    ? { width: 375, margin: '0 auto', border: `10px solid ${s900}`, borderRadius: 36, boxSizing: 'content-box', overflow: 'hidden', background: canvas, height: 720, display: 'flex', flexDirection: 'column' }
    : { border: `1px solid ${line}`, borderRadius: 12, overflow: 'visible', background: canvas }
  return (
    <div style={{ fontFamily: sans, color: s900 }}>
      <div style={{ background: '#fff', border: `1px solid ${line}`, borderRadius: 10, padding: '10px 14px', fontSize: 13, color: s700, marginBottom: 12, maxWidth: 900 }}>
        Backend: Better Auth admin plugin (listUsers, ban/unban, setRole, removeUser, revokeUserSessions). One migration adds user.role, user.banned, user.banReason, user.banExpires, session.impersonatedBy.
        <br />One migration adds user.list_quota (default 5). Creating a list beyond the quota returns 403.
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12, fontSize: 12, color: s500 }}>
        <span>Try it: search, then ⋯ on a row. Mock helpers:</span>
        <button style={ctl} aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? 'Preview at 375px: on' : 'Preview at 375px'}</button>
        <button style={ctl} onClick={() => { setUsers(seed); setQ(''); setMenuFor(null); setPending(null) }}>Reset demo</button>
      </div>
      <div style={frame}>
        {headerEl}
        <main style={{ padding: 16, overflowY: preview ? 'auto' : 'visible', flex: 1 }}>{page}</main>
        {toast && <div role="status" style={{ position: 'fixed', left: '50%', bottom: 24, transform: 'translateX(-50%)', zIndex: 60, width: 'max-content', maxWidth: 'calc(100vw - 32px)', background: ink900, color: '#fff', borderRadius: 8, padding: '8px 12px', fontSize: 13, boxShadow: '0 8px 24px rgba(0,0,0,0.2)' }}>{toast}</div>}
      </div>
      {dialogEl}
      <div style={{ marginTop: 16 }}>{quotaPreview}</div>
      <div style={{ marginTop: 16, background: '#fff', border: `1px solid ${line}`, borderRadius: 12, padding: '14px 18px', maxWidth: 900 }}>
        <div style={{ ...eyebrow, color: s400 }}>Notes · what changes in code</div>
        <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.55, color: s700 }}>
          {notes.map((n, i) => <li key={i} style={{ marginTop: i ? 6 : 0 }}>{n}</li>)}
        </ul>
      </div>
    </div>
  )
}

export default defineMock({
  id: 'admin-users',
  title: 'Admin · Users',
  version: '1',
  options: [
    { id: 'O1', label: 'Entry point', choices: [{ value: 'menu', label: '“Admin” item in the account menu, opens /admin, admins only (recommended)' }, { value: 'tab', label: 'An extra “Admin” tab in the main view switcher' }], default: 'menu', recommended: 'menu' },
    { id: 'O2', label: 'Stats row above the table (Total users · New this week · Banned)', choices: [{ value: 'off', label: 'Off (recommended)' }, { value: 'on', label: 'On' }], default: 'off', recommended: 'off' },
    { id: 'O3a', label: 'O3 Row action: Ban / Unban', default: true, recommended: true },
    { id: 'O3b', label: 'O3 Row action: Delete user', default: true, recommended: true },
    { id: 'O3c', label: 'O3 Row action: Make / Remove admin', default: true, recommended: true },
    { id: 'O3d', label: 'O3 Row action: Sign out everywhere (revoke sessions)', default: false, recommended: false },
    { id: 'O3e', label: 'O3 Row action: Impersonate', default: false, recommended: false },
    { id: 'O4', label: 'Narrow layout (below 640px). Use “Preview at 375px” to see it', choices: [{ value: 'cards', label: 'Rows collapse to stacked cards (recommended)' }, { value: 'scroll', label: 'Horizontal-scroll table' }], default: 'cards', recommended: 'cards' },
    { id: 'O5', label: 'Ban dialog', choices: [{ value: 'full', label: 'Reason text + duration (1 day / 7 days / 30 days / Forever) (recommended)' }, { value: 'simple', label: 'One-click ban, forever, no reason' }], default: 'full', recommended: 'full' },
  ],
  points: [
    { id: 'D1', question: 'How are admins designated?', choices: [{ value: 'role', label: 'A role column on user via Better Auth’s admin plugin. The first admin is promoted once with a wrangler d1 execute command (local and prod); after that admins are managed from this page (recommended)' }, { value: 'env', label: 'An ADMIN_EMAILS secret: no DB change, but Make/Remove admin from the UI is impossible' }], recommended: 'role' },
    { id: 'D2', question: 'Deleting a user who owns lists shared with others?', choices: [{ value: 'delete-all', label: 'Delete everything they own, including those shared lists and all todos; memberships removed (recommended)' }, { value: 'hand-over', label: 'Hand their shared lists to the longest-standing editor, delete only unshared lists' }], recommended: 'delete-all' },
    { id: 'D5', question: 'What counts toward the list quota?', choices: [{ value: 'owned', label: 'Lists the user owns; shared lists they only belong to don’t count (recommended)' }, { value: 'both', label: 'Owned + member lists' }], recommended: 'owned' },
    { id: 'D6', question: 'What does a user at their limit see when they click New list?', choices: [{ value: 'disabled', label: 'Button stays enabled; the dialog shows the message and Create is disabled (recommended)' }, { value: 'hidden', label: 'Hide the New list button and show the same sentence inline' }], recommended: 'disabled' },
    { id: 'D3', question: 'A banned user can’t sign in (“Your account has been suspended.”) and their existing sessions end immediately. Anything to change?' },
    { id: 'D4', question: 'Anything else the page must do that isn’t here?' },
  ],
  render: (v, answers) => <App v={v} a={answers} />,
})
