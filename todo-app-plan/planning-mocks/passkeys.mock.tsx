import { useEffect, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { defineMock } from '@planning/kit'
import type { OptionValues, PointAnswers } from '@planning/kit'

// ---------- styles (tokens from styles.css) ----------
const ink950 = '#06201b'
const brand300 = '#5eead4', brand500 = '#14b8a6', brand600 = '#0d9488', brand700 = '#0f766e'
const canvas = '#f4f6f5', line = '#e3e8e6'
const s900 = '#0f172a', s700 = '#334155', s600 = '#475569', s500 = '#64748b', s400 = '#94a3b8', s300 = '#cbd5e1'
const emerald700 = '#047857', amber600 = '#d97706'
const sans = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'
const mono = '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace'
const eyebrow: CSSProperties = { fontFamily: mono, fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase' }
const badge: CSSProperties = { fontFamily: mono, fontSize: 10, letterSpacing: '0.05em', textTransform: 'uppercase' }
const inputS: CSSProperties = { width: '100%', boxSizing: 'border-box', borderRadius: 8, border: `1px solid ${line}`, background: '#fff', padding: '10px 14px', fontFamily: 'inherit', fontSize: 14, color: s900, outline: 'none' }
const outlineBtn: CSSProperties = { display: 'flex', width: '100%', boxSizing: 'border-box', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: 8, border: `1px solid ${line}`, background: '#fff', padding: '10px 16px', fontFamily: 'inherit', fontSize: 14, fontWeight: 500, color: s700, cursor: 'pointer' }
const primaryBtn: CSSProperties = { width: '100%', borderRadius: 8, border: 'none', background: brand600, padding: '10px 16px', fontFamily: 'inherit', fontSize: 14, fontWeight: 500, color: '#fff', cursor: 'pointer' }
const smallBtn = (primary = false): CSSProperties => ({ borderRadius: 8, border: primary ? 'none' : `1px solid ${line}`, background: primary ? brand600 : '#fff', color: primary ? '#fff' : s700, padding: '6px 12px', fontFamily: 'inherit', fontSize: 13, fontWeight: 500, cursor: 'pointer' })
const linkBtn: CSSProperties = { border: 'none', background: 'transparent', padding: 0, fontFamily: 'inherit', fontSize: 14, fontWeight: 500, color: brand600, cursor: 'pointer' }

const P = {
  key: 'M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z',
  trash: 'M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16',
  pencil: 'M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z',
  x: 'M6 18L18 6M6 6l12 12',
  plus: 'M12 5v14M5 12h14',
  face: 'M9 10h.01M15 10h.01M9.5 15a3.5 3.5 0 005 0M12 21a9 9 0 100-18 9 9 0 000 18z',
}
const Ico = ({ d, size = 16, sw = 1.8 }: { d: string; size?: number; sw?: number }) => (
  <svg width={size} height={size} fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
)
const GoogleIcon = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 01-2.4 3.63v3h3.87c2.26-2.09 3.55-5.17 3.55-8.87z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.94-2.91l-3.87-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0012 24z" />
    <path fill="#FBBC05" d="M5.27 14.29A7.2 7.2 0 014.89 12c0-.8.14-1.57.38-2.29V6.62H1.29A12 12 0 000 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 001.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
  </svg>
)
const Divider = ({ children }: { children: ReactNode }) => (
  <div style={{ margin: '20px 0', display: 'flex', alignItems: 'center', gap: 12, fontSize: 12, color: s400 }}>
    <div style={{ height: 1, flex: 1, background: line }} />{children}<div style={{ height: 1, flex: 1, background: line }} />
  </div>
)
const Label = ({ children }: { children: ReactNode }) => <div style={{ marginBottom: 6, fontSize: 13, fontWeight: 500, color: s700 }}>{children}</div>

type Pk = { id: string; name: string; added: string }
const seedPasskeys: Pk[] = [
  { id: 'iphone', name: 'iPhone', added: 'Nov 28' },
  { id: 'mac', name: 'MacBook Pro', added: 'Nov 30' },
]

// ---------- a phone-width frame ----------
const Frame = ({ title, children, dark = false, height = 700 }: { title: string; children: ReactNode; dark?: boolean; height?: number }) => (
  <div style={{ width: 375 + 20, flexShrink: 0 }}>
    <div style={{ ...eyebrow, color: s500, marginBottom: 8 }}>{title}</div>
    <div style={{ width: 375, height, border: `10px solid ${s900}`, borderRadius: 36, overflow: 'hidden', position: 'relative', boxSizing: 'content-box', background: dark ? 'rgba(6,32,27,0.6)' : canvas, display: 'flex', flexDirection: 'column' }}>
      {children}
    </div>
  </div>
)

// OS passkey sheet (stand-in for the system Face ID / Touch ID prompt)
const Sheet = ({ title, onDone, onCancel }: { title: string; onDone: () => void; onCancel: () => void }) => (
  <div style={{ position: 'absolute', inset: 0, background: 'rgba(15,23,42,0.45)', display: 'flex', alignItems: 'flex-end', zIndex: 5 }}>
    <div style={{ width: '100%', background: '#fff', borderRadius: '16px 16px 0 0', padding: '20px 20px 24px', textAlign: 'center', fontFamily: sans }}>
      <div style={{ margin: '0 auto 10px', width: 44, height: 44, borderRadius: 99, background: 'rgba(20,184,166,0.1)', color: brand600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.face} size={24} /></div>
      <div style={{ fontWeight: 600, fontSize: 15, color: s900 }}>{title}</div>
      <div style={{ marginTop: 4, fontSize: 12, color: s500 }}>Your device asks for Face ID, Touch ID or your PIN. Mock: tap Continue.</div>
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <button style={{ ...smallBtn(), flex: 1, padding: '9px 12px' }} onClick={onCancel}>Cancel</button>
        <button style={{ ...smallBtn(true), flex: 1, padding: '9px 12px' }} onClick={onDone}>Continue</button>
      </div>
    </div>
  </div>
)

// ---------- surface 1: sign-in ----------
const SignIn = ({ v }: { v: OptionValues }) => {
  const btnBelow = v.O1 === 'link'
  const [focus, setFocus] = useState(true)
  const [sheet, setSheet] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => { if (done) { const id = setTimeout(() => setDone(false), 2200); return () => clearTimeout(id) } }, [done])
  const start = () => setSheet(true)
  return (
    <Frame title="1 · Sign-in page">
      <div style={{ flex: 1, overflowY: 'auto', background: '#fff', padding: '40px 20px 24px', fontFamily: sans, color: s900 }}>
        <div style={{ ...eyebrow, color: s500 }}>Welcome back</div>
        <h1 style={{ margin: '4px 0 0', fontSize: 24, fontWeight: 600 }}>Sign in to TaskFlow</h1>
        <div style={{ marginTop: 32 }}>
          <button style={outlineBtn}><GoogleIcon />Continue with Google</button>
          {!btnBelow && (
            <button style={{ ...outlineBtn, marginTop: 10 }} onClick={start}>
              <span style={{ display: 'flex', color: brand600 }}><Ico d={P.key} /></span>Sign in with a passkey
            </button>
          )}
          <Divider>or</Divider>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ position: 'relative' }}>
            <Label>Email</Label>
            <input style={{ ...inputS, borderColor: focus ? brand500 : line, boxShadow: focus ? '0 0 0 2px rgba(20,184,166,0.2)' : 'none' }} placeholder="you@example.com" autoComplete="off" onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} />
            {v.O2 && focus && (
              <div style={{ position: 'absolute', left: 0, right: 0, top: 'calc(100% + 4px)', zIndex: 3, background: '#fff', border: `1px solid ${line}`, borderRadius: 10, boxShadow: '0 8px 24px rgba(15,23,42,0.15)', overflow: 'hidden' }}>
                <button onMouseDown={(e) => e.preventDefault()} onClick={start} style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 10, border: 'none', background: '#fff', padding: '10px 12px', textAlign: 'left', fontFamily: 'inherit', cursor: 'pointer' }}>
                  <span style={{ display: 'flex', color: brand600 }}><Ico d={P.key} /></span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 500, color: s900 }}>ryan@example.com</span>
                    <span style={{ display: 'block', fontSize: 11, color: s500 }}>Passkey · taskflow</span>
                  </span>
                </button>
                <div style={{ borderTop: `1px solid ${line}`, padding: '6px 12px', fontSize: 10, color: s400 }}>Browser suggestion (conditional UI)</div>
              </div>
            )}
          </div>
          <div>
            <Label>Password</Label>
            <input style={inputS} type="password" placeholder="••••••••" />
            <div style={{ marginTop: 6, textAlign: 'right', fontSize: 12 }}><button style={{ ...linkBtn, fontSize: 12 }}>Forgot password?</button></div>
          </div>
          <button style={primaryBtn}>Sign in</button>
        </div>
        {btnBelow ? (
          <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center', gap: 8, fontSize: 14 }}>
            <button style={linkBtn} onClick={start}>Sign in with a passkey</button>
            <span style={{ color: s300 }}>·</span>
            <button style={linkBtn}>Email me a sign-in link instead</button>
          </div>
        ) : (
          <button style={{ ...linkBtn, display: 'block', width: '100%', marginTop: 12, textAlign: 'center' }}>Email me a sign-in link instead</button>
        )}
        <p style={{ margin: '24px 0 0', textAlign: 'center', fontSize: 14, color: s500 }}>New here? <button style={linkBtn}>Create an account</button></p>
      </div>
      {done && <div style={{ position: 'absolute', left: 16, right: 16, bottom: 16, background: ink950, color: '#fff', borderRadius: 8, padding: '8px 12px', fontSize: 13, zIndex: 6 }}>Signed in with passkey. Opens the lists view.</div>}
      {sheet && <Sheet title="Sign in to TaskFlow with your passkey" onCancel={() => setSheet(false)} onDone={() => { setSheet(false); setDone(true) }} />}
    </Frame>
  )
}

// ---------- surface 2: nudge on the lists view ----------
const Lists = ({ v, via, setVia }: { v: OptionValues; via: string; setVia: (s: string) => void }) => {
  const [hidden, setHidden] = useState(false)
  const [added, setAdded] = useState(false)
  const [sheet, setSheet] = useState(false)
  const eligible = v.O3 === 'banner' && (v.O4 === 'any' || via === 'magic')
  const show = eligible && !hidden && !added
  const rows = [['Costco', '#0ea5e9', 18, '83%'], ['Grocery', '#10b981', 4, '100%'], ['HEB', '#8b5cf6', 3, '33%'], ['Books', '#06b6d4', 7, '14%']] as const
  return (
    <Frame title="2 · Post sign-in nudge">
      <header style={{ background: '#fff', borderBottom: `1px solid ${line}`, padding: '12px 16px', fontFamily: sans }}>
        <div style={{ ...eyebrow, fontWeight: 600, color: brand600 }}>TaskFlow</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: s900 }}>Lists</h1>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 99, padding: '2px 10px', fontSize: 11, fontWeight: 500, background: '#ecfdf5', color: emerald700 }}>Synced</span>
        </div>
      </header>
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px', fontFamily: sans, color: s900, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {show && (
          <div style={{ position: 'relative', borderRadius: 12, border: '1px solid rgba(20,184,166,0.35)', background: 'rgba(20,184,166,0.07)', padding: '14px 16px' }}>
            <button aria-label="Dismiss" onClick={() => setHidden(true)} style={{ position: 'absolute', top: 8, right: 8, border: 'none', background: 'transparent', color: s400, padding: 4, cursor: 'pointer', display: 'flex' }}><Ico d={P.x} size={14} sw={2} /></button>
            <div style={{ display: 'flex', gap: 12 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(20,184,166,0.15)', color: brand600, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Ico d={P.key} /></div>
              <div style={{ paddingRight: 16, fontSize: 14, lineHeight: 1.4, color: s700 }}><b style={{ color: s900 }}>Sign in faster next time.</b> Add a passkey to skip the email link.</div>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 12, paddingLeft: 44 }}>
              <button style={smallBtn(true)} onClick={() => setSheet(true)}>Add passkey</button>
              <button style={smallBtn()} onClick={() => setHidden(true)}>Not now</button>
            </div>
          </div>
        )}
        {added && <div style={{ borderRadius: 8, background: '#ecfdf5', color: emerald700, padding: '8px 12px', fontSize: 13 }}>Passkey added as “Passkey · Nov 30”. Next time, sign in with Face ID.</div>}
        {!show && !added && (
          <div style={{ borderRadius: 8, border: `1px dashed ${s300}`, padding: '8px 12px', fontSize: 12, color: s500 }}>
            No banner: {v.O3 === 'none' ? 'O3 is set to Account panel only.' : hidden ? 'dismissed (see D1 for how long it stays hidden).' : v.O4 === 'magic' && via !== 'magic' ? 'O4 only nudges after a magic-link sign-in.' : 'conditions not met.'}
            {hidden && <> <button style={{ ...linkBtn, fontSize: 12 }} onClick={() => setHidden(false)}>Show again</button></>}
          </div>
        )}
        <div style={{ borderRadius: 12, border: `1px solid ${line}`, background: '#fff', overflow: 'hidden' }}>
          {rows.map(([n, c, count, pct], i) => (
            <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 16px', borderTop: i ? `1px solid ${line}` : 'none', fontSize: 14 }}>
              <span style={{ width: 10, height: 10, borderRadius: 99, background: c }} />
              <span style={{ flex: 1, color: s700 }}>{n}</span>
              <b>{count}</b>
              <span style={{ width: 44, textAlign: 'right', fontSize: 12, color: pct === '100%' ? emerald700 : amber600 }}>{pct}</span>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 'auto', fontSize: 12, color: s500 }}>
          Mock helper, signed in via:{' '}
          {[['magic', 'Magic link'], ['password', 'Password']].map(([k, l]) => (
            <button key={k} onClick={() => { setVia(k); setHidden(false); setAdded(false) }} style={{ ...smallBtn(via === k), padding: '3px 10px', fontSize: 12, marginRight: 6 }}>{l}</button>
          ))}
          <button onClick={() => { setHidden(false); setAdded(false) }} style={{ ...smallBtn(), padding: '3px 10px', fontSize: 12 }}>Reset</button>
        </div>
      </div>
      {sheet && <Sheet title="Create a passkey for TaskFlow" onCancel={() => setSheet(false)} onDone={() => { setSheet(false); setAdded(true) }} />}
    </Frame>
  )
}

// ---------- surface 3: account panel ----------
const Account = ({ v, a }: { v: OptionValues; a: PointAnswers }) => {
  const d2 = a.D2 ?? 'allow', d3 = a.D3 ?? 'yes'
  const [list, setList] = useState<Pk[]>(seedPasskeys)
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const [naming, setNaming] = useState(false)
  const [newName, setNewName] = useState('')
  const [sheet, setSheet] = useState(false)
  const nameFirst = v.O5 === 'prompt'
  const last = list.length === 1

  const addNow = (name: string) => setList((l) => [...l, { id: `p${Date.now()}`, name, added: 'Nov 30' }])
  const onAdd = () => (nameFirst ? setNaming(true) : setSheet(true))
  const finishAdd = () => { addNow(nameFirst ? newName.trim() || 'My passkey' : 'Passkey · Nov 30'); setSheet(false); setNaming(false); setNewName('') }
  const saveRename = (id: string) => { const n = draft.trim(); if (n) setList((l) => l.map((p) => (p.id === id ? { ...p, name: n } : p))); setEditing(null) }
  const iconBtn: CSSProperties = { border: 'none', background: 'transparent', color: s400, padding: 6, borderRadius: 6, cursor: 'pointer', display: 'flex' }
  const liS: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', gap: 8 }

  const passkeys = (
    <section>
      <div style={{ ...eyebrow, color: s500, marginBottom: 8 }}>Passkeys</div>
      <ul style={{ margin: 0, padding: 0, listStyle: 'none', borderRadius: 8, border: `1px solid ${line}`, fontSize: 14 }}>
        {list.length === 0 && <li style={{ ...liS, color: s500 }}>No passkeys yet.</li>}
        {list.map((p, i) => (
          <li key={p.id} style={{ borderTop: i ? `1px solid ${line}` : 'none' }}>
            <div style={liS}>
              {editing === p.id ? (
                <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveRename(p.id); if (e.key === 'Escape') setEditing(null) }} onBlur={() => saveRename(p.id)} style={{ ...inputS, padding: '4px 8px', fontSize: 14, flex: 1, minWidth: 0 }} />
              ) : (
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                  <span style={{ display: 'flex', color: brand600 }}><Ico d={P.key} size={15} /></span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                </span>
              )}
              <span style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                <span style={{ ...badge, color: s400, marginRight: 4 }}>Added {p.added}</span>
                {!nameFirst && <button aria-label={`Rename ${p.name}`} title="Rename" style={iconBtn} onClick={() => { setEditing(p.id); setDraft(p.name) }}><Ico d={P.pencil} size={14} /></button>}
                <button aria-label={`Delete ${p.name}`} title={d2 === 'block' && last ? 'Add another passkey first' : 'Delete'} disabled={d2 === 'block' && last} style={{ ...iconBtn, opacity: d2 === 'block' && last ? 0.35 : 1, cursor: d2 === 'block' && last ? 'not-allowed' : 'pointer' }} onClick={() => setConfirmDel(p.id)}><Ico d={P.trash} size={14} /></button>
              </span>
            </div>
            {confirmDel === p.id && (
              <div style={{ background: '#fffbeb', borderTop: '1px solid #fef3c7', padding: '10px 12px', fontSize: 13, color: '#78350f' }}>
                Delete “{p.name}”?{last && ' This is your only passkey. You’ll sign in with a magic link next time.'}
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button style={{ ...smallBtn(), padding: '4px 10px' }} onClick={() => setConfirmDel(null)}>Cancel</button>
                  <button style={{ ...smallBtn(true), background: '#dc2626', padding: '4px 10px' }} onClick={() => { setList((l) => l.filter((x) => x.id !== p.id)); setConfirmDel(null) }}>Delete</button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {d2 === 'block' && last && <p style={{ margin: '6px 0 0', fontSize: 12, color: s500 }}>Delete is locked on your last passkey (D2: block). Add another first.</p>}
      {naming ? (
        <div style={{ marginTop: 10 }}>
          <Label>Name this passkey</Label>
          <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Work laptop" style={inputS} />
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button style={smallBtn()} onClick={() => { setNaming(false); setNewName('') }}>Cancel</button>
            <button style={smallBtn(true)} onClick={() => setSheet(true)}>Continue</button>
          </div>
        </div>
      ) : (
        <button style={{ ...outlineBtn, marginTop: 10, color: brand700 }} onClick={onAdd}><Ico d={P.plus} size={15} sw={2} />Add a passkey</button>
      )}
      <p style={{ margin: '8px 0 0', fontSize: 12, color: s500 }}>Passkeys let you sign in with Face ID, Touch ID or your device PIN. No email link needed.</p>
    </section>
  )

  const password = (
    <section>
      <div style={{ ...eyebrow, color: s500, marginBottom: 8 }}>Set a password</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <input style={inputS} type="password" placeholder="At least 8 characters" />
        <button style={{ ...primaryBtn, opacity: 0.6 }}>Set password</button>
      </div>
    </section>
  )

  return (
    <Frame title="3 · Account panel" dark height={760}>
      <div style={{ flex: 1, display: 'flex', alignItems: 'flex-end', minHeight: 0 }}>
        <div style={{ width: '100%', maxHeight: '100%', display: 'flex', flexDirection: 'column', background: '#fff', borderRadius: '12px 12px 0 0', overflow: 'hidden', fontFamily: sans, color: s900 }}>
          <div style={{ borderBottom: `1px solid ${line}`, padding: '16px 24px' }}>
            <div style={{ ...eyebrow, color: s500 }}>Account</div>
            <h2 style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 600 }}>Ryan Le</h2>
            <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: s600 }}>
              ryan@example.com
              <span style={{ borderRadius: 99, background: '#ecfdf5', padding: '2px 8px', fontSize: 11, fontWeight: 500, color: emerald700 }}>Verified</span>
            </div>
          </div>
          <div style={{ overflowY: 'auto', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 24 }}>
            <section>
              <div style={{ ...eyebrow, color: s500, marginBottom: 8 }}>Sign-in methods</div>
              <ul style={{ margin: 0, padding: 0, listStyle: 'none', borderRadius: 8, border: `1px solid ${line}`, fontSize: 14 }}>
                <li style={liS}><span>Magic link</span><span style={{ ...badge, color: s400 }}>Always available</span></li>
              </ul>
            </section>
            {d3 === 'yes' ? <>{passkeys}{password}</> : <>{password}{passkeys}</>}
          </div>
        </div>
      </div>
      {sheet && <Sheet title="Create a passkey for TaskFlow" onCancel={() => setSheet(false)} onDone={finishAdd} />}
    </Frame>
  )
}

// ---------- stage ----------
const App = ({ v, a }: { v: OptionValues; a: PointAnswers }) => {
  const [via, setVia] = useState('magic')
  const d1 = a.D1 ?? '30d', d2 = a.D2 ?? 'allow', d3 = a.D3 ?? 'yes'
  const notes: ReactNode[] = [
    <><b>AuthPage.tsx</b>: {v.O1 === 'button' ? 'adds a full-width secondary button under “Continue with Google”, above the “or” divider' : 'adds a text link next to “Email me a sign-in link instead”'}{v.O2 ? '; email input gets autoComplete="username webauthn" and conditional-UI mediation on mount' : '; no conditional UI'}.</>,
    <><b>Better Auth</b>: passkey plugin on the server (new <code>passkey</code> table via a migration) and passkeyClient on the client. {v.O3 === 'banner' ? <>The nudge is a dismissable banner in ListsView; “Not now” hides it {d1 === '30d' ? 'for 30 days (localStorage timestamp)' : 'for this session only'}; shown {v.O4 === 'magic' ? 'only after a magic-link sign-in' : 'after any sign-in without a passkey'}.</> : 'No nudge; users find Passkeys in the Account panel only.'}</>,
    <><b>AccountPanel.tsx</b>: new Passkeys section {d3 === 'yes' ? 'between “Sign-in methods” and the password section' : 'after the password section'}; {v.O5 === 'auto' ? 'new passkeys are auto-named from the date, with inline rename' : 'asks for a name before registering'}; deleting the last passkey {d2 === 'allow' ? 'is allowed with a warning' : 'is blocked'}.</>,
    <><b>Needs your WebAuthn rpID/origin settings</b> per environment (localhost vs prod). Passkeys registered locally will not work on prod.</>,
  ]
  const ctl: CSSProperties = { ...smallBtn(), padding: '4px 10px', fontSize: 12 }
  return (
    <div style={{ fontFamily: sans, color: s900 }}>
      <div style={{ marginBottom: 12, fontSize: 12, color: s500 }}>Try it: tap the passkey buttons and the email field suggestion, dismiss the banner, rename, add and delete passkeys. Each phone is 375px wide.</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28, alignItems: 'flex-start' }}>
        <SignIn v={v} />
        <Lists v={v} via={via} setVia={setVia} />
        <Account v={v} a={a} />
      </div>
      <div style={{ marginTop: 20, background: '#fff', border: `1px solid ${line}`, borderRadius: 12, padding: '14px 18px', maxWidth: 820 }}>
        <div style={{ ...eyebrow, color: s400 }}>Notes · what changes in code</div>
        <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.55, color: s700 }}>
          {notes.map((n, i) => <li key={i} style={{ marginTop: i ? 6 : 0 }}>{n}</li>)}
        </ul>
      </div>
      <span style={{ display: 'none' }}><button style={ctl} /></span>
    </div>
  )
}

export default defineMock({
  id: 'passkeys',
  title: 'Passkeys: sign in, nudge, account panel',
  version: '1',
  options: [
    { id: 'O1', label: 'Passkey button placement on sign-in', choices: [{ value: 'button', label: 'Full-width button under “Continue with Google”, above “or” (recommended)' }, { value: 'link', label: 'Text link below the form, next to “Email me a sign-in link instead”' }], default: 'button', recommended: 'button' },
    { id: 'O2', label: 'Passkey autofill in the email field (browser suggests saved passkeys)', default: true, recommended: true },
    { id: 'O3', label: 'Post sign-in nudge', choices: [{ value: 'banner', label: 'Dismissable banner at the top of the lists view (recommended)' }, { value: 'none', label: 'No nudge, Account panel only' }], default: 'banner', recommended: 'banner' },
    { id: 'O4', label: 'When the nudge shows', choices: [{ value: 'magic', label: 'Only after a magic-link sign-in (recommended)' }, { value: 'any', label: 'After any sign-in while the user has no passkey' }], default: 'magic', recommended: 'magic' },
    { id: 'O5', label: 'Naming a new passkey', choices: [{ value: 'auto', label: 'Auto-named from the date, inline rename in the list (recommended)' }, { value: 'prompt', label: 'Ask for a name before registering' }], default: 'auto', recommended: 'auto' },
  ],
  points: [
    { id: 'D1', question: '“Not now” on the nudge: how long should it stay hidden?', choices: [{ value: '30d', label: 'Hide for 30 days (recommended): asks again later without nagging every sign-in' }, { value: 'session', label: 'Hide for this session only' }], recommended: '30d' },
    { id: 'D2', question: 'Deleting the last passkey when the user has no password and no Google?', choices: [{ value: 'allow', label: 'Allow with a warning: “You’ll sign in with a magic link next time.” (recommended)' }, { value: 'block', label: 'Block it' }], recommended: 'allow' },
    { id: 'D3', question: 'Should the Passkeys section sit between “Sign-in methods” and the password section?', choices: [{ value: 'yes', label: 'Yes (recommended)' }, { value: 'no', label: 'No, after the password section' }], recommended: 'yes' },
    { id: 'D4', question: 'Anything else you want on these screens?' },
  ],
  render: (v, answers) => <App v={v} a={answers} />,
})
