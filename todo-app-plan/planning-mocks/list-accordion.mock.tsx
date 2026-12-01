import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, KeyboardEvent, ReactNode } from 'react'
import { defineMock } from '@planning/kit'
import type { OptionValues, PointAnswers } from '@planning/kit'

// ---------- fake data ----------
type Role = 'owner' | 'editor'
type L = { id: string; name: string; dot: string; ring: string; count: number; done: number; members: number; role: Role }
// listColor.ts families: 500 for the dot, 300 for the selected card border
const C = {
  sky: ['#0ea5e9', '#7dd3fc'], violet: ['#8b5cf6', '#c4b5fd'], rose: ['#f43f5e', '#fda4af'], amber: ['#f59e0b', '#fcd34d'],
  emerald: ['#10b981', '#6ee7b7'], orange: ['#f97316', '#fdba74'], fuchsia: ['#d946ef', '#f0abfc'], cyan: ['#06b6d4', '#67e8f9'],
  lime: ['#84cc16', '#bef264'], indigo: ['#6366f1', '#a5b4fc'],
} as const
const mk = (id: string, name: string, c: keyof typeof C, count: number, done: number, members: number, role: Role = 'owner'): L =>
  ({ id, name, dot: C[c][0], ring: C[c][1], count, done, members, role })
// Array order = created order (today's order)
const lists: L[] = [
  mk('personal', 'Personal', 'rose', 0, 0, 1),
  mk('grocery', 'Grocery', 'emerald', 4, 4, 2),
  mk('grocery2', 'grocery', 'lime', 6, 3, 1),
  mk('costco', 'Costco', 'sky', 18, 15, 2),
  mk('sam', 'Sam Club', 'indigo', 3, 2, 3, 'editor'),
  mk('asian', 'Asian Market', 'orange', 20, 19, 3, 'editor'),
  mk('heb', 'HEB', 'violet', 3, 1, 1),
  mk('party', 'House party', 'fuchsia', 32, 32, 4),
  mk('weekend', 'Weekend', 'amber', 0, 0, 1),
  mk('books', 'Books', 'cyan', 7, 1, 1),
]
const recentSeed = ['costco', 'grocery', 'heb', 'asian', 'sam', 'party', 'grocery2', 'books', 'weekend', 'personal']

type T = { id: string; title: string; done: boolean; by: string; added: string }
const t = (title: string, done: boolean, by: string, added: string): T => ({ id: title, title, done, by, added })
const seedTasks: Record<string, T[]> = {
  costco: [t('Paper towels', false, 'You', '2h ago'), t('Rotisserie chicken', false, 'Mai', '1d ago'), t('Olive oil 2L', true, 'You', '3d ago'), t('Coffee beans', true, 'Mai', '4d ago')],
  grocery: [t('Milk', true, 'You', '2d ago'), t('Eggs', true, 'Mai', '2d ago'), t('Bananas', true, 'You', '3d ago'), t('Bread', true, 'You', '3d ago')],
  grocery2: [t('Spinach', false, 'You', '5h ago'), t('Yogurt', false, 'You', '1d ago'), t('Tortillas', true, 'You', '2d ago')],
  sam: [t('Water bottles', false, 'Alex', '6h ago'), t('Dish soap', true, 'You', '2d ago'), t('Batteries', true, 'Alex', '5d ago')],
  asian: [t('Bok choy', false, 'Mai', '3h ago'), t('Jasmine rice 25lb', true, 'You', '1d ago'), t('Fish sauce', true, 'Mai', '2d ago'), t('Rice noodles', true, 'You', '2d ago')],
  heb: [t('Brisket', false, 'You', '1h ago'), t('Queso', false, 'You', '1d ago'), t('Limes', true, 'You', '2d ago')],
  party: [t('Ice', true, 'You', '1w ago'), t('Cups', true, 'Alex', '1w ago'), t('Speaker', true, 'Mai', '1w ago'), t('Playlist', true, 'Sam', '1w ago')],
  books: [t('Project Hail Mary', false, 'You', '2w ago'), t('Educated', false, 'You', '3w ago'), t('Piranesi', true, 'You', '1mo ago')],
}

const sortLists = (mode: string, recent: string[]) => {
  if (mode === 'name') return [...lists].sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: 'base' }))
  if (mode === 'created') return lists
  return [...lists].sort((x, y) => recent.indexOf(x.id) - recent.indexOf(y.id))
}
const matchAt = (name: string, q: string, mode: string) => {
  const n = name.toLowerCase(), s = q.trim().toLowerCase()
  if (!s) return 0
  if (mode === 'prefix') return n.startsWith(s) ? 0 : -1
  return n.indexOf(s)
}

// ---------- styles (tokens from styles.css) ----------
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
  share: 'M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z',
  sparkle: 'M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z',
  plus: 'M12 5v14M5 12h14',
  menu: 'M4 6h16M4 12h16M4 18h16',
  chev: 'M19 9l-7 7-7-7',
  search: 'M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z',
  x: 'M6 18L18 6M6 6l12 12',
  dash: 'M4 5a1 1 0 011-1h4a1 1 0 011 1v5a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 0 011 1v3a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zm10-2a1 1 0 011-1h4a1 1 0 011 1v6a1 1 0 01-1 1h-4a1 1 0 01-1-1v-6z',
  master: 'M4 6h16M4 12h16M4 18h10',
}
const Ico = ({ d, size = 16, sw = 1.8 }: { d: string; size?: number; sw?: number }) => (
  <svg width={size} height={size} fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
)
const Dots = () => (
  <svg width={16} height={16} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
)
const Avatar = ({ name }: { name: string }) => (
  <span style={{ width: 16, height: 16, borderRadius: 99, background: '#e2e8f0', color: s600, fontSize: 9, fontWeight: 600, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{name[0]}</span>
)

// ---------- stage ----------
const App = ({ v, a }: { v: OptionValues; a: PointAnswers }) => {
  const vp = v.O5 === '1280' ? 1280 : 375
  const mobile = vp < 768
  const rows = v.O2 !== 'cards'
  const filterInHeader = v.O6 === 'header'
  const matchMode = String(v.O3)
  const d1 = a.D1 ?? 'same', d2 = a.D2 ?? 'yes', d3 = a.D3 ?? 'recent', d4 = a.D4 ?? 'yes', d5 = a.D5 ?? 'no'
  const todayGrid = !mobile && d1 === 'grid-desktop'
  const autoCollapse = v.O4 !== 'mobile-only' || mobile

  const [expanded, setExpanded] = useState(true)
  const [savedCollapsed, setSavedCollapsed] = useState(false) // stands in for localStorage
  const [q, setQ] = useState('')
  const [selId, setSelId] = useState('costco')
  const [recent, setRecent] = useState(recentSeed)
  const [added, setAdded] = useState<Record<string, T[]>>({})
  const [draft, setDraft] = useState('')
  const [addFocus, setAddFocus] = useState(false)
  const [filterFocus, setFilterFocus] = useState(false)
  const [focusReq, setFocusReq] = useState(0)
  const [toast, setToast] = useState('')
  const addRef = useRef<HTMLInputElement>(null)
  const mainRef = useRef<HTMLElement>(null)

  useEffect(() => { if (focusReq) addRef.current?.focus() }, [focusReq])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(''), 2800)
    return () => clearTimeout(id)
  }, [toast])

  const sorted = sortLists(d3, recent)
  const shown = sorted.filter((l) => matchAt(l.name, q, matchMode) >= 0)
  const sel = lists.find((l) => l.id === selId) ?? lists[0]
  const countOf = (l: L) => l.count + (added[l.id]?.length ?? 0)
  const rateOf = (l: L) => (countOf(l) === 0 ? 0 : Math.round((l.done / countOf(l)) * 100))
  const metaColor = (l: L) => (countOf(l) === 0 ? s400 : rateOf(l) === 100 ? emerald600 : amber600)

  const setOpen = (open: boolean) => { setExpanded(open); setSavedCollapsed(!open) }
  const pick = (id: string, focusAdd = false) => {
    setSelId(id); setQ(''); setDraft('')
    setRecent((r) => [id, ...r.filter((x) => x !== id)])
    if (autoCollapse) { setOpen(false); mainRef.current?.scrollTo({ top: 0 }) }
    if (focusAdd) setFocusReq((n) => n + 1)
  }
  const onType = (val: string) => { setQ(val); if (!expanded) setExpanded(true) }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && shown[0]) { e.preventDefault(); pick(shown[0].id, d4 === 'yes' && shown.length === 1) }
    if (e.key === 'Escape') setQ('')
  }
  const remove = (l: L) => setToast(l.role === 'owner' ? `Opens the existing “Delete ${l.name}?” confirm` : `Opens the existing “Leave ${l.name}?” confirm`)
  const revisit = () => { setQ(''); setExpanded(d2 === 'no' ? true : !savedCollapsed) }
  const firstVisit = () => { setQ(''); setSelId(lists[0].id); setExpanded(true); setSavedCollapsed(false) }
  const reset = () => { setExpanded(true); setSavedCollapsed(false); setQ(''); setSelId('costco'); setRecent(recentSeed); setAdded({}); setDraft('') }

  const tasks = [...(added[sel.id] ?? []), ...(seedTasks[sel.id] ?? [])]
  const total = countOf(sel)
  const submitAdd = (e: FormEvent) => {
    e.preventDefault()
    const title = draft.trim()
    if (!title) return
    setAdded((m) => ({ ...m, [sel.id]: [{ id: `n${Date.now()}`, title, done: false, by: 'You', added: 'just now' }, ...(m[sel.id] ?? [])] }))
    setDraft('')
  }

  const hl = (name: string) => {
    const i = matchAt(name, q, matchMode), n = q.trim().length
    if (!n || i < 0) return name
    return <>{name.slice(0, i)}<mark style={{ background: 'rgba(20,184,166,0.2)', color: 'inherit', borderRadius: 3 }}>{name.slice(i, i + n)}</mark>{name.slice(i + n)}</>
  }

  const removeBtn = (l: L, style: CSSProperties) => (
    <button
      aria-label={l.role === 'owner' ? `Delete list "${l.name}"` : `Leave list "${l.name}"`}
      title={l.role === 'owner' ? 'Delete list' : 'Leave list'}
      onClick={(e) => { e.stopPropagation(); remove(l) }}
      style={{ border: 'none', background: 'transparent', color: s300, padding: 6, borderRadius: 6, cursor: 'pointer', display: 'flex', ...style }}
    >
      <Ico d={l.role === 'owner' ? P.trash : P.leave} />
    </button>
  )

  // ----- compact row (O2 rows) -----
  const row = (l: L, i: number) => {
    const on = l.id === sel.id, cnt = countOf(l), shared = l.members > 1
    return (
      <div key={l.id} style={{ display: 'flex', alignItems: 'center', borderTop: i ? `1px solid ${line}` : 'none', background: on ? 'rgba(20,184,166,0.06)' : '#fff', boxShadow: on ? `inset 3px 0 0 ${brand600}` : 'none' }}>
        <button onClick={() => pick(l.id)} aria-pressed={on} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '11px 4px 11px 16px', border: 'none', background: 'transparent', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
          <span style={dotS(l.dot)} />
          <span style={{ flex: 1, minWidth: 0, ...truncate, fontSize: 14, color: on ? brand700 : s700, fontWeight: on ? 600 : 400 }} title={l.name}>{hl(l.name)}</span>
          <span style={{ fontSize: 14, fontWeight: 700, color: s900, minWidth: 22, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{cnt}</span>
          <span style={{ fontSize: 12, width: mobile ? 52 : 92, textAlign: 'right', color: metaColor(l), whiteSpace: 'nowrap' }}>
            {cnt === 0 ? (mobile ? 'No tasks' : 'No tasks yet') : `${rateOf(l)}%${mobile ? '' : ' done'}`}
          </span>
          <span style={{ width: mobile ? 34 : 92, display: 'inline-flex', justifyContent: 'flex-end', alignItems: 'center', gap: 4, fontSize: 12, color: s400 }} title={shared ? `${l.members} members` : undefined}>
            {shared && <><Ico d={P.people} size={14} />{mobile ? l.members : `${l.members} members`}</>}
          </span>
        </button>
        {removeBtn(l, { marginRight: 8 })}
      </div>
    )
  }

  // ----- today's card (O2 cards, and D1 grid on desktop) -----
  const card = (l: L) => {
    const on = l.id === sel.id, cnt = countOf(l), shared = l.members > 1
    return (
      <div key={l.id} style={{ position: 'relative' }}>
        <button onClick={() => pick(l.id)} aria-pressed={on} style={{ width: '100%', boxSizing: 'border-box', borderRadius: 12, border: `1px solid ${on ? l.ring : line}`, boxShadow: on ? `0 0 0 1px ${brand600}` : 'none', background: '#fff', padding: 16, textAlign: 'left', fontFamily: 'inherit', cursor: 'pointer', color: s900 }}>
          <div style={{ marginBottom: 12, width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', background: shared ? '#fffbeb' : 'rgba(20,184,166,0.1)', color: shared ? amber600 : brand600 }}>
            <Ico d={shared ? P.people : P.clip} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingRight: 24, fontSize: 14, color: s600 }}>
            <span style={dotS(l.dot)} /><span style={truncate} title={l.name}>{hl(l.name)}</span>
          </div>
          <div style={{ marginTop: 4, fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em' }}>{cnt}</div>
          <div style={{ marginTop: 4, fontSize: 12, color: metaColor(l) }}>{cnt === 0 ? 'No tasks yet' : `${rateOf(l)}% done${shared ? ` · ${l.members} members` : ''}`}</div>
        </button>
        {removeBtn(l, { position: 'absolute', top: 10, right: 10 })}
      </div>
    )
  }
  const cardGrid = (items: L[], pad: string) => (
    <div style={{ display: 'grid', gridTemplateColumns: mobile ? 'repeat(2, minmax(0,1fr))' : 'repeat(5, minmax(0,1fr))', gap: 12, padding: pad }}>{items.map(card)}</div>
  )

  // ----- filter box -----
  const first = shown[0]
  const filterBox = (
    <div>
      <div style={{ position: 'relative' }}>
        <span style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: s400, display: 'flex' }}><Ico d={P.search} /></span>
        <input
          value={q}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={onKey}
          onFocus={() => setFilterFocus(true)}
          onBlur={() => setFilterFocus(false)}
          placeholder={`Filter ${lists.length} lists…`}
          aria-label="Filter lists"
          style={{ width: '100%', boxSizing: 'border-box', borderRadius: 8, padding: '9px 34px', fontFamily: 'inherit', fontSize: 14, color: s900, outline: 'none', background: '#fff', border: `1px solid ${filterFocus ? brand500 : line}`, boxShadow: filterFocus ? '0 0 0 2px rgba(20,184,166,0.2)' : 'none' }}
        />
        {q && (
          <button aria-label="Clear filter" onClick={() => setQ('')} style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', color: s400, padding: 4, cursor: 'pointer', display: 'flex' }}>
            <Ico d={P.x} size={14} sw={2} />
          </button>
        )}
      </div>
      {q.trim() && first && (
        <div style={{ fontSize: 12, color: s500, marginTop: 6 }}>
          {shown.length} of {lists.length} · <b style={{ color: s700 }}>Enter</b> opens {first.name}{d4 === 'yes' && shown.length === 1 ? ' and puts you in Add a task' : ''}
        </div>
      )}
    </div>
  )
  const empty = (
    <div style={{ padding: '22px 16px', textAlign: 'center', fontSize: 14, color: s400 }}>
      No lists match “{q.trim()}”.
      {d5 === 'yes' ? (
        <div style={{ marginTop: 10 }}>
          <button onClick={() => setToast(`Would create “${q.trim()}” and open it`)} style={{ ...tBtn, color: brand700, borderColor: 'rgba(20,184,166,0.4)', background: 'rgba(20,184,166,0.05)', fontWeight: 500 }}>
            <Ico d={P.plus} sw={2} />Create list “{q.trim()}”
          </button>
        </div>
      ) : (
        <div style={{ fontSize: 12, marginTop: 4 }}>Use “New list” above to create one.</div>
      )}
    </div>
  )

  // ----- accordion -----
  const chevron = (open: boolean) => (
    <span style={{ display: 'flex', color: s400, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}><Ico d={P.chev} sw={2} /></span>
  )
  const showSelected = !expanded && v.O1 !== 'static'
  const headerInner = showSelected ? (
    <>
      <span style={dotS(sel.dot, 12)} />
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ ...eyebrow, color: s500, display: 'block' }}>My lists</span>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 600, color: s900, ...truncate }}>{sel.name}</span>
      </span>
      <span style={{ fontSize: 13, color: s500, whiteSpace: 'nowrap' }}>{lists.length} lists</span>
      {chevron(false)}
    </>
  ) : (
    <>
      <span style={{ ...eyebrow, color: s500 }}>Records</span>
      <span style={{ fontSize: mobile ? 18 : 20, fontWeight: 600, color: s900 }}>My lists</span>
      <span style={{ fontSize: 14, color: s400 }}>({lists.length})</span>
      <span style={{ flex: 1 }} />
      {chevron(expanded)}
    </>
  )
  const accordion = (
    <section style={{ background: '#fff', border: `1px solid ${line}`, borderRadius: 12, overflow: 'hidden' }}>
      <div style={{ display: 'flex', flexWrap: mobile ? 'wrap' : 'nowrap', alignItems: 'center' }}>
        <button aria-expanded={expanded} onClick={() => setOpen(!expanded)} style={{ flex: 1, minWidth: mobile ? '100%' : 0, display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
          {headerInner}
        </button>
        {filterInHeader && <div style={{ width: mobile ? '100%' : 320, boxSizing: 'border-box', padding: mobile ? '0 12px 12px' : '10px 16px 10px 0' }}>{filterBox}</div>}
      </div>
      {expanded && (
        <div style={{ borderTop: `1px solid ${line}` }}>
          {!filterInHeader && <div style={{ padding: 12 }}>{filterBox}</div>}
          {shown.length === 0
            ? <div style={{ borderTop: filterInHeader ? 'none' : `1px solid ${line}` }}>{empty}</div>
            : rows
              ? <div style={{ borderTop: filterInHeader ? 'none' : `1px solid ${line}` }}>{shown.map(row)}</div>
              : cardGrid(shown, filterInHeader ? '12px' :'0 12px 12px')}
        </div>
      )}
    </section>
  )
  const gridToday = (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ ...eyebrow, color: s500 }}>Records</span>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>My lists</h2>
        <div style={{ height: 1, flex: 1, background: line }} />
      </div>
      {cardGrid(lists, '0')}
    </>
  )

  // ----- TaskTable (unchanged component, drawn for context) -----
  const taskTable = (
    <div style={{ background: '#fff', border: `1px solid ${line}`, borderRadius: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '16px 20px 12px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={dotS(sel.dot)} />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{sel.name}</h3>
            <span style={{ borderRadius: 99, padding: '2px 8px', fontSize: 11, fontWeight: 500, background: '#ecfdf5', color: '#047857' }}>Live</span>
          </div>
          <div style={{ fontSize: 12, color: s500 }}>{sel.members > 1 ? `${sel.members} members` : 'just you'} · {total} task{total === 1 ? '' : 's'}</div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <button style={tBtn} aria-label="Filter by status">All <span style={{ fontFamily: mono, fontSize: 12, color: s400 }}>{total}</span><span style={{ display: 'flex', color: s400 }}><Ico d={P.chev} size={14} sw={2} /></span></button>
          <button disabled={sel.done === 0} style={{ ...tBtn, fontWeight: 500, color: s600, opacity: sel.done ? 1 : 0.4, cursor: sel.done ? 'pointer' : 'not-allowed' }}>Clear completed</button>
          <button style={{ ...tBtn, borderColor: 'rgba(20,184,166,0.4)', background: 'rgba(20,184,166,0.05)', color: brand700, fontWeight: 500 }}><Ico d={P.share} />{sel.role === 'owner' ? 'Share' : 'Members'}</button>
          <button aria-label="List options" style={{ ...tBtn, padding: 8, color: s500 }}><Dots /></button>
        </div>
      </div>
      <form onSubmit={submitAdd} style={{ borderTop: `1px solid ${line}`, borderBottom: `1px solid ${line}`, background: 'rgba(248,250,252,0.6)', padding: '12px 20px', display: 'flex', gap: 8 }}>
        <input
          ref={addRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={() => setAddFocus(true)}
          onBlur={() => setAddFocus(false)}
          placeholder={`Add a task to ${sel.name}…`}
          maxLength={200}
          style={{ flex: 1, minWidth: 0, borderRadius: 8, padding: '8px 14px', fontFamily: 'inherit', fontSize: 14, color: s900, outline: 'none', background: '#fff', border: `1px solid ${addFocus ? brand500 : line}`, boxShadow: addFocus ? '0 0 0 2px rgba(20,184,166,0.2)' : 'none' }}
        />
        <button type="submit" disabled={!draft.trim()} style={{ borderRadius: 8, padding: '8px 16px', fontFamily: 'inherit', fontSize: 14, fontWeight: 500, background: brand600, color: '#fff', border: 'none', opacity: draft.trim() ? 1 : 0.4, cursor: draft.trim() ? 'pointer' : 'not-allowed' }}>Add</button>
      </form>
      <table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
        {!mobile && (
          <thead>
            <tr style={{ background: '#f8fafc', textAlign: 'left', fontFamily: mono, fontSize: 10, letterSpacing: '0.05em', color: s500, textTransform: 'uppercase' }}>
              <th style={{ width: 40, padding: '10px 20px', fontWeight: 500 }}>#</th>
              <th style={{ width: 40, padding: '10px 8px' }} aria-label="Done" />
              <th style={{ padding: '10px 12px', fontWeight: 500 }}>Task</th>
              <th style={{ width: 128, padding: '10px 12px', fontWeight: 500 }}>Status</th>
              <th style={{ width: 112, padding: '10px 12px', fontWeight: 500 }}>Added</th>
              <th style={{ width: 56, padding: '10px 12px' }} aria-label="Actions" />
            </tr>
          </thead>
        )}
        <tbody>
          {tasks.length === 0 ? (
            <tr><td colSpan={6} style={{ padding: '40px 20px', textAlign: 'center', color: s400 }}>No tasks yet. Add one above.</td></tr>
          ) : tasks.map((tk, i) => (
            <tr key={tk.id} style={{ borderTop: i ? `1px solid ${line}` : 'none' }}>
              {!mobile && <td style={{ padding: '12px 20px', fontFamily: mono, fontSize: 12, color: s400 }}>{i + 1}</td>}
              <td style={{ width: 1, padding: mobile ? '12px 8px 12px 16px' : '12px 8px', verticalAlign: mobile ? 'top' : 'middle' }}>
                <input type="checkbox" checked={tk.done} readOnly aria-label={`Mark "${tk.title}"`} style={{ width: 16, height: 16, accentColor: brand600, marginTop: mobile ? 2 : 0 }} />
              </td>
              <td style={{ padding: '12px' }}>
                <span style={{ color: tk.done ? s400 : '#1e293b', textDecoration: tk.done ? 'line-through' : 'none' }}>{tk.title}</span>
                <div style={{ marginTop: 2, display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: s400 }}>
                  <Avatar name={tk.by} />{mobile ? `${tk.by} · ${tk.added}` : `added by ${tk.by}`}
                </div>
              </td>
              {!mobile && (
                <td style={{ padding: '12px' }}>
                  <span style={{ borderRadius: 99, padding: '2px 8px', fontFamily: mono, fontSize: 10, letterSpacing: '0.05em', textTransform: 'uppercase', background: tk.done ? '#fffbeb' : 'rgba(20,184,166,0.1)', color: tk.done ? '#b45309' : brand600 }}>{tk.done ? 'Done' : 'Active'}</span>
                </td>
              )}
              {!mobile && <td style={{ padding: '12px', fontFamily: mono, fontSize: 12, color: s400 }}>{tk.added}</td>}
              <td style={{ width: 1, padding: '12px', textAlign: 'right', color: s400 }}><Dots /></td>
            </tr>
          ))}
          {tasks.length > 0 && total > tasks.length && (
            <tr style={{ borderTop: `1px solid ${line}` }}><td colSpan={6} style={{ padding: '10px 20px', textAlign: 'center', fontSize: 12, color: s400 }}>+ {total - tasks.length} more tasks (not drawn in this mock)</td></tr>
          )}
        </tbody>
      </table>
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
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Lists</h1>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 99, padding: '2px 10px', fontSize: 11, fontWeight: 500, background: '#ecfdf5', color: '#047857' }}><span style={dotS('#10b981', 6)} />Synced</span>
          </div>
          <div style={{ marginTop: 2, fontSize: 12, color: s500 }}>Sunday, 11/29/26 · <span style={{ fontFamily: mono, color: brand600 }}>9:41:07 AM</span></div>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <span style={{ ...tBtn, fontWeight: 500, color: s700 }}><span style={{ display: 'flex', color: brand600 }}><Ico d={P.sparkle} /></span>Generate with AI</span>
        <span style={{ ...tBtn, fontWeight: 500, background: brand600, border: 'none', color: '#fff' }}><Ico d={P.plus} sw={2} />New list</span>
      </div>
    </header>
  )
  const sidebar = vp >= 1024 && (
    <aside style={{ width: 224, flexShrink: 0, background: ink950, color: s300, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, borderBottom: '1px solid rgba(255,255,255,0.1)', padding: 16 }}>
        <div style={{ width: 36, height: 36, borderRadius: 8, background: brand500, color: ink950, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>T</div>
        <div style={{ lineHeight: 1.25 }}>
          <div style={{ fontWeight: 600, color: '#fff' }}>Task<span style={{ color: brand400 }}>Flow</span></div>
          <div style={{ fontSize: 11, color: brand300, opacity: 0.8 }}>Powered by Hono + React</div>
        </div>
      </div>
      <nav style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '16px 10px 10px' }}>
        {[{ k: 'Dashboard', d: P.dash }, { k: 'Lists', d: P.clip }, { k: 'Master List', d: P.master }].map((n) => {
          const on = n.k === 'Lists'
          return (
            <div key={n.k} style={{ display: 'flex', alignItems: 'center', gap: 12, borderRadius: 6, padding: '10px 12px', fontSize: 14, background: on ? ink800 : 'transparent', color: on ? '#fff' : s300, fontWeight: on ? 500 : 400, boxShadow: on ? 'inset 0 0 0 1px rgba(255,255,255,0.1)' : 'none' }}>
              <span style={{ display: 'flex', color: on ? brand400 : s400 }}><Ico d={n.d} /></span>
              <span style={{ flex: 1 }}>{n.k}</span>
              {on && <span style={{ fontFamily: mono, fontSize: 11, color: s500 }}>{lists.length}</span>}
            </div>
          )
        })}
      </nav>
      <div style={{ marginTop: 'auto', borderTop: '1px solid rgba(255,255,255,0.1)', padding: 12, display: 'flex', alignItems: 'center', gap: 12, fontSize: 14 }}>
        <span style={{ width: 32, height: 32, borderRadius: 99, background: ink900, color: brand300, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 600 }}>Y</span>You
      </div>
    </aside>
  )

  // ----- scope notes -----
  const notes: ReactNode[] = [
    <><b>ListsView.tsx</b>: the “Records / My lists” heading becomes the accordion header. New local state: open/closed and the filter text. {matchMode === 'prefix' ? 'Starts-with' : 'Contains, case-insensitive'} match, Enter opens the first match, Escape clears. Collapses after a pick{v.O4 === 'mobile-only' ? ' only below 768px (matchMedia)' : ''}{d2 === 'yes' ? '; remembers collapsed in localStorage (like saveFilter), forced open when there is no saved list' : ''}{d3 === 'recent' ? '; keeps a recently-opened order in localStorage, per device' : d3 === 'name' ? '; sorts A to Z' : ''}{d1 === 'grid-desktop' ? '; keeps today’s grid at 768px and up' : ''}.</>,
    <><b>ListCards.tsx</b>: {rows ? 'adds the compact one-line row (dot, name, count, done %, members, trash/leave)' : 'cards unchanged, rendered inside the panel'}{d1 === 'grid-desktop' && rows ? ', cards kept for desktop' : ''}; highlights the matched text; “No lists match” empty state.{d5 === 'yes' ? ' The “Create list” row needs an onCreate prop from App.tsx, so App.tsx changes too.' : ''}</>,
    d4 === 'yes'
      ? <><b>TaskTable.tsx</b>: one small exception for D4. Putting the cursor in “Add a task” needs a ref or autoFocus prop on that input (about 3 lines), or a DOM query from ListsView if TaskTable must stay untouched. Nothing else changes.</>
      : <><b>TaskTable.tsx</b>: untouched.</>,
    <><b>No server, schema or API change.</b> No new dependency. Delete and Leave keep the existing confirm dialogs.</>,
  ]
  const ctl: CSSProperties = { ...tBtn, padding: '4px 10px', fontSize: 12 }

  return (
    <div style={{ fontFamily: sans, color: s900 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12, fontSize: 12, color: s500 }}>
        <span>Try it: type in the filter, press Enter, tap a list, tap the header to reopen. Mock helpers:</span>
        <button style={ctl} onClick={revisit} title="Reload the page with the saved state (D2)">Simulate revisit</button>
        <button style={ctl} onClick={firstVisit} title="No saved list yet">Simulate first visit</button>
        <button style={ctl} onClick={reset}>Reset demo</button>
      </div>
      <div style={{ overflowX: 'auto', paddingBottom: 8 }}>
        <div style={{ width: vp, height: mobile ? 740 : 820, margin: mobile ? '0 auto' : 0, border: mobile ? `10px solid ${s900}` : `1px solid ${line}`, borderRadius: mobile ? 36 : 12, overflow: 'hidden', display: 'flex', background: canvas, position: 'relative', boxSizing: 'content-box' }}>
          {sidebar}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            {header}
            <main ref={mainRef} style={{ flex: 1, overflowY: 'auto' }}>
              <div style={{ maxWidth: 1024, margin: '0 auto', boxSizing: 'border-box', padding: mobile ? '24px 16px' : '32px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
                {todayGrid ? gridToday : accordion}
                {taskTable}
              </div>
            </main>
          </div>
          {toast && (
            <div style={{ position: 'absolute', left: '50%', bottom: 18, transform: 'translateX(-50%)', width: 'max-content', maxWidth: 330, background: ink900, color: '#fff', borderRadius: 8, padding: '8px 12px', fontSize: 13, boxShadow: '0 8px 24px rgba(0,0,0,0.2)' }}>{toast}</div>
          )}
        </div>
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
  id: 'list-accordion',
  title: 'Lists as an accordion with a filter',
  version: '1',
  options: [
    { id: 'O1', label: 'Collapsed header shows', choices: [{ value: 'selected', label: 'Selected list name, its dot and “N lists ▾” (recommended)' }, { value: 'static', label: 'Just “My lists (N) ▾”' }], default: 'selected', recommended: 'selected' },
    { id: 'O2', label: 'Open panel layout', choices: [{ value: 'rows', label: 'Compact one-line rows (recommended)' }, { value: 'cards', label: "Today's 2-column cards inside the panel" }], default: 'rows', recommended: 'rows' },
    { id: 'O3', label: 'Filter matching', choices: [{ value: 'contains', label: 'Anywhere in the name, ignore case (recommended)' }, { value: 'prefix', label: 'Name starts with the text' }], default: 'contains', recommended: 'contains' },
    { id: 'O4', label: 'Collapse after picking a list', choices: [{ value: 'always', label: 'Always (recommended)' }, { value: 'mobile-only', label: 'Only below 768px; stays open on desktop' }], default: 'always', recommended: 'always' },
    { id: 'O5', label: 'Viewport', choices: [{ value: '375', label: '375 phone (recommended for review)' }, { value: '1280', label: '1280 desktop' }], default: '375', recommended: '375' },
    { id: 'O6', label: 'Filter box placement', choices: [{ value: 'inside', label: 'Top of the open panel (recommended)' }, { value: 'header', label: 'In the header, visible even when collapsed' }], default: 'inside', recommended: 'inside' },
  ],
  points: [
    { id: 'D1', question: 'Desktop: accordion there too, or keep the card grid at 768px and up?', choices: [{ value: 'same', label: 'Same accordion at every width (recommended): the sidebar and Master List already change by width, one model here is easier' }, { value: 'grid-desktop', label: "Keep today's grid on desktop, accordion only below 768px" }], recommended: 'same' },
    { id: 'D2', question: 'Remember open/collapsed across visits (localStorage, like the status filter)?', choices: [{ value: 'yes', label: 'Yes, remember collapsed, but always open it when there is no saved list (recommended)' }, { value: 'no', label: 'No, always start open' }], recommended: 'yes' },
    { id: 'D3', question: 'Sort order inside the panel?', choices: [{ value: 'recent', label: 'Recently opened first (recommended): the list you want is usually one you used lately, so it is on top before you type' }, { value: 'name', label: 'A to Z by name: stable, nothing moves' }, { value: 'created', label: "Created order (today's order)" }], recommended: 'recent' },
    { id: 'D4', question: 'When the filter matches exactly one list, should Enter also put the cursor in “Add a task”?', choices: [{ value: 'yes', label: 'Yes, open it and focus the add box (recommended)' }, { value: 'no', label: 'No, Enter only opens the list' }], recommended: 'yes' },
    { id: 'D5', question: 'When nothing matches, offer “Create list ‘xyz’”?', choices: [{ value: 'no', label: 'No for v1, the New list button already does this (recommended)' }, { value: 'yes', label: 'Yes, show a Create list button in the empty state' }], recommended: 'no' },
    { id: 'D6', question: 'Anything else about the lists section?' },
  ],
  render: (v, answers) => <App v={v} a={answers} />,
})
