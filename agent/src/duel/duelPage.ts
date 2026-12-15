import type {
  DuelAgent,
  Permission,
} from "../../../src/service/duel/agent/session.ts";

interface Target {
  id: string;
  type: string;
  url: string;
}

interface RemoteObject {
  objectId?: string;
  value?: unknown;
}

export interface GrantHandle {
  evaluate<A = undefined, R = unknown>(
    fn: (api: DuelAgent, arg: A) => R | Promise<R>,
    arg?: A,
  ): Promise<R>;
}

// Runs in the selected document. A delayed evaluation must not start a
// session on a changed page or after the CLI has given up.
export function takeGrant(
  this: Window["neosDuelAgent"],
  url: string,
  permission: Permission,
  expiresAt: number,
) {
  if (
    location.href !== url ||
    Date.now() >= expiresAt ||
    this !== window.neosDuelAgent
  )
    return null;
  return this?.attach(permission) ?? null;
}

// Connecting browser-wide attaches to unrelated pages too. Even detaching an
// idle debugger can reset Chrome's emulated media on those pages.
export async function openDuelPage(
  port: number,
  url: string,
  signal: AbortSignal,
) {
  const host = "127.0.0.1:" + port;
  async function uniquePage(signal: AbortSignal) {
    const response = await fetch("http://" + host + "/json/list", {
      redirect: "error",
      signal,
    });
    if (!response.ok) throw new Error("Cannot enumerate pages");
    const targets: Target[] = await response.json();
    const pages = targets.filter((t) => t.type === "page" && t.url === url);
    if (pages.length !== 1 || !/^[A-F0-9]+$/i.test(pages[0].id))
      throw new Error("Ambiguous target");
    return pages[0].id;
  }
  const pageId = await uniquePage(signal);
  signal.throwIfAborted();
  const socket = new WebSocket("ws://" + host + "/devtools/page/" + pageId);
  const pending = new Map<
    number,
    {
      resolve: (result: RemoteObject) => void;
      reject: (error: Error) => void;
    }
  >();
  let sequence = 0;
  const close = () => {
    for (const call of pending.values()) call.reject(new Error("Disconnected"));
    pending.clear();
    if (socket.readyState < WebSocket.CLOSING) socket.close();
  };
  socket.onmessage = ({ data }) => {
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return close();
    }
    if (!message?.id) return;
    const { id, result, error } = message;
    const call = pending.get(id);
    if (!call) return;
    pending.delete(id);
    if (error || result?.exceptionDetails || !result?.result)
      call.reject(new Error("Page evaluation failed"));
    else call.resolve(result.result);
  };
  const opened = new Promise<void>((resolve, reject) => {
    socket.onopen = () => resolve();
    socket.onclose = socket.onerror = () => {
      reject(new Error("Cannot connect to page"));
      close();
    };
  });
  // Bind to this document and prompt before asking it to begin a session.
  // A later navigation or replacement cannot redirect the queued call.
  let entry: RemoteObject;
  signal.addEventListener("abort", close, { once: true });
  try {
    await opened;
    signal.throwIfAborted();
    entry = await send("Runtime.evaluate", {
      expression:
        "location.href === " +
        JSON.stringify(url) +
        " ? window.neosDuelAgent : null",
    });
    signal.throwIfAborted();
    if (!entry.objectId) throw new Error("No active Main Phase prompt");
  } catch (error) {
    close();
    throw error;
  } finally {
    signal.removeEventListener("abort", close);
  }
  function send(method: string, params: object) {
    return new Promise<RemoteObject>((resolve, reject) => {
      if (socket.readyState !== WebSocket.OPEN) throw new Error("Disconnected");
      const id = ++sequence;
      socket.send(JSON.stringify({ id, method, params }));
      pending.set(id, { resolve, reject });
    });
  }
  return {
    close,
    async checkTarget(signal: AbortSignal) {
      if ((await uniquePage(signal)) !== pageId)
        throw new Error("Target changed");
    },
    async attach(
      permission: Permission,
      expiresAt: number,
    ): Promise<GrantHandle | null> {
      const { objectId } = await send("Runtime.callFunctionOn", {
        objectId: entry.objectId,
        functionDeclaration: takeGrant.toString(),
        arguments: [url, permission, expiresAt].map((value) => ({ value })),
      });
      if (!objectId) return null;
      return {
        // Only CLI-owned callbacks become code. Model output travels by value.
        async evaluate<A, R>(
          fn: (api: DuelAgent, arg: A) => R | Promise<R>,
          arg?: A,
        ) {
          const { value } = await send("Runtime.callFunctionOn", {
            objectId,
            functionDeclaration:
              "function(arg){return (" + fn + ")(this, arg)}",
            arguments: [{ value: arg }],
            awaitPromise: true,
            returnByValue: true,
          });
          return value as R;
        },
      };
    },
  };
}
