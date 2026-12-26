import { useState } from "react";
import type { Actor, List, OverviewTodo } from "../shared/schemas";
import { FailureNote } from "./failures";
import { MASTER_ADD_SPOT, useOverview, useTodoActions } from "./hooks";
import { listColor } from "./listColor";
import { ListTag } from "./ListTag";
import { chevron, Menu } from "./Menu";
import { DuplicateNote, SuggestionList } from "./Suggestions";
import { StatusFilterMenu, TaskRow, TaskRows, useTaskAdder, useTaskEditor } from "./TaskParts";
import { countByFilter, filterLabel, matchesFilter } from "./tasks";
import { isPendingTodo } from "./todoCache";
import type { Filter } from "./types";
import { ErrorBox, inputClass, primaryButton } from "./ui";

const ListDot = ({ id }: { id: string }) => (
  <span className="flex size-4 shrink-0 items-center justify-center">
    <span className={`h-2 w-2 rounded-full ${listColor(id).dot}`} />
  </span>
);

export function MasterListView({ lists, me }: { lists: List[]; me: Actor }) {
  const { todos, isPending, error } = useOverview();
  const actions = useTodoActions(me);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  // Falls back to "Personal", then the first list, until the user picks one.
  const targetId =
    lists.find((l) => l.id === pickedId)?.id ??
    lists.find((l) => l.role === "owner" && l.name === "Personal")?.id ??
    lists.find((l) => l.role === "owner")?.id ??
    lists[0]?.id ??
    "";

  // Suggestions search every list; the select only picks where a new task is added.
  const adder = useTaskAdder<OverviewTodo>({
    todos,
    filter,
    setFilter,
    add: async (title) => targetId !== "" && actions.create(targetId, title, MASTER_ADD_SPOT),
    toggle: (todo) => actions.toggle(todo.listId, todo),
  });
  const { title, exactActive, exactDone } = adder;
  const editor = useTaskEditor(todos, (todo, title) => actions.rename(todo.listId, todo, title), "on your lists");

  // Grouped by list (in list order); active first, then completed, newest first within each.
  const rows = lists.flatMap((l) =>
    todos
      .filter((t) => t.listId === l.id)
      .filter((t) => matchesFilter(t, filter))
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return b.createdAt - a.createdAt;
      }),
  );
  const counts = countByFilter(todos);
  const sharedListIds = new Set(lists.filter((l) => l.memberCount > 1).map((l) => l.id));

  return (
    <section className="rounded-xl border border-line bg-white">
      <form onSubmit={adder.handleSubmit} className="flex flex-wrap gap-2 border-b border-line px-5 py-4">
        <div className="relative min-w-48 flex-1">
          <input
            {...adder.inputProps}
            placeholder="Add a task…"
            aria-label="New task"
            className={`${inputClass} ${exactActive ? "border-amber-400! focus:border-amber-400! focus:ring-amber-400/20!" : ""}`}
          />
          {adder.showSuggestions && (
            <SuggestionList
              items={adder.similar}
              heading="Already on your lists"
              onPick={adder.pick}
              renderMeta={(t) => (
                <ListTag listId={t.listId} name={t.listName} className="shrink-0" />
              )}
            />
          )}
        </div>
        <Menu
          items={lists.map((l) => ({
            label: l.name,
            icon: <ListDot id={l.id} />,
            selected: l.id === targetId,
            onSelect: () => {
              setPickedId(l.id);
              adder.clearHighlight();
            },
          }))}
        >
          {(props) => (
            <button
              {...props}
              type="button"
              className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm hover:border-slate-300 focus:border-brand-500 focus:outline-none aria-expanded:border-brand-500 aria-expanded:ring-2 aria-expanded:ring-brand-500/20"
              aria-label="List"
            >
              {targetId && <ListDot id={targetId} />}
              <span className="max-w-40 truncate">{lists.find((l) => l.id === targetId)?.name}</span>
              {chevron}
            </button>
          )}
        </Menu>
        <button
          type="submit"
          disabled={!title.trim() || !targetId}
          className={`${primaryButton} w-auto! ${exactActive ? "border border-amber-300 bg-amber-50! text-amber-800! hover:bg-amber-100!" : ""}`}
        >
          {exactActive ? "Show" : "Add"}
        </button>
        <div className="ml-auto">
          <StatusFilterMenu
            align="right"
            filter={filter}
            counts={counts}
            onSelect={setFilter}
            label={
              filter === "all" ? (
                <span>
                  All<span className="hidden sm:inline"> statuses</span>
                </span>
              ) : (
                filterLabel[filter]
              )
            }
          />
        </div>
        <DuplicateNote
          exactActive={exactActive}
          exactDone={exactDone}
          onReopen={adder.reopen}
          where={(t) => t.listName}
          className="basis-full"
        />
        <FailureNote at={MASTER_ADD_SPOT} named className="basis-full" />
      </form>

      {editor.dialog}

      {error && (
        <div className="border-b border-line px-5 py-3">
          <ErrorBox>{error.message}</ErrorBox>
        </div>
      )}

      <table className="w-full text-sm">
        <thead className="hidden md:table-header-group">
          <tr className="bg-slate-50 text-left font-mono text-[10px] tracking-wider text-slate-500 uppercase">
            <th className="w-10 px-5 py-2.5 font-medium" aria-label="Done" />
            <th className="px-3 py-2.5 font-medium">Task</th>
            <th className="w-36 px-3 py-2.5 font-medium">List</th>
            <th className="w-24 px-3 py-2.5 font-medium">Status</th>
            <th className="hidden w-28 px-3 py-2.5 font-medium md:table-cell">Added</th>
            <th className="w-px px-3 py-2.5 font-medium" aria-label="Actions" />
          </tr>
        </thead>
        <TaskRows isPending={isPending} total={todos.length}>
          {rows.map((todo) => {
            const moveMenu = (
              <Menu
                items={lists.map((l) => ({
                  label: l.name,
                  icon: <ListDot id={l.id} />,
                  selected: l.id === todo.listId,
                  disabled: l.id === todo.listId,
                  onSelect: () => actions.move(todo.listId, todo, l),
                }))}
              >
                {(props) => (
                  <button
                    {...props}
                    type="button"
                    disabled={isPendingTodo(todo)}
                    aria-label={`Move "${todo.title}" to another list`}
                    className="cursor-pointer rounded-md hover:brightness-95 focus-visible:outline-2 focus-visible:outline-brand-500 aria-expanded:brightness-95"
                  >
                    <ListTag listId={todo.listId} name={todo.listName} />
                  </button>
                )}
              </Menu>
            );
            return (
              <TaskRow
                key={todo.id}
                todo={todo}
                shared={sharedListIds.has(todo.listId)}
                meId={me.id}
                listTag={moveMenu}
                highlighted={todo.id === adder.highlightId}
                onToggle={() => actions.toggle(todo.listId, todo)}
                onEdit={() => editor.edit(todo)}
                onDelete={() => actions.remove(todo.listId, todo)}
              />
            );
          })}
        </TaskRows>
      </table>
    </section>
  );
}
