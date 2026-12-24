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

export async function downloadReplay(url: URL, signal: AbortSignal) {
  const response = await fetch(url, {
    signal,
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw new Error(response.statusText);
  return response.arrayBuffer();
}
