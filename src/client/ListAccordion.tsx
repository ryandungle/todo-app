import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import type { List, OverviewTodo } from "../shared/schemas";
import { listColor } from "./listColor";

// Per-device UI memory. Storage may be blocked, so every access is guarded (same pattern as saveFilter).
const COLLAPSED_KEY = "taskflow:listsCollapsed";

function loadCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function saveCollapsed(collapsed: boolean) {
  try {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {}
}

/** Latest of: list created, any of its items added or completed. Server data, so every device agrees. */
const activityAt = (list: List, todos: OverviewTodo[]) =>
  todos.reduce(
    (max, t) => (t.listId === list.id ? Math.max(max, t.createdAt, t.completedAt ?? 0) : max),
    list.createdAt,
  );

/** Most recent activity first; ties by name. */
const byActivity = (lists: List[], todos: OverviewTodo[]) => {
  const at = new Map(lists.map((l) => [l.id, activityAt(l, todos)]));
  return [...lists].sort((a, b) => (at.get(b.id) ?? 0) - (at.get(a.id) ?? 0) || a.name.localeCompare(b.name));
};

const NewPill = ({ count }: { count: number }) => (
  <span className="shrink-0 rounded-full bg-brand-600 px-[7px] py-px text-[11px] font-semibold whitespace-nowrap text-white">
    {count} new
  </span>
);

/** Index of the filter text in the name (case-insensitive, anywhere), 0 for an empty filter, -1 for no match. */
const matchAt = (name: string, q: string) => (q ? name.toLowerCase().indexOf(q.toLowerCase()) : 0);

/** Splits the name into plain and matching parts on every case-insensitive occurrence of q. */
const splitMatches = (name: string, q: string): { text: string; match: boolean }[] => {
  if (!q) return [{ text: name, match: false }];
  const lower = name.toLowerCase();
  const needle = q.toLowerCase();
  const parts: { text: string; match: boolean }[] = [];
  let from = 0;
  for (let i = lower.indexOf(needle); i >= 0; i = lower.indexOf(needle, from)) {
    if (i > from) parts.push({ text: name.slice(from, i), match: false });
    parts.push({ text: name.slice(i, i + needle.length), match: true });
    from = i + needle.length;
  }
  if (from < name.length) parts.push({ text: name.slice(from), match: false });
  return parts;
};

const highlight = (name: string, q: string): ReactNode =>
  splitMatches(name, q).map((p, i) =>
    p.match ? (
      <mark key={i} className="rounded-sm bg-brand-500/30 px-0.5 font-semibold text-ink-900">
        {p.text}
      </mark>
    ) : (
      <span key={i}>{p.text}</span>
    ),
  );

const Icon = ({ d, className = "size-4", strokeWidth = 1.8 }: { d: string; className?: string; strokeWidth?: number }) => (
  <svg
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);

const paths = {
  trash: "M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16",
  leave: "M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1",
  people:
    "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z",
  chevron: "M19 9l-7 7-7-7",
  search: "M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z",
  x: "M6 18L18 6M6 6l12 12",
  plus: "M12 5v14M5 12h14",
};

type Props = {
  lists: List[];
  todos: OverviewTodo[];
  selectedId: string | null;
  /** List id -> items others added since I last opened it (the selected list is already 0). */
  newCounts: Record<string, number>;
  /** False on first visit or when the remembered list no longer exists: the panel is then forced open. */
  selectionSaved: boolean;
  /** focusAdd: the filter matched exactly one list and Enter was pressed. */
  onSelect: (id: string, focusAdd: boolean) => void;
  /** Trash button: delete (owner) or leave (editor). */
  onRemove: (list: List) => void;
  onCreate: (name: string) => Promise<unknown>;
  /** Set when the user is at their list quota: Create is disabled and this is shown instead. */
  limitMessage: string | null;
};

export function ListAccordion({
  lists,
  todos,
  selectedId,
  newCounts,
  selectionSaved,
  onSelect,
  onRemove,
  onCreate,
  limitMessage,
}: Props) {
  const [open, setOpenState] = useState(() => !selectionSaved || !loadCollapsed());
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const setOpen = (next: boolean) => {
    setOpenState(next);
    saveCollapsed(!next);
  };

  // No usable selection (first visit, or the remembered list was deleted/left): show the lists.
  useEffect(() => {
    if (!selectionSaved) setOpenState(true);
  }, [selectionSaved]);

  const q = query.trim();
  const shown = byActivity(lists, todos).filter((l) => matchAt(l.name, q) >= 0);
  const totalNew = Object.values(newCounts).reduce((sum, n) => sum + n, 0);
  const first = shown[0];

  const pick = (id: string, focusAdd = false) => {
    setQuery("");
    setCreateError(null);
    setOpen(false);
    onSelect(id, focusAdd);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && first) {
      e.preventDefault();
      pick(first.id, shown.length === 1);
    }
    if (e.key === "Escape") setQuery("");
  };

  const create = async () => {
    setCreating(true);
    try {
      await onCreate(q);
      setQuery("");
      setCreateError(null);
      setOpen(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create list");
    } finally {
      setCreating(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-white">
      <button
        aria-expanded={open}
        aria-controls="list-accordion-panel"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2.5 px-4 py-3.5 text-left"
      >
        <span className="eyebrow text-slate-500">Records</span>
        <span className="text-lg font-semibold text-slate-900 md:text-xl">My lists</span>
        <span className="text-sm text-slate-400">({lists.length})</span>
        <span className="flex-1" />
        {!open && totalNew > 0 && <NewPill count={totalNew} />}
        <span className={`flex text-slate-400 transition-transform duration-150 ${open ? "rotate-180" : ""}`}>
          <Icon d={paths.chevron} strokeWidth={2} />
        </span>
      </button>

      {open && (
        <div id="list-accordion-panel" className="border-t border-line">
          <div className="p-3">
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-[11px] flex -translate-y-1/2 text-slate-400">
                <Icon d={paths.search} />
              </span>
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (createError) setCreateError(null);
                }}
                onKeyDown={onKeyDown}
                placeholder={`Filter ${lists.length} lists…`}
                aria-label="Filter lists"
                maxLength={60}
                className="w-full rounded-lg border border-line bg-white px-[34px] py-[9px] text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              />
              {query && (
                <button
                  aria-label="Clear filter"
                  onClick={() => setQuery("")}
                  className="absolute top-1/2 right-1.5 flex -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  <Icon d={paths.x} className="size-3.5" strokeWidth={2} />
                </button>
              )}
            </div>
            {q && first && (
              <div className="mt-1.5 text-xs text-slate-500">
                {shown.length} of {lists.length} · <b className="text-slate-700">Enter</b> opens {first.name}
                {shown.length === 1 ? " and puts you in Add a task" : ""}
              </div>
            )}
          </div>

          {shown.length === 0 ? (
            <div className="border-t border-line px-4 py-[22px] text-center text-sm text-slate-400">
              No lists match “{q}”.
              <div className="mt-2.5">
                <button
                  onClick={create}
                  disabled={creating || !!limitMessage}
                  className="inline-flex max-w-full items-center gap-2 rounded-lg border border-brand-500/40 bg-brand-500/5 px-3 py-2 text-sm font-medium text-teal-700 hover:bg-brand-500/10 disabled:opacity-40"
                >
                  <Icon d={paths.plus} strokeWidth={2} />
                  <span className="truncate">Create list “{q}”</span>
                </button>
              </div>
              {(limitMessage ?? createError) && (
                <p className={`mt-2 text-xs ${limitMessage ? "text-amber-700" : "text-red-600"}`}>{limitMessage ?? createError}</p>
              )}
            </div>
          ) : (
            <div className="divide-y divide-line border-t border-line">
              {shown.map((list) => {
                const items = todos.filter((t) => t.listId === list.id);
                const done = items.filter((t) => t.completed).length;
                const rate = items.length === 0 ? 0 : Math.round((done / items.length) * 100);
                const selected = list.id === selectedId;
                const shared = list.memberCount > 1;
                const isOwner = list.role === "owner";
                const fresh = newCounts[list.id] ?? 0;

                return (
                  <div
                    key={list.id}
                    className={`flex items-center ${
                      selected ? "bg-brand-500/6 shadow-[inset_3px_0_0_var(--color-brand-600)]" : "bg-white"
                    }`}
                  >
                    <button
                      onClick={() => pick(list.id)}
                      aria-pressed={selected}
                      className="flex min-w-0 flex-1 items-center gap-2.5 py-[11px] pr-1 pl-4 text-left"
                    >
                      <span className={`size-2.5 shrink-0 rounded-full ${listColor(list.id).dot}`} />
                      <span
                        className={`min-w-0 flex-1 truncate text-sm ${
                          selected ? "font-semibold text-teal-700" : "text-slate-700"
                        }`}
                        title={list.name}
                      >
                        {highlight(list.name, q)}
                      </span>
                      {fresh > 0 && <NewPill count={fresh} />}
                      <span className="min-w-[22px] text-right text-sm font-bold text-slate-900 tabular-nums">
                        {items.length}
                      </span>
                      <span
                        className={`w-[52px] text-right text-xs whitespace-nowrap md:w-[92px] ${
                          items.length === 0 ? "text-slate-400" : rate === 100 ? "text-emerald-600" : "text-amber-600"
                        }`}
                      >
                        {items.length === 0 ? (
                          <>
                            No tasks<span className="hidden md:inline"> yet</span>
                          </>
                        ) : (
                          <>
                            {rate}%<span className="hidden md:inline"> done</span>
                          </>
                        )}
                      </span>
                      <span
                        className="inline-flex w-[34px] items-center justify-end gap-1 text-xs text-slate-400 md:w-[92px]"
                        title={shared ? `${list.memberCount} members` : undefined}
                      >
                        {shared && (
                          <>
                            <Icon d={paths.people} className="size-3.5" />
                            {list.memberCount}
                            <span className="hidden md:inline"> members</span>
                          </>
                        )}
                      </span>
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemove(list);
                      }}
                      aria-label={isOwner ? `Delete list "${list.name}"` : `Leave list "${list.name}"`}
                      title={isOwner ? "Delete list" : "Leave list"}
                      className="-my-1 mr-0.5 flex size-10 shrink-0 items-center justify-center rounded-md text-slate-300 transition hover:bg-red-50 hover:text-red-600 focus-visible:text-red-600 focus-visible:outline-none"
                    >
                      <Icon d={isOwner ? paths.trash : paths.leave} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
