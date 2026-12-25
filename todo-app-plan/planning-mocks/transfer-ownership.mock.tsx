import { useEffect, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { defineMock } from '@planning/kit'
import type { OptionValues, PointAnswers } from '@planning/kit'

// ---------- fake data ----------
type Role = 'owner' | 'editor'
type M = { id: string; name: string; email: string; role: Role }
const seedMembers: M[] = [
  { id: 'ryan', name: 'Ryan', email: 'ryan@example.com', role: 'owner' },
  { id: 'anna', name: 'Anna', email: 'anna@example.com', role: 'editor' },
  { id: 'minh', name: 'Minh', email: 'minh@example.com', role: 'editor' },
]
const tasks = [
  { t: 'Milk', by: 'Anna', done: false }, { t: 'Eggs', by: 'Anna', done: false },
  { t: 'Bananas', by: 'Ryan', done: true }, { t: 'Bread', by: 'Minh', done: true },
]
type Target = { id: string; name: string; email: string; isNew: boolean }

// ---------- styles (tokens from src/client/index.css) ----------
const ink900 = '#0b2a24'
const brand500 = '#14b8a6', brand600 = '#0d9488', brand700 = '#0f766e'
const canvas = '#f4f6f5', line = '#e3e8e6'
const s900 = '#0f172a', s700 = '#334155', s600 = '#475569', s500 = '#64748b', s400 = '#94a3b8', s300 = '#cbd5e1'
const sans = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'
const mono = '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace'
const eyebrow: CSSProperties = { fontFamily: mono, fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase' }
const tBtn: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 8, borderRadius: 8, border: `1px solid ${line}`, background: '#fff', padding: '8px 12px', fontFamily: 'inherit', fontSize: 14, color: s900, cursor: 'pointer' }
const ghost: CSSProperties = { border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit' }
const truncate: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const input: CSSProperties = { flex: 1, minWidth: 0, boxSizing: 'border-box', borderRadius: 8, border: `1px solid ${line}`, padding: '8px 12px', fontSize: 14, fontFamily: 'inherit', outline: 'none' }

const P = {
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  pencil: 'M15.232 5.232l3.536 3.536M9 13l6.768-6.768a2 2 0 012.828 2.828L11.828 15.828a2 2 0 01-1.414.586H8v-2.414a2 2 0 01.586-1.414z',
  merge: 'M8 7l4-4 4 4M12 3v9m0 0c0 3-4 4-4 8m4-8c0 3 4 4 4 8',
  people: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z',
  trash: 'M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16',
  leave: 'M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1',
  swap: 'M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4',
  crown: 'M5 16L3 6l5.5 4L12 4l3.5 6L21 6l-2 10H5zm0 3h14',
  x: 'M6 18L18 6M6 6l12 12',
  menu: 'M4 6h16M4 12h16M4 18h16',
  warn: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z',
}
const Ico = ({ d, size = 16, sw = 1.8 }: { d: string; size?: number; sw?: number }) => (
  <svg width={size} height={size} fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
)
const Badge = ({ role }: { role: Role }) => (
  <span style={{ borderRadius: 99, padding: '2px 8px', fontFamily: mono, fontSize: 10, letterSpacing: '0.05em', textTransform: 'uppercase', background: role === 'owner' ? '#fffbeb' : 'rgba(20,184,166,0.1)', color: role === 'owner' ? '#b45309' : brand600 }}>{role}</span>
)
const Avatar = ({ name, size = 32 }: { name: string; size?: number }) => (
  <span style={{ width: size, height: size, borderRadius: 99, background: 'rgba(20,184,166,0.1)', color: brand700, fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{name.slice(0, 2).toUpperCase()}</span>
)
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// ---------- stage ----------
const App = ({ v, a }: { v: OptionValues; a: PointAnswers }) => {
  const inPanel = v.O1 !== 'menu'
  const stayEditor = v.O2 !== 'leave'
  const confirmOn = v.O3 !== 'none'
  const allowEmail = v.O4 === 'email'
  const d1 = a.D1 ?? 'no'

  const [members, setMembers] = useState<M[]>(seedMembers)
  const [me, setMe] = useState('ryan')
  const [menu, setMenu] = useState(false)
  const [panel, setPanel] = useState(false)
  const [picker, setPicker] = useState(false)
  const [target, setTarget] = useState<Target | null>(null)
  const [email, setEmail] = useState('')
  const [notice, setNotice] = useState('')
  const [toast, setToast] = useState('')

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(''), 3200)
    return () => clearTimeout(id)
  }, [toast])

  const mine = members.find((m) => m.id === me)
  const isOwner = mine?.role === 'owner'
  const owner = members.find((m) => m.role === 'owner')

  const reset = () => {
    setMembers(seedMembers); setMe('ryan'); setMenu(false); setPanel(false); setPicker(false); setTarget(null); setEmail(''); setNotice(''); setToast('')
  }

  const doTransfer = (t: Target) => {
    const prevOwner = owner
    setMembers((ms) => {
      const withNew = t.isNew ? [...ms, { id: t.id, name: t.name, email: t.email, role: 'editor' as Role }] : ms
      return withNew
        .map((m) => (m.id === t.id ? { ...m, role: 'owner' as Role } : m.id === prevOwner?.id ? { ...m, role: 'editor' as Role } : m))
        .filter((m) => stayEditor || m.id !== prevOwner?.id)
    })
    setNotice(d1 === 'yes' && prevOwner ? `${prevOwner.name} made you the owner of Groceries` : '')
    setTarget(null); setPicker(false); setEmail('')
    setToast(`${t.name} is now the owner of Groceries`)
  }
  const askOrDo = (t: Target) => (confirmOn ? setTarget(t) : doTransfer(t))
  const fromMember = (m: M): Target => ({ id: m.id, name: m.name, email: m.email, isNew: false })
  const fromEmail = (): Target => {
    const e = email.trim().toLowerCase()
    return { id: `new-${e}`, name: cap(e.split('@')[0]), email: e, isNew: true }
  }
  const emailOk = emailRe.test(email.trim()) && !members.some((m) => m.email === email.trim().toLowerCase())

  // ----- confirm dialog (mirrors ConfirmDialog.tsx; primary button is brand, not red) -----
  const youLine = stayEditor ? 'You’ll become an editor and lose rename, share, merge and delete.' : 'You’ll leave the list and lose access to it.'
  const confirmDialog = target && (
    <Overlay onClose={() => setTarget(null)} z={30}>
      <div style={{ background: '#fff', borderRadius: 12, padding: 20, boxShadow: '0 20px 50px rgba(0,0,0,0.3)', width: '100%', boxSizing: 'border-box' }} onClick={(e) => e.stopPropagation()} role="alertdialog" aria-labelledby="cf-title">
        <div style={{ width: 40, height: 40, borderRadius: 99, background: '#fffbeb', color: '#b45309', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}><Ico d={P.warn} size={20} /></div>
        <h2 id="cf-title" style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Make {target.name} the owner of “Groceries”?</h2>
        <p style={{ margin: '4px 0 0', fontSize: 14, color: s600 }}>
          {target.isNew && <>{target.email} will be added to the list first. </>}
          {youLine}
        </p>
        <div style={{ marginTop: 20, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button style={{ ...tBtn, fontWeight: 500, color: s700, padding: '8px 14px' }} onClick={() => setTarget(null)}>Cancel</button>
          <button autoFocus style={{ ...tBtn, fontWeight: 500, background: brand600, color: '#fff', border: 'none', padding: '8px 14px' }} onClick={() => doTransfer(target)}>Make owner</button>
        </div>
      </div>
    </Overlay>
  )

  // ----- Share & members panel (mirrors SharePanel.tsx) -----
  const panelEl = panel && (
    <Overlay onClose={() => setPanel(false)} z={20} sheet>
      <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', background: '#fff', borderRadius: '12px 12px 0 0', maxHeight: '88%', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
        <div style={{ borderBottom: `1px solid ${line}`, padding: '14px 20px' }}>
          <div style={{ ...eyebrow, color: s500 }}>{isOwner ? 'Share list' : 'Shared list'}</div>
          <div style={{ marginTop: 2, fontSize: 18, fontWeight: 600 }}>Groceries</div>
        </div>
        <div style={{ overflowY: 'auto', padding: '14px 20px' }}>
          {isOwner && (
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', marginBottom: 6, fontSize: 14, fontWeight: 500, color: s700 }}>Invite by email</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="friend@example.com" style={input} aria-label="Invite by email" />
                <button disabled={!emailOk} style={{ ...tBtn, background: brand600, color: '#fff', border: 'none', fontWeight: 500, opacity: emailOk ? 1 : 0.4, cursor: emailOk ? 'pointer' : 'not-allowed' }} onClick={() => setToast('Existing flow: adds them as an editor')}>Add</button>
              </div>
              {allowEmail && emailOk && (
                <button style={{ ...ghost, marginTop: 8, fontSize: 13, color: brand700, fontWeight: 500, padding: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => askOrDo(fromEmail())}>
                  <Ico d={P.crown} size={14} />Add {email.trim()} and make owner
                </button>
              )}
              <p style={{ margin: '6px 0 0', fontSize: 12, color: s500 }}>They need a TaskFlow account with this email. Members can add, edit and tick items.</p>
            </div>
          )}
          <div style={{ ...eyebrow, color: s500, marginBottom: 8 }}>Members · {members.length}</div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, border: `1px solid ${line}`, borderRadius: 8 }}>
            {members.map((m, i) => (
              <li key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderTop: i ? `1px solid ${line}` : 'none' }}>
                <Avatar name={m.name} />
                <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
                  <div style={{ ...truncate, fontSize: 14, fontWeight: 500 }}>{m.name}{m.id === me && <span style={{ color: s400, fontWeight: 400 }}> (you)</span>}</div>
                  <div style={{ ...truncate, fontSize: 12, color: s500 }}>{m.email}</div>
                </div>
                <Badge role={m.role} />
                {isOwner && m.role !== 'owner' && (
                  <>
                    {inPanel && (
                      <button aria-label={`Make ${m.name} owner`} onClick={() => askOrDo(fromMember(m))} style={{ ...ghost, border: `1px solid ${line}`, borderRadius: 6, padding: '3px 8px', fontSize: 12, fontWeight: 500, color: brand700, whiteSpace: 'nowrap' }}>Make owner</button>
                    )}
                    <button aria-label={`Remove ${m.name}`} onClick={() => setMembers((ms) => ms.filter((x) => x.id !== m.id))} style={{ ...ghost, color: s400, padding: 4, display: 'flex' }}><Ico d={P.x} sw={2} /></button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: `1px solid ${line}`, background: 'rgba(248,250,252,0.6)', padding: '10px 20px' }}>
          <button style={{ ...ghost, fontSize: 14, color: '#dc2626' }} onClick={() => setToast(isOwner ? 'Existing delete confirm' : 'Existing leave flow')}>{isOwner ? 'Delete list' : 'Leave list'}</button>
          <button style={{ ...tBtn, padding: '6px 12px', fontWeight: 500, color: s700 }} onClick={() => setPanel(false)}>Done</button>
        </div>
      </div>
    </Overlay>
  )

  // ----- member picker (O1 b) -----
  const candidates = members.filter((m) => m.role !== 'owner')
  const pickerEl = picker && (
    <Overlay onClose={() => setPicker(false)} z={20}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="pk-title" style={{ background: '#fff', borderRadius: 12, padding: 20, width: '100%', boxSizing: 'border-box', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
        <div style={{ ...eyebrow, color: s500 }}>Groceries</div>
        <h2 id="pk-title" style={{ margin: '2px 0 4px', fontSize: 18, fontWeight: 600 }}>Transfer ownership</h2>
        <p style={{ margin: '0 0 12px', fontSize: 13, color: s600 }}>Choose who becomes the owner.</p>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, border: `1px solid ${line}`, borderRadius: 8 }}>
          {candidates.length === 0 && <li style={{ padding: 12, fontSize: 13, color: s500 }}>No other members yet.</li>}
          {candidates.map((m, i) => (
            <li key={m.id} style={{ borderTop: i ? `1px solid ${line}` : 'none' }}>
              <button onClick={() => askOrDo(fromMember(m))} style={{ ...ghost, width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', textAlign: 'left' }}>
                <Avatar name={m.name} />
                <span style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
                  <span style={{ ...truncate, display: 'block', fontSize: 14, fontWeight: 500, color: s900 }}>{m.name}</span>
                  <span style={{ ...truncate, display: 'block', fontSize: 12, color: s500 }}>{m.email}</span>
                </span>
                <span style={{ fontSize: 12, fontWeight: 500, color: brand700 }}>Make owner</span>
              </button>
            </li>
          ))}
        </ul>
        {allowEmail && (
          <div style={{ marginTop: 12 }}>
            <label style={{ display: 'block', marginBottom: 6, fontSize: 13, fontWeight: 500, color: s700 }}>Or someone not on the list yet</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="friend@example.com" style={input} aria-label="Owner by email" />
              <button disabled={!emailOk} onClick={() => askOrDo(fromEmail())} style={{ ...tBtn, background: brand600, color: '#fff', border: 'none', fontWeight: 500, opacity: emailOk ? 1 : 0.4, cursor: emailOk ? 'pointer' : 'not-allowed', whiteSpace: 'nowrap' }}>Make owner</button>
            </div>
          </div>
        )}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
          <button style={{ ...tBtn, fontWeight: 500, color: s700 }} onClick={() => setPicker(false)}>Cancel</button>
        </div>
      </div>
    </Overlay>
  )

  // ----- the ⋯ menu (mirrors TaskTable.tsx) -----
  type Item = { label: string; icon: string; onSelect: () => void; danger?: boolean; sep?: boolean; disabled?: boolean }
  const items: Item[] = [
    ...(isOwner ? [
      { label: 'Rename list', icon: P.pencil, onSelect: () => setToast('Existing inline rename') },
      { label: 'Merge lists…', icon: P.merge, onSelect: () => setToast('Existing merge dialog') },
      ...(!inPanel ? [{ label: 'Transfer ownership…', icon: P.swap, onSelect: () => setPicker(true) }] : []),
    ] : []),
    { label: isOwner ? 'Share & members' : 'Members', icon: P.people, onSelect: () => setPanel(true) },
    ...(isOwner
      ? [{ label: 'Delete list', icon: P.trash, danger: true, sep: true, onSelect: () => setToast('Existing delete confirm') }]
      : [
          { label: 'Leave list', icon: P.leave, danger: true, sep: true, onSelect: () => setToast('Existing leave flow') },
          { label: 'Delete list (owner only)', icon: P.trash, disabled: true, onSelect: () => {} },
        ]),
  ]
  const menuEl = menu && (
    <>
      <div style={{ position: 'absolute', inset: 0, zIndex: 9 }} onClick={() => setMenu(false)} />
      <div role="menu" style={{ position: 'absolute', right: 14, top: 118, zIndex: 10, width: 220, background: '#fff', border: `1px solid ${line}`, borderRadius: 10, boxShadow: '0 10px 30px rgba(0,0,0,0.15)', padding: 4 }}>
        {items.map((it) => (
          <div key={it.label}>
            {it.sep && <div style={{ height: 1, background: line, margin: '4px 0' }} />}
            <button role="menuitem" disabled={it.disabled} onClick={() => { setMenu(false); it.onSelect() }} style={{ ...ghost, width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 6, fontSize: 14, textAlign: 'left', color: it.disabled ? s300 : it.danger ? '#dc2626' : s700, cursor: it.disabled ? 'not-allowed' : 'pointer' }}>
              <Ico d={it.icon} />{it.label}
            </button>
          </div>
        ))}
      </div>
    </>
  )

  // ----- list view -----
  const left = !mine
  const listView = left ? (
    <div style={{ background: '#fff', border: `1px solid ${line}`, borderRadius: 12, padding: 24, textAlign: 'center', fontSize: 14, color: s600 }}>
      You left Groceries. It no longer appears in your lists.
      <div style={{ marginTop: 12 }}><button style={tBtn} onClick={reset}>Reset demo</button></div>
    </div>
  ) : (
    <div style={{ background: '#fff', border: `1px solid ${line}`, borderRadius: 12 }}>
      <div style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 10, height: 10, borderRadius: 99, background: '#10b981' }} />
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Groceries</h3>
        <Badge role={mine.role} />
        <span style={{ flex: 1 }} />
        <button aria-label="List actions" aria-haspopup="menu" onClick={() => setMenu(!menu)} style={{ ...ghost, border: `1px solid ${line}`, borderRadius: 8, padding: 6, color: s600, display: 'flex' }}><Ico d={P.dots} sw={3} /></button>
      </div>
      {tasks.map((tk) => (
        <div key={tk.t} style={{ borderTop: `1px solid ${line}`, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <input type="checkbox" checked={tk.done} readOnly aria-label={tk.t} style={{ width: 16, height: 16, accentColor: brand600 }} />
          <span style={{ flex: 1, fontSize: 14, color: tk.done ? s400 : '#1e293b', textDecoration: tk.done ? 'line-through' : 'none' }}>{tk.t}</span>
          <span style={{ fontSize: 12, color: s400 }}>{tk.by === mine.name ? 'You' : tk.by}</span>
        </div>
      ))}
    </div>
  )

  const noticeEl = notice && mine?.role === 'owner' && (
    <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#047857', borderRadius: 10, padding: '10px 12px', fontSize: 13 }}>
      <span style={{ flex: 1 }}>{notice}</span>
      <button aria-label="Dismiss" onClick={() => setNotice('')} style={{ ...ghost, color: '#047857', display: 'flex' }}><Ico d={P.x} size={14} sw={2} /></button>
    </div>
  )

  // ----- notes -----
  const notes: ReactNode[] = [
    <><b>API</b>: <code>POST /api/lists/:listId/transfer {'{ userId }'}</code>, owner only. {allowEmail ? 'The target may be a member, or a new email that is added first (then transferred); the add and the transfer share one batch.' : 'The target must already be a member of the list; anyone else gets a 400.'}</>,
    <><b>One D1 batch</b>: update <code>list.ownerId</code>, set the target’s <code>list_member.role = 'owner'</code>, and {stayEditor ? <>set the caller’s row to <code>'editor'</code>.</> : <>delete the caller’s <code>list_member</code> row.</>} Exactly one owner at every point. No migration needed.</>,
    <><b>Realtime</b>: broadcast a <code>members</code> and a <code>list</code> room event so both sides update live: the badges, the ⋯ menu and the Share panel flip without a refresh.</>,
    <><b>Client</b>: <code>api.lists.transfer</code>, a mutation that invalidates lists + members. {inPanel ? <>SharePanel.tsx gets a “Make owner” button on each editor row (owner view only).</> : <>TaskTable.tsx gets a “Transfer ownership…” menu item (owner only) that opens a small member picker dialog.</>} {confirmOn ? <>ConfirmDialog.tsx is reused, with a brand-colored primary button instead of red.</> : <>No confirm step: one tap transfers. This is hard to undo, since only the new owner can give it back.</>}{d1 === 'yes' ? <> Plus a one-time dismissible banner for the new owner.</> : <> No banner; the role badge just changes.</>}</>,
  ]

  const ctl: CSSProperties = { ...tBtn, padding: '5px 10px', fontSize: 12 }
  return (
    <div style={{ fontFamily: sans, color: s900 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12, fontSize: 12, color: s500 }}>
        <span>Try it: tap ⋯{inPanel ? ' → Share & members → Make owner' : ' → Transfer ownership…'}. Mock helpers:</span>
        {members.filter((m) => m.id !== me && !m.id.startsWith('new-')).map((m) => (
          <button key={m.id} style={ctl} onClick={() => { setMe(m.id); setMenu(false); setPanel(false); setPicker(false) }}>View as {m.name}</button>
        ))}
        {me !== 'ryan' && members.some((m) => m.id === 'ryan') && <button style={ctl} onClick={() => setMe('ryan')}>View as you (Ryan)</button>}
        <button style={ctl} onClick={reset}>Reset demo</button>
      </div>
      <div style={{ overflowX: 'auto', paddingBottom: 8 }}>
        <div style={{ position: 'relative', width: 375, height: 700, margin: '0 auto', border: `10px solid ${s900}`, borderRadius: 36, overflow: 'hidden', background: canvas, boxSizing: 'content-box', display: 'flex', flexDirection: 'column' }}>
          <header style={{ display: 'flex', alignItems: 'center', gap: 12, borderBottom: `1px solid ${line}`, background: '#fff', padding: '12px 16px' }}>
            <span style={{ border: `1px solid ${line}`, borderRadius: 8, padding: 8, color: s600, display: 'flex' }}><Ico d={P.menu} sw={2} /></span>
            <div>
              <div style={{ ...eyebrow, fontWeight: 600, color: brand600 }}>TaskFlow</div>
              <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Lists</h1>
            </div>
            <span style={{ flex: 1 }} />
            <span style={{ fontSize: 12, color: s500 }}>{mine ? `You: ${mine.name}` : `You: ${members.length ? 'Ryan' : ''}`}</span>
          </header>
          <main style={{ flex: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            {noticeEl}
            {listView}
          </main>
          {menuEl}
          {panelEl}
          {pickerEl}
          {confirmDialog}
          {toast && (
            <div role="status" style={{ position: 'absolute', left: '50%', bottom: 18, transform: 'translateX(-50%)', zIndex: 40, width: 'max-content', maxWidth: 330, background: ink900, color: '#fff', borderRadius: 8, padding: '8px 12px', fontSize: 13, boxShadow: '0 8px 24px rgba(0,0,0,0.2)' }}>{toast}</div>
          )}
        </div>
      </div>
      <div style={{ marginTop: 12, fontSize: 12, color: s600, maxWidth: 820 }}>
        <b>Now:</b> {members.length ? members.map((m) => `${m.name} ${m.role}`).join(', ') : 'no members'}. Owners can rename, delete, share and merge; editors can edit tasks and leave.
      </div>
      <div style={{ marginTop: 16, background: '#fff', border: `1px solid ${line}`, borderRadius: 12, padding: '14px 18px', maxWidth: 820 }}>
        <div style={{ ...eyebrow, color: s400 }}>Notes · what changes in code</div>
        <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.55, color: s700 }}>
          {notes.map((n, i) => <li key={i} style={{ marginTop: i ? 6 : 0 }}>{n}</li>)}
        </ul>
      </div>
    </div>
  )
}

// dimmed layer inside the phone frame (mirrors the fixed inset-0 backdrop)
const Overlay = ({ children, onClose, z, sheet }: { children: ReactNode; onClose: () => void; z: number; sheet?: boolean }) => (
  <div onClick={onClose} style={{ position: 'absolute', inset: 0, zIndex: z, background: 'rgba(6,32,27,0.6)', display: 'flex', alignItems: sheet ? 'flex-end' : 'center', justifyContent: 'center', padding: sheet ? 0 : 16, boxSizing: 'border-box' }}>{children}</div>
)

export default defineMock({
  id: 'transfer-ownership',
  title: 'Transfer list ownership',
  version: '1',
  options: [
    { id: 'O1', label: 'Where the action lives', choices: [{ value: 'panel', label: 'In Share & members: a “Make owner” button on each editor’s row (recommended)' }, { value: 'menu', label: 'A “Transfer ownership…” item in the list’s ⋯ menu that opens a member picker' }], default: 'panel', recommended: 'panel' },
    { id: 'O2', label: 'What happens to you after the transfer', choices: [{ value: 'stay', label: 'You stay on the list as an editor (recommended)' }, { value: 'leave', label: 'You leave the list' }], default: 'stay', recommended: 'stay' },
    { id: 'O3', label: 'Confirmation', choices: [{ value: 'confirm', label: 'Confirm dialog: “Make Anna the owner of Groceries?” with a primary “Make owner” button (recommended)' }, { value: 'none', label: 'No confirm, one tap' }], default: 'confirm', recommended: 'confirm' },
    { id: 'O4', label: 'Who can receive', choices: [{ value: 'members', label: 'Existing members only (recommended)' }, { value: 'email', label: 'Also an email that is not yet a member (adds them, then transfers)' }], default: 'members', recommended: 'members' },
  ],
  points: [
    { id: 'D1', question: 'Should the new owner get a visible notice (a one-time banner “Ryan made you the owner of Groceries”)?', choices: [{ value: 'no', label: 'No for now (recommended): the role badge in Share & members changes live' }, { value: 'yes', label: 'Yes' }], recommended: 'no' },
    { id: 'D2', question: 'Can the Personal list (auto-created at sign-up) be transferred?', choices: [{ value: 'yes', label: 'Yes, no special case (recommended)' }, { value: 'no', label: 'No' }], recommended: 'yes' },
    { id: 'D3', question: 'Anything else about transferring ownership?' },
  ],
  render: (v, answers) => <App v={v} a={answers} />,
})
