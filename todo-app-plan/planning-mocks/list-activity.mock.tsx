import { useEffect, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { defineMock } from '@planning/kit'
import type { OptionValues, PointAnswers } from '@planning/kit'

// ---------- fake data ----------
type Role = 'owner' | 'editor'
type It = { id: string; title: string; by: string; ts: number; done: boolean; doneBy?: string; doneTs?: number }
type L = { id: string; name: string; dot: string; members: number; role: Role; count: number; done: number; items: It[] }

const NOW = 100000 // fake clock, in minutes
const ago = (min: number) => NOW - min
const it = (id: string, title: string, by: string, ageMin: number, done = false, doneBy?: string, doneAgeMin?: number): It =>
  ({ id, title, by, ts: ago(ageMin), done, doneBy, doneTs: doneAgeMin === undefined ? undefined : ago(doneAgeMin) })

const seedLists: L[] = [
  { id: 'groceries', name: 'Groceries', dot: '#10b981', members: 3, role: 'owner', count: 12, done: 9, items: [
    it('g1', 'Milk', 'Anna', 5), it('g2', 'Eggs', 'Anna', 6), it('g3', 'Bananas', 'You', 600, true, 'Mai', 180),
    it('g4', 'Bread', 'You', 3000, true, 'You', 2900), it('g5', 'Rice', 'Mai', 4000, true, 'Mai', 3900),
  ] },
  { id: 'hanoi', name: 'Trip to Hanoi', dot: '#f97316', members: 2, role: 'editor', count: 8, done: 3, items: [
    it('h1', 'Book hotel', 'Minh', 1440), it('h2', 'Flights', 'You', 5000, true, 'Minh', 2000), it('h3', 'Visa docs', 'You', 6000),
  ] },
  { id: 'personal', name: 'Personal', dot: '#f43f5e', members: 1, role: 'owner', count: 5, done: 2, items: [
    it('p1', 'Renew passport', 'You', 2900), it('p2', 'Dentist', 'You', 7000, true, 'You', 6900),
  ] },
  { id: 'books', name: 'Books', dot: '#06b6d4', members: 2, role: 'owner', count: 7, done: 1, items: [
    it('b1', 'Project Hail Mary', 'You', 4300), it('b2', 'Educated', 'Sam', 20000), it('b3', 'Piranesi', 'You', 30000, true, 'Sam', 5000),
  ] },
  { id: 'heb', name: 'HEB', dot: '#8b5cf6', members: 1, role: 'owner', count: 3, done: 1, items: [
    it('e1', 'Brisket', 'You', 5800), it('e2', 'Queso', 'You', 8000), it('e3', 'Limes', 'You', 9000, true, 'You', 8800),
  ] },
]
// last time you opened each list (per device). Books and the unshared lists have nothing new.
const seedSeen: Record<string, number> = { groceries: ago(1440), hanoi: ago(4320), personal: ago(100), books: ago(3000), heb: ago(10) }
const seedOpened = ['heb', 'personal', 'books', 'groceries', 'hanoi'] // device recency, today's behaviour
const simTitles = ['Dune', 'Circe', 'Kindred', 'Gilead', 'Emma']

const activityOf = (l: L) => Math.max(...l.items.flatMap((i) => [i.ts, i.doneTs ?? 0]))
const newItems = (l: L, seen: number, countDone: boolean) =>
  l.items.filter((i) => (i.by !== 'You' && i.ts > seen) || (countDone && i.done && !!i.doneBy && i.doneBy !== 'You' && (i.doneTs ?? 0) > seen))
const fmtAge = (clock: number, ts: number) => {
  const m = clock - ts
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  if (m < 1440) return `${Math.round(m / 60)}h ago`
  if (m < 2880) return 'yesterday'
  return `${Math.round(m / 1440)}d ago`
}

// ---------- styles (tokens from src/client/index.css) ----------
const ink950 = '#06201b', ink900 = '#0b2a24', ink800 = '#113830'
const brand300 = '#5eead4', brand400 = '#2dd4bf', brand500 = '#14b8a6', brand600 = '#0d9488', brand700 = '#0f766e'
const canvas = '#f4f6f5', line = '#e3e8e6'
const s900 = '#0f172a', s700 = '#334155', s600 = '#475569', s500 = '#64748b', s400 = '#94a3b8', s300 = '#cbd5e1'
const emerald600 = '#059669', amber600 = '#d97706'
const sans = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'
const mono = '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace'
const eyebrow: CSSProperties = { fontFamily: mono, fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase' }
const tBtn: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 8, borderRadius: 8, border: `1px solid ${line}`, background: '#fff', padding: '8px 12px', fontFamily: 'inherit', fontSize: 14, color: s900, cursor: 'pointer' }
const dotS = (c: string, size = 10): CSSProperties => ({ width: size, height: size, borderRadius: 99, background: c, flexShrink: 0, display: 'inline-block' })
const truncate: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }

const P = {
  trash: 'M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16',
  leave: 'M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1',
  people: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z',
  clip: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
  sparkle: 'M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z',
  plus: 'M12 5v14M5 12h14',
  menu: 'M4 6h16M4 12h16M4 18h16',
  chev: 'M19 9l-7 7-7-7',
  dash: 'M4 5a1 1 0 011-1h4a1 1 0 011 1v5a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 0 011 1v3a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zm10-2a1 1 0 011-1h4a1 1 0 011 1v6a1 1 0 01-1 1h-4a1 1 0 01-1-1v-6z',
  master: 'M4 6h16M4 12h16M4 18h10',
}
const Ico = ({ d, size = 16, sw = 1.8 }: { d: string; size?: number; sw?: number }) => (
  <svg width={size} height={size} fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
)
const Avatar = ({ name }: { name: string }) => (
  <span style={{ width: 16, height: 16, borderRadius: 99, background: '#e2e8f0', color: s600, fontSize: 9, fontWeight: 600, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{name[0]}</span>
)

type Seen = Record<string, number>

// ---------- stage ----------
const App = ({ v, a }: { v: OptionValues; a: PointAnswers }) => {
  const vp = v.O6 === '1280' ? 1280 : 375
  const mobile = vp < 768
  const byActivity = v.O1 !== 'pin'
  const onAccount = v.O2 !== 'device'
  const countDone = v.O3 === 'plus'
  const pillStyle = v.O4 !== 'dot'
  const showToasts = v.O5 === 'toast'
  const d1 = a.D1 ?? 'no', d2 = a.D2 ?? 'no', d3 = a.D3 ?? 'yes'

  const [lists, setLists] = useState<L[]>(seedLists)
  const [seenPhone, setSeenPhone] = useState<Seen>(seedSeen)
  const [seenLaptop, setSeenLaptop] = useState<Seen>(seedSeen)
  const [opened, setOpened] = useState(seedOpened)
  const [selId, setSelId] = useState('heb')
  const [expanded, setExpanded] = useState(true)
  const [view, setView] = useState<'lists' | 'dash'>('lists')
  const [fresh, setFresh] = useState<string[]>([])
  const [sims, setSims] = useState(0)
  const [toast, setToast] = useState('')

  const clock = NOW + sims
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(''), 3200)
    return () => clearTimeout(id)
  }, [toast])
  useEffect(() => { if (showToasts) setToast('Anna added Milk to Groceries') }, [showToasts])

  const newOf = (l: L, seen: Seen) => newItems(l, seen[l.id] ?? 0, countDone).length
  const nPhone = (l: L) => newOf(l, seenPhone)

  const order = (): L[] => {
    const act = (x: L, y: L) => activityOf(y) - activityOf(x) || x.name.localeCompare(y.name)
    if (byActivity) return [...lists].sort(act)
    const pinned = lists.filter((l) => nPhone(l) > 0).sort(act)
    const rest = lists.filter((l) => nPhone(l) === 0).sort((x, y) => opened.indexOf(x.id) - opened.indexOf(y.id))
    return [...pinned, ...rest]
  }
  const sorted = order()
  const sel = lists.find((l) => l.id === selId) ?? lists[0]
  const othersNew = lists.filter((l) => l.id !== selId).reduce((n, l) => n + nPhone(l), 0)

  const open = (device: 'phone' | 'laptop', id: string) => {
    const stamp = (m: Seen) => ({ ...m, [id]: clock })
    if (device === 'phone') {
      const l = lists.find((x) => x.id === id)
      setFresh(l ? newItems(l, seenPhone[id] ?? 0, countDone).map((i) => i.id) : [])
      setSeenPhone(stamp)
      if (onAccount) setSeenLaptop(stamp)
      setOpened((o) => [id, ...o.filter((x) => x !== id)])
    } else {
      setSeenLaptop(stamp)
      if (onAccount) setSeenPhone(stamp)
    }
  }
  const pick = (id: string) => { setSelId(id); open('phone', id); setExpanded(false) }
  const simulate = () => {
    const n = sims + 1
    const ts = NOW + n
    const title = simTitles[(n - 1) % simTitles.length]
    setSims(n)
    setLists((ls) => ls.map((l) => (l.id === 'books' ? { ...l, count: l.count + 1, items: [...l.items, { id: `sim${n}`, title, by: 'Anna', ts, done: false }] } : l)))
    // the list you are looking at is not "new" when D1 = no: you saw it arrive
    if (selId === 'books' && d1 === 'no') {
      setSeenPhone((m) => ({ ...m, books: ts }))
      if (onAccount) setSeenLaptop((m) => ({ ...m, books: ts }))
    }
    if (showToasts) setToast(`Anna added ${title} to Books`)
  }
  const reset = () => {
    setLists(seedLists); setSeenPhone(seedSeen); setSeenLaptop(seedSeen); setOpened(seedOpened)
    setSelId('heb'); setExpanded(true); setFresh([]); setSims(0); setToast(''); setView('lists')
  }

  // ----- badge -----
  const pill = (n: number) => (
    <span style={{ borderRadius: 99, background: brand600, color: '#fff', fontSize: 11, fontWeight: 600, padding: '1px 7px', whiteSpace: 'nowrap', flexShrink: 0 }}>{n} new</span>
  )
  const newDot = (
    <span title="New items" style={{ ...dotS(brand600, 8), boxShadow: '0 0 0 2px rgba(13,148,136,0.25)' }} />
  )

  const removeBtn = (l: L, style: CSSProperties) => (
    <button
      aria-label={l.role === 'owner' ? `Delete list "${l.name}"` : `Leave list "${l.name}"`}
      onClick={(e) => { e.stopPropagation(); setToast(l.role === 'owner' ? `Opens the existing “Delete ${l.name}?” confirm` : `Opens the existing “Leave ${l.name}?” confirm`) }}
      style={{ border: 'none', background: 'transparent', color: s300, padding: 6, borderRadius: 6, cursor: 'pointer', display: 'flex', ...style }}
    >
      <Ico d={l.role === 'owner' ? P.trash : P.leave} />
    </button>
  )
  const rateOf = (l: L) => (l.count === 0 ? 0 : Math.round((l.done / l.count) * 100))
  const metaColor = (l: L) => (l.count === 0 ? s400 : rateOf(l) === 100 ? emerald600 : amber600)

  // ----- accordion row -----
  const row = (l: L, i: number) => {
    const on = l.id === sel.id, n = nPhone(l), shared = l.members > 1
    return (
      <div key={l.id} style={{ display: 'flex', alignItems: 'center', borderTop: i ? `1px solid ${line}` : 'none', background: on ? 'rgba(20,184,166,0.06)' : '#fff', boxShadow: on ? `inset 3px 0 0 ${brand600}` : 'none' }}>
        <button onClick={() => pick(l.id)} aria-pressed={on} aria-label={`${l.name}${n ? `, ${n} new` : ''}`} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: mobile ? 8 : 10, padding: mobile ? '11px 2px 11px 14px' : '11px 4px 11px 16px', border: 'none', background: 'transparent', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
          {!pillStyle && (n > 0 ? newDot : <span style={{ width: 8, flexShrink: 0 }} />)}
          <span style={dotS(l.dot)} />
          <span style={{ flex: 1, minWidth: 0, ...truncate, fontSize: 14, color: on ? brand700 : s700, fontWeight: on || (!pillStyle && n > 0) ? 700 : 400 }} title={l.name}>{l.name}</span>
          {pillStyle && n > 0 && pill(n)}
          <span style={{ fontSize: 14, fontWeight: 700, color: s900, minWidth: mobile ? 18 : 22, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{l.count}</span>
          <span style={{ fontSize: 12, width: mobile ? 36 : 92, textAlign: 'right', color: metaColor(l), whiteSpace: 'nowrap' }}>{`${rateOf(l)}%${mobile ? '' : ' done'}`}</span>
          <span style={{ width: mobile ? 28 : 92, display: 'inline-flex', justifyContent: 'flex-end', alignItems: 'center', gap: 4, fontSize: 12, color: s400 }}>
            {shared && <><Ico d={P.people} size={14} />{mobile ? l.members : `${l.members} members`}</>}
          </span>
        </button>
        {removeBtn(l, { marginRight: 6 })}
      </div>
    )
  }

  const chevron = (o: boolean) => (
    <span style={{ display: 'flex', color: s400, transform: o ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}><Ico d={P.chev} sw={2} /></span>
  )
  const accordion = (
    <section style={{ background: '#fff', border: `1px solid ${line}`, borderRadius: 12, overflow: 'hidden' }}>
      <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)} style={{ width: '100%', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
        {expanded ? (
          <>
            <span style={{ ...eyebrow, color: s500 }}>Records</span>
            <span style={{ fontSize: mobile ? 18 : 20, fontWeight: 600, color: s900 }}>My lists</span>
            <span style={{ fontSize: 14, color: s400 }}>({lists.length})</span>
            <span style={{ flex: 1 }} />
            {chevron(true)}
          </>
        ) : (
          <>
            <span style={dotS(sel.dot, 12)} />
            <span style={{ minWidth: 0, flex: 1 }}>
              <span style={{ ...eyebrow, color: s500, display: 'block' }}>My lists</span>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 600, color: s900, ...truncate }}>{sel.name}</span>
            </span>
            {othersNew > 0 && (pillStyle ? pill(othersNew) : newDot)}
            <span style={{ fontSize: 13, color: s500, whiteSpace: 'nowrap' }}>{lists.length} lists</span>
            {chevron(false)}
          </>
        )}
      </button>
      {expanded && <div style={{ borderTop: `1px solid ${line}` }}>{sorted.map(row)}</div>}
    </section>
  )

  // ----- dashboard cards (D3) -----
  const baseOrder = lists
  const dashboard = (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ ...eyebrow, color: s500 }}>Records</span>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>My lists</h2>
        <div style={{ height: 1, flex: 1, background: line }} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: mobile ? 'repeat(2, minmax(0,1fr))' : 'repeat(5, minmax(0,1fr))', gap: 12 }}>
        {baseOrder.map((l) => {
          const n = d3 === 'yes' ? nPhone(l) : 0, shared = l.members > 1, on = l.id === sel.id
          return (
            <button key={l.id} onClick={() => { setSelId(l.id); open('phone', l.id) }} aria-pressed={on} style={{ position: 'relative', width: '100%', boxSizing: 'border-box', borderRadius: 12, border: `1px solid ${on ? brand500 : line}`, boxShadow: on ? `0 0 0 1px ${brand600}` : 'none', background: '#fff', padding: 16, textAlign: 'left', fontFamily: 'inherit', cursor: 'pointer', color: s900 }}>
              <div style={{ marginBottom: 12, width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', background: shared ? '#fffbeb' : 'rgba(20,184,166,0.1)', color: shared ? amber600 : brand600 }}>
                <Ico d={shared ? P.people : P.clip} />
              </div>
              {n > 0 && pillStyle && <span style={{ position: 'absolute', top: 14, right: 14 }}>{pill(n)}</span>}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: s600, fontWeight: n > 0 && !pillStyle ? 700 : 400 }}>
                {n > 0 && !pillStyle && newDot}<span style={dotS(l.dot)} /><span style={truncate}>{l.name}</span>
              </div>
              <div style={{ marginTop: 4, fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em' }}>{l.count}</div>
              <div style={{ marginTop: 4, fontSize: 12, color: metaColor(l) }}>{rateOf(l)}% done{shared ? ` · ${l.members} members` : ''}</div>
            </button>
          )
        })}
      </div>
    </>
  )

  // ----- opened list (context only) -----
  const tasks = [...sel.items].sort((x, y) => y.ts - x.ts)
  const hlIds = d2 === 'yes' ? (fresh.length ? fresh : tasks[0] ? [tasks[0].id] : []) : []
  const taskTable = (
    <div style={{ background: '#fff', border: `1px solid ${line}`, borderRadius: 12 }}>
      <div style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={dotS(sel.dot)} />
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{sel.name}</h3>
        <span style={{ fontSize: 12, color: s500 }}>{sel.members > 1 ? `${sel.members} members` : 'just you'} · {sel.count} tasks</span>
      </div>
      <div>
        {tasks.map((tk) => {
          const hl = hlIds.includes(tk.id)
          return (
            <div key={tk.id} style={{ borderTop: `1px solid ${line}`, padding: '10px 18px', display: 'flex', alignItems: 'flex-start', gap: 10, background: hl ? 'rgba(20,184,166,0.1)' : 'transparent', boxShadow: hl ? `inset 3px 0 0 ${brand500}` : 'none' }}>
              <input type="checkbox" checked={tk.done} readOnly aria-label={tk.title} style={{ width: 16, height: 16, accentColor: brand600, marginTop: 2 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 14, color: tk.done ? s400 : '#1e293b', textDecoration: tk.done ? 'line-through' : 'none' }}>{tk.title}</span>
                <div style={{ marginTop: 2, display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: s400 }}><Avatar name={tk.by} />{tk.by} · {fmtAge(clock, tk.ts)}</div>
              </div>
              {hl && <span style={{ fontFamily: mono, fontSize: 10, letterSpacing: '0.05em', textTransform: 'uppercase', color: brand700, background: 'rgba(20,184,166,0.15)', borderRadius: 99, padding: '2px 8px' }}>New</span>}
            </div>
          )
        })}
        {sel.count > tasks.length && <div style={{ borderTop: `1px solid ${line}`, padding: '10px 18px', textAlign: 'center', fontSize: 12, color: s400 }}>+ {sel.count - tasks.length} more tasks (not drawn in this mock)</div>}
      </div>
      {d2 === 'yes' && <div style={{ borderTop: `1px solid ${line}`, padding: '8px 18px', fontSize: 11, color: s500 }}>{fresh.length ? 'Highlighted for this visit only: added since you last opened this list.' : 'Demo highlight: how a new row would look for this visit.'}</div>}
    </div>
  )

  // ----- app chrome -----
  const header = (
    <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 24, rowGap: 12, borderBottom: `1px solid ${line}`, background: '#fff', padding: mobile ? '12px 16px' : '12px 28px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {vp < 1024 && <span style={{ border: `1px solid ${line}`, borderRadius: 8, padding: 8, color: s600, display: 'flex' }}><Ico d={P.menu} sw={2} /></span>}
        <div>
          <div style={{ ...eyebrow, fontWeight: 600, color: brand600 }}>TaskFlow</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{view === 'lists' ? 'Lists' : 'Dashboard'}</h1>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 99, padding: '2px 10px', fontSize: 11, fontWeight: 500, background: '#ecfdf5', color: '#047857' }}><span style={dotS('#10b981', 6)} />Synced</span>
          </div>
        </div>
      </div>
      {!mobile && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ ...tBtn, fontWeight: 500, color: s700 }}><span style={{ display: 'flex', color: brand600 }}><Ico d={P.sparkle} /></span>Generate with AI</span>
          <span style={{ ...tBtn, fontWeight: 500, background: brand600, border: 'none', color: '#fff' }}><Ico d={P.plus} sw={2} />New list</span>
        </div>
      )}
    </header>
  )
  const sidebar = vp >= 1024 && (
    <aside style={{ width: 224, flexShrink: 0, background: ink950, color: s300, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, borderBottom: '1px solid rgba(255,255,255,0.1)', padding: 16 }}>
        <div style={{ width: 36, height: 36, borderRadius: 8, background: brand500, color: ink950, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>T</div>
        <div style={{ fontWeight: 600, color: '#fff' }}>Task<span style={{ color: brand400 }}>Flow</span></div>
      </div>
      <nav style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '16px 10px 10px' }}>
        {[{ k: 'Dashboard', d: P.dash, on: view === 'dash', go: 'dash' as const }, { k: 'Lists', d: P.clip, on: view === 'lists', go: 'lists' as const }, { k: 'Master List', d: P.master, on: false, go: null }].map((n) => (
          <div key={n.k} onClick={() => n.go && setView(n.go)} style={{ display: 'flex', alignItems: 'center', gap: 12, borderRadius: 6, padding: '10px 12px', fontSize: 14, cursor: n.go ? 'pointer' : 'default', background: n.on ? ink800 : 'transparent', color: n.on ? '#fff' : s300, fontWeight: n.on ? 500 : 400, boxShadow: n.on ? 'inset 0 0 0 1px rgba(255,255,255,0.1)' : 'none' }}>
            <span style={{ display: 'flex', color: n.on ? brand400 : s400 }}><Ico d={n.d} /></span>{n.k}
          </div>
        ))}
      </nav>
      <div style={{ marginTop: 'auto', borderTop: '1px solid rgba(255,255,255,0.1)', padding: 12, display: 'flex', alignItems: 'center', gap: 12, fontSize: 14 }}>
        <span style={{ width: 32, height: 32, borderRadius: 99, background: ink900, color: brand300, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 600 }}>Y</span>You
      </div>
    </aside>
  )

  // ----- notes -----
  const notes: ReactNode[] = [
    onAccount
      ? <><b>Migration 0008</b>: a nullable <code>last_seen_at</code> column on <code>list_member</code>, plus a small endpoint (<code>POST /api/lists/:id/seen</code>) the app calls when you open a list. The lists endpoint returns <code>lastSeenAt</code> for each list. Opening a list on one device clears the badge everywhere.</>
      : <><b>No server change for “last opened”</b>: a <code>lastSeen</code> map per list in localStorage (like today’s recency). Opening a list on this device clears the badge on this device only; your laptop keeps its own count.</>,
    <><b>ListAccordion.tsx</b>: derives the count from the overview todos, which already carry <code>createdAt</code> and <code>createdBy</code>: {countDone ? 'items others added or completed' : 'items added by other members'} after {onAccount ? <code>lastSeenAt</code> : 'the local last-seen time'}. Renders {pillStyle ? 'the “N new” pill between the name and the count' : 'a dot before the name and a bold name'}; the collapsed header shows the total for the other lists.</>,
    <><b>ListsView.tsx</b>: {byActivity ? 'sorts by the most recent item added or changed per list (from server data, same on every device), so the localStorage recency goes away.' : 'keeps the localStorage recency, and pins lists with new items above it.'} It also mounts the per-list room subscribers the dashboard already uses, so badges update live while the app is open.</>,
    <><b>Dashboard cards</b>: {d3 === 'yes' ? 'show the same badge, reusing the same count helper.' : 'unchanged, no badge.'} {showToasts ? <>A live toast (“Anna added Milk to Groceries”) hooks into the same room event.</> : 'No toast; badge only.'} {d1 === 'no' ? 'The open list never shows a badge; its last-seen time moves forward while you look at it.' : 'The open list can show a badge.'}</>,
  ]
  const ctl: CSSProperties = { ...tBtn, padding: '5px 10px', fontSize: 12 }
  const laptopLine = [...lists].sort((x, y) => activityOf(y) - activityOf(x)).filter((l) => newOf(l, seenLaptop) > 0).map((l) => `${l.name} ${newOf(l, seenLaptop)} new`)

  return (
    <div style={{ fontFamily: sans, color: s900 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12, fontSize: 12, color: s500 }}>
        <span>Try it: tap a row to open it, then simulate. Mock helpers:</span>
        <button style={ctl} onClick={simulate}>Simulate: Anna adds an item to Books</button>
        <button style={ctl} onClick={() => open('laptop', 'groceries')}>Simulate: open Groceries on your laptop</button>
        <button style={ctl} onClick={() => setView(view === 'lists' ? 'dash' : 'lists')}>View: {view === 'lists' ? 'Lists (switch to Dashboard)' : 'Dashboard (switch to Lists)'}</button>
        <button style={ctl} onClick={reset}>Reset demo</button>
      </div>
      <div style={{ overflowX: 'auto', paddingBottom: 8 }}>
        <div style={{ width: vp, height: mobile ? 740 : 820, margin: mobile ? '0 auto' : 0, border: mobile ? `10px solid ${s900}` : `1px solid ${line}`, borderRadius: mobile ? 36 : 12, overflow: 'hidden', display: 'flex', background: canvas, position: 'relative', boxSizing: 'content-box' }}>
          {sidebar}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            {header}
            <main style={{ flex: 1, overflowY: 'auto' }}>
              <div style={{ maxWidth: 1024, margin: '0 auto', boxSizing: 'border-box', padding: mobile ? '20px 16px' : '32px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
                {view === 'lists' ? <>{accordion}{taskTable}</> : dashboard}
              </div>
            </main>
          </div>
          {toast && (
            <div role="status" style={{ position: 'absolute', left: '50%', bottom: 18, transform: 'translateX(-50%)', width: 'max-content', maxWidth: 330, background: ink900, color: '#fff', borderRadius: 8, padding: '8px 12px', fontSize: 13, boxShadow: '0 8px 24px rgba(0,0,0,0.2)' }}>{toast}</div>
          )}
        </div>
      </div>
      <div style={{ marginTop: 12, fontSize: 12, color: s600, maxWidth: 820 }}>
        <b>Order now:</b> {sorted.map((l) => l.name).join(' → ')}.{' '}
        <b>Your laptop sees:</b> {laptopLine.length ? laptopLine.join(', ') : 'nothing new'}{onAccount ? ' (shared with your phone through your account)' : ' (kept separately on this device)'}.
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

export default defineMock({
  id: 'list-activity',
  title: 'New items in shared lists',
  version: '1',
  options: [
    { id: 'O1', label: 'Ordering rule', choices: [{ value: 'activity', label: 'Activity order: most recent item added or changed per list, from server data, same on every device (recommended)' }, { value: 'pin', label: 'Keep “recently opened” order, but pin lists with new items above everything' }], default: 'activity', recommended: 'activity' },
    { id: 'O2', label: 'Where “last opened” lives', choices: [{ value: 'account', label: 'On your account, server-side per member: opening on the phone clears the badge on the laptop too (recommended)' }, { value: 'device', label: 'On this device only (localStorage, like today)' }], default: 'account', recommended: 'account' },
    { id: 'O3', label: 'What counts as new', choices: [{ value: 'added', label: 'Items added by other members since you last opened the list (recommended)' }, { value: 'plus', label: 'Also items completed by others' }], default: 'added', recommended: 'added' },
    { id: 'O4', label: 'Badge style', choices: [{ value: 'pill', label: 'Brand-colored pill “2 new” between the name and the item count (recommended)' }, { value: 'dot', label: 'Small dot before the name plus a bold name, no number' }], default: 'pill', recommended: 'pill' },
    { id: 'O5', label: 'Live toast while the app is open', choices: [{ value: 'none', label: 'None, badge only (recommended)' }, { value: 'toast', label: 'A brief toast at the bottom: “Anna added Milk to Groceries”' }], default: 'none', recommended: 'none' },
    { id: 'O6', label: 'Viewport', choices: [{ value: '375', label: '375 phone (recommended for review)' }, { value: '1280', label: '1280 desktop' }], default: '375', recommended: '375' },
  ],
  points: [
    { id: 'D1', question: 'Should the list you currently have open ever show a badge?', choices: [{ value: 'no', label: 'No (recommended): items you are looking at are not “new”' }, { value: 'yes', label: 'Yes' }], recommended: 'no' },
    { id: 'D2', question: 'Inside an opened list, should newly added rows get a subtle highlight for that visit?', choices: [{ value: 'no', label: 'No for now, keep it simple (recommended)' }, { value: 'yes', label: 'Yes' }], recommended: 'no' },
    { id: 'D3', question: 'Should the dashboard view show the same “N new” badge on its list cards?', choices: [{ value: 'yes', label: 'Yes (recommended)' }, { value: 'no', label: 'No' }], recommended: 'yes' },
    { id: 'D4', question: 'Anything else about new items in shared lists?' },
  ],
  render: (v, answers) => <App v={v} a={answers} />,
})
