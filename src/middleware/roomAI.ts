import { ygopro } from "@/api";
import { adaptStoc } from "@/api/ocgcore/ocgAdapter/adapter";
import { encodeCtos } from "@/api/ocgcore/ocgAdapter/encodeCtos";
import { YgoProPacket } from "@/api/ocgcore/ocgAdapter/packet";
import { aiBots } from "@/config/aiBots";
import { WebSocketStream } from "@/infra/stream";
import handleSocketOpen from "@/service/onSocketOpen";
import { AIMenu, resolveRoomAIs } from "@/service/room/aiMenu";

const menuLifetime = 24 * 60 * 60 * 1000;

// A custom path or query may contain private parameters. Use the complete
// normalized endpoint for isolation without persisting its text in a key.
async function menuCacheKey(url: string) {
  try {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(url),
    );
    return (
      "neos-room-ai-v1:" + btoa(String.fromCharCode(...new Uint8Array(digest)))
    );
  } catch {
    // Web Crypto is unavailable on some non-secure preview origins.
    return undefined;
  }
}

function cachedRoomAIs(key: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!saved || !Number.isSafeInteger(saved.savedAt)) return;
    const age = Date.now() - saved.savedAt;
    if (age < 0 || age >= menuLifetime) return;
    const titles: unknown = saved.titles;
    if (
      Array.isArray(titles) &&
      titles.length &&
      titles.every((title) => typeof title === "string")
    ) {
      // Keep duplicate titles and recheck identifiers with the current resolver.
      return resolveRoomAIs(titles, aiBots);
    }
  } catch {
    // A corrupt or unavailable cache is a miss.
  }
}

export async function queryRoomAIs(
  url: string,
  signal: AbortSignal,
  refresh = false,
) {
  const key = await menuCacheKey(url);
  signal.throwIfAborted();
  if (key && !refresh) {
    const cached = cachedRoomAIs(key);
    if (cached) return cached;
  }

  const titles = await fetchMenu(url, signal);
  signal.throwIfAborted();
  const bots = resolveRoomAIs(titles, aiBots);
  if (!key) return bots;
  try {
    localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), titles }));
  } catch {
    // Storage limits must not prevent using a successful server response.
  }
  return bots;
}

// Do not use initSocket or sendSocketData here. Failure of this auxiliary
// connection must never terminate the live session or touch its recording.
async function fetchMenu(url: string, signal: AbortSignal) {
  const conn = new WebSocketStream(url, (stream) =>
    handleSocketOpen(stream, url, "NeosMenu", "B"),
  );
  const close = () => conn.close();
  const timeout = setTimeout(close, 20_000);
  signal.addEventListener("abort", close, { once: true });
  const reader = conn.stream.getReader();
  try {
    let size: 2 | 4 | undefined;
    let menu: AIMenu | undefined;
    while (!signal.aborted && !conn.cancelled) {
      const { value, done } = await reader.read();
      if (done || signal.aborted || conn.cancelled) break;
      let result: ReturnType<AIMenu["enter"]>;
      for (const packet of YgoProPacket.deserialize(value.data)) {
        const message = adaptStoc(packet);
        if (message.msg === "stoc_chat") continue;
        if (!size && message.msg === "stoc_join_game") {
          const { mode, time_limit } = message.stoc_join_game;
          if (time_limit < 0 || (mode !== 0 && mode !== 2))
            throw new Error("Unexpected AI menu mode");
          size = mode === 2 ? 4 : 2;
        } else if (size && !menu && message.msg === "stoc_type_change") {
          const { is_host, self_type } = message.stoc_type_change;
          if (!is_host || self_type !== ygopro.StocTypeChange.SelfType.OBSERVER)
            throw new Error("Expected an AI menu observer");
          menu = new AIMenu(size);
        } else if (menu && !result && message.msg === "stoc_hs_player_enter") {
          const { pos, name } = message.stoc_hs_player_enter;
          result = menu.enter(pos, name);
        } else {
          throw new Error("Unexpected AI menu packet");
        }
      }
      if (result === "next") {
        conn.ws.send(encodeCtos({ msg: "ctos_hs_kick", pos: 3 }));
      } else if (result) {
        return result;
      }
    }
    throw new Error("AI menu unavailable");
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", close);
    reader.releaseLock();
    close();
  }
}
