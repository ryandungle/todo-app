import { useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { defineMock } from '@planning/kit'
import type { OptionValues, PointAnswers } from '@planning/kit'

// ---------- styles (tokens from src/client/styles.css) ----------
const ink950 = '#06201b'
const brand600 = '#0d9488', brand500 = '#14b8a6', brand700 = '#0f766e'
const canvas = '#f4f6f5', line = '#e3e8e6'
const s900 = '#0f172a', s700 = '#334155', s600 = '#475569', s500 = '#64748b', s400 = '#94a3b8', s300 = '#cbd5e1'
const emerald700 = '#047857', amber700 = '#b45309', red = '#dc2626'
const sans = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'
const mono = '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace'
const eyebrow: CSSProperties = { fontFamily: mono, fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase' }
const inputS: CSSProperties = { width: '100%', boxSizing: 'border-box', borderRadius: 8, border: `1px solid ${line}`, background: '#fff', padding: '10px 14px', fontFamily: 'inherit', fontSize: 14, color: s900, outline: 'none' }
const outlineBtn: CSSProperties = { display: 'flex', width: '100%', boxSizing: 'border-box', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: 8, border: `1px solid ${line}`, background: '#fff', padding: '10px 16px', fontFamily: 'inherit', fontSize: 14, fontWeight: 500, color: s700, cursor: 'pointer' }
const primaryBtn: CSSProperties = { width: '100%', borderRadius: 8, border: 'none', background: brand600, padding: '10px 16px', fontFamily: 'inherit', fontSize: 14, fontWeight: 500, color: '#fff', cursor: 'pointer' }
const smallBtn = (primary = false): CSSProperties => ({ borderRadius: 8, border: primary ? 'none' : `1px solid ${line}`, background: primary ? brand600 : '#fff', color: primary ? '#fff' : s700, padding: '6px 12px', fontFamily: 'inherit', fontSize: 13, fontWeight: 500, cursor: 'pointer', whiteSpace: 'nowrap' })
const linkBtn: CSSProperties = { border: 'none', background: 'transparent', padding: 0, fontFamily: 'inherit', fontSize: 14, fontWeight: 500, color: brand600, cursor: 'pointer' }
const pill = (bg: string, fg: string): CSSProperties => ({ fontFamily: mono, fontSize: 10, letterSpacing: '0.05em', textTransform: 'uppercase', borderRadius: 99, padding: '2px 8px', background: bg, color: fg, whiteSpace: 'nowrap', display: 'inline-block' })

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
const Eyebrow = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => <div style={{ ...eyebrow, color: s500, ...style }}>{children}</div>

const Frame = ({ title, width = 375, height = 700, children }: { title: string; width?: number; height?: number; children: ReactNode }) => (
  <div style={{ width: width + 20, maxWidth: '100%', flexShrink: 0 }}>
    <div style={{ ...eyebrow, color: s500, marginBottom: 8 }}>{title}</div>
    <div style={{ width, maxWidth: '100%', height, border: `10px solid ${ink950}`, borderRadius: 24, overflow: 'hidden', position: 'relative', boxSizing: 'content-box', background: canvas, display: 'flex', flexDirection: 'column' }}>
      {children}
    </div>
  </div>
)

const Note = ({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode }) => {
  const t = { info: ['rgba(20,184,166,0.08)', 'rgba(20,184,166,0.35)', s700], warn: ['#fffbeb', '#fde68a', '#78350f'], error: ['#fef2f2', '#fecaca', '#991b1b'], ok: ['#ecfdf5', '#a7f3d0', emerald700] }[tone]
  return <div style={{ borderRadius: 8, border: `1px solid ${t[1]}`, background: t[0], color: t[2], padding: '8px 12px', fontSize: 13, lineHeight: 1.45 }}>{children}</div>
}

// ---------- fake data ----------
type Status = 'pending' | 'accepted' | 'expired'
type Invite = { id: string; email: string; by: string; sent: string; status: Status; code: string }
const ME = 'You'
const seedInvites: Invite[] = [
  { id: 'i1', email: 'kai.nakamura@example.com', by: ME, sent: 'Dec 1', status: 'pending', code: 'k7Qa' },
  { id: 'i2', email: 'lena.fischer@example.com', by: ME, sent: 'Nov 20', status: 'accepted', code: 'x91b' },
  { id: 'i3', email: 'omar.haddad@example.com', by: ME, sent: 'Nov 2', status: 'expired', code: 'p03z' },
]
const otherInvites: Invite[] = [
  { id: 'o1', email: 'ines.rocha@example.com', by: 'Anna Berg', sent: 'Dec 2', status: 'pending', code: 'm4Tn' },
  { id: 'o2', email: 'sam.okafor@example.com', by: 'Minh Tran', sent: 'Nov 25', status: 'accepted', code: 'w2Ld' },
  { id: 'o3', email: 'yuki.sato@example.com', by: 'Minh Tran', sent: 'Oct 30', status: 'expired', code: 'c8Rv' },
]
const statusPill = (s: Status) => (s === 'pending' ? pill('#fffbeb', amber700) : s === 'accepted' ? pill('#ecfdf5', emerald700) : pill('#f1f5f9', s500))
const CAP = 5

// ---------- screen 1: auth page ----------
type Who = 'visitor' | 'invited'
type Mode = 'signin' | 'signup' | 'magic'

const AuthScreen = ({ v, a }: { v: OptionValues; a: PointAnswers }) => {
  const emailBound = v.O2 === 'email'
  const hideLink = v.O4 === 'hide'
  const d4 = a.D4 ?? 'clear'
  const [who, setWho] = useState<Who>('visitor')
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [result, setResult] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null)

  const effMode: Mode = who === 'invited' ? 'signup' : mode === 'signup' && hideLink ? 'signin' : mode
  const reset = () => setResult(null)
  const pickWho = (w: Who) => { setWho(w); setMode(w === 'invited' ? 'signup' : 'signin'); setEmail(''); reset() }

  const googleClick = () => {
    if (who === 'invited') return setResult({ tone: 'ok', text: emailBound ? 'Google email matches the invite. Account created, opens the lists view.' : 'Invite link carried through Google. Account created, opens the lists view.' })
    setResult({ tone: 'error', text: 'TaskFlow is invite-only. Ask a current user for an invite.' })
  }
  const magicClick = () => {
    if (who === 'invited') return setResult({ tone: 'ok', text: 'Check your email. The sign-in link creates your account.' })
    if (d4 === 'silent') return setResult({ tone: 'ok', text: 'If an account exists for that email, we sent a sign-in link.' })
    setResult({ tone: 'error', text: 'TaskFlow is invite-only. That email has no invite.' })
  }
  const passwordClick = () => {
    if (who === 'invited') return setResult({ tone: 'ok', text: 'Account created. Opens the lists view.' })
    setResult({ tone: 'error', text: 'TaskFlow is invite-only. That email has no invite.' })
  }

  const heading = effMode === 'signup' ? 'Create your account' : effMode === 'magic' ? 'Email me a sign-in link' : 'Sign in to TaskFlow'
  const kicker = effMode === 'signup' ? 'Join TaskFlow' : 'Welcome back'
  const lockedEmail = who === 'invited' && emailBound ? 'jordan.lee@example.com' : email
  const resultEl = result && <div style={{ marginTop: 14 }}><Note tone={result.tone}>{result.text}</Note></div>

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28, alignItems: 'flex-start' }}>
      <Frame title="Signed-out visitor">
        <div style={{ flex: 1, overflowY: 'auto', background: '#fff', padding: '36px 20px 24px', fontFamily: sans, color: s900 }}>
          <Eyebrow>{kicker}</Eyebrow>
          <h1 style={{ margin: '4px 0 0', fontSize: 24, fontWeight: 600 }}>{heading}</h1>

          {who === 'invited' && (
            <div style={{ marginTop: 16 }}>
              <Note tone="ok"><b>Anna Berg invited you to TaskFlow.</b> {emailBound ? 'Use this email to sign up. Any sign-in method works.' : 'Pick a way to sign up. This invite works once.'}</Note>
            </div>
          )}
          {who === 'visitor' && hideLink && effMode === 'signin' && (
            <div style={{ marginTop: 16 }}><Note>TaskFlow is invite-only. Ask a current user for an invite.</Note></div>
          )}

          <div style={{ marginTop: 24 }}>
            <button style={outlineBtn} onClick={googleClick}><GoogleIcon />Continue with Google</button>
            <Divider>or</Divider>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {effMode === 'signup' && (
              <div><Label>Name</Label><input style={inputS} placeholder="Your name" defaultValue={who === 'invited' ? 'Jordan Lee' : ''} /></div>
            )}
            <div>
              <Label>Email</Label>
              <input
                style={{ ...inputS, background: who === 'invited' && emailBound ? '#f8fafc' : '#fff' }}
                placeholder="you@example.com"
                value={lockedEmail}
                readOnly={who === 'invited' && emailBound}
                onChange={(e) => { setEmail(e.target.value); reset() }}
              />
              {who === 'invited' && emailBound && <div style={{ marginTop: 4, fontSize: 12, color: s500 }}>Locked to the email that was invited.</div>}
            </div>
            {effMode !== 'magic' && (
              <div><Label>Password</Label><input style={inputS} type="password" placeholder="••••••••" /></div>
            )}
            <button style={primaryBtn} onClick={effMode === 'magic' ? magicClick : effMode === 'signup' ? passwordClick : reset}>
              {effMode === 'signup' ? 'Create account' : effMode === 'magic' ? 'Send sign-in link' : 'Sign in'}
            </button>
          </div>
          {resultEl}
          {effMode !== 'magic' ? (
            <button style={{ ...linkBtn, display: 'block', width: '100%', marginTop: 12, textAlign: 'center' }} onClick={() => { setMode('magic'); reset() }}>Email me a sign-in link instead</button>
          ) : (
            <button style={{ ...linkBtn, display: 'block', width: '100%', marginTop: 12, textAlign: 'center' }} onClick={() => { setMode(who === 'invited' ? 'signup' : 'signin'); reset() }}>Back</button>
          )}
          {!hideLink && (
            <p style={{ margin: '24px 0 0', textAlign: 'center', fontSize: 14, color: s500 }}>
              {effMode === 'signup' ? 'Have an account? ' : 'New here? '}
              <button style={linkBtn} onClick={() => { setMode(effMode === 'signup' ? 'signin' : 'signup'); reset() }}>{effMode === 'signup' ? 'Sign in' : 'Create an account'}</button>
            </p>
          )}
        </div>
      </Frame>

      <div style={{ flex: '1 1 280px', maxWidth: 420, fontFamily: sans }}>
        <Eyebrow style={{ marginBottom: 8 }}>Who is looking at the page</Eyebrow>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button style={smallBtn(who === 'visitor')} onClick={() => pickWho('visitor')}>Uninvited visitor</button>
          <button style={smallBtn(who === 'invited')} onClick={() => pickWho('invited')}>Arrived from invite email</button>
        </div>
        <div style={{ marginTop: 14, fontSize: 13, lineHeight: 1.55, color: s700 }}>
          {who === 'visitor' ? (
            <>
              <p style={{ margin: 0 }}>Try to get in without an invite:</p>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                <li><b>Google:</b> tap Continue with Google.</li>
                <li><b>Magic link:</b> tap Email me a sign-in link instead, type any email, send.</li>
                <li><b>Password:</b> {hideLink ? 'not reachable. O4 removed the sign-up form.' : 'tap Create an account, fill the form, submit.'}</li>
              </ul>
              <p style={{ margin: '10px 0 0' }}>
                {hideLink ? 'With O4 on remove-link, nobody sees a sign-up form, but Google and magic link still reach the same server check.' : 'With O4 on keep-link, the form shows and fails after submit.'}
              </p>
              {!hideLink && mode === 'signup' && <div style={{ marginTop: 10 }}><button style={smallBtn(true)} onClick={passwordClick}>Submit sign-up as uninvited</button></div>}
            </>
          ) : (
            <p style={{ margin: 0 }}>
              {emailBound
                ? 'Email-bound invite: the link opens sign-up with the invited email filled and locked. Password, Google and magic link all work, as long as the email matches.'
                : 'Link invite: the link opens sign-up with the email field free. The token travels with the visitor through Google and magic link.'}
            </p>
          )}
        </div>
        <div style={{ marginTop: 14, padding: '10px 12px', borderRadius: 8, border: `1px solid ${line}`, background: '#fff', fontSize: 12, color: s500, lineHeight: 1.5 }}>
          Server check on user creation covers all three paths: {emailBound ? 'is this email on the invite allowlist?' : 'was a valid, unused invite token presented?'} If not, creation is refused.
        </div>
      </div>
    </div>
  )
}

// ---------- invite manager (form + list) ----------
const InviteManager = ({ v, a, admin }: { v: OptionValues; a: PointAnswers; admin: boolean }) => {
  const emailBound = v.O2 === 'email'
  const d1 = a.D1 ?? '7d', d2 = a.D2 ?? 'none', d3 = a.D3 ?? 'admin-view'
  const expiryText = d1 === '7d' ? '7 days' : d1 === '30d' ? '30 days' : 'never'
  const [mine, setMine] = useState<Invite[]>(seedInvites)
  const [email, setEmail] = useState('')
  const [err, setErr] = useState('')
  const [toast, setToast] = useState('')
  const [copied, setCopied] = useState('')
  const [others, setOthers] = useState<Invite[]>(otherInvites)

  const pendingMine = mine.filter((i) => i.status === 'pending').length
  const capped = d2 !== 'none' && pendingMine >= CAP
  const cap = d2 === 'cap' ? `${CAP} pending invites per user` : d2 === 'admin' ? `Your limit is ${CAP} pending invites (set by an admin)` : ''

  const add = (invEmail: string) => {
    const n = mine.length + others.length + 1
    setMine((l) => [{ id: `n${n}`, email: invEmail, by: admin ? 'Ryan Le' : ME, sent: 'Dec 3', status: 'pending', code: `z${n}Qe` }, ...l])
  }
  const send = () => {
    if (emailBound) {
      const t = email.trim()
      if (!/^\S+@\S+\.\S+$/.test(t)) return setErr('Enter a valid email')
      if (mine.some((i) => i.email === t && i.status === 'pending')) return setErr('That email already has a pending invite')
      add(t); setEmail(''); setErr(''); setToast(`Invite sent to ${t}.`)
    } else {
      add(''); setToast('Invite link created. Copy it and send it yourself.')
    }
  }
  const revoke = (id: string, isMine: boolean) => {
    const f = (l: Invite[]) => l.map((i) => (i.id === id ? { ...i, status: 'expired' as Status } : i))
    if (isMine) setMine(f); else setOthers(f)
    setToast('Invite revoked.')
  }
  const copy = (code: string) => { setCopied(code); setToast('Link copied.') }
  const label = (i: Invite) => (i.email || `Invite link ·· ${i.code}`)
  const showBy = admin && d3 === 'admin-view'
  const all = showBy ? [...mine, ...others] : mine

  return (
    <div style={{ fontFamily: sans, color: s900, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div>
        <Label>{emailBound ? 'Invite by email' : 'Invite someone'}</Label>
        {emailBound ? (
          <div style={{ display: 'flex', gap: 8 }}>
            <input style={{ ...inputS, flex: 1, minWidth: 0, padding: '8px 12px', borderColor: err ? '#f87171' : line }} placeholder="friend@example.com" value={email} onChange={(e) => { setEmail(e.target.value); setErr('') }} />
            <button style={{ ...smallBtn(true), padding: '8px 14px', opacity: capped || !email.trim() ? 0.4 : 1 }} disabled={capped || !email.trim()} onClick={send}>Send invite</button>
          </div>
        ) : (
          <button style={{ ...smallBtn(true), padding: '8px 14px', opacity: capped ? 0.4 : 1 }} disabled={capped} onClick={send}>Create invite link</button>
        )}
        {err && <div style={{ marginTop: 4, fontSize: 12, color: red }}>{err}</div>}
        <div style={{ marginTop: 6, fontSize: 12, color: s500 }}>
          {emailBound ? 'They can sign up with password, Google or a magic link, using that exact email.' : 'Each link works once. Anyone with the link can register until it is used.'} Expires {expiryText === 'never' ? 'never' : `in ${expiryText}`}.
          {cap && <> {cap}{d2 !== 'none' ? ` (${pendingMine} of ${CAP} used)` : ''}.</>}
        </div>
        {capped && <div style={{ marginTop: 6 }}><Note tone="warn">Limit reached. Revoke a pending invite to send another.</Note></div>}
        {toast && <div style={{ marginTop: 8 }}><Note tone="ok">{toast}</Note></div>}
      </div>

      <div>
        <Eyebrow style={{ marginBottom: 8 }}>{admin ? 'All invites' : 'Your invites'}</Eyebrow>
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', borderRadius: 8, border: `1px solid ${line}`, background: '#fff', fontSize: 14 }}>
          {all.length === 0 && <li style={{ padding: '10px 12px', color: s500 }}>No invites yet.</li>}
          {all.map((i, idx) => {
            const isMine = mine.some((m) => m.id === i.id)
            return (
              <li key={i.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', borderTop: idx ? `1px solid ${line}` : 'none' }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: s900 }}>{label(i)}</span>
                  <span style={{ display: 'block', fontSize: 11, color: s500 }}>
                    Sent {i.sent}{showBy && <> · Invited by <b style={{ color: s700 }}>{i.by}</b></>}
                    {i.status === 'pending' && d1 !== 'never' && <> · expires in {d1 === '7d' ? '6' : '29'} days</>}
                  </span>
                </span>
                <span style={statusPill(i.status)}>{i.status}</span>
                {!emailBound && i.status === 'pending' && <button style={{ ...smallBtn(), padding: '4px 8px', fontSize: 12 }} onClick={() => copy(i.code)}>{copied === i.code ? 'Copied' : 'Copy link'}</button>}
                {i.status === 'pending' && (isMine || (admin && d3 === 'admin-view')) && <button style={{ ...smallBtn(), padding: '4px 8px', fontSize: 12, color: red }} onClick={() => revoke(i.id, isMine)}>Revoke</button>}
              </li>
            )
          })}
        </ul>
        {admin && d3 === 'inviter-only' && <div style={{ marginTop: 6, fontSize: 12, color: s500 }}>D3 on inviter-only: admins see only the invites they sent, with no Invited by column.</div>}
      </div>
    </div>
  )
}

// ---------- screen 2: sending an invite ----------
type Nav = 'lists' | 'invites' | 'account' | 'users'
const InviteScreen = ({ v, a }: { v: OptionValues; a: PointAnswers }) => {
  const anyUser = v.O1 === 'any'
  const sidebarItem = anyUser && v.O3 === 'sidebar'
  const [role, setRole] = useState<'user' | 'admin'>('user')
  const [navRaw, setNav] = useState<Nav>('account')
  const admin = role === 'admin'
  const canSeeInvites = anyUser || admin
  const items: [Nav, string][] = [['lists', 'Lists'], ...(sidebarItem ? [['invites', 'Invite people'] as [Nav, string]] : []), ['account', 'Account'], ...(admin ? [['users', 'Users'] as [Nav, string]] : [])]
  const nav: Nav = items.some(([k]) => k === navRaw) ? navRaw : 'account'

  const header = (t: string, sub: string) => (
    <div style={{ borderBottom: `1px solid ${line}`, background: '#fff', padding: '14px 20px' }}>
      <Eyebrow>{sub}</Eyebrow>
      <h2 style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 600, color: s900 }}>{t}</h2>
    </div>
  )
  let body: ReactNode
  if (nav === 'lists') {
    body = (
      <div style={{ padding: 20, fontFamily: sans, fontSize: 14, color: s700 }}>
        <div style={{ borderRadius: 12, border: `1px solid ${line}`, background: '#fff' }}>
          {['Costco', 'Grocery', 'Books'].map((n, i) => <div key={n} style={{ padding: '11px 16px', borderTop: i ? `1px solid ${line}` : 'none' }}>{n}</div>)}
        </div>
      </div>
    )
  } else if (nav === 'invites') {
    body = <div>{header('Invite people', 'Invites')}<div style={{ padding: 20 }}><InviteManager v={v} a={a} admin={false} /></div></div>
  } else if (nav === 'users') {
    body = (
      <div>
        {header('Users', 'Admin')}
        <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ borderRadius: 8, border: `1px solid ${line}`, background: '#fff', fontSize: 13, fontFamily: sans }}>
            <div style={{ display: 'flex', padding: '8px 12px', background: '#f8fafc', ...eyebrow, fontSize: 10, color: s500, gap: 8 }}>
              <span style={{ flex: 2 }}>User</span>{(a.D3 ?? 'admin-view') === 'admin-view' && <span style={{ flex: 1 }}>Invited by</span>}
            </div>
            {[['Anna Berg', 'anna.berg@example.com', 'Ryan Le'], ['Minh Tran', 'minh@example.com', 'Anna Berg'], ['Priya Nair', 'priya.nair@example.com', 'Anna Berg']].map(([n, e, by]) => (
              <div key={e} style={{ display: 'flex', padding: '8px 12px', borderTop: `1px solid ${line}`, gap: 8, color: s700 }}>
                <span style={{ flex: 2, minWidth: 0 }}><b style={{ color: s900 }}>{n}</b><br /><span style={{ fontSize: 11, color: s500 }}>{e}</span></span>
                {(a.D3 ?? 'admin-view') === 'admin-view' && <span style={{ flex: 1 }}>{by}</span>}
              </div>
            ))}
          </div>
          <div><Eyebrow style={{ marginBottom: 8, color: brand700 }}>Invite people</Eyebrow><InviteManager v={v} a={a} admin /></div>
        </div>
      </div>
    )
  } else {
    body = (
      <div>
        {header('Jordan Lee', 'Account')}
        <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 22 }}>
          <section>
            <Eyebrow style={{ marginBottom: 8 }}>Sign-in methods</Eyebrow>
            <div style={{ borderRadius: 8, border: `1px solid ${line}`, background: '#fff', padding: '8px 12px', fontSize: 14, fontFamily: sans, color: s700 }}>Magic link</div>
          </section>
          {anyUser && v.O3 === 'account' && (
            <section><Eyebrow style={{ marginBottom: 8, color: brand700 }}>Invite people</Eyebrow><InviteManager v={v} a={a} admin={false} /></section>
          )}
          {!canSeeInvites && <Note>No invite section here. With O1 on admins only, normal users cannot invite. Switch to Admin above to see the form.</Note>}
          {admin && !anyUser && <Note>Invites for admins live in the Users view. Open the Users tab.</Note>}
        </div>
      </div>
    )
  }

  const side = (
    <div style={{ width: 150, flexShrink: 0, background: ink950, color: '#fff', padding: '16px 10px', fontFamily: sans, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ padding: '0 8px 12px', fontWeight: 600 }}>Task<span style={{ color: '#2dd4bf' }}>Flow</span></div>
      {items.map(([k, l]) => (
        <button key={k} onClick={() => setNav(k)} style={{ textAlign: 'left', border: 'none', borderRadius: 6, padding: '7px 8px', fontFamily: 'inherit', fontSize: 13, cursor: 'pointer', background: nav === k ? 'rgba(45,212,191,0.15)' : 'transparent', color: nav === k ? '#5eead4' : '#cbd5e1' }}>{l}</button>
      ))}
    </div>
  )

  return (
    <div style={{ fontFamily: sans }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, fontSize: 12, color: s500 }}>
        Signed in as:
        <button style={smallBtn(role === 'user')} onClick={() => setRole('user')}>Normal user</button>
        <button style={smallBtn(role === 'admin')} onClick={() => { setRole('admin'); if (!anyUser) setNav('users') }}>Admin</button>
      </div>
      <Frame title="2 · Sending an invite" width={640} height={680}>
        <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
          {side}
          <div style={{ flex: 1, overflowY: 'auto', minWidth: 0 }}>{body}</div>
        </div>
      </Frame>
      <SharePreview v={v} anyUser={anyUser || admin} />
    </div>
  )
}

// ---------- share panel preview (O5) ----------
const SharePreview = ({ v, anyUser }: { v: OptionValues; anyUser: boolean }) => {
  const offer = v.O5 === 'invite' && anyUser
  const [email, setEmail] = useState('new.person@example.com')
  const [step, setStep] = useState<'idle' | 'error' | 'invited'>('idle')
  return (
    <div style={{ marginTop: 24, maxWidth: 420 }}>
      <Eyebrow style={{ marginBottom: 8 }}>Share panel preview (O5)</Eyebrow>
      <div style={{ borderRadius: 12, background: '#fff', border: `1px solid ${line}`, overflow: 'hidden', fontFamily: sans, color: s900 }}>
        <div style={{ borderBottom: `1px solid ${line}`, padding: '12px 20px' }}>
          <Eyebrow>Share list</Eyebrow>
          <div style={{ fontSize: 17, fontWeight: 600 }}>Grocery</div>
        </div>
        <div style={{ padding: '14px 20px' }}>
          <Label>Invite by email</Label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input style={{ ...inputS, flex: 1, minWidth: 0, padding: '8px 12px', borderColor: step === 'error' ? '#f87171' : line }} value={email} onChange={(e) => { setEmail(e.target.value); setStep('idle') }} />
            <button style={{ ...smallBtn(true), padding: '8px 16px' }} onClick={() => setStep('error')}>Add</button>
          </div>
          {step === 'error' && (
            <div style={{ marginTop: 8, fontSize: 13 }}>
              <div style={{ color: red }}>No account with that email</div>
              {offer && <button style={{ ...smallBtn(), marginTop: 8, color: brand700 }} onClick={() => setStep('invited')}>Invite them to TaskFlow</button>}
            </div>
          )}
          {step === 'invited' && <div style={{ marginTop: 8 }}><Note tone="ok">Invite sent to {email}. They are added to Grocery once they register.</Note></div>}
          {!offer && v.O5 === 'invite' && <div style={{ marginTop: 8, fontSize: 12, color: s500 }}>O5 invite button hidden: only admins can invite under O1, and you are a normal user.</div>}
        </div>
      </div>
    </div>
  )
}

// ---------- screen 3: the email ----------
const EmailScreen = ({ v, a }: { v: OptionValues; a: PointAnswers }) => {
  const emailBound = v.O2 === 'email'
  const d1 = a.D1 ?? '7d'
  const exp = d1 === '7d' ? 'This invite expires in 7 days.' : d1 === '30d' ? 'This invite expires in 30 days.' : 'This invite does not expire.'
  const url = emailBound ? 'https://taskflow.example.com/auth?mode=signup&invite=k7Qa' : 'https://taskflow.example.com/auth?invite=k7Qa91xZ'
  return (
    <div style={{ fontFamily: sans, maxWidth: 560 }}>
      {!emailBound && <div style={{ marginBottom: 12 }}><Note tone="warn">O2 is on shareable link: no email is sent by default. The inviter copies the link and sends it themselves. This preview is the optional email you could add.</Note></div>}
      <div style={{ ...eyebrow, color: s500, marginBottom: 8 }}>3 · The invite email</div>
      <div style={{ borderRadius: 8, border: `1px solid ${line}`, background: '#fff', padding: '8px 12px', fontSize: 12, color: s600, marginBottom: 10, lineHeight: 1.6 }}>
        <b>To:</b> jordan.lee@example.com<br /><b>Subject:</b> Anna Berg invited you to TaskFlow
      </div>
      <div style={{ background: canvas, border: `1px solid ${line}`, borderRadius: 12, padding: '28px 16px' }}>
        <div style={{ maxWidth: 480, margin: '0 auto', background: '#fff', border: `1px solid ${line}`, borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ background: ink950, padding: '20px 28px', color: '#fff', fontWeight: 600, fontSize: 16 }}>Task<span style={{ color: '#2dd4bf' }}>Flow</span></div>
          <div style={{ padding: 28 }}>
            <p style={{ margin: '0 0 8px', fontFamily: mono, fontSize: 10, letterSpacing: '.2em', textTransform: 'uppercase', color: s500 }}>You are invited</p>
            <h1 style={{ margin: '0 0 16px', fontSize: 20, fontWeight: 600 }}>Anna Berg invited you to TaskFlow</h1>
            <p style={{ margin: '0 0 24px', fontSize: 14, lineHeight: 1.6, color: s600 }}>
              TaskFlow is invite-only, and Anna added you. Click below to create your account. {emailBound ? 'Use jordan.lee@example.com. You can sign up with a password, Google or a magic link.' : 'Then pick any sign-up method.'} {exp}
            </p>
            <a href={url} onClick={(e) => e.preventDefault()} style={{ display: 'inline-block', background: brand600, color: '#fff', textDecoration: 'none', fontWeight: 600, fontSize: 14, padding: '12px 20px', borderRadius: 8 }}>Accept invite</a>
            <p style={{ margin: '24px 0 0', fontSize: 12, lineHeight: 1.6, color: s400 }}>If the button doesn't work, copy this URL into your browser:<br /><span style={{ color: brand600, wordBreak: 'break-all' }}>{url}</span></p>
            <p style={{ margin: '16px 0 0', fontSize: 12, color: s400 }}>If you didn't expect this, you can safely ignore this email.</p>
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------- stage ----------
const App = ({ v, a }: { v: OptionValues; a: PointAnswers }) => {
  const [tab, setTab] = useState<'auth' | 'invite' | 'email'>('auth')
  const tabs: ['auth' | 'invite' | 'email', string][] = [['auth', '1 · Auth page'], ['invite', '2 · Sending an invite'], ['email', '3 · Invite email']]
  const emailBound = v.O2 === 'email'
  return (
    <div style={{ fontFamily: sans, color: s900 }}>
      <div style={{ maxWidth: 760, marginBottom: 14, fontSize: 14, lineHeight: 1.55, color: s700 }}>
        Registration closes. New accounts need an invite from an existing user. <b>Existing users are never affected.</b> Flip O1 to O5 on the side and the screens change. Tabs below switch screens.
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
        {tabs.map(([k, l]) => <button key={k} style={{ ...smallBtn(tab === k), padding: '8px 14px' }} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'auth' && <AuthScreen v={v} a={a} />}
      {tab === 'invite' && <InviteScreen v={v} a={a} />}
      {tab === 'email' && <EmailScreen v={v} a={a} />}
      <div style={{ marginTop: 24, background: '#fff', border: `1px solid ${line}`, borderRadius: 12, padding: '14px 18px', maxWidth: 820 }}>
        <Eyebrow style={{ color: s400 }}>Notes · what changes in code</Eyebrow>
        <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.55, color: s700 }}>
          <li><b>Server check:</b> one hook at user creation in <code>src/worker/auth.ts</code> refuses the account unless {emailBound ? 'the email is on the invite allowlist' : 'a valid, unused invite token was presented'}. It covers password, Google and magic link.</li>
          <li><b>Database:</b> new <code>invite</code> table in migration 0010 ({emailBound ? 'email, invited_by, status, expires_at' : 'token, invited_by, used_by, status, expires_at'}).</li>
          <li><b>Email:</b> {emailBound ? 'one new template in email.ts, same single-button shape.' : 'none required. A link is copied by the inviter. The email in screen 3 is optional.'}</li>
          <li><b>{emailBound ? 'No token plumbing.' : 'Token plumbing:'}</b> {emailBound ? 'The email is the key, so OAuth and magic link need no extra state.' : 'the token must survive the Google redirect and the magic-link round trip.'}</li>
        </ul>
      </div>
    </div>
  )
}

export default defineMock({
  id: 'invite-only',
  title: 'Invite-only registration',
  version: '1',
  options: [
    { id: 'O1', label: 'Who can invite', choices: [{ value: 'any', label: 'Any signed-in user (recommended, what the owner asked for)' }, { value: 'admin', label: 'Admins only (form moves to the admin users view)' }], default: 'any', recommended: 'any' },
    { id: 'O2', label: 'How an invite works', choices: [{ value: 'email', label: 'Email-bound (recommended): inviter types an email, any sign-up method works for that exact email. Simpler, covers Google and magic link with no extra plumbing.' }, { value: 'link', label: 'Shareable single-use link: inviter copies a link, invitee opens it then registers. Needs the token carried through the OAuth and magic-link round trips.' }], default: 'email', recommended: 'email' },
    { id: 'O3', label: 'Where the invite form lives (when O1 is any user)', choices: [{ value: 'account', label: 'Section in the account panel (recommended)' }, { value: 'sidebar', label: 'Its own sidebar item' }], default: 'account', recommended: 'account' },
    { id: 'O4', label: 'Auth page for the uninvited', choices: [{ value: 'hide', label: 'Remove "Create an account", show an invite-only note (recommended)' }, { value: 'keep', label: 'Keep "Create an account", reject uninvited emails after submit' }], default: 'hide', recommended: 'hide' },
    { id: 'O5', label: 'Sharing a list with an email that has no account', choices: [{ value: 'error', label: 'Unchanged, still an error "No account with that email" (recommended, keeps this change small)' }, { value: 'invite', label: 'Share panel offers "Invite them to TaskFlow", adds them to the list once they register' }], default: 'error', recommended: 'error' },
  ],
  points: [
    { id: 'D1', question: 'Invite expiry?', choices: [{ value: '7d', label: '7 days (recommended)' }, { value: '30d', label: '30 days' }, { value: 'never', label: 'Never' }], recommended: '7d' },
    { id: 'D2', question: 'Limit on invites per user?', choices: [{ value: 'none', label: 'No limit, but record who invited whom (recommended)' }, { value: 'cap', label: 'Cap on pending invites per user (e.g. 5)' }, { value: 'admin', label: 'Admin sets a per-user cap, like the list quota' }], recommended: 'none' },
    { id: 'D3', question: 'Admin visibility?', choices: [{ value: 'admin-view', label: 'Admin users view gets an "Invited by" column, admins can revoke any pending invite (recommended)' }, { value: 'inviter-only', label: 'Inviter-only, no admin view' }], recommended: 'admin-view' },
    { id: 'D4', question: 'Uninvited email on magic link or Google?', choices: [{ value: 'clear', label: 'Show a clear "invite-only" message (recommended)' }, { value: 'silent', label: 'Stay silent on magic link ("if an account exists we sent a link") to avoid revealing who has an account' }], recommended: 'clear' },
    { id: 'D5', question: 'Shipping order? The working tree has uncommitted admin + list-quota work (about 20 files, migration 0009). This adds migration 0010 on top.', choices: [{ value: 'together', label: 'Ship both together in one deploy (recommended)' }, { value: 'split', label: 'Commit and deploy the admin work first, then this' }], recommended: 'together' },
    { id: 'D6', question: 'Anything else?' },
  ],
  render: (v, answers) => <App v={v} a={answers} />,
})
