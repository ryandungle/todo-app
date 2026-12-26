import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { toastHost, useTopModal } from "./modal";

const SHOWN_FOR = 6_000;
/** Long enough for the in-place note to report that it is visible, so a message never flashes in both places. */
const TOAST_DELAY = 250;

/** `at` is the spot the action was made from: a todo id, or a name like `add:<list id>`. */
type Failure = { key: string; at: string; what: string; reason: string };

type Failures = {
  failures: Failure[];
  /**
   * Runs the action and resolves to whether it worked. If not, says so: "<what>. <reason>". The caller may be long gone
   * by then. Starting an action clears what failed at the same spot before.
   */
  run: (at: string, what: string, action: () => Promise<unknown>, options?: RunOptions) => Promise<boolean>;
};
type RunOptions = {
  /** Every failure gets its own message, instead of only the latest one at this spot. */
  keepEarlier?: boolean;
  shownFor?: number;
};

const FailuresContext = createContext<(Failures & { reportVisible: (noteId: string, key: string | null) => void }) | null>(
  null,
);

function useFailuresContext() {
  const context = useContext(FailuresContext);
  if (!context) throw new Error("FailuresProvider is missing");
  return context;
}

export const useFailures = (): Failures => useFailuresContext();

/** Holds failed actions for the whole app, and shows those whose own spot (see FailureNote) isn't on screen. */
export function FailuresProvider({ children }: { children: ReactNode }) {
  const [failures, setFailures] = useState<Failure[]>([]);
  /** Note id -> key of the failure it is showing, for notes that are in view. */
  const [visibleNotes, setVisibleNotes] = useState<Record<string, string>>({});

  const dismiss = useCallback((key: string) => setFailures((prev) => prev.filter((f) => f.key !== key)), []);

  const run = useCallback<Failures["run"]>(
    async (at, what, action, { keepEarlier = false, shownFor = SHOWN_FOR } = {}) => {
      if (!keepEarlier) setFailures((prev) => (prev.some((f) => f.at === at) ? prev.filter((f) => f.at !== at) : prev));
      try {
        await action();
        return true;
      } catch (err) {
        const key = crypto.randomUUID();
        const reason = err instanceof Error ? err.message : "Something went wrong";
        setFailures((prev) => [...prev, { key, at, what, reason }]);
        // Nobody reads a message in a hidden tab, so there it waits until the tab is back.
        const expire = () => {
          if (document.hidden) document.addEventListener("visibilitychange", startTimer, { once: true });
          else dismiss(key);
        };
        const startTimer = () => void setTimeout(expire, shownFor);
        startTimer();
        return false;
      }
    },
    [dismiss],
  );

  const reportVisible = useCallback((noteId: string, key: string | null) => {
    setVisibleNotes(({ [noteId]: _previous, ...others }) => (key === null ? others : { ...others, [noteId]: key }));
  }, []);

  const context = useMemo(() => ({ failures, run, reportVisible }), [failures, run, reportVisible]);
  const inPlace = new Set(Object.values(visibleNotes));

  return (
    <FailuresContext.Provider value={context}>
      {children}
      {createPortal(
        <div className="pointer-events-none fixed inset-x-3 bottom-3 z-60 flex max-h-[50dvh] flex-col items-center gap-2 overflow-y-auto">
          {failures
            .filter((f) => !inPlace.has(f.key))
            .map((f) => (
              <Toast key={f.key} failure={f} onDismiss={() => dismiss(f.key)} />
            ))}
        </div>,
        toastHost,
      )}
    </FailuresContext.Provider>
  );
}

function Toast({ failure, onDismiss }: { failure: Failure; onDismiss: () => void }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), TOAST_DELAY);
    return () => clearTimeout(timer);
  }, []);
  if (!shown) return null;
  return (
    <div
      role="alert"
      className="pointer-events-auto flex w-full max-w-md shrink-0 items-start gap-2 rounded-lg border border-red-100 bg-red-50 py-2.5 pr-2 pl-4 text-sm text-red-700 shadow-lg"
    >
      <span className="min-w-0 flex-1 wrap-anywhere">
        {failure.what}. {failure.reason}
      </span>
      <button type="button" onClick={onDismiss} aria-label="Dismiss" className="rounded p-1 text-red-400 hover:text-red-700">
        <svg className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
          <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

type NoteProps = {
  at: string;
  /** Also say what failed, for spots that don't make it obvious (a form, not a row). */
  named?: boolean;
  className?: string;
};

/** Shows what failed at this spot, right there. */
export function FailureNote({ at, ...rest }: NoteProps) {
  const { failures } = useFailuresContext();
  return failures.filter((f) => f.at === at).map((f) => <Note key={f.key} failure={f} {...rest} />);
}

function Note({ failure, named = false, className = "mt-1" }: Omit<NoteProps, "at"> & { failure: Failure }) {
  const { reportVisible } = useFailuresContext();
  const noteId = useId();
  const ref = useRef<HTMLParagraphElement>(null);

  const modal = useTopModal();

  // In the page is not enough: the row may be scrolled out of view, or behind a dialog.
  useEffect(() => {
    if (!ref.current || (modal && !modal.contains(ref.current))) return;
    const observer = new IntersectionObserver((entries) =>
      reportVisible(noteId, entries.at(-1)?.isIntersecting ? failure.key : null),
    );
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      reportVisible(noteId, null);
    };
  }, [noteId, failure.key, reportVisible, modal]);

  return (
    <p ref={ref} role="alert" className={`${className} text-xs wrap-anywhere text-red-600`}>
      {named && `${failure.what}. `}
      {failure.reason}
    </p>
  );
}
