import { pfetch } from "./pfetch.ts";

export interface CompressedDatabase {
  url: string;
  etag: string;
  size: number;
  hash: string;
  fileName: string;
}

export async function downloadSnapshot(
  snapshot: CompressedDatabase,
  signal?: AbortSignal,
): Promise<ArrayBuffer | undefined> {
  signal?.throwIfAborted();
  if (!globalThis.DecompressionStream || !globalThis.crypto?.subtle) return;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timeout = setTimeout(cancel, 5000);
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const head = await fetch(snapshot.url, {
      method: "HEAD",
      cache: "no-store",
      signal: controller.signal,
    });
    if (head.status !== 200 || head.headers.get("etag") !== snapshot.etag)
      return;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
  signal?.throwIfAborted();
  const response = await pfetch(snapshot.fileName, { init: { signal } });
  if (response.status !== 200) return;
  const compressed = await response.arrayBuffer();
  signal?.throwIfAborted();
  const digest = await crypto.subtle.digest("SHA-256", compressed);
  signal?.throwIfAborted();
  const hash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  if (hash !== snapshot.hash) return;
  const stream = new Response(compressed).body!;
  const bytes = await new Response(
    stream.pipeThrough(new DecompressionStream("gzip"), { signal }),
  ).arrayBuffer();
  if (bytes.byteLength === snapshot.size) return bytes;
}
