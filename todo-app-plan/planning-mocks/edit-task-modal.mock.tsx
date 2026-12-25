import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import { defineMock } from '@planning/kit'
import type { OptionValues, PointAnswers } from '@planning/kit'

// ---------- fake data ----------
type ListName = 'Personal' | 'Groceries' | 'Work'
type T = { id: number; title: string; done: boolean; list: ListName; by: string; added: string }
const LISTS: ListName[] = ['Personal', 'Groceries', 'Work']
const LONG =
  'Draft the quarterly planning note: what shipped, the three open risks on the migration, questions for finance and legal, the latest cost estimate, and a link to the dashboard before Thursday’s call.'
const seed: T[] = [
  { id: 1, title: 'Renew passport before the end of March', done: false, list: 'Personal', by: 'You', added: 'Dec 11' },
  { id: 2, title: LONG, done: false, list: 'Personal', by: 'Anna', added: 'Dec 10' },
  { id: 3, title: 'Packing list:\n- passport\n- charger\n- travel adapters\n- sunscreen', done: false, list: 'Personal', by: 'You', added: 'Dec 9' },
  { id: 4, title: 'Book the dentist', done: false, list: 'Personal', by: 'You', added: 'Dec 8' },
  { id: 5, title: 'Reply to Anna about the weekend plan', done: true, list: 'Personal', by: 'You', added: 'Dec 6' },
  { id: 6, title: 'Pay the electricity bill', done: true, list: 'Personal', by: 'You', added: 'Dec 5' },
  { id: 7, title: 'Milk, eggs, bananas', done: false, list: 'Groceries', by: 'Minh', added: 'Dec 11' },
  { id: 8, title: 'Bread', done: true, list: 'Groceries', by: 'Anna', added: 'Dec 7' },
  { id: 9, title: 'Send the invoice to the client', done: false, list: 'Work', by: 'You', added: 'Dec 10' },
  { id: 10, title: 'Review the pull request for the login page', done: false, list: 'Work', by: 'Minh', added: 'Dec 9' },
]

// ---------- styles (tokens from src/client/styles.css) ----------
const ink900 = '#0b2a24'
const brand500 = '#14b8a6', brand600 = '#0d9488'
const canvas = '#f4f6f5', line = '#e3e8e6'
const s900 = '#0f172a', s800 = '#1e293b', s700 = '#334155', s600 = '#475569', s500 = '#64748b', s400 = '#94a3b8', s300 = '#cbd5e1'
const sans = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'
const mono = '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace'
const eyebrow: CSSProperties = { fontFamily: mono, fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase' }
const tBtn: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 8, borderRadius: 8, border: `1px solid ${line}`, background: '#fff', padding: '8px 12px', fontFamily: 'inherit', fontSize: 14, color: s900, cursor: 'pointer' }
const ghost: CSSProperties = { border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit' }
const listColor: Record<ListName, string> = { Personal: '#14b8a6', Groceries: '#f59e0b', Work: '#6366f1' }

const P = {
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  pencil: 'M15.232 5.232l3.536 3.536M9 13l6.768-6.768a2 2 0 012.828 2.828L11.828 15.828a2 2 0 01-1.414.586H8v-2.414a2 2 0 01.586-1.414z',
  check: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
  trash: 'M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16',
  menu: 'M4 6h16M4 12h16M4 18h16',
}
const Ico = ({ d, size = 16, sw = 1.8 }: { d: string; size?: number; sw?: number }) => (
  <svg width={size} height={size} fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
)
const ListTag = ({ name }: { name: ListName }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 99, background: '#f1f5f9', padding: '2px 8px', fontSize: 12, color: s600 }}>
    <span style={{ width: 8, height: 8, borderRadius: 99, background: listColor[name] }} />{name}
  </span>
)

// ---------- stage ----------
const App = ({ v, a }: { v: OptionValues; a: PointAnswers }) => {
  const trigger = (v.O1 as string) ?? 'both'
  const keysMode = (v.O2 as string) ?? 'enter'
  const sheetMode = (v.O3 as string) ?? 'sheet'
  const sizing = (v.O4 as string) ?? 'auto'
  const counter = (v.O5 as string) ?? 'near'
  const d1 = a.D1 ?? 'spaces'
  const d2 = a.D2 ?? 'clamp'
  const d3 = a.D3 ?? 'title'
  const d4 = a.D4 ?? 'both'
  const d7 = a.D7 ?? 'block'
  const MAX = Number(a.D6 ?? '200') || 200
  const keepBreaks = d1 === 'keep'
  const enterSaves = !keepBreaks || keysMode === 'enter'

  const [tasks, setTasks] = useState<T[]>(seed)
  const [preview, setPreview] = useState(false)
  const [view, setView] = useState<'list' | 'master'>('list')
  const [menuFor, setMenuFor] = useState<number | null>(null)
  const [editId, setEditId] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [dStatus, setDStatus] = useState(false)
  const [dList, setDList] = useState<ListName>('Personal')
  const [err, setErr] = useState('')
  const [askDiscard, setAskDiscard] = useState(false)
  const [toast, setToast] = useState('')
  const taRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(''), 3000)
    return () => clearTimeout(id)
  }, [toast])

  const editing = tasks.find((t) => t.id === editId) ?? null
  const canEditHere = view === 'list' || d4 === 'both'

  const open = (t: T) => {
    setMenuFor(null)
    setEditId(t.id); setDraft(t.title); setDStatus(t.done); setDList(t.list); setErr(''); setAskDiscard(false)
  }
  const close = () => { setEditId(null); setErr(''); setAskDiscard(false) }

  // Escape cancels, like ConfirmDialog (window keydown)
  useEffect(() => {
    if (editId === null) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editId])

  // focus with the cursor at the end
  useEffect(() => {
    if (editId === null) return
    const el = taRef.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [editId])

  // auto-grow up to ~10 lines, then scroll
  useEffect(() => {
    const el = taRef.current
    if (!el || sizing !== 'auto') return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 10 * 21 + 18)}px`
  }, [draft, sizing, editId, preview, sheetMode])

  const dirty = !!editing && (draft !== editing.title || (d3 === 'more' && (dStatus !== editing.done || dList !== editing.list)))
  const onBackdrop = () => {
    if (!dirty || d7 === 'discard') return close()
    if (d7 === 'ask') setAskDiscard(true)
  }

  const save = () => {
    if (!editing) return
    const next = (keepBreaks ? draft : draft.replace(/\s*\n+\s*/g, ' ')).trim()
    if (!next) return setErr('Title can’t be empty')
    if (next.length > MAX) return setErr(`Title must be ${MAX} characters or fewer`)
    const moved = d3 === 'more' && dList !== editing.list
    setTasks((ts) => ts.map((t) => (t.id === editing.id ? { ...t, title: next, ...(d3 === 'more' ? { done: dStatus, list: dList } : {}) } : t)))
    setToast(moved ? `Saved and moved to ${dList}` : 'Saved')
    close()
  }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    if (enterSaves) { e.preventDefault(); save(); return }
    if (e.metaKey || e.ctrlKey) { e.preventDefault(); save() }
  }

  const rows = tasks.filter((t) => (view === 'master' ? true : t.list === 'Personal'))
  const hint = enterSaves
    ? keepBreaks ? 'Enter to save · Shift+Enter for a new line · Esc to cancel' : 'Enter to save · Esc to cancel · line breaks become spaces'
    : 'Cmd/Ctrl+Enter to save · Enter for a new line · Esc to cancel'
  const len = draft.length
  const showCount = counter === 'always' || (counter === 'near' && len >= MAX - 50)

  // ----- title rendering (mirrors the wrap-anywhere span) -----
  const titleStyle = (t: T): CSSProperties => ({
    overflowWrap: 'anywhere',
    color: t.done ? s400 : s800,
    textDecoration: t.done ? 'line-through' : 'none',
    whiteSpace: keepBreaks ? 'pre-line' : 'normal',
    ...(d2 === 'clamp' ? { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : {}),
  })
  const dbl = canEditHere && trigger !== 'menu'
  const single = canEditHere && trigger === 'click'

  const menuEl = (t: T) => (
    <span style={{ position: 'relative', display: 'inline-block' }}>
      <button aria-label={`Actions for "${t.title.slice(0, 20)}"`} aria-haspopup="menu" onClick={() => setMenuFor(menuFor === t.id ? null : t.id)} style={{ ...ghost, border: `1px solid ${menuFor === t.id ? line : 'transparent'}`, borderRadius: 8, padding: 6, color: s500, display: 'flex' }}><Ico d={P.dots} sw={3} /></button>
      {menuFor === t.id && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 9 }} onClick={() => setMenuFor(null)} />
          <div role="menu" style={{ position: 'absolute', right: 0, top: '100%', zIndex: 10, width: 190, background: '#fff', border: `1px solid ${line}`, borderRadius: 10, boxShadow: '0 10px 30px rgba(0,0,0,0.15)', padding: 4, textAlign: 'left' }}>
            {view === 'list' && (
              <button role="menuitem" onClick={() => { setTasks((ts) => ts.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x))); setMenuFor(null) }} style={{ ...ghost, width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 6, fontSize: 14, color: s700 }}><Ico d={P.check} />{t.done ? 'Mark as active' : 'Mark as done'}</button>
            )}
            {canEditHere && (
              <button role="menuitem" onClick={() => open(t)} style={{ ...ghost, width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 6, fontSize: 14, color: s700 }}><Ico d={P.pencil} />Edit</button>
            )}
            {view === 'list' && (
              <>
                <div style={{ height: 1, background: line, margin: '4px 0' }} />
                <button role="menuitem" onClick={() => { setTasks((ts) => ts.filter((x) => x.id !== t.id)); setMenuFor(null) }} style={{ ...ghost, width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 6, fontSize: 14, color: '#dc2626' }}><Ico d={P.trash} />Delete</button>
              </>
            )}
          </div>
        </>
      )}
    </span>
  )

  const hasMenu = view === 'list' || d4 === 'both'
  const th: CSSProperties = { padding: '10px 12px', textAlign: 'left', fontWeight: 500 }
  const rowEls = rows.map((t, i) => (
    <tr key={t.id} style={{ borderTop: `1px solid ${line}` }}>
      {!preview && view === 'list' && <td style={{ padding: '12px 20px', fontFamily: mono, fontSize: 12, color: s400 }}>{i + 1}</td>}
      <td style={{ width: 1, padding: preview ? '12px 4px 12px 16px' : '12px 8px', verticalAlign: preview ? 'top' : 'middle' }}>
        <input type="checkbox" checked={t.done} onChange={() => setTasks((ts) => ts.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))} aria-label={`Mark "${t.title.slice(0, 20)}" as ${t.done ? 'active' : 'done'}`} style={{ width: 16, height: 16, accentColor: brand600, marginTop: preview ? 2 : 0 }} />
      </td>
      <td style={{ padding: '12px', fontSize: 14 }}>
        <span style={{ ...titleStyle(t), cursor: single ? 'pointer' : 'default' }} title={dbl ? 'Double-click to edit' : undefined} onDoubleClick={() => dbl && open(t)} onClick={() => single && open(t)} data-testid={`title-${t.id}`}>{t.title}</span>
        {preview && (
          <div style={{ marginTop: 4, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 12, color: s400 }}>
            {view === 'master' && <ListTag name={t.list} />}
            <span>{t.by === 'You' ? 'You' : t.by} · {t.added}</span>
          </div>
        )}
      </td>
      {!preview && view === 'master' && <td style={{ padding: '12px' }}><ListTag name={t.list} /></td>}
      {!preview && (
        <td style={{ padding: '12px', verticalAlign: 'middle' }}>
          <span style={{ borderRadius: 99, padding: '2px 8px', fontFamily: mono, fontSize: 10, letterSpacing: '0.05em', textTransform: 'uppercase', background: t.done ? '#fffbeb' : 'rgba(20,184,166,0.1)', color: t.done ? '#b45309' : brand600 }}>{t.done ? 'Done' : 'Active'}</span>
        </td>
      )}
      {!preview && <td style={{ padding: '12px', fontFamily: mono, fontSize: 12, color: s400, whiteSpace: 'nowrap' }}>{t.added}</td>}
      <td style={{ width: 1, padding: '8px 12px', textAlign: 'right', whiteSpace: 'nowrap', verticalAlign: preview ? 'top' : 'middle' }}>{hasMenu && menuEl(t)}</td>
    </tr>
  ))

  const table = (
    <div style={{ background: '#fff', border: `1px solid ${line}`, borderRadius: 12, overflow: 'hidden' }}>
      <div style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{view === 'list' ? 'Personal' : 'Master list'}</h3>
        <span style={{ fontSize: 12, color: s400 }}>{rows.length} tasks</span>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        {!preview && (
          <thead>
            <tr style={{ background: '#f8fafc', color: s500, fontFamily: mono, fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
              {view === 'list' && <th style={{ ...th, padding: '10px 20px', width: 40 }}>#</th>}
              <th style={th} aria-label="Done" />
              <th style={th}>Task</th>
              {view === 'master' && <th style={{ ...th, width: 130 }}>List</th>}
              <th style={{ ...th, width: 90 }}>Status</th>
              <th style={{ ...th, width: 90 }}>Added</th>
              <th style={th} aria-label="Actions" />
            </tr>
          </thead>
        )}
        <tbody>{rowEls}</tbody>
      </table>
    </div>
  )

  // ----- the modal (mirrors ConfirmDialog / MergeListsDialog shell) -----
  const fullSheet = preview && sheetMode === 'full'
  const modal = editing && (
    <div onClick={onBackdrop} style={{ position: preview ? 'absolute' : 'fixed', inset: 0, zIndex: 50, background: 'rgba(6,32,27,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: preview ? 'flex-end' : 'center', justifyContent: 'center', padding: preview ? 0 : 16, boxSizing: 'border-box' }}>
      <div role="dialog" aria-modal="true" aria-labelledby="et-title" onClick={(e) => e.stopPropagation()} style={{ display: 'flex', flexDirection: 'column', width: '100%', maxWidth: preview ? undefined : 480, boxSizing: 'border-box', background: '#fff', boxShadow: '0 25px 50px rgba(0,0,0,0.3)', overflow: 'hidden', ...(preview ? (fullSheet ? { height: '100%', borderRadius: 0 } : { maxHeight: '92%', borderRadius: '12px 12px 0 0' }) : { maxHeight: '92vh', borderRadius: 12 }) }}>
        <div style={{ borderBottom: `1px solid ${line}`, padding: '14px 24px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1 }}>
            <div style={{ ...eyebrow, color: s500 }}>{editing.list}</div>
            <h2 id="et-title" style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 600 }}>Edit task</h2>
          </div>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 24px' }}>
          <textarea
            ref={taRef}
            aria-label="Task title"
            value={draft}
            maxLength={MAX}
            rows={sizing === 'fixed' ? 5 : 2}
            onChange={(e) => { setDraft(e.target.value); setErr('') }}
            onKeyDown={onKey}
            style={{ display: 'block', width: '100%', boxSizing: 'border-box', borderRadius: 8, border: `1px solid ${err ? '#f87171' : brand500}`, boxShadow: `0 0 0 3px ${err ? 'rgba(248,113,113,0.2)' : 'rgba(20,184,166,0.2)'}`, padding: '8px 12px', fontSize: 14, lineHeight: '21px', fontFamily: 'inherit', outline: 'none', resize: 'none', overflowY: 'auto', ...(fullSheet && sizing === 'fixed' ? { minHeight: 140 } : {}) }}
          />
          <div style={{ display: 'flex', gap: 12, marginTop: 6, fontSize: 12, color: s500 }}>
            <span style={{ flex: 1 }}>{hint}</span>
            {showCount && <span style={{ fontFamily: mono, color: len >= MAX ? '#dc2626' : s500, whiteSpace: 'nowrap' }}>{len} / {MAX}</span>}
          </div>
          {err && <p role="alert" style={{ margin: '8px 0 0', fontSize: 14, color: '#dc2626' }}>{err}</p>}
          {d3 === 'more' && (
            <div style={{ marginTop: 16, display: 'grid', gap: 12 }}>
              <div>
                <div style={{ ...eyebrow, color: s500, marginBottom: 6 }}>Status</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {[false, true].map((d) => (
                    <button key={String(d)} type="button" aria-pressed={dStatus === d} onClick={() => setDStatus(d)} style={{ ...tBtn, padding: '6px 12px', fontSize: 13, ...(dStatus === d ? { border: `1px solid ${brand500}`, background: 'rgba(20,184,166,0.08)', color: brand600 } : {}) }}>{d ? 'Done' : 'Active'}</button>
                  ))}
                </div>
              </div>
              <div>
                <div style={{ ...eyebrow, color: s500, marginBottom: 6 }}>List</div>
                <select aria-label="List" value={dList} onChange={(e) => setDList(e.target.value as ListName)} style={{ ...tBtn, width: '100%', boxSizing: 'border-box' }}>
                  {LISTS.map((l) => <option key={l}>{l}</option>)}
                </select>
              </div>
            </div>
          )}
        </div>
        {askDiscard && (
          <div role="alertdialog" aria-label="Discard changes?" style={{ position: 'absolute', inset: 0, zIndex: 5, background: 'rgba(6,32,27,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, boxSizing: 'border-box' }}>
            <div style={{ background: '#fff', borderRadius: 12, padding: 20, width: '100%', maxWidth: 320, boxSizing: 'border-box', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Discard changes?</h3>
              <p style={{ margin: '4px 0 0', fontSize: 14, color: s600 }}>Your edits to this task will be lost.</p>
              <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" autoFocus style={{ ...tBtn, fontWeight: 500, color: s700, padding: '8px 14px' }} onClick={() => setAskDiscard(false)}>Keep editing</button>
                <button type="button" style={{ ...tBtn, fontWeight: 500, background: '#dc2626', color: '#fff', border: 'none', padding: '8px 14px' }} onClick={close}>Discard</button>
              </div>
            </div>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, borderTop: `1px solid ${line}`, background: 'rgba(248,250,252,0.6)', padding: '12px 24px' }}>
          <button type="button" style={{ ...tBtn, fontWeight: 500, color: s700, padding: '8px 14px' }} onClick={close}>Cancel</button>
          <button type="button" style={{ ...tBtn, fontWeight: 500, background: brand600, color: '#fff', border: 'none', padding: '8px 14px' }} onClick={save}>Save</button>
        </div>
      </div>
    </div>
  )

  const notes: ReactNode[] = [
    <><b>Today</b>: title edit is only in <code>TaskTable.tsx</code> (<code>TaskRow</code>): double-click the title, or ⋯ → Edit, swaps the text for a single-line <code>&lt;input maxLength=200&gt;</code>. Enter or blur saves, Escape cancels. The Master List has no title editing and no ⋯ column. Double-click does not work on touch, so on phones only ⋯ → Edit works.</>,
    <><b>Change</b>: <code>TaskRow</code> drops the <code>editing</code>/<code>draft</code> state and calls a new <code>EditTaskDialog</code> (own file, same shell as <code>ConfirmDialog</code>: fixed backdrop, <code>items-end</code> on phones, <code>rounded-t-xl</code> sheet). Save calls the existing <code>actions.rename</code> (optimistic <code>update</code> in <code>hooks.ts</code>). No API or DB change for the title.</>,
    keepBreaks
      ? <><b>Line breaks kept</b>: the schema already allows <code>\n</code> (it only trims) and the column is plain text, so nothing is stripped. But the Add field is a single-line input, so no title has a line break today. Rows need <code>whitespace-pre-line</code> in both views, and Suggestions, Merge’s duplicate check and the aria-labels all see raw <code>\n</code>.</>
      : <><b>No line breaks</b>: on save, <code>\s*\n+\s*</code> becomes one space, then the existing <code>todoTitleSchema</code> (trim, 1 to {MAX}). Matches the single-line Add field, so every title stays one line and nothing else changes. The seeded “Packing list” row shows how an old multi-line value would render (collapsed to spaces).</>,
    <><b>Keys</b>: {enterSaves ? <>Enter saves{keepBreaks ? ', Shift+Enter inserts a line break' : ' (a pasted line break is converted on save)'}.</> : <>Cmd/Ctrl+Enter saves, Enter inserts a line break.</>}{!keepBreaks && keysMode === 'mod' ? ' Option O2(b) has no effect while D1 is “no line breaks”: Enter always saves.' : ''} IME composition never triggers save.</>,
    <><b>Dismissal</b>: Escape and Cancel always discard. Backdrop click: {d7 === 'block' ? 'ignored once the text differs from the original (an unchanged draft still closes), so a stray click cannot lose a long edit; this differs from ConfirmDialog, which always closes.' : d7 === 'discard' ? 'closes and discards, like ConfirmDialog today. With long text that is easy to hit by accident.' : 'asks “Discard changes?” when the text differs (an unchanged draft closes at once). One extra small dialog.'}</>,
    <><b>Limit</b>: the schema max is {200} characters (<code>todoTitleSchema</code>, also <code>maxLength=200</code> on the inputs). A modal helps seeing and editing, but it does not lift the cap. See D6.</>,
  ]

  const ctl: CSSProperties = { ...tBtn, padding: '5px 10px', fontSize: 12 }
  const frame: CSSProperties = preview
    ? { position: 'relative', width: 375, margin: '0 auto', border: `10px solid ${s900}`, borderRadius: 36, boxSizing: 'content-box', overflow: 'hidden', background: canvas, height: 720, display: 'flex', flexDirection: 'column' }
    : { border: `1px solid ${line}`, borderRadius: 12, background: canvas }
  return (
    <div style={{ fontFamily: sans, color: s900 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12, fontSize: 12, color: s500 }}>
        <span>Try it: {trigger === 'menu' ? '⋯ → Edit' : trigger === 'click' ? 'click a title, or ⋯ → Edit' : 'double-click a title, or ⋯ → Edit'}. Mock helpers:</span>
        <button style={ctl} aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? 'Preview at 375px: on' : 'Preview at 375px'}</button>
        <button style={ctl} aria-pressed={view === 'list'} onClick={() => setView('list')}>View: List</button>
        <button style={ctl} aria-pressed={view === 'master'} onClick={() => setView('master')}>View: Master list</button>
        <button style={ctl} onClick={() => { setTasks(seed); setEditId(null); setMenuFor(null); setToast('') }}>Reset demo</button>
      </div>
      <div style={frame}>
        <header style={{ display: 'flex', alignItems: 'center', gap: 12, borderBottom: `1px solid ${line}`, background: '#fff', padding: '12px 16px' }}>
          {preview && <span style={{ border: `1px solid ${line}`, borderRadius: 8, padding: 8, color: s600, display: 'flex' }}><Ico d={P.menu} sw={2} /></span>}
          <div>
            <div style={{ ...eyebrow, fontWeight: 600, color: brand600 }}>TaskFlow</div>
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{view === 'list' ? 'Lists' : 'Master list'}</h1>
          </div>
        </header>
        <main style={{ padding: 16, flex: 1, overflowY: preview ? 'auto' : 'visible' }}>{table}</main>
        {preview && modal}
        {toast && <div role="status" style={{ position: preview ? 'absolute' : 'fixed', left: '50%', bottom: 24, transform: 'translateX(-50%)', zIndex: 60, width: 'max-content', maxWidth: 'calc(100vw - 32px)', background: ink900, color: '#fff', borderRadius: 8, padding: '8px 12px', fontSize: 13, boxShadow: '0 8px 24px rgba(0,0,0,0.2)' }}>{toast}</div>}
      </div>
      {!preview && modal}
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
  id: 'edit-task-modal',
  title: 'Edit task in a modal',
  version: '1',
  options: [
    { id: 'O1', label: 'How the modal opens', choices: [
      { value: 'both', label: 'Same triggers as inline edit today: double-click the title, or ⋯ → Edit (recommended)' },
      { value: 'menu', label: 'Only ⋯ → Edit (double-click does nothing)' },
      { value: 'click', label: 'Also a single click on the title (plus ⋯ → Edit)' },
    ], default: 'both', recommended: 'both' },
    { id: 'O2', label: 'Keys in the textarea', choices: [
      { value: 'enter', label: 'Enter saves, Shift+Enter inserts a line break (recommended)' },
      { value: 'mod', label: 'Enter inserts a line break, Cmd/Ctrl+Enter saves (no effect if D1 is “no line breaks”)' },
    ], default: 'enter', recommended: 'enter' },
    { id: 'O3', label: 'Narrow screens (use “Preview at 375px”)', choices: [
      { value: 'sheet', label: 'Bottom sheet, like ConfirmDialog today (recommended)' },
      { value: 'full', label: 'Full-screen sheet' },
    ], default: 'sheet', recommended: 'sheet' },
    { id: 'O4', label: 'Textarea sizing', choices: [
      { value: 'auto', label: 'Grows with content up to about 10 lines, then scrolls (recommended)' },
      { value: 'fixed', label: 'Fixed 5 rows' },
    ], default: 'auto', recommended: 'auto' },
    { id: 'O5', label: 'Character counter', choices: [
      { value: 'near', label: 'Show “N / MAX” only within 50 characters of the limit (recommended)' },
      { value: 'always', label: 'Always show it' },
      { value: 'never', label: 'Never show it' },
    ], default: 'near', recommended: 'near' },
  ],
  points: [
    { id: 'D1', question: 'Line breaks in titles. Today the schema only trims, so it would allow “\\n”, but the Add field is single-line and rows collapse breaks into spaces, so no title has one. Keep them (needs row rendering plus Suggestions and Merge handling) or convert them to spaces on save (no other change)?', choices: [
      { value: 'spaces', label: 'No line breaks: the textarea is just room to see and edit long text; breaks become spaces on save (recommended: smallest change, consistent with Add)' },
      { value: 'keep', label: 'Keep line breaks: store “\\n”, rows preserve them and clamp to 2 lines, full text in the modal' },
    ], recommended: 'spaces' },
    { id: 'D2', question: 'Long titles in the table rows. Today a long title wraps in full (wrap-anywhere, no clamp), so the row grows as tall as the text.', choices: [
      { value: 'clamp', label: 'Clamp to 2 lines with an ellipsis; full text in the modal (recommended)' },
      { value: 'current', label: 'Keep current behavior: wrap in full' },
    ], recommended: 'clamp' },
    { id: 'D3', question: 'Should the modal also let you change the task’s list and status? Inline edit today changes the title only (status has its checkbox, moving lists is the Master List tag menu).', choices: [
      { value: 'title', label: 'No, title only, matching inline edit today (recommended)' },
      { value: 'more', label: 'Yes, also status and list' },
    ], recommended: 'title' },
    { id: 'D4', question: 'Same modal in the Master List too? It has no title editing today and no ⋯ column, so this adds both.', choices: [
      { value: 'both', label: 'Yes, both views (recommended)' },
      { value: 'list', label: 'List view only' },
    ], recommended: 'both' },
    { id: 'D7', question: 'Clicking outside the modal while you have unsaved changes.', choices: [
      { value: 'block', label: 'Nothing happens; only Cancel, Escape or Save close it once the text differs from the original. An unchanged draft still closes on outside click (recommended)' },
      { value: 'discard', label: 'Closes and discards, like the confirm dialogs today' },
      { value: 'ask', label: 'Asks “Discard changes?”' },
    ], recommended: 'block' },
    { id: 'D5', question: 'Anything else?' },
    { id: 'D6', question: 'Title length limit. It is 200 characters today (schema and DB validation), and the modal does not change that. Is 200 enough for the long tasks you mean?', choices: [
      { value: '200', label: 'Keep 200 (recommended: no schema change)' },
      { value: '500', label: 'Raise to 500' },
      { value: '1000', label: 'Raise to 1000' },
    ], recommended: '200' },
  ],
  render: (v, answers) => <App v={v} a={answers} />,
})
