import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { type List, roomEventSchema } from "../shared/schemas";
import { api } from "./api";
import { FIRST_SLOW_ATTEMPT, reconnectDelay } from "./backoff";
import { keys } from "./queryKeys";
import { refreshTodosSoon, soon } from "./todoSync";

export type RoomStatus = "connecting" | "live" | "offline";

const PING_INTERVAL = 30_000;
/** No pong (or no connection) within this long: the socket is dead, whatever the browser says. */
const REPLY_TIMEOUT = 10_000;
/** Shorter when the tab comes back into view: someone is looking at the badge. */
const WAKE_REPLY_TIMEOUT = 3_000;
/** The server's close code for "you no longer have access to this list". */
const ACCESS_ENDED = 4403;

const refreshListsSoon = (queryClient: QueryClient) =>
  soon("lists", () => void queryClient.invalidateQueries({ queryKey: keys.lists, exact: true }));

/** When the lists were last fetched, successfully or not. */
const listsCheckedAt = (queryClient: QueryClient) => {
  const state = queryClient.getQueryState(keys.lists);
  return Math.max(state?.dataUpdatedAt ?? 0, state?.errorUpdatedAt ?? 0);
};

const refreshMembersSoon = (queryClient: QueryClient, listId: string) =>
  soon(`members:${listId}`, () => void queryClient.invalidateQueries({ queryKey: keys.members(listId) }));

/**
 * Subscribes to the list's Durable Object room. Events only say *what* changed,
 * so we respond by refetching the part of the cache they are about.
 */
function useListRoom(listId: string): RoomStatus {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<RoomStatus>("connecting");

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let pingTimer: ReturnType<typeof setInterval> | undefined;
    let replyTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let lostAt = 0;
    let disposed = false;
    let accessEnded = false;
    // On a page load the queries fetch alongside the first connect, so there is nothing to catch up on. A list that
    // turns up after the overview was loaded is not in it yet.
    let missedTodos = queryClient.getQueryData(keys.overview) !== undefined;
    let missedEvents = false;

    /** Lets go of the socket at once. A dead one can take minutes to report its own close, so don't wait for that. */
    const drop = () => {
      clearTimeout(reconnectTimer);
      clearInterval(pingTimer);
      replied();
      if (!ws) return;
      ws.onopen = ws.onmessage = ws.onclose = null;
      ws.close();
      ws = null;
    };

    const connectionLost = () => {
      drop();
      missedEvents = true;
      setStatus("offline");
      if (attempt === 0) lostAt = Date.now();
      // Still no luck: maybe I'm signed out or the list is gone, which a failed socket can't tell. The lists can.
      // Another list's socket may have asked already.
      if (attempt === FIRST_SLOW_ATTEMPT && listsCheckedAt(queryClient) < lostAt) refreshListsSoon(queryClient);
      reconnectTimer = setTimeout(connect, reconnectDelay(attempt, document.hidden, Math.random()));
      attempt += 1;
    };

    const replied = () => {
      clearTimeout(replyTimer);
      replyTimer = undefined;
    };

    const expectReplyWithin = (ms: number) => {
      replied();
      replyTimer = setTimeout(connectionLost, ms);
    };

    const connect = () => {
      drop();
      setStatus("connecting");
      const protocol = location.protocol === "https:" ? "wss" : "ws";
      ws = new WebSocket(`${protocol}://${location.host}/api/lists/${listId}/ws`);
      expectReplyWithin(REPLY_TIMEOUT);

      ws.onopen = () => {
        replied();
        attempt = 0;
        setStatus("live");
        if (missedTodos || missedEvents) refreshTodosSoon(queryClient, listId);
        if (missedEvents) {
          refreshListsSoon(queryClient);
          refreshMembersSoon(queryClient, listId);
        }
        missedTodos = false;
        missedEvents = false;
        pingTimer = setInterval(() => {
          ws?.send("ping");
          // Already waiting for a reply: this ping must not extend that deadline.
          if (replyTimer === undefined) expectReplyWithin(REPLY_TIMEOUT);
        }, PING_INTERVAL);
      };

      ws.onmessage = (msg) => {
        // Any message proves the connection works.
        replied();
        if (msg.data === "pong") return;
        let parsed: unknown;
        try {
          parsed = JSON.parse(String(msg.data));
        } catch {
          return;
        }
        const event = roomEventSchema.safeParse(parsed);
        if (!event.success) return;

        switch (event.data.type) {
          case "todos":
            refreshTodosSoon(queryClient, listId);
            break;
          case "members":
            refreshMembersSoon(queryClient, listId);
            refreshListsSoon(queryClient);
            break;
          case "list":
            refreshListsSoon(queryClient);
            break;
        }
      };

      // A failed connection also ends in a close event, so there is no separate error handler.
      ws.onclose = (e) => {
        if (e.code === ACCESS_ENDED) void stop();
        else connectionLost();
      };
    };

    /** Access ended: fetch the lists, which normally unmounts this. Connect again only if the list is still mine. */
    const stop = async () => {
      drop();
      accessEnded = true;
      setStatus("offline");
      const lists = await queryClient
        .fetchQuery<List[]>({ queryKey: keys.lists, queryFn: api.lists.list, staleTime: 0 })
        .catch(() => null);
      if (disposed || (lists && !lists.some((l) => l.id === listId))) return;
      accessEnded = false;
      missedEvents = true;
      // Couldn't tell: keep trying like after any lost connection, which asks for the lists again.
      if (lists) connect();
      else connectionLost();
    };

    /** The network changed, so an open socket is probably dead too. */
    const onOnline = () => {
      if (accessEnded) return;
      missedEvents = true;
      attempt = 0;
      connect();
    };

    const onVisible = () => {
      if (accessEnded || document.visibilityState !== "visible") return;
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send("ping");
        expectReplyWithin(WAKE_REPLY_TIMEOUT);
      } else if (!ws) {
        attempt = 0;
        connect();
      }
    };

    connect();
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      disposed = true;
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      drop();
    };
  }, [listId, queryClient]);

  return status;
}

/** Renders nothing; keeps a room subscription open and reports its status upward. Mount one per list, app-wide. */
export function RoomSubscriber({
  listId,
  onStatus,
}: {
  listId: string;
  onStatus: (listId: string, status: RoomStatus) => void;
}) {
  const status = useListRoom(listId);
  useEffect(() => onStatus(listId, status), [listId, status, onStatus]);
  return null;
}
