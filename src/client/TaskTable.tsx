import { useEffect, useRef, useState, type Ref } from "react";
import { listNameSchema, type Actor, type List, type Todo } from "../shared/schemas";
import { ConfirmDialog } from "./ConfirmDialog";
import { FailureNote } from "./failures";
import { addSpot, clearSpot, useMarkSeen, useTodoActions, useTodos } from "./hooks";
import { listColor } from "./listColor";
import { Menu } from "./Menu";
import { MergeListsDialog } from "./MergeListsDialog";
import { storage } from "./storage";
import { DuplicateNote, SuggestionList } from "./Suggestions";
import {
  CheckCircleIcon,
  PencilIcon,
  StatusFilterMenu,
  TaskRow,
  TaskRows,
  TrashIcon,
  useTaskAdder,
  useTaskEditor,
} from "./TaskParts";
import { matchesFilter } from "./tasks";
import type { Filter } from "./types";
import type { RoomStatus } from "./useListRoom";

// The status filter is remembered per list.
const filterKey = (listId: string) => `taskflow:filter:${listId}`;

export const saveFilter = (listId: string, filter: Filter) => storage.set(filterKey(listId), filter);

function loadFilter(listId: string): Filter {
  const v = storage.get(filterKey(listId));
  return v === "active" || v === "completed" || v === "all" ? v : "all";
}

const roomBadge: Record<RoomStatus, { label: string; cls: string }> = {
  live: { label: "Live", cls: "bg-emerald-50 text-emerald-700" },
  connecting: { label: "Connecting", cls: "bg-amber-50 text-amber-700" },
  offline: { label: "Reconnecting", cls: "bg-red-50 text-red-700" },
};

type Props = {
  list: List;
  /** Every list the caller can see; the merge dialog offers the other ones they own. */
  lists: List[];
  me: Actor;
  /** Lets the caller focus "Add a task" (Lists filter: Enter on a single match). */
  addInputRef?: Ref<HTMLInputElement>;
  roomStatus: RoomStatus;
  onShare: () => void;
  onRename: (name: string) => Promise<boolean>;
  onDelete: () => Promise<unknown>;
  onLeave: () => Promise<unknown>;
};

function useIsNarrow() {
  const query = "(max-width: 639px)";
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setNarrow(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return narrow;
}

export function TaskTable({ list, lists, me, addInputRef, roomStatus, onShare, onRename, onDelete, onLeave }: Props) {
  const isOwner = list.role === "owner";
  const narrow = useIsNarrow();
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(list.name);
  const [confirm, setConfirm] = useState<"delete" | "leave" | null>(null);
  const [merging, setMerging] = useState(false);
  const canMerge = isOwner && lists.some((l) => l.role === "owner" && l.id !== list.id);
  const [filter, setFilter] = useState<Filter>(() => loadFilter(list.id));

  const { todos, isPending, isError, hasData, isFetching, error, counts } = useTodos(list.id);
  const actions = useTodoActions(me);
  // Attribution only matters when more than one person can touch the list.
  const shared = list.memberCount > 1;

  // "This visit": my seen time when the list was opened. The markSeen calls below don't change it,
  // so rows others added since then stay highlighted until another list is picked (TaskTable is keyed by list).
  const [visitSeenAt] = useState(list.lastSeenAt ?? 0);
  const isNew = (todo: Todo) => todo.createdBy?.id !== me.id && todo.createdAt > visitSeenAt;

  // Seen on open, and again whenever the items change while open, so live arrivals don't come back as a badge.
  const markSeen = useMarkSeen().mutate;
  const listId = list.id;
  // Keyed on the falling edge of isFetching (a server fetch finished), not dataUpdatedAt: optimistic setQueryData
  // bumps dataUpdatedAt too, which would fire a second /seen per mutation. Starts true so a mount with cached data counts.
  const wasFetching = useRef(true);
  useEffect(() => {
    const fetched = wasFetching.current && !isFetching;
    wasFetching.current = isFetching;
    if (!fetched || !hasData || isError) return;
    const timer = setTimeout(() => markSeen(listId), 300);
    return () => clearTimeout(timer);
  }, [isFetching, hasData, isError, listId, markSeen]);

  const adder = useTaskAdder<Todo>({
    todos,
    filter,
    setFilter,
    add: (title) => actions.create(list.id, title),
    toggle: (todo) => actions.toggle(list.id, todo),
  });
  const { title, formError, exactActive, exactDone } = adder;
  const editor = useTaskEditor(todos, (todo, title) => actions.rename(list.id, todo, title), "on this list");

  const commitRename = () => {
    const parsed = listNameSchema.safeParse(nameDraft);
    if (parsed.success && parsed.data !== list.name) void onRename(parsed.data);
    else setNameDraft(list.name);
    setRenaming(false);
  };

  const visible = todos
    .filter((t) => matchesFilter(t, filter))
    // Active items first (newest on top); completed items below (most recently completed on top).
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (a.completed) return (b.completedAt ?? b.createdAt) - (a.completedAt ?? a.createdAt);
      return b.createdAt - a.createdAt;
    });

  return (
    <div className="rounded-xl border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${listColor(list.id).dot}`} />
            {renaming ? (
              <input
                autoFocus
                value={nameDraft}
                maxLength={60}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitRename();
                  if (e.key === "Escape") {
                    setNameDraft(list.name);
                    setRenaming(false);
                  }
                }}
                className="-mx-1 rounded-md border border-brand-500 px-1 font-semibold outline-none ring-2 ring-brand-500/20"
                aria-label="List name"
              />
            ) : (
              <h3 className="font-semibold">{list.name}</h3>
            )}
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${roomBadge[roomStatus].cls}`}>
              {roomBadge[roomStatus].label}
            </span>
          </div>
          <div className="text-xs text-slate-500">
            {list.memberCount > 1 ? `${list.memberCount} members` : "just you"} · {counts.all} task{counts.all === 1 ? "" : "s"}
          </div>
          <FailureNote at={`rename:${list.id}`} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusFilterMenu
            filter={filter}
            counts={counts}
            onSelect={(f) => {
              setFilter(f);
              saveFilter(list.id, f);
            }}
          />
          <button
            onClick={() => actions.clearCompleted(list)}
            disabled={counts.completed === 0}
            className="hidden sm:inline-flex rounded-lg border border-line bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Clear completed
          </button>
          <button
            onClick={onShare}
            className="inline-flex items-center gap-2 rounded-lg border border-brand-500/40 bg-brand-500/5 px-3 py-2 text-sm font-medium text-brand-600 hover:bg-brand-500/10"
          >
            <svg className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"
              />
            </svg>
            {isOwner ? "Share" : "Members"}
          </button>
          <Menu
            align="right"
            items={[
              ...(narrow
                ? [
                    {
                      label: "Clear completed",
                      icon: <CheckCircleIcon />,
                      disabled: counts.completed === 0,
                      onSelect: () => actions.clearCompleted(list),
                    },
                  ]
                : []),
              ...(isOwner
                ? [
                    {
                      label: "Rename list",
                      icon: <PencilIcon />,
                      onSelect: () => {
                        setNameDraft(list.name);
                        setRenaming(true);
                      },
                    },
                    {
                      label: "Merge lists…",
                      icon: <MergeIcon />,
                      disabled: !canMerge,
                      onSelect: () => setMerging(true),
                    },
                  ]
                : []),
              { label: isOwner ? "Share & members" : "Members", icon: <UsersIcon />, onSelect: onShare },
              ...(isOwner
                ? [
                    {
                      label: "Delete list",
                      icon: <TrashIcon />,
                      danger: true,
                      separator: true,
                      onSelect: () => setConfirm("delete"),
                    },
                  ]
                : [
                    {
                      label: "Leave list",
                      icon: <LeaveIcon />,
                      danger: true,
                      separator: true,
                      onSelect: () => setConfirm("leave"),
                    },
                    { label: "Delete list (owner only)", icon: <TrashIcon />, disabled: true, onSelect: () => {} },
                  ]),
            ]}
          >
            {(props) => (
              <button
                {...props}
                className="rounded-lg border border-line bg-white p-2 text-slate-500 hover:border-slate-300 hover:text-slate-800 aria-expanded:border-brand-500 aria-expanded:ring-2 aria-expanded:ring-brand-500/20"
                aria-label="List options"
              >
                <svg className="size-4" fill="currentColor" viewBox="0 0 24 24">
                  <circle cx="5" cy="12" r="1.8" />
                  <circle cx="12" cy="12" r="1.8" />
                  <circle cx="19" cy="12" r="1.8" />
                </svg>
              </button>
            )}
          </Menu>
        </div>
      </div>

      {confirm === "delete" && (
        <ConfirmDialog
          title={`Delete “${list.name}”?`}
          afterWritesTo={[list.id]}
          confirmLabel="Delete list"
          onConfirm={onDelete}
          onCancel={() => setConfirm(null)}
        >
          This permanently removes the list and all {counts.all} task{counts.all === 1 ? "" : "s"} in it
          {list.memberCount > 1 ? ` for all ${list.memberCount} members` : ""}. This can't be undone.
        </ConfirmDialog>
      )}
      {editor.dialog}
      {merging && <MergeListsDialog target={list} lists={lists} onClose={() => setMerging(false)} />}
      {confirm === "leave" && (
        <ConfirmDialog
          title={`Leave “${list.name}”?`}
          afterWritesTo={[list.id]}
          confirmLabel="Leave list"
          onConfirm={onLeave}
          onCancel={() => setConfirm(null)}
        >
          You'll lose access to this list. The owner can invite you again later.
        </ConfirmDialog>
      )}

      <form className="border-y border-line bg-slate-50/60 px-5 py-3" onSubmit={adder.handleSubmit}>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <input
              {...adder.inputProps}
              ref={addInputRef}
              placeholder={`Add a task to ${list.name}…`}
              aria-invalid={formError ? true : undefined}
              className={`w-full rounded-lg border bg-white px-3.5 py-2 text-sm outline-none placeholder:text-slate-400 focus:ring-2 aria-invalid:border-red-400 ${
                exactActive
                  ? "border-amber-400 focus:border-amber-400 focus:ring-amber-400/20"
                  : "border-line focus:border-brand-500 focus:ring-brand-500/20"
              }`}
            />

            {adder.showSuggestions && <SuggestionList items={adder.similar} onPick={adder.pick} />}
          </div>
          <button
            type="submit"
            disabled={!title.trim()}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
              exactActive
                ? "border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                : "bg-brand-600 text-white hover:bg-brand-500"
            }`}
          >
            {exactActive ? "Show" : "Add"}
          </button>
        </div>

        <DuplicateNote exactActive={exactActive} exactDone={exactDone} onReopen={adder.reopen} />
        <FailureNote at={addSpot(list.id)} named className="mt-2" />
        <FailureNote at={clearSpot(list.id)} named className="mt-2" />
      </form>

      {(formError || error) && (
        <p className="border-b border-red-100 bg-red-50 px-5 py-2 text-sm text-red-700">{formError ?? error?.message}</p>
      )}

      <div>
        <table className="w-full text-sm">
          <thead className="hidden md:table-header-group">
            <tr className="bg-slate-50 text-left font-mono text-[10px] tracking-wider text-slate-500 uppercase">
              <th className="w-10 px-5 py-2.5 font-medium">#</th>
              <th className="w-10 px-2 py-2.5 font-medium" aria-label="Done" />
              <th className="px-3 py-2.5 font-medium">Task</th>
              <th className="w-32 px-3 py-2.5 font-medium">Status</th>
              <th className="hidden w-28 px-3 py-2.5 font-medium md:table-cell">Added</th>
              <th className="w-14 px-3 py-2.5 font-medium" aria-label="Actions" />
            </tr>
          </thead>
          <TaskRows isPending={isPending} total={todos.length}>
            {visible.map((todo, i) => (
              <TaskRow
                key={todo.id}
                index={i + 1}
                todo={todo}
                shared={shared}
                meId={me.id}
                highlighted={todo.id === adder.highlightId}
                isNew={isNew(todo)}
                onToggle={() => actions.toggle(list.id, todo)}
                onEdit={() => editor.edit(todo)}
                onDelete={() => actions.remove(list.id, todo)}
              />
            ))}
          </TaskRows>
        </table>
      </div>
    </div>
  );
}

function MergeIcon() {
  return (
    <svg className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M7 4v4a5 5 0 005 5h0a5 5 0 015 5v2M17 4v4a5 5 0 01-5 5M12 13v7m-3-3l3 3 3-3"
      />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
      />
    </svg>
  );
}

function LeaveIcon() {
  return (
    <svg className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
      />
    </svg>
  );
}
