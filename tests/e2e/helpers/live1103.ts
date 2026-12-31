import type { BrowserContext } from "@playwright/test";
import WebSocket from "ws";

/**
 * The live server allows only specific local origins and the production
 * Neos origin. Keep the browser at localhost while the test relay opens the exact
 * endpoint with the allowed origin, including its `/neos` path.
 */
export async function prepare1103(
  context: BrowserContext,
  onReply?: (frame: Buffer) => void,
) {
  if (usesAllowedLocalOrigin()) return;
  await context.routeWebSocket("wss://ws.ocg1103nexus.com/neos", (route) => {
    const upstream = new WebSocket("wss://ws.ocg1103nexus.com/neos", {
      origin: "https://neos.moecube.com",
      handshakeTimeout: 20000,
    });
    const pending: (string | Buffer)[] = [];
    route.onMessage((message) => {
      if (upstream.readyState === WebSocket.OPEN) upstream.send(message);
      else pending.push(message);
    });
    upstream.on("open", () => {
      for (const message of pending) upstream.send(message);
      pending.length = 0;
    });
    upstream.on("message", (data) => {
      if (Buffer.isBuffer(data)) onReply?.(data);
      route.send(data);
    });
    upstream.on("unexpected-response", (_request, response) => {
      response.resume();
      route.close();
    });
    upstream.on("close", () => route.close());
    upstream.on("error", () => route.close());
    route.onClose(() => upstream.close());
  });
}

function usesAllowedLocalOrigin() {
  const url = new URL(
    process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173",
  );
  return (
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1"].includes(url.hostname) &&
    ["4173", "5173"].includes(url.port)
  );
}
