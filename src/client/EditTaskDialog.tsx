import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type KeyboardEvent } from "react";
import { todoTitleSchema } from "../shared/schemas";
import { Modal } from "./modal";
import { primaryButton } from "./ui";

type Props = {
  /** The task's current title. */
  title: string;
  onSave: (title: string) => void;
  onClose: () => void;
  /** Set when the task left (deleted or moved) while being edited: where it is missing from. The text stays. */
  missingFrom?: string;
  fallbackFocus?: () => Element | null;
};

const MAX = 200;
const SHOW_COUNT_AT = 150;

const secondaryButton =
  "min-h-10 rounded-lg border border-line bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:border-slate-300";

/** Titles are single-line: a run of whitespace that contains line breaks becomes one space. */
const flatten = (text: string) => text.replace(/\s*\n+\s*/g, " ");

export function EditTaskDialog({ title, onSave, onClose, missingFrom, fallbackFocus }: Props) {
  const [initial] = useState(title);
  const [draft, setDraft] = useState(title);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number | null>(null);

  const next = flatten(draft).trim();
  const gone = missingFrom !== undefined;
  // Untouched text is never written: it would undo a rename someone else made meanwhile.
  const canSave = !gone && next !== "" && next !== title && next !== flatten(initial).trim();

  // Focus with the cursor at the end.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  // Grow with the content; the max-height class caps it and the textarea scrolls past that.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
    // Restore the caret after a paste (set by onPaste, applied once the new value is committed).
    if (pendingCaret.current !== null) {
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
  }, [draft]);

  const save = () => {
    if (!canSave) return;
    const parsed = todoTitleSchema.safeParse(flatten(draft));
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Invalid title");
    onSave(parsed.data);
    onClose();
  };

  const onChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    // Covers typing and paste: pasted line breaks turn into spaces right away.
    setDraft(flatten(e.target.value));
    setError(null);
  };

  // Paste is handled by hand so the caret stays right after the inserted text.
  // onChange still flattens other input paths (e.g. drag-and-drop).
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    e.preventDefault();
    const { selectionStart, selectionEnd, value } = e.currentTarget;
    const before = value.slice(0, selectionStart);
    const after = value.slice(selectionEnd);
    const room = Math.max(0, MAX - before.length - after.length);
    const inserted = flatten(e.clipboardData.getData("text")).slice(0, room);
    pendingCaret.current = before.length + inserted.length;
    setDraft(before + inserted + after);
    setError(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (!e.shiftKey) save();
  };

  return (
    <Modal
      labelledBy="edit-task-title"
      onClose={onClose}
      closeOnOutside={draft === initial}
      fallbackFocus={fallbackFocus}
      className="flex max-w-md flex-col overflow-hidden"
    >
      <div className="border-b border-line px-6 py-4">
        <h2 id="edit-task-title" className="text-lg font-semibold">
          Edit task
        </h2>
      </div>

      <div className="overflow-y-auto px-6 py-5">
        <textarea
          ref={ref}
          data-autofocus
          value={draft}
          maxLength={MAX}
          rows={2}
          aria-label="Task title"
          aria-invalid={error ? true : undefined}
          onChange={onChange}
          onPaste={onPaste}
          onKeyDown={onKeyDown}
          className="block max-h-56 w-full resize-none overflow-y-auto rounded-lg border border-line bg-white px-3.5 py-2.5 text-sm wrap-anywhere outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 aria-invalid:border-red-400"
        />
        <div className="mt-1.5 flex items-start gap-3 text-xs text-slate-500">
          <span className="flex-1">Enter to save · Esc to cancel</span>
          {draft.length >= SHOW_COUNT_AT && (
            <span className={`font-mono whitespace-nowrap ${draft.length >= MAX ? "text-red-600" : ""}`}>
              {draft.length} / {MAX}
            </span>
          )}
        </div>
        {gone && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            This task is no longer {missingFrom}, so it can't be saved. Copy your text to keep it.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {error}
          </p>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line bg-slate-50/60 px-6 py-3">
        <button type="button" onClick={onClose} className={secondaryButton}>
          Cancel
        </button>
        <button type="button" onClick={save} disabled={!canSave} className={`${primaryButton} min-h-10 w-auto!`}>
          Save
        </button>
      </div>
    </Modal>
  );
}
