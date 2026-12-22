const API_URL = "https://sapi.moecube.com:444/ygopro/match";

export interface MatchInfo {
  address: string;
  port: number;
  password: string;
}

export type Arena = "athletic" | "entertain";

export interface Conflict {
  conflict: true;
  reason?: string;
  retryAfter?: number;
}

export async function readConflict(response: Response): Promise<Conflict> {
  const body = (await response.text()).trim();
  let reason: unknown;
  let delay: unknown = response.headers.get("Retry-After");
  try {
    const data = JSON.parse(body);
    reason =
      typeof data === "string"
        ? data
        : data?.message ?? data?.reason ?? data?.error?.message ?? data?.error;
    delay ??= data?.retry_after;
  } catch {
    if (response.headers.get("content-type")?.startsWith("text/plain"))
      reason = body;
  }
  const seconds = Number(delay);
  return {
    conflict: true,
    reason:
      typeof reason === "string" &&
      reason.length <= 180 &&
      !/[<>{}\r\n]|authorization|token|password|secret|bearer |stack trace/i.test(
        reason,
      )
        ? reason.trim()
        : undefined,
    retryAfter:
      Number.isSafeInteger(seconds) && seconds > 0 ? seconds : undefined,
  };
}

/**
 * 请求匹配
 *
 * @param username 用户名
 * @param secret 认证密钥（优先使用 u16Secret，如果没有则使用 external_id）
 * @param arena 匹配类型（athletic: 竞技, entertain: 娱乐）
 * @returns 匹配信息（服务器地址、端口、密码）
 */
export async function match(
  username: string,
  secret: number,
  arena: Arena = "entertain",
  signal?: AbortSignal,
): Promise<MatchInfo | Conflict> {
  const headers = {
    Authorization: "Basic " + customBase64Encode(username + ":" + secret),
  };

  const params = new URLSearchParams({
    arena,
    // TODO: locale?
  });

  const resp = await fetch(API_URL + "?" + params.toString(), {
    method: "POST",
    headers,
    signal,
  });
  if (resp.status === 409) return readConflict(resp);
  if (!resp.ok) throw new Error("Match HTTP " + resp.status);
  const data = await resp.json();
  if (
    typeof data?.address !== "string" ||
    !data.address.trim() ||
    !Number.isInteger(data.port) ||
    data.port < 1 ||
    data.port >= 65535 ||
    typeof data.password !== "string"
  )
    throw new Error("Invalid match assignment");
  return { address: data.address, port: data.port, password: data.password };
}

function customBase64Encode(input: string): string {
  const uint8Array = new TextEncoder().encode(input);
  const base64String = btoa(String.fromCharCode(...uint8Array));
  return base64String;
}
