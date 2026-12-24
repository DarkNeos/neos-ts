export function replayUrl(search: string): URL | undefined {
  const value = new URLSearchParams(search).get("url");
  // URL also accepts shorthand such as https:example.com and repairs slashes.
  if (!value || !/^https:\/\/[^/\\?#]/i.test(value) || /[\s\\]/.test(value))
    return;
  try {
    const url = new URL(value);
    if (!url.username && !url.password) return url;
  } catch {
    return;
  }
}

// Leave room for YRP headers and larger multi-game YRP3D recordings.
export const MAX_REPLAY_DOWNLOAD_MIB = 32;
const maxBytes = MAX_REPLAY_DOWNLOAD_MIB * 1024 * 1024;
export class ReplayTooLarge extends Error {}

export async function downloadReplay(url: URL, signal: AbortSignal) {
  const response = await fetch(url, {
    signal,
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  const oversized = Number(response.headers.get("content-length")) > maxBytes;
  if (!response.ok || oversized || !response.body) {
    void response.body?.cancel().catch(() => undefined);
    if (response.ok && oversized) throw new ReplayTooLarge();
    throw new Error(response.statusText);
  }

  // Count decoded bytes even if the length is missing or describes compressed
  // data. An error in the transform cancels the upstream fetch body.
  let received = 0;
  const limited = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > maxBytes) throw new ReplayTooLarge();
        controller.enqueue(chunk);
      },
    }),
  );
  return new Response(limited).arrayBuffer();
}
