import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

// Every dialog in the app. A native modal <dialog>: the browser keeps focus inside and makes the page behind inert.

type Entry = { dialog: HTMLDialogElement; card: HTMLDivElement; dismiss: () => void };

/** Open dialogs, the topmost last. */
let stack: Entry[] = [];
const subscribers = new Set<() => void>();

/**
 * Where the failure toasts render. A modal dialog sits above the whole page and makes the rest inert, so this element
 * moves into the topmost dialog while one is open.
 */
export const toastHost = document.createElement("div");
toastHost.style.display = "contents";
document.body.appendChild(toastHost);

function setStack(next: Entry[]) {
  stack = next;
  (next.at(-1)?.dialog ?? document.body).appendChild(toastHost);
  subscribers.forEach((notify) => notify());
}

const subscribe = (notify: () => void) => {
  subscribers.add(notify);
  return () => void subscribers.delete(notify);
};

/** The topmost open dialog, if any. */
export const useTopModal = () => useSyncExternalStore(subscribe, () => stack.at(-1)?.dialog ?? null);

// One handler for all dialogs, wherever the focus is. Cancelling the key press also keeps the browser from closing the
// dialog itself. A field that uses Escape for something else calls preventDefault.
window.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.defaultPrevented || e.isComposing || stack.length === 0) return;
  e.preventDefault();
  stack.at(-1)!.dismiss();
});

const canFocus = (el: unknown): el is HTMLElement =>
  el instanceof HTMLElement &&
  el !== document.body &&
  el.isConnected &&
  !el.matches(":disabled") &&
  el.getClientRects().length > 0 &&
  // Not in the closed mobile sidebar.
  el.getBoundingClientRect().right > 0;

/** Back to whatever opened the dialog, or to the nearest sensible thing if that is gone. */
function restoreFocus(opener: Element | null, fallback?: () => Element | null) {
  // Something else has taken the focus meanwhile: leave it there.
  if (document.activeElement !== opener && canFocus(document.activeElement)) return;
  const target = [opener, fallback?.(), stack.at(-1)?.card, document.querySelector("main")].find(canFocus);
  target?.focus({ preventScroll: true });
}

type Props = {
  /** Escape, or a click outside. */
  onClose: () => void;
  /** Neither closes it, e.g. while it is saving. */
  locked?: boolean;
  closeOnOutside?: boolean;
  role?: "dialog" | "alertdialog";
  labelledBy: string;
  /** Sizing and layout of the card. */
  className: string;
  /** Where focus goes if the opener is gone. */
  fallbackFocus?: () => Element | null;
  /** Focus starts on the element marked `data-autofocus`, else on the card. */
  children: ReactNode;
};

export function Modal({
  onClose,
  locked = false,
  closeOnOutside = true,
  role = "dialog",
  labelledBy,
  className,
  fallbackFocus,
  children,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [opener] = useState(() => document.activeElement);
  // A drag that starts inside (selecting text) and ends outside also clicks the dialog itself.
  const pressedOutside = useRef(false);
  const latest = useRef({ onClose, locked, fallbackFocus });
  useLayoutEffect(() => {
    latest.current = { onClose, locked, fallbackFocus };
  });
  const dismiss = () => {
    if (!latest.current.locked) latest.current.onClose();
  };

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    const card = cardRef.current!;
    if (!dialog.open) {
      dialog.showModal();
      (dialog.querySelector<HTMLElement>("[data-autofocus]") ?? card).focus();
    }
    const entry = { dialog, card, dismiss };
    setStack([...stack, entry]);
    return () => {
      setStack(stack.filter((e) => e !== entry));
      const { fallbackFocus } = latest.current;
      // After the commit, when it is known what else is gone. Still connected means this was not an unmount.
      queueMicrotask(() => {
        if (!dialog.isConnected) restoreFocus(opener, fallbackFocus);
      });
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      role={role}
      aria-labelledby={labelledBy}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none items-end justify-center overflow-hidden bg-ink-950/60 p-0 text-slate-900 outline-none backdrop-blur-sm backdrop:bg-transparent open:flex sm:items-center sm:p-4"
      // Close requests other than Escape, such as the Android back button.
      onCancel={(e) => {
        e.preventDefault();
        if (e.target === e.currentTarget) dismiss();
      }}
      // The browser may close it despite that; it stays up until we unmount it.
      onClose={(e) => {
        const dialog = e.currentTarget;
        if (e.target === dialog && dialog.isConnected && !dialog.open) dialog.showModal();
      }}
      onPointerDown={(e) => {
        pressedOutside.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pressedOutside.current && e.target === e.currentTarget && closeOnOutside) dismiss();
      }}
    >
      <div
        ref={cardRef}
        tabIndex={-1}
        className={`max-h-[92dvh] w-full rounded-t-xl bg-white shadow-2xl outline-none sm:rounded-xl ${className}`}
      >
        {children}
      </div>
    </dialog>
  );
}
