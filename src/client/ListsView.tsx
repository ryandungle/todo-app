import { useRef, useState } from "react";
import type { Actor, List } from "../shared/schemas";
import { newCountsByList } from "./activity";
import { ConfirmDialog } from "./ConfirmDialog";
import { useOverview } from "./hooks";
import { ListAccordion } from "./ListAccordion";
import { TaskTable } from "./TaskTable";
import type { RoomStatus } from "./useListRoom";

type Props = {
  lists: List[];
  me: Actor;
  selected: List | null;
  /** False when nothing was picked yet or the remembered list is gone (selected is then a fallback). */
  selectionSaved: boolean;
  onSelect: (id: string) => void;
  onCreate: (name: string) => Promise<unknown>;
  limitMessage: string | null;
  roomStatuses: Record<string, RoomStatus>;
  onShare: (list: List) => void;
  onRename: (list: List, name: string) => Promise<boolean>;
  onDelete: (list: List) => Promise<unknown>;
  onLeave: (list: List) => Promise<unknown>;
};

export function ListsView({
  lists,
  me,
  selected,
  selectionSaved,
  onSelect,
  onCreate,
  limitMessage,
  roomStatuses,
  onShare,
  onRename,
  onDelete,
  onLeave,
}: Props) {
  const { todos } = useOverview();
  const [removing, setRemoving] = useState<List | null>(null);
  const addInputRef = useRef<HTMLInputElement>(null);
  const newCounts = newCountsByList(todos, lists, me.id, selected?.id);

  const pick = (id: string, focusAdd: boolean) => {
    onSelect(id);
    // The pick commits synchronously (discrete event), so the new TaskTable's input exists by the next frame.
    if (focusAdd) requestAnimationFrame(() => addInputRef.current?.focus());
  };

  return (
    <div className="space-y-5">
      {lists.length === 0 ? (
        <p className="py-20 text-center text-sm text-slate-400">
          No lists yet. Use “New list” above to create one.
        </p>
      ) : (
        <>
          <ListAccordion
            lists={lists}
            todos={todos}
            selectedId={selected?.id ?? null}
            newCounts={newCounts}
            selectionSaved={selectionSaved}
            onSelect={pick}
            onRemove={setRemoving}
            onCreate={onCreate}
            limitMessage={limitMessage}
          />
          {selected && (
            <TaskTable
              key={selected.id}
              list={selected}
              lists={lists}
              me={me}
              addInputRef={addInputRef}
              roomStatus={roomStatuses[selected.id] ?? "connecting"}
              onShare={() => onShare(selected)}
              onRename={(name) => onRename(selected, name)}
              onDelete={() => onDelete(selected)}
              onLeave={() => onLeave(selected)}
            />
          )}
        </>
      )}

      {removing &&
        (removing.role === "owner" ? (
          <ConfirmDialog
            title={`Delete “${removing.name}”?`}
            confirmLabel="Delete list"
            afterWritesTo={[removing.id]}
            onConfirm={() => onDelete(removing).then(() => setRemoving(null))}
            onCancel={() => setRemoving(null)}
          >
            {(() => {
              const count = todos.filter((t) => t.listId === removing.id).length;
              return `This permanently removes the list and all ${count} task${count === 1 ? "" : "s"} in it${
                removing.memberCount > 1 ? ` for all ${removing.memberCount} members` : ""
              }. This can't be undone.`;
            })()}
          </ConfirmDialog>
        ) : (
          <ConfirmDialog
            title={`Leave “${removing.name}”?`}
            confirmLabel="Leave list"
            afterWritesTo={[removing.id]}
            onConfirm={() => onLeave(removing).then(() => setRemoving(null))}
            onCancel={() => setRemoving(null)}
          >
            You'll lose access to this list. The owner can invite you again later.
          </ConfirmDialog>
        ))}
    </div>
  );
}
