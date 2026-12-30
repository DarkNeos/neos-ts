const origins = ["https://neos.moecube.com", "https://www.neos.moe"];

export function canCollect() {
  return origins.includes(location.origin);
}

export async function postCollection(url: string | URL, body: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    return await fetch(url, {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      signal: controller.signal,
      body,
    });
  } finally {
    clearTimeout(timeout);
  }
}
