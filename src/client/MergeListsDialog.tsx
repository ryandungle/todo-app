import { useEffect, useRef, useState } from "react";
import { planMerge } from "../shared/merge";
import type { List, OverviewTodo } from "../shared/schemas";
import { useAfterWrites, useMembersOf, useMergeLists, useOverview } from "./hooks";
import { Modal } from "./modal";
import { ListTag } from "./ListTag";
import { accessLostByMerge } from "./mergeAccess";
import { ErrorBox, primaryButton } from "./ui";

type Step = 1 | 2 | 3;

type Props = {
  /** The open list; everything is merged into it. */
  target: List;
  /** Every list the caller can see; only the other lists they own are offered. */
  lists: List[];
  onClose: () => void;
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "A", "A and B", "A, B and C". */
const joinNames = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

const stepLabel: Record<Step, string> = { 1: "Pick", 2: "Preview", 3: "Confirm" };

const secondaryButton =
  "rounded-lg border border-line bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:border-slate-300 disabled:opacity-60";

export function MergeListsDialog({ target, lists, onClose }: Props) {
  const merge = useMergeLists();
  const overview = useOverview();
  const [step, setStep] = useState<Step>(1);
  const [selected, setSelected] = useState<string[]>([]);
  const { waiting, afterWrites, cancel } = useAfterWrites();
  const busy = merge.isPending;
  // The last step deletes lists, so it starts on Back, where Enter is harmless.
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (step === 3) backRef.current?.focus();
  }, [step]);

  const candidates = lists.filter((l) => l.role === "owner" && l.id !== target.id);
  const sources = candidates.filter((l) => selected.includes(l.id));
  const countIn = (id: string) => overview.todos.filter((t) => t.listId === id).length;

  const involved = overview.todos.filter((t) => t.listId === target.id || selected.includes(t.listId));
  const plan = planMerge(target.id, involved);
  const byId = new Map(involved.map((t) => [t.id, t]));
  const total = involved.length - plan.removeIds.length;

  // Members of a list being merged away lose access unless they are also in the target.
  const shared = sources.filter((l) => l.memberCount > 1);
  const members = useMembersOf(shared.length > 0 ? [target, ...shared].map((l) => l.id) : []);
  const [targetMembers, ...sharedMembers] = members ?? [];
  const lost =
    targetMembers &&
    accessLostByMerge(
      targetMembers,
      shared.map((l, i) => ({ name: l.name, members: sharedMembers[i] ?? [] })),
    );
  const warning =
    shared.length === 0
      ? null
      : !lost
        ? `${joinNames(shared.map((l) => l.name))} ${shared.length === 1 ? "has" : "have"} other members. Anyone who isn't also in ${target.name} loses access.`
        : lost.count > 0
          ? `${lost.count} ${lost.count === 1 ? "person loses" : "people lose"} access: everyone in ${joinNames(lost.listNames)} who isn't also in ${target.name}.`
          : null;
  const summary = `${target.name} will have ${plural(total, "item")} (${plural(plan.removeIds.length, "duplicate")} removed). ${joinNames(sources.map((l) => l.name))} will be deleted.`;

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));

  const confirm = () =>
    void afterWrites([target.id, ...selected], () =>
      merge.mutate({ listId: target.id, sourceListIds: selected }, { onSuccess: () => onClose() }),
    );

  const canNext = step === 1 ? selected.length > 0 : !overview.isPending && !overview.error;

  return (
    <Modal
      labelledBy="merge-title"
      onClose={onClose}
      locked={busy}
      closeOnOutside={false}
      className="flex max-w-md flex-col overflow-hidden"
    >
      <div className="border-b border-line px-6 py-4">
        <div className="eyebrow text-slate-500">
          Step {step} of 3 · {stepLabel[step]}
        </div>
        <h2 id="merge-title" className="mt-0.5 text-lg font-semibold">
          Merge lists
        </h2>
      </div>

      <div className="overflow-y-auto px-6 py-5">
        {step === 1 && (
          <div>
            <div className="eyebrow mb-2 text-slate-500">Merge into the open list</div>
            <p className="mb-3 text-sm text-slate-600">
              Items from the lists you pick move into <span className="font-medium text-slate-800">{target.name}</span>.
              Those lists are then deleted.
            </p>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {candidates.map((l) => (
                <li key={l.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm">
                    <input
                      type="checkbox"
                      checked={selected.includes(l.id)}
                      onChange={() => toggle(l.id)}
                      className="size-4 shrink-0 cursor-pointer accent-brand-600"
                    />
                    <ListTag listId={l.id} name={l.name} className="min-w-0" />
                    <span className="ml-auto shrink-0 text-xs text-slate-400">
                      {overview.isPending ? "" : plural(countIn(l.id), "item")}
                      {l.memberCount > 1 ? ` · shared` : ""}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}

        {step === 2 &&
          (overview.isPending ? (
            <p role="status" className="inline-flex items-center gap-2 text-sm text-slate-600">
              <span className="size-3.5 animate-spin rounded-full border-2 border-slate-300 border-t-brand-600" />
              Loading items…
            </p>
          ) : overview.error ? (
            <ErrorBox>{overview.error.message}</ErrorBox>
          ) : (
            <div className="space-y-3">
              <div className="eyebrow text-slate-500">Preview</div>
              <p className="text-sm text-slate-800">
                {plural(plan.moveCount, "item")} will move into {target.name}.
              </p>
              <div>
                <div className="mb-2 text-xs text-slate-500">
                  {plan.groups.length ? plural(plan.groups.length, "duplicate group") : "No duplicates"}
                </div>
                <ul className="space-y-2">
                  {plan.groups.map((group) => (
                    <DuplicateGroup
                      key={group.survivorId}
                      survivor={byId.get(group.survivorId)}
                      removed={group.removedIds.flatMap((id) => byId.get(id) ?? [])}
                    />
                  ))}
                </ul>
              </div>
            </div>
          ))}

        {step === 3 && (
          <div className="space-y-3">
            <div className="eyebrow text-slate-500">Confirm</div>
            <p className="text-sm text-slate-800">{summary}</p>
            {warning && (
              <p className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-700">{warning}</p>
            )}
            <p className="text-xs text-slate-500">This can't be undone.</p>
            {merge.error && <ErrorBox>{merge.error.message}</ErrorBox>}
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line bg-slate-50/60 px-6 py-3">
        <button
          ref={backRef}
          type="button"
          onClick={
            step === 1
              ? onClose
              : () => {
                  cancel();
                  setStep((s) => (s - 1) as Step);
                }
          }
          disabled={busy}
          className={secondaryButton}
        >
          {step === 1 ? "Cancel" : "Back"}
        </button>
        {step < 3 ? (
          <button
            key="next"
            type="button"
            onClick={() => setStep((s) => (s + 1) as Step)}
            disabled={!canNext}
            className={`${primaryButton} w-auto!`}
          >
            Next
          </button>
        ) : (
          <button
            key="merge"
            type="button"
            onClick={confirm}
            disabled={busy || waiting}
            className="rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-60"
          >
            {waiting ? "Saving changes…" : busy ? "Merging…" : `Merge and delete ${plural(sources.length, "list")}`}
          </button>
        )}
      </div>
    </Modal>
  );
}

type DuplicateGroupProps = { survivor: OverviewTodo | undefined; removed: OverviewTodo[] };

/** One duplicate title: the copy that stays, then the copies that are deleted. */
function DuplicateGroup({ survivor, removed }: DuplicateGroupProps) {
  if (!survivor) return null;
  const copy = (t: OverviewTodo, kept: boolean) => (
    <div key={t.id} className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${kept ? "text-slate-800" : "text-slate-400"}`}>
      <span className={`wrap-anywhere ${kept ? "font-medium" : "line-through"}`}>“{t.title}”</span>
      <ListTag listId={t.listId} name={t.listName} />
      <span className="text-xs">{t.completed ? "done" : "active"}</span>
      {kept && <span className="text-xs font-medium text-brand-600">kept</span>}
    </div>
  );
  return (
    <li className="space-y-1 rounded-lg border border-line px-3 py-2 text-sm">
      {copy(survivor, true)}
      {removed.map((t) => copy(t, false))}
      <div className="text-xs text-slate-500">
        Keeps: {survivor.listName}, {survivor.completed ? "done" : "active"}
      </div>
    </li>
  );
}
