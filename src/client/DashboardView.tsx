import type { List } from "../shared/schemas";
import { useOverview } from "./hooks";
import { Summary } from "./Summary";
import type { RoomStatus } from "./useListRoom";

type Props = { lists: List[]; roomStatuses: Record<string, RoomStatus> };

export function DashboardView({ lists, roomStatuses }: Props) {
  const { todos, error } = useOverview();

  const values = lists.map((l) => roomStatuses[l.id] ?? "connecting");
  const roomStatus: RoomStatus =
    values.length === 0
      ? "connecting"
      : values.every((s) => s === "live")
        ? "live"
        : values.some((s) => s === "offline")
          ? "offline"
          : "connecting";

  const sharedCount = lists.filter((l) => l.memberCount > 1).length;
  const eyebrow = `${lists.length} list${lists.length === 1 ? "" : "s"} · ${
    sharedCount === 0 ? "none shared" : `${sharedCount} shared`
  }`;

  return (
    <section>
      {error && (
        <p className="mb-4 rounded-lg border border-red-100 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error.message}
        </p>
      )}

      <Summary todos={todos} eyebrow={eyebrow} subject="You" roomStatus={roomStatus} />
    </section>
  );
}
