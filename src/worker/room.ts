import { DurableObject } from "cloudflare:workers";
import type { RoomEvent } from "../shared/schemas";

/** Set by the Worker from the verified session; anything the client sent under this name is overwritten. */
export const USER_ID_HEADER = "X-User-Id";

/** Close code for "you no longer have access to this list": the client should not reconnect. */
const ACCESS_ENDED = 4403;

/**
 * One instance per list. Holds the WebSockets of everyone currently viewing
 * that list and fans out "something changed" events. It never stores todos;
 * D1 remains the source of truth and clients refetch when poked.
 */
export class ListRoom extends DurableObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answer client pings at the runtime level so they don't wake a hibernated DO.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    const pair = new WebSocketPair();
    const userId = request.headers.get(USER_ID_HEADER);
    this.ctx.acceptWebSocket(pair[1], userId ? [userId] : []);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  broadcast(event: RoomEvent): void {
    const payload = JSON.stringify(event);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(payload);
      } catch {
        // Socket is already closing; hibernation API will clean it up.
      }
    }
  }

  /**
   * Closes one user's sockets, or everyone's when no user is given. Each gets the event first, so its tab refetches.
   * Sockets accepted before tagging existed belong to no user, so only the "everyone" form reaches them.
   */
  disconnect(event: RoomEvent, userId?: string): void {
    const payload = JSON.stringify(event);
    for (const ws of this.ctx.getWebSockets(userId)) {
      try {
        ws.send(payload);
        ws.close(ACCESS_ENDED, "access ended");
      } catch {
        // Already closing.
      }
    }
  }

  webSocketMessage(_ws: WebSocket, _message: string | ArrayBuffer): void {
    // Pings are auto-responded to in the constructor; nothing else is expected.
  }

  webSocketClose(ws: WebSocket): void {
    // The peer may have closed with a reserved code (e.g. 1006 on network drop)
    // which we are not allowed to echo back; always acknowledge with 1000.
    try {
      ws.close(1000, "closed");
    } catch {
      // Already closed.
    }
  }

  webSocketError(ws: WebSocket): void {
    try {
      ws.close(1011, "error");
    } catch {
      // Already closed.
    }
  }
}
