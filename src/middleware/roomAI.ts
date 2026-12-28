import { ygopro } from "@/api";
import { adaptStoc } from "@/api/ocgcore/ocgAdapter/adapter";
import { encodeCtos } from "@/api/ocgcore/ocgAdapter/encodeCtos";
import { YgoProPacket } from "@/api/ocgcore/ocgAdapter/packet";
import { aiBots } from "@/config/aiBots";
import { menuCacheKey, readMenu, saveMenu } from "@/infra/roomAICache";
import { WebSocketStream } from "@/infra/stream";
import handleSocketOpen from "@/service/onSocketOpen";
import { resolveRoomAIs, RoomMenu } from "@/service/room/aiMenu";

export async function queryRoomAIs(
  url: string,
  signal: AbortSignal,
  refresh = false,
) {
  const key = await menuCacheKey(url);
  signal.throwIfAborted();
  if (key && !refresh) {
    const cached = readMenu(key);
    if (cached) {
      try {
        // Recheck ambiguous identifiers with the current resolver.
        return resolveRoomAIs(cached, aiBots);
      } catch {
        // A malformed cached menu needs a fresh lookup.
      }
    }
  }

  const titles = await fetchMenu(url, signal, "B");
  signal.throwIfAborted();
  const bots = resolveRoomAIs(titles, aiBots);
  if (key) saveMenu(key, titles);
  return bots;
}

// Do not use initSocket or sendSocketData here. Failure of this auxiliary
// connection must never terminate the live session or touch its recording.
export async function fetchMenu(
  url: string,
  signal: AbortSignal,
  kind: "L" | "B",
) {
  const conn = new WebSocketStream(url, (stream) =>
    handleSocketOpen(stream, url, "NeosMenu", kind),
  );
  const close = () => conn.close();
  const timeout = setTimeout(close, 20_000);
  signal.addEventListener("abort", close, { once: true });
  const reader = conn.stream.getReader();
  try {
    let size: 2 | 4 | undefined;
    let menu: RoomMenu | undefined;
    while (!signal.aborted && !conn.cancelled) {
      const { value, done } = await reader.read();
      if (done || signal.aborted || conn.cancelled) break;
      let result: ReturnType<RoomMenu["enter"]>;
      for (const packet of YgoProPacket.deserialize(value.data)) {
        const message = adaptStoc(packet);
        if (message.msg === "stoc_chat") continue;
        if (!size && message.msg === "stoc_join_game") {
          const { mode, time_limit } = message.stoc_join_game;
          if (time_limit < 0 || (mode !== 0 && mode !== 2))
            throw new Error("Unexpected room menu mode");
          size = mode === 2 ? 4 : 2;
        } else if (size && !menu && message.msg === "stoc_type_change") {
          const { is_host, self_type } = message.stoc_type_change;
          if (!is_host || self_type !== ygopro.StocTypeChange.SelfType.OBSERVER)
            throw new Error("Expected a room menu observer");
          menu = new RoomMenu(size, kind);
        } else if (menu && !result && message.msg === "stoc_hs_player_enter") {
          const { pos, name } = message.stoc_hs_player_enter;
          result = menu.enter(pos, name);
        } else {
          throw new Error("Unexpected room menu packet");
        }
      }
      if (result === "next") {
        conn.ws.send(encodeCtos({ msg: "ctos_hs_kick", pos: 3 }));
      } else if (result) {
        return result;
      }
    }
    throw new Error("room menu unavailable");
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", close);
    reader.releaseLock();
    close();
  }
}
