import { useEffect, useState, type ReactNode } from "react";
import { useAfterWrites } from "./hooks";

type Props = {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => Promise<unknown> | void;
  onCancel: () => void;
  /** "brand" for a non-destructive confirm (amber icon, brand button). Defaults to "danger" (red). */
  tone?: "danger" | "brand";
  /** Lists the action is about: it waits for my queued todo writes to them. Cancelling meanwhile calls it off. */
  afterWritesTo?: string[];
};

const NO_LISTS: string[] = [];

export function ConfirmDialog({ title, children, confirmLabel, onConfirm, onCancel, tone = "danger", afterWritesTo = NO_LISTS }: Props) {
  const brand = tone === "brand";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { waiting, afterWrites } = useAfterWrites();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await afterWrites(afterWritesTo, onConfirm);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onCancel}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
    >
      <div
        className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-t-xl bg-white p-6 shadow-2xl sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`mb-3 flex size-10 items-center justify-center rounded-full ${
            brand ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-600"
          }`}
        >
          <svg className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <h2 id="confirm-title" className="text-lg font-semibold break-words">
          {title}
        </h2>
        <div className="mt-1 text-sm text-slate-600">{children}</div>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy && !waiting}
            className="rounded-lg border border-line bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:border-slate-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={busy}
            autoFocus
            className={`rounded-lg px-3.5 py-2 text-sm font-medium text-white disabled:opacity-60 ${
              brand ? "bg-brand-600 hover:bg-brand-500" : "bg-red-600 hover:bg-red-500"
            }`}
          >
            {waiting ? "Saving changes…" : busy ? "Please wait…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
