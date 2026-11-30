import { useEffect, useState, type FormEvent } from "react";
import { useFinalizeGeneration, useGenerateList } from "./hooks";
import { ErrorBox, Field, inputClass, LinkButton, primaryButton } from "./ui";

const MAX_PROMPT = 300;
const MAX_TITLE = 200;
// What the server accepts when the list is saved.
const MAX_ITEMS = 50;

/** One line of the preview. `proposedIndex` is its place in Claude's proposal, or null for an item typed in here. */
type Row = { key: string; title: string; proposedIndex: number | null; checked: boolean };

type Props = {
  onClose: () => void;
  /** Called with the new list's id once it exists; the parent selects it and closes the dialog. */
  onCreated: (listId: string) => void;
};

export function GenerateListDialog({ onClose, onCreated }: Props) {
  const generate = useGenerateList();
  const finalize = useFinalizeGeneration();
  const [prompt, setPrompt] = useState("");
  const [name, setName] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [newTitle, setNewTitle] = useState("");

  const loading = generate.isPending;
  const saving = finalize.isPending;
  const proposal = generate.data;
  const chosen = rows.filter((row) => row.checked);
  const allChecked = chosen.length === rows.length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !saving && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  const run = () => {
    // A save in flight owns the dialog: regenerating now would drop its result and leave the new list unselected.
    if (saving) return;
    finalize.reset();
    generate.mutate(prompt.trim(), {
      onSuccess: (list) => {
        setName(list.name);
        setRows(list.items.map((title, i) => ({ key: crypto.randomUUID(), title, proposedIndex: i, checked: true })));
        setNewTitle("");
      },
    });
  };

  const handleGenerate = (e: FormEvent) => {
    e.preventDefault();
    if (prompt.trim()) run();
  };

  const updateRow = (key: string, patch: Partial<Row>) =>
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const toggleAll = () => setRows((prev) => prev.map((row) => ({ ...row, checked: !allChecked })));

  // Typing an item that is already listed just ticks it again, so a change of mind isn't recorded as "removed, then added".
  const addItem = () => {
    const title = newTitle.trim();
    if (!title || rows.length >= MAX_ITEMS) return;
    setRows((prev) => {
      const same = prev.find((row) => row.title.toLowerCase() === title.toLowerCase());
      return same
        ? prev.map((row) => (row === same ? { ...row, checked: true } : row))
        : [...prev, { key: crypto.randomUUID(), title, proposedIndex: null, checked: true }];
    });
    setNewTitle("");
  };

  const add = () => {
    if (!proposal) return;
    finalize.mutate(
      {
        generationId: proposal.generationId,
        input: { name: name.trim(), items: chosen.map(({ title, proposedIndex }) => ({ title, proposedIndex })) },
      },
      { onSuccess: (created) => onCreated(created.id) },
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="generate-title"
    >
      <div className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-xl bg-white shadow-2xl sm:rounded-xl">
        <div className="border-b border-line px-6 py-4">
          <div className="eyebrow text-slate-500">AI list generator</div>
          <h2 id="generate-title" className="mt-0.5 text-lg font-semibold">
            {proposal ? "Review your list" : "Generate a list"}
          </h2>
        </div>

        <div className="overflow-y-auto px-6 py-5">
          {proposal ? (
            <div className="space-y-4">
              <Field label="List name">
                <input
                  className={inputClass}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={60}
                  disabled={saving}
                />
              </Field>

              {proposal.applied.length > 0 && (
                <p className="rounded-lg border border-teal-100 bg-teal-50/70 px-3 py-2 text-xs text-teal-800">
                  <span className="font-medium">Applied from your habits:</span> {proposal.applied.join(" · ")}
                </p>
              )}

              <div>
                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="eyebrow text-slate-500">
                    Items · {chosen.length}/{rows.length}
                  </span>
                  <LinkButton onClick={toggleAll}>{allChecked ? "Select none" : "Select all"}</LinkButton>
                </div>
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {rows.map((row) => (
                    <ItemRow
                      key={row.key}
                      row={row}
                      disabled={saving}
                      onToggle={() => updateRow(row.key, { checked: !row.checked })}
                      onRename={(title) => updateRow(row.key, { title })}
                    />
                  ))}
                  <li className="flex items-center gap-3 px-3 py-2">
                    <svg className="size-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                      <path strokeLinecap="round" d="M12 5v14M5 12h14" />
                    </svg>
                    <input
                      className="min-w-0 flex-1 bg-transparent py-0.5 text-sm outline-none placeholder:text-slate-400"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          addItem();
                        }
                      }}
                      maxLength={MAX_TITLE}
                      placeholder={rows.length >= MAX_ITEMS ? `Up to ${MAX_ITEMS} items` : "Add item"}
                      aria-label="Add item"
                      disabled={saving || rows.length >= MAX_ITEMS}
                    />
                    {newTitle.trim() && <span className="shrink-0 text-[11px] text-slate-400">Enter ↵</span>}
                  </li>
                </ul>
              </div>

              <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
                <p>
                  Not quite right?{" "}
                  <button
                    type="button"
                    onClick={run}
                    disabled={saving}
                    className="font-medium text-brand-600 enabled:hover:underline disabled:opacity-50"
                  >
                    Regenerate
                  </button>
                </p>
                {proposal.memory.episodes > 0 && (
                  <p className="text-slate-400">
                    {`Based on ${proposal.memory.episodes} earlier ${proposal.memory.episodes === 1 ? "list" : "lists"}`}
                  </p>
                )}
              </div>
              {finalize.error && <ErrorBox>{finalize.error.message}</ErrorBox>}
            </div>
          ) : (
            <form onSubmit={handleGenerate} className="space-y-3" noValidate>
              <Field label="What do you need a list for?">
                <textarea
                  autoFocus
                  className={`${inputClass} resize-none`}
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  maxLength={MAX_PROMPT}
                  placeholder="e.g. buying list for cooking curry"
                  disabled={loading}
                />
              </Field>
              <div className="flex items-center justify-between text-xs">
                {loading ? (
                  <span role="status" className="inline-flex items-center gap-2 text-slate-600">
                    <span className="size-3.5 animate-spin rounded-full border-2 border-slate-300 border-t-brand-600" />
                    Asking Claude…
                  </span>
                ) : (
                  <span />
                )}
                <span className="font-mono text-slate-400">
                  {prompt.length}/{MAX_PROMPT}
                </span>
              </div>
              {generate.error && <ErrorBox>{generate.error.message}</ErrorBox>}
              <button type="submit" disabled={loading || !prompt.trim()} className={primaryButton}>
                Generate
              </button>
            </form>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-line bg-slate-50/60 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-line bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:border-slate-300 disabled:opacity-60"
          >
            Cancel
          </button>
          {proposal && (
            <button
              type="button"
              onClick={add}
              disabled={saving || chosen.length === 0 || !name.trim()}
              className={`${primaryButton} w-auto!`}
            >
              {saving ? "Adding…" : `Add ${chosen.length} item${chosen.length === 1 ? "" : "s"}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

type ItemRowProps = { row: Row; disabled: boolean; onToggle: () => void; onRename: (title: string) => void };

/** A preview line: the checkbox includes or drops the item, the title (or pencil) edits it in place. */
function ItemRow({ row, disabled, onToggle, onRename }: ItemRowProps) {
  const [editing, setEditing] = useState(false);

  // Enter and blur save. Escape puts the original text back before blurring, so nothing changes, and an empty title reverts too.
  const finish = (value: string) => {
    setEditing(false);
    const title = value.trim();
    if (title && title !== row.title) onRename(title);
  };

  return (
    <li className="flex items-start gap-3 px-3 py-2.5 text-sm">
      <input
        type="checkbox"
        checked={row.checked}
        onChange={onToggle}
        disabled={disabled}
        aria-label={`Include ${row.title}`}
        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-brand-600"
      />
      {editing ? (
        <input
          autoFocus
          defaultValue={row.title}
          maxLength={MAX_TITLE}
          aria-label="Edit item"
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => finish(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              // Only undo the edit; the dialog stays open.
              e.stopPropagation();
              e.currentTarget.value = row.title;
              e.currentTarget.blur();
            }
          }}
          className="-my-0.5 min-w-0 flex-1 rounded border border-line px-2 py-0.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
        />
      ) : (
        <>
          <button
            type="button"
            onClick={() => setEditing(true)}
            disabled={disabled}
            title="Edit"
            className={`min-w-0 flex-1 cursor-text text-left wrap-anywhere ${row.checked ? "text-slate-800" : "text-slate-400 line-through"}`}
          >
            {row.title}
          </button>
          <button
            type="button"
            onClick={() => setEditing(true)}
            disabled={disabled}
            aria-label={`Edit ${row.title}`}
            className="shrink-0 rounded p-0.5 text-slate-300 hover:text-slate-600 disabled:opacity-40"
          >
            <svg className="size-3.5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Zm0 0L19.5 7.125" />
            </svg>
          </button>
        </>
      )}
    </li>
  );
}
