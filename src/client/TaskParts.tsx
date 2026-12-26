import { useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { todoTitleSchema, type Todo } from "../shared/schemas";
import { EditTaskDialog } from "./EditTaskDialog";
import { FailureNote } from "./failures";
import { chevron, Menu } from "./Menu";
import { matchTodos } from "./Suggestions";
import { actorLabel, filterLabel, relativeTime, shortDay } from "./tasks";
import { isPendingTodo } from "./todoCache";
import type { Filter } from "./types";

// What the two task tables (one list, and the Master List) have in common.

/** The "Add a task" form: its text, the look-alike tasks, and jumping to the row of one of them. */
export function useTaskAdder<T extends Todo>({
  todos,
  filter,
  setFilter,
  add,
  toggle,
}: {
  todos: T[];
  filter: Filter;
  setFilter: (filter: Filter) => void;
  /** Resolves to whether it was saved. */
  add: (title: string) => Promise<boolean>;
  toggle: (todo: T) => void;
}) {
  const [title, setTitle] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [inputFocused, setInputFocused] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  // Duplicate guard: surface existing items that look like what's being typed.
  const { similar, exactActive, exactDone } = matchTodos(todos, title);
  const showSuggestions = inputFocused && similar.length > 0;

  const jumpTo = (todo: T) => {
    setTitle("");
    setFilter("all");
    setHighlightId(todo.id);
    setTimeout(() => setHighlightId((id) => (id === todo.id ? null : id)), 2000);
    requestAnimationFrame(() =>
      document.getElementById(`todo-${todo.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }),
    );
  };

  const reopen = (todo: T) => {
    toggle(todo);
    jumpTo(todo);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (exactActive) {
      jumpTo(exactActive);
      return;
    }
    const parsed = todoTitleSchema.safeParse(title);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Invalid title");
      return;
    }
    setFormError(null);
    setTitle("");
    // A new task is active, so the "completed" filter would hide it. Reveal it without persisting, like jumpTo.
    if (filter === "completed") setFilter("all");
    // Not saved: give the text back, unless something new was typed meanwhile.
    if (!(await add(parsed.data))) setTitle((typed) => typed || parsed.data);
  };

  return {
    title,
    formError,
    similar,
    exactActive,
    exactDone,
    showSuggestions,
    highlightId,
    clearHighlight: () => setHighlightId(null),
    reopen,
    pick: (todo: T) => (todo.completed ? reopen(todo) : jumpTo(todo)),
    handleSubmit,
    inputProps: {
      value: title,
      onChange: (e: ChangeEvent<HTMLInputElement>) => {
        setTitle(e.target.value);
        setInputFocused(true);
        setFormError(null);
      },
      onFocus: () => setInputFocused(true),
      onBlur: () => setInputFocused(false),
      onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Escape") e.currentTarget.blur();
      },
      maxLength: 200,
      "aria-autocomplete": "list" as const,
      "aria-expanded": showSuggestions,
    },
  };
}

/** The edit dialog, held here so it outlives the row: a row can leave the table while its task is being edited. */
export function useTaskEditor<T extends Todo>(
  todos: T[],
  rename: (todo: T, title: string) => void,
  /** Completes "This task is no longer …" when it drops out of `todos`. */
  missingFrom: string,
) {
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const todo = editing ? todos.find((t) => t.id === editing.id) : undefined;

  return {
    edit: (t: T) => setEditing({ id: t.id, title: t.title }),
    dialog: editing && (
      <EditTaskDialog
        key={editing.id}
        title={todo?.title ?? editing.title}
        missingFrom={todo ? undefined : missingFrom}
        onSave={(title) => todo && rename(todo, title)}
        onClose={() => setEditing(null)}
        fallbackFocus={() => document.querySelector(`#todo-${editing.id} button[aria-label^="Actions for"]`)}
      />
    ),
  };
}

export function StatusFilterMenu({
  filter,
  counts,
  onSelect,
  align,
  label = filterLabel[filter],
}: {
  filter: Filter;
  counts: Record<Filter, number>;
  onSelect: (filter: Filter) => void;
  align?: "left" | "right";
  /** What the button says for the current filter. */
  label?: ReactNode;
}) {
  return (
    <Menu
      align={align}
      items={(["all", "active", "completed"] as const).map((f) => ({
        label: `${filterLabel[f]} (${counts[f]})`,
        selected: filter === f,
        onSelect: () => onSelect(f),
      }))}
    >
      {(props) => (
        <button
          {...props}
          type="button"
          className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm hover:border-slate-300 focus:border-brand-500 focus:outline-none aria-expanded:border-brand-500 aria-expanded:ring-2 aria-expanded:ring-brand-500/20"
          aria-label="Filter by status"
        >
          {label}
          <span className="font-mono text-xs text-slate-400">{counts[filter]}</span>
          {chevron}
        </button>
      )}
    </Menu>
  );
}

/** The table body: the rows, or why there are none. */
export function TaskRows({
  isPending,
  total,
  children,
}: {
  isPending: boolean;
  /** Tasks before filtering. */
  total: number;
  children: ReactNode[];
}) {
  return (
    <tbody className="divide-y divide-line">
      {isPending || children.length === 0 ? (
        <tr>
          <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
            {isPending ? "Loading…" : total === 0 ? "No tasks yet. Add one above." : "No tasks match."}
          </td>
        </tr>
      ) : (
        children
      )}
    </tbody>
  );
}

/** On phones, a 40px touch area around a smaller control, without changing its size or the layout. */
const tapArea =
  "relative max-md:after:absolute max-md:after:top-1/2 max-md:after:left-1/2 max-md:after:size-10 max-md:after:-translate-x-1/2 max-md:after:-translate-y-1/2";

export function TaskRow({
  todo,
  meId,
  shared,
  index,
  listTag,
  highlighted,
  isNew = false,
  onToggle,
  onEdit,
  onDelete,
}: {
  todo: Todo;
  meId: string;
  /** Attribution only matters when more than one person can touch the list. */
  shared: boolean;
  /** Row number, in the table that has that column. */
  index?: number;
  /** The task's list, in the table that has that column. */
  listTag?: ReactNode;
  highlighted: boolean;
  /** Added by someone else since my last visit: brand tint, left accent and a "New" tag. */
  isNew?: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const pending = isPendingTodo(todo);
  const creator = shared ? actorLabel(todo.createdBy, meId) : null;
  const completer = shared && todo.completed ? actorLabel(todo.completedBy, meId) : null;
  const added = shortDay(todo.createdAt);

  return (
    <tr
      id={`todo-${todo.id}`}
      className={`transition-colors duration-700 ${pending ? "opacity-50" : ""} ${
        highlighted ? "bg-amber-50" : isNew ? "bg-brand-500/10 shadow-[inset_3px_0_0_var(--color-brand-500)]" : ""
      }`}
      aria-busy={pending || undefined}
    >
      {index !== undefined && <td className="hidden px-5 py-3 font-mono text-xs text-slate-400 md:table-cell">{index}</td>}
      <td className={`w-px py-3 align-top md:align-middle ${index === undefined ? "px-5" : "px-2 pl-4 md:pl-2"}`}>
        <label className={tapArea}>
          <input
            type="checkbox"
            checked={todo.completed}
            disabled={pending}
            onChange={onToggle}
            aria-label={`Mark "${todo.title}" as ${todo.completed ? "active" : "completed"}`}
            className="mt-0.5 size-4 cursor-pointer accent-brand-600 md:mt-0"
          />
        </label>
      </td>
      <td className="px-3 py-3">
        <div>
          <span
            className={`wrap-anywhere ${todo.completed ? "text-slate-400 line-through" : "text-slate-800"}`}
            onDoubleClick={() => !pending && onEdit()}
            title="Double-click to edit"
          >
            {todo.title}
          </span>
          {isNew && (
            <span className="ml-2 rounded-full bg-brand-500/15 px-2 py-0.5 align-middle font-mono text-[10px] tracking-wider text-brand-600 uppercase">
              New
            </span>
          )}
          {creator && (
            <div className="mt-0.5 hidden items-center gap-1.5 text-xs text-slate-400 md:flex">
              <Avatar name={todo.createdBy!.name} />
              added by {creator}
            </div>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-400 md:hidden">
            {listTag}
            {creator && (
              <span className="inline-flex items-center gap-1.5">
                <Avatar name={todo.createdBy!.name} />
                {creator}
              </span>
            )}
            <span>
              {(creator || listTag) && "· "}
              {added}
            </span>
            {completer && <span>· done by {completer}</span>}
          </div>
          <FailureNote at={todo.id} />
        </div>
      </td>
      {listTag && <td className="hidden px-3 py-3 md:table-cell">{listTag}</td>}
      <td className="hidden px-3 py-3 md:table-cell">
        <span
          className={`rounded-full px-2 py-0.5 font-mono text-[10px] tracking-wider uppercase ${
            pending
              ? "bg-slate-100 text-slate-500"
              : todo.completed
                ? "bg-amber-50 text-amber-700"
                : "bg-brand-500/10 text-brand-600"
          }`}
        >
          {pending ? "Saving" : todo.completed ? "Done" : "Active"}
        </span>
        {completer && (
          <div className="mt-1 flex items-center gap-1.5 text-xs whitespace-nowrap text-slate-400">
            <Avatar name={todo.completedBy!.name} />
            by {completer}
            {todo.completedAt && <span className="text-slate-300">· {relativeTime(todo.completedAt)}</span>}
          </div>
        )}
      </td>
      <td className="hidden px-3 py-3 font-mono text-xs text-slate-400 md:table-cell">{added}</td>
      <td className="w-px px-3 py-3 text-right whitespace-nowrap">
        <Menu
          align="right"
          items={[
            {
              label: todo.completed ? "Mark as active" : "Mark as done",
              icon: <CheckCircleIcon />,
              onSelect: onToggle,
            },
            { label: "Edit", icon: <PencilIcon />, onSelect: onEdit },
            { label: "Delete", icon: <TrashIcon />, danger: true, separator: true, onSelect: onDelete },
          ]}
        >
          {(props) => (
            <button
              {...props}
              disabled={pending}
              className={`rounded-lg border border-transparent p-1.5 text-slate-400 transition hover:border-line hover:bg-white hover:text-slate-700 focus-visible:border-line aria-expanded:border-line aria-expanded:bg-white aria-expanded:text-slate-700 disabled:opacity-40 ${tapArea}`}
              aria-label={`Actions for "${todo.title}"`}
            >
              <svg className="size-4" fill="currentColor" viewBox="0 0 24 24">
                <circle cx="5" cy="12" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="19" cy="12" r="1.8" />
              </svg>
            </button>
          )}
        </Menu>
      </td>
    </tr>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <span className="inline-flex size-4 items-center justify-center rounded-full bg-slate-200 font-mono text-[9px] font-semibold text-slate-600 uppercase">
      {name.trim().charAt(0) || "?"}
    </span>
  );
}

export function CheckCircleIcon() {
  return (
    <svg className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

export function PencilIcon() {
  return (
    <svg className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
      />
    </svg>
  );
}

export function TrashIcon() {
  return (
    <svg className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
      />
    </svg>
  );
}
