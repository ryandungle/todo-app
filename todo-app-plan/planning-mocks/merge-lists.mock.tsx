import { useState } from 'react'
import { defineMock } from '@planning/kit'
import type { OptionValues, PointAnswers } from '@planning/kit'

// ---------- fake data ----------
type L = { id: string; name: string; color: string; count: number; done: number; members: number; owner: string }
const lists: L[] = [
  { id: 'g', name: 'Groceries', color: '#10b981', count: 12, done: 3, members: 3, owner: 'you' },
  { id: 'c', name: 'Costco run', color: '#0ea5e9', count: 8, done: 0, members: 3, owner: 'you' },
  { id: 'w', name: 'Weekend chores', color: '#8b5cf6', count: 5, done: 2, members: 1, owner: 'you' },
  { id: 'k', name: 'Camping trip', color: '#f59e0b', count: 9, done: 3, members: 4, owner: 'Sam' },
  { id: 'p', name: 'Personal', color: '#f43f5e', count: 4, done: 1, members: 1, owner: 'you' },
]
const byId = (id: string) => lists.find((l) => l.id === id) as L
type Item = { list: string; title: string; done: boolean; age: number }
const items: Item[] = [
  { list: 'g', title: 'Milk', done: false, age: 6 },
  { list: 'c', title: 'Milk', done: true, age: 30 },
  { list: 'w', title: 'milk ', done: false, age: 14 },
  { list: 'g', title: 'Paper towels', done: false, age: 5 },
  { list: 'c', title: 'Paper towels', done: false, age: 20 },
  { list: 'g', title: 'Eggs', done: false, age: 9 },
  { list: 'c', title: 'eggs (dozen)', done: false, age: 3 },
]
const norm = (rule: string, t: string) => {
  if (rule === 'exact') return t
  const ci = t.toLowerCase().replace(/\s+/g, ' ').trim()
  if (rule === 'ci') return ci
  return ci.replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9 ]/g, '').split(/\s+/).filter(Boolean).map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)).join(' ')
}
const names = (ids: string[]) => { const n = ids.map((i) => byId(i).name); return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` }
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

// ---------- styles ----------
const ink = '#0f172a', mid = '#475569', soft = '#94a3b8', line = '#e3e8e6', teal = '#0d9488', red = '#dc2626'
const mono = { fontFamily: 'JetBrains Mono, monospace', fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase' as const, color: soft }
const btn = (primary = false, danger = false, off = false) => ({
  font: 'inherit', fontSize: 14, fontWeight: 500, padding: '8px 14px', borderRadius: 8, cursor: off ? 'not-allowed' : 'pointer', opacity: off ? 0.5 : 1,
  border: primary ? 'none' : `1px solid ${line}`, background: primary ? (danger ? red : teal) : '#fff', color: primary ? '#fff' : ink,
})
const box = (bg: string, fg: string) => ({ background: bg, color: fg, borderRadius: 8, padding: '8px 12px', fontSize: 13, marginTop: 10 })

// ---------- merge model ----------
const compute = (v: OptionValues, a: PointAnswers, parts: string[], pickId: string) => {
  const d1 = a.D1 ?? 'owner-all', d2 = a.D2 ?? 'ci', d3 = a.D3 ?? 'done'
  const o2 = v.O2 as string
  const openT = parts.includes('g') ? 'g' : parts[0]
  const okTarget = (id: string) => d1 !== 'owner-target' || byId(id).owner === 'you'
  const target = o2 === 'open' ? openT : o2 === 'pick' ? (parts.includes(pickId) ? pickId : openT) : null
  const sources = parts.filter((p) => p !== target)
  const deleted = sources.filter((s) => v.O3 === 'delete' && byId(s).owner === 'you')
  const kept = sources.filter((s) => !deleted.includes(s))
  const groups = new Map<string, Item[]>()
  items.filter((i) => parts.includes(i.list)).forEach((i) => { const k = norm(d2, i.title); groups.set(k, [...(groups.get(k) ?? []), i]) })
  const dupGroups = [...groups.values()].filter((g) => g.length > 1).map((g) => {
    const oldest = [...g].sort((x, y) => y.age - x.age)[0]
    const mine = g.find((i) => i.list === target)
    let keep = oldest, why = 'oldest copy'
    if (d3 === 'target' && mine) { keep = mine; why = "target list's copy" }
    else if (d3 === 'done') {
      const dn = g.filter((i) => i.done), pool = dn.length ? dn : g
      keep = pool.find((i) => i.list === target) ?? [...pool].sort((x, y) => y.age - x.age)[0]
      why = dn.length && dn.length < g.length ? 'done, the other copy is still open' : 'same state, target copy wins'
      if (!pool.find((i) => i.list === target)) why = 'same state, oldest copy wins'
    } else if (d3 === 'target') why = 'no target list, oldest copy'
    return { g, keep, why }
  })
  const dups = dupGroups.reduce((n, x) => n + x.g.length - 1, 0)
  const total = parts.reduce((n, p) => n + byId(p).count, 0) - dups
  const tname = target ? byId(target).name : 'The new list'
  const shared = sources.filter((s) => byId(s).members > 1)
  const added = shared.reduce((n, s) => n + byId(s).members - 1, 0)
  const lose = deleted.filter((s) => byId(s).members > 1)
  const sentence = `${tname} will have ${total} items (${plural(dups, 'duplicate')} removed). ${deleted.length ? `${names(deleted)} will be deleted.` : ''}${kept.length ? ` ${names(kept)} will be emptied and kept.` : ''}`.trim()
  return { target, sources, deleted, kept, dupGroups, dups, total, sentence, added, lose, okTarget, openT }
}

// ---------- stage ----------
const App = ({ v, a }: { v: OptionValues; a: PointAnswers }) => {
  const [open, setOpen] = useState(true)
  const [step, setStep] = useState(1)
  const [menu, setMenu] = useState(true)
  const [sel, setSel] = useState<string[]>(['g', 'c', 'w'])
  const [pickId, setPickId] = useState('g')
  const [name, setName] = useState('Groceries + Costco run')
  const [toast, setToast] = useState('')
  const multi = v.O1 === 'multiselect'
  const d1 = a.D1 ?? 'owner-all', d4 = a.D4 ?? 'warn'
  const parts = multi ? sel : Array.from(new Set(['g', ...sel]))
  const m = compute(v, a, parts, pickId)
  const reason = (l: L) => {
    if (!multi && l.id === 'g') return ''
    if (d1 === 'owner-all' && l.owner !== 'you') return `Owned by ${l.owner}; you are an editor and cannot delete it`
    if (d4 === 'block' && l.members > 1 && l.id !== 'g') return 'Shared lists cannot be merged'
    return ''
  }
  const toggle = (id: string) => setSel(sel.includes(id) ? sel.filter((s) => s !== id) : [...sel, id])
  const needsDelete = m.deleted.length > 0
  const nameOk = v.O2 !== 'new' || name.trim().length > 0
  const ready = parts.length >= 2 && nameOk && (m.target === null || m.okTarget(m.target))
  const close = () => { setOpen(false); setStep(1) }
  const confirm = () => { close(); setToast(m.sentence) }
  const sharedWarn = !v.O5 && d4 !== 'silent' && m.lose.length > 0
  const reopen = () => { setOpen(true); setMenu(false); setToast('') }

  const card = (l: L) => (
    <div key={l.id} style={{ background: '#fff', border: `1px solid ${multi && sel.includes(l.id) ? teal : line}`, borderRadius: 12, padding: 16, position: 'relative', boxShadow: multi && sel.includes(l.id) ? `0 0 0 2px rgba(20,184,166,0.1)` : 'none' }}>
      {multi && <input type="checkbox" checked={sel.includes(l.id)} onChange={() => toggle(l.id)} style={{ position: 'absolute', top: 14, right: 14, accentColor: teal, width: 16, height: 16 }} />}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, color: ink }}>
        <span style={{ width: 10, height: 10, borderRadius: 99, background: l.color }} />{l.name}
        {l.members > 1 && <span style={{ fontSize: 10, color: '#b45309', background: 'rgba(245,158,11,0.12)', padding: '1px 6px', borderRadius: 99 }}>Shared</span>}
      </div>
      <div style={{ fontSize: 24, fontWeight: 700, color: ink, marginTop: 8 }}>{l.count}</div>
      <div style={{ fontSize: 12, color: mid }}>{Math.round((l.done / l.count) * 100)}% done · {l.members} members{l.owner !== 'you' ? ` · owner ${l.owner}` : ''}</div>
    </div>
  )

  const radioRow = (checked: boolean, off: string, onPick: () => void, label: string) => (
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0', fontSize: 14, color: off ? soft : ink }}>
      <input type="radio" disabled={!!off} checked={checked} onChange={onPick} style={{ accentColor: teal }} />{label}{off && <span style={{ fontSize: 11 }}>{off}</span>}
    </label>
  )

  const pickStep = (
    <>
      <div style={mono}>{multi ? 'Selected lists' : 'Merge into the open list'}</div>
      {lists.map((l) => {
        const why = reason(l), locked = !multi && l.id === 'g'
        return (
          <label key={l.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '5px 0', fontSize: 14, color: why ? soft : ink }}>
            <input type="checkbox" disabled={!!why || locked} checked={parts.includes(l.id)} onChange={() => toggle(l.id)} style={{ accentColor: teal }} />
            <span style={{ width: 8, height: 8, borderRadius: 99, background: l.color }} />{l.name} <span style={{ color: soft, fontSize: 12 }}>{l.count} items{locked ? ' · open list' : ''}</span>
            {why && <span style={{ fontSize: 11, color: soft }}>{why}</span>}
          </label>
        )
      })}
      <div style={{ ...mono, marginTop: 14 }}>Target</div>
      {v.O2 === 'open' && <div style={{ fontSize: 14, color: ink, marginTop: 4 }}>Into: <b>{byId(m.openT).name}</b></div>}
      {v.O2 === 'pick' && parts.map((p) => radioRow(m.target === p, m.okTarget(p) ? '' : 'You must own the target', () => setPickId(p), byId(p).name))}
      {v.O2 === 'new' && (
        <div style={{ marginTop: 4 }}>
          <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${line}`, borderRadius: 8, font: 'inherit', fontSize: 14 }} />
          <div style={{ fontSize: 11, color: soft, textAlign: 'right' }}>{name.length}/60</div>
        </div>
      )}
      {d1 === 'member-any' && parts.includes('k') && <div style={box('#fffbeb', '#b45309')}>Camping trip is owned by Sam. Editors cannot delete lists, so it will be emptied but kept.</div>}
    </>
  )

  const previewStep = (
    <>
      <div style={mono}>Preview</div>
      <p style={{ fontSize: 14, color: ink, margin: '6px 0 0' }}>{m.sentence}</p>
      {v.O4 && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 12, color: mid, marginBottom: 6 }}>{m.dupGroups.length ? `${plural(m.dupGroups.length, 'duplicate group')}` : 'No duplicates found under this rule.'}</div>
          {m.dupGroups.map(({ g, keep, why }) => (
            <div key={g[0].title + g[0].list} style={{ border: `1px solid ${line}`, borderRadius: 8, padding: '8px 10px', marginBottom: 6, fontSize: 13 }}>
              {g.map((i) => (
                <div key={i.list + i.title} style={{ display: 'flex', gap: 8, color: i === keep ? ink : soft, textDecoration: i === keep ? 'none' : 'line-through' }}>
                  <span style={{ fontWeight: i === keep ? 600 : 400 }}>"{i.title}"</span> in {byId(i.list).name} · {i.done ? 'done' : 'active'}{i === keep && <span style={{ color: teal }}>kept</span>}
                </div>
              ))}
              <div style={{ fontSize: 11, color: mid, marginTop: 2 }}>Kept: {why}</div>
            </div>
          ))}
        </div>
      )}
    </>
  )

  const confirmStep = (
    <>
      <div style={mono}>Confirm</div>
      <p style={{ fontSize: 14, color: ink, margin: '6px 0 0' }}>{m.sentence}</p>
      {v.O5 && m.added > 0 && <div style={box('rgba(20,184,166,0.1)', '#0f766e')}>+{m.added} members will be added to {m.target ? byId(m.target).name : 'the new list'}.</div>}
      {sharedWarn && <div style={box('#fef2f2', red)}>{m.lose.map((s) => `${byId(s).members - 1} people will lose access to ${byId(s).name}`).join('. ')}.</div>}
      <div style={{ fontSize: 12, color: mid, marginTop: 10 }}>{a.D5 === 'toast' ? 'You can undo for 10 seconds after merging.' : 'This cannot be undone.'}</div>
    </>
  )

  return (
    <div style={{ position: 'relative', background: '#f4f6f5', border: `1px solid ${line}`, borderRadius: 12, minHeight: 820, overflow: 'hidden', fontFamily: 'Inter, system-ui, sans-serif', color: ink }}>
      <div style={{ background: '#0b2a24', color: '#fff', padding: '12px 20px', display: 'flex', gap: 12, alignItems: 'center' }}>
        <b>TaskFlow</b><span style={{ ...mono, color: '#5eead4' }}>Lists</span>
        <span style={{ flex: 1 }} />
        {!open && <button style={btn(true)} onClick={reopen}>Open merge dialog</button>}
      </div>
      <div style={{ padding: 20 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: '0 0 14px' }}>My lists</h1>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))', gap: 12 }}>{lists.map(card)}</div>
        <div style={{ background: '#fff', border: `1px solid ${line}`, borderRadius: 12, marginTop: 18, position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'center', padding: '12px 16px', gap: 8, borderBottom: `1px solid ${line}` }}>
            <span style={{ width: 10, height: 10, borderRadius: 99, background: '#10b981' }} /><b style={{ flex: 1 }}>Groceries</b>
            <button aria-label="List options" onClick={() => setMenu(!menu)} style={{ ...btn(), padding: '2px 10px' }}>⋯</button>
          </div>
          {!multi && menu && (
            <div style={{ position: 'absolute', right: 12, top: 50, width: 180, background: '#fff', border: `1px solid ${line}`, borderRadius: 10, boxShadow: '0 8px 24px rgba(15,23,42,0.12)', padding: 4, zIndex: 2, fontSize: 14 }}>
              {['Rename', 'Share'].map((x) => <div key={x} style={{ padding: '7px 10px' }}>{x}</div>)}
              <div onClick={reopen} style={{ padding: '7px 10px', background: 'rgba(20,184,166,0.1)', color: '#0f766e', borderRadius: 6, cursor: 'pointer', fontWeight: 600 }}>Merge lists…</div>
              <div style={{ padding: '7px 10px', color: red }}>Delete</div>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', padding: '8px 16px', ...mono }}><span>Task</span><span>Added by</span><span>Status</span></div>
        </div>
        {toast && (
          <div style={{ ...box('#0b2a24', '#fff'), display: 'flex', gap: 12, alignItems: 'center', marginTop: 14 }}>
            <span style={{ flex: 1 }}>Merged. {toast}</span>
            {a.D5 === 'toast' && <button style={{ ...btn(), padding: '3px 10px' }} onClick={() => setToast('')}>Undo (10s)</button>}
          </div>
        )}
      </div>
      {multi && sel.length > 0 && (
        <div style={{ position: 'sticky', bottom: 0, background: '#0b2a24', color: '#fff', padding: '10px 20px', display: 'flex', gap: 10, alignItems: 'center' }}>
          <span style={{ flex: 1 }}>{sel.length} selected</span>
          <button style={btn(true)} onClick={reopen}>Merge</button><button style={btn()} onClick={() => setSel([])}>Cancel</button>
        </div>
      )}
      {open && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(6,32,27,0.6)', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', paddingTop: 40 }}>
          <div style={{ background: '#fff', width: '100%', maxWidth: 448, borderRadius: 12, overflow: 'hidden', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
            <div style={{ padding: '20px 24px 0' }}>
              <div style={mono}>Step {step} of 3 · {['Pick', 'Preview', 'Confirm'][step - 1]}</div>
              <h2 style={{ fontSize: 18, fontWeight: 600, margin: '4px 0 12px' }}>Merge lists</h2>
            </div>
            <div style={{ padding: '0 24px 20px' }}>{step === 1 ? pickStep : step === 2 ? previewStep : confirmStep}</div>
            <div style={{ borderTop: `1px solid ${line}`, background: 'rgba(248,250,252,0.6)', padding: '12px 24px', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button style={btn()} onClick={step === 1 ? close : () => setStep(step - 1)}>{step === 1 ? 'Cancel' : 'Back'}</button>
              {step < 3 ? <button style={btn(true, false, !ready)} disabled={!ready} onClick={() => setStep(step + 1)}>Next</button>
                : <button style={btn(true, needsDelete)} onClick={confirm}>{needsDelete ? `Merge and delete ${plural(m.deleted.length, 'list')}` : 'Merge'}</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default defineMock({
  id: 'merge-lists',
  title: 'Merge lists',
  version: '2',
  options: [
    { id: 'O1', label: 'Entry point', choices: [{ value: 'menu', label: "Merge… in the open list's ⋯ menu (recommended)" }, { value: 'multiselect', label: "Select mode on the cards with a 'Merge N lists' bar" }], default: 'menu', recommended: 'menu' },
    { id: 'O2', label: 'Where merged items go', choices: [{ value: 'open', label: 'Into the open list (recommended)' }, { value: 'pick', label: 'Pick which selected list survives' }, { value: 'new', label: 'A new list with a name' }], default: 'open', recommended: 'open' },
    { id: 'O3', label: 'Source lists after merge', choices: [{ value: 'delete', label: 'Delete the emptied source lists (recommended)' }, { value: 'keep', label: 'Keep them, now empty' }], default: 'delete', recommended: 'delete' },
    { id: 'O4', label: 'Show the duplicate preview', default: true, recommended: true },
    { id: 'O5', label: "Share the merged list with the removed lists' members", default: false, recommended: false },
  ],
  points: [
    { id: 'D1', question: 'Who can merge? (editors cannot delete lists today)', choices: [{ value: 'owner-all', label: 'Only lists you own, all of them (recommended)' }, { value: 'member-any', label: "Any list you belong to; lists you don't own are emptied but kept" }, { value: 'owner-target', label: 'You must own the target; sources can be any list you belong to' }], recommended: 'owner-all' },
    { id: 'D2', question: 'What counts as a duplicate?', choices: [{ value: 'ci', label: 'Same title ignoring case and extra spaces (recommended)' }, { value: 'exact', label: 'Exact same title' }, { value: 'fuzzy', label: 'Also ignore punctuation and simple plurals' }], recommended: 'ci' },
    { id: 'D3', question: 'When duplicates differ in done state?', choices: [{ value: 'done', label: 'Keep the done copy, the work is finished (recommended)' }, { value: 'target', label: "Keep the target list's copy" }, { value: 'oldest', label: 'Keep the oldest' }], recommended: 'done' },
    { id: 'D4', question: 'Merging a shared list removes it for its members. OK?', choices: [{ value: 'warn', label: 'Yes, show a warning with the count (recommended)' }, { value: 'block', label: 'Block merging shared lists' }, { value: 'silent', label: 'Just do it' }], recommended: 'warn' },
    { id: 'D5', question: 'Undo?', choices: [{ value: 'none', label: 'No undo; the confirm dialog is the safeguard (recommended)' }, { value: 'toast', label: 'Undo toast for 10 seconds (keeps sources briefly)' }], recommended: 'none' },
    { id: 'D6', question: 'Anything else the merge should handle?' },
  ],
  render: (v, answers) => <App v={v} a={answers} />,
})
