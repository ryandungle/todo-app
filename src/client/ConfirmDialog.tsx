import { useState, type ReactNode } from "react";
import { useAfterWrites } from "./hooks";
import { Modal } from "./modal";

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
  /** It takes something away, so focus starts on Cancel and Enter is harmless. Defaults to the "danger" tone. */
  destructive?: boolean;
};

const NO_LISTS: string[] = [];

export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
  tone = "danger",
  afterWritesTo = NO_LISTS,
  destructive = tone === "danger",
}: Props) {
  const brand = tone === "brand";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { waiting, afterWrites } = useAfterWrites();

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
    <Modal
      role="alertdialog"
      labelledBy="confirm-title"
      onClose={onCancel}
      locked={busy && !waiting}
      className="max-w-sm overflow-y-auto p-6"
    >
      <div
        className={`mb-3 flex size-10 items-center justify-center rounded-full ${
          brand ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-600"
        }`}
      >
        <svg className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          />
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
          data-autofocus={destructive || undefined}
          className="rounded-lg border border-line bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:border-slate-300"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={confirm}
          disabled={busy}
          data-autofocus={destructive ? undefined : true}
          className={`rounded-lg px-3.5 py-2 text-sm font-medium text-white disabled:opacity-60 ${
            brand ? "bg-brand-600 hover:bg-brand-500" : "bg-red-600 hover:bg-red-500"
          }`}
        >
          {waiting ? "Saving changes…" : busy ? "Please wait…" : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
