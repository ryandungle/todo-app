import { useState, type FormEvent } from "react";
import type { AiMemory, AiRule } from "../shared/schemas";
import { useAiMemory, useClearAiMemory, useSaveAiInstructions } from "./hooks";
import { ErrorBox, Field, inputClass, primaryButton, SuccessBox } from "./ui";

const MAX_INSTRUCTIONS = 600;

type Group = { label: string; rules: AiRule[] };

/** Style and preference rules, then one group per topic, then avoid rules; highest evidence first inside each group. */
function groupRules(rules: readonly AiRule[]): Group[] {
  const ranked = [...rules].sort((a, b) => b.evidence - a.evidence);
  const topics = [...new Set(ranked.filter((rule) => rule.kind === "topic").map((rule) => rule.topic ?? ""))];
  return [
    { label: "Style", rules: ranked.filter((rule) => rule.kind === "style") },
    { label: "Preferences", rules: ranked.filter((rule) => rule.kind === "preference") },
    ...topics.map((topic) => ({
      label: topic || "Other topics",
      rules: ranked.filter((rule) => rule.kind === "topic" && (rule.topic ?? "") === topic),
    })),
    { label: "Avoid", rules: ranked.filter((rule) => rule.kind === "avoid") },
  ].filter((group) => group.rules.length > 0);
}

/** What the AI list generator has learned about this user, plus the controls to steer or wipe it. */
export function AiMemorySection() {
  const memory = useAiMemory();

  return (
    <section>
      <div className="eyebrow mb-2 text-slate-500">AI memory</div>
      <p className="mb-3 text-sm text-slate-600">
        The list generator learns from how you edit its lists, so they need fewer changes over time.
      </p>
      {memory.data ? (
        <MemoryBody memory={memory.data} />
      ) : memory.error ? (
        <ErrorBox>{memory.error.message}</ErrorBox>
      ) : (
        <p className="text-sm text-slate-400">Loading…</p>
      )}
    </section>
  );
}

// Mounted only once the memory has loaded, so the instructions draft starts from the saved text.
function MemoryBody({ memory }: { memory: AiMemory }) {
  const save = useSaveAiInstructions();
  const clear = useClearAiMemory();
  const [draft, setDraft] = useState(memory.instructions);
  const [confirming, setConfirming] = useState(false);

  const dirty = draft.trim() !== memory.instructions;
  const groups = groupRules(memory.rules);
  const hasAnything = memory.rules.length > 0 || memory.recent.length > 0 || memory.instructions !== "";

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(draft.trim(), { onSuccess: () => setDraft((current) => current.trim()) });
  };

  const handleClear = () =>
    clear.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false);
        setDraft("");
        save.reset();
      },
    });

  return (
    <div className="space-y-5">
      <form onSubmit={handleSave} className="space-y-2" noValidate>
        <Field label="Standing instructions">
          <textarea
            className={`${inputClass} resize-none`}
            rows={3}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (!save.isIdle) save.reset();
            }}
            maxLength={MAX_INSTRUCTIONS}
            placeholder="e.g. Family of four, vegetarian"
          />
        </Field>
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">Applied to every list you generate.</span>
          <span className="font-mono text-slate-400">
            {draft.length}/{MAX_INSTRUCTIONS}
          </span>
        </div>
        {save.error && <ErrorBox>{save.error.message}</ErrorBox>}
        {save.isSuccess && !dirty && <SuccessBox>Instructions saved.</SuccessBox>}
        <button type="submit" disabled={save.isPending || !dirty} className={primaryButton}>
          {save.isPending ? "Saving…" : "Save instructions"}
        </button>
      </form>

      <div>
        <div className="eyebrow mb-2 text-slate-500">Learned habits</div>
        {groups.length === 0 ? (
          <p className="text-sm text-slate-500">
            Nothing learned yet. Generate a list with AI and edit it: the generator remembers what you keep, remove and
            add.
          </p>
        ) : (
          <div className="space-y-3">
            {groups.map((group) => (
              <div key={group.label}>
                <div className="eyebrow mb-1 text-slate-400">{group.label}</div>
                <ul className="divide-y divide-line rounded-lg border border-line text-sm">
                  {group.rules.map((rule, i) => (
                    <li key={`${rule.text}-${i}`} className="flex items-start justify-between gap-3 px-3 py-2">
                      <span className="wrap-anywhere">{rule.text}</span>
                      <span
                        title={`Confirmed ${rule.evidence} time${rule.evidence === 1 ? "" : "s"}`}
                        className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600"
                      >
                        ×{rule.evidence}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      {memory.recent.length > 0 && (
        <div>
          <div className="eyebrow mb-2 text-slate-500">Recent generations</div>
          <ul className="divide-y divide-line rounded-lg border border-line text-sm">
            {memory.recent.map((generation) => (
              <li key={generation.id} className="flex items-start justify-between gap-3 px-3 py-2">
                <span className="min-w-0 truncate" title={generation.prompt}>
                  {generation.prompt}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-slate-500">
                  {generation.editCount === 0
                    ? "no edits"
                    : `edited ${generation.editCount} of ${generation.proposedCount}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {hasAnything &&
        (confirming ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-600">Forget everything, including your instructions?</span>
              <button
                type="button"
                onClick={handleClear}
                disabled={clear.isPending}
                className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-60"
              >
                {clear.isPending ? "Clearing…" : "Clear"}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={clear.isPending}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
            </div>
            {clear.error && <ErrorBox>{clear.error.message}</ErrorBox>}
          </div>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="text-sm text-red-600 hover:underline">
            Clear AI memory
          </button>
        ))}
    </div>
  );
}
