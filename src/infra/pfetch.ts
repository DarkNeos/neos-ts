import i18next from "./i18n.ts";

const DEFAULT_TIMEOUT = 30_000;
const CONNECT_TIMEOUT = 8_000;
const RANGE_ATTEMPTS = 3;

interface FetchOptions {
  init?: RequestInit;
  progressCallback?: (progress: number) => void;
  timeoutMs?: number;
  /** 启用 HTTP Range 下载，每段的最大字节数。 */
  chunkSize?: number;
}

export class ResourceVersionError extends Error {
  readonly field: "length" | "etag" | "last_modified";

  constructor(field: ResourceVersionError["field"]) {
    super(i18next.t("Errors:Changed"));
    this.name = "ResourceVersionError";
    this.field = field;
  }
}

export class ResourceHttpError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(i18next.t("Errors:Http", { status }));
    this.name = "ResourceHttpError";
    this.status = status;
  }
}

type CardFetchOptions = Omit<FetchOptions, "init"> & {
  init?: Pick<RequestInit, "cache" | "signal">;
};

export type CardResourceFetcher = (
  url: string,
  options?: CardFetchOptions,
) => Promise<Response>;

/** 只接受 HTTPS 源地址，不将路径前缀、用户信息或查询参数当作换源规则。 */
function httpsOrigin(value: string) {
  // URL 会修复缺失的斜杠、折叠点路径。先限定原文只能包含主机、可选端口和末尾斜杠。
  if (!/^https:\/\/(?:\[[a-f0-9:.]+\]|[^\s:/\\?#@]+)(?::\d+)?\/?$/i.test(value))
    return;
  try {
    return new URL(value).origin;
  } catch {
    // 错误的映射不影响其他来源。
  }
}

export function createCardResourceFetcher(
  resourceMirrors: Readonly<Record<string, string>>,
): CardResourceFetcher {
  const mirrors = new Map<string, string>();
  for (const [from, to] of Object.entries(resourceMirrors)) {
    const source = httpsOrigin(from);
    const target = httpsOrigin(to);
    if (source && target && source !== target) mirrors.set(source, target);
  }

  return (url, options) => {
    let mirror: string | undefined;
    try {
      const source = new URL(url);
      const target = mirrors.get(source.origin);
      if (
        target &&
        source.protocol === "https:" &&
        !source.username &&
        !source.password
      )
        mirror = target + source.pathname + source.search + source.hash;
    } catch {
      // 相对地址仍由 fetch 按页面地址解析。
    }
    return download(url, options, { mirror });
  };
}

/** 下载完整资源并报告进度；分段模式下每段分别计时。 */
export async function pfetch(
  input: RequestInfo,
  options?: FetchOptions,
): Promise<Response> {
  return download(input, options);
}

async function download(
  input: RequestInfo,
  options?: FetchOptions,
  card?: { mirror?: string },
): Promise<Response> {
  const chunkSize = options?.chunkSize;
  let progress = 0;
  const reportProgress = (value: number) => {
    // 重试或退回完整下载时进度不倒退；全部读取和校验完成后才报告 100%。
    progress = Math.max(progress, Math.min(value, 0.99));
    options?.progressCallback?.(progress);
  };
  let response: Response;
  if (chunkSize !== undefined) {
    if (!Number.isSafeInteger(chunkSize) || chunkSize <= 0)
      throw new Error(i18next.t("Errors:ChunkSize"));
    response = await fetchByRange(
      input,
      options,
      chunkSize,
      reportProgress,
      card?.mirror,
    );
  } else if (card) {
    response = await fetchComplete(input, options, reportProgress, card.mirror);
  } else {
    // 通用 pfetch 允许调用方自行指定 Range，不要求返回整包。
    response = await fetchResource(
      input,
      options,
      byteProgress(reportProgress),
    );
  }
  options?.progressCallback?.(1);
  return response;
}

function byteProgress(reportProgress: (progress: number) => void) {
  return (loaded: number, response: Response) => {
    const total = Number(response.headers.get("content-length")) || 0;
    if (total > 0) reportProgress(loaded / total);
  };
}

async function fetchComplete(
  input: RequestInfo,
  options: FetchOptions | undefined,
  reportProgress: (progress: number) => void,
  alternate?: RequestInfo,
): Promise<Response> {
  const reportLoaded = byteProgress(reportProgress);
  const checkComplete = (response: Response) => {
    if (response.status !== 200 || response.headers.has("content-range"))
      throw new Error(i18next.t("Errors:Partial"));
  };
  if (!alternate)
    return fetchResource(input, options, reportLoaded, {
      checkHeaders: checkComplete,
    });

  // 完整请求共享截止时间。连接慢时保留主请求，避免备用源故障导致误报失败。
  const group = new AbortController();
  const cancel = () => group.abort();
  const caller = options?.init?.signal;
  if (caller?.aborted) cancel();
  caller?.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(cancel, options?.timeoutMs ?? DEFAULT_TIMEOUT);
  const shared = {
    ...options,
    init: { ...options?.init, signal: group.signal },
  };
  try {
    let startAlternate!: () => void;
    const pending = new Promise<void>((resolve) => {
      startAlternate = resolve;
    });
    const complete = (source: RequestInfo, onSlowConnect?: () => void) =>
      fetchResource(source, shared, reportLoaded, {
        onSlowConnect,
        checkHeaders: checkComplete,
      });
    const first = complete(input, startAlternate);
    first.catch(startAlternate);
    const second = pending.then(() => {
      if (group.signal.aborted) throw new Error(i18next.t("Errors:Timeout"));
      return complete(alternate);
    });
    return await Promise.any([first, second]);
  } catch (error) {
    // 保留原有错误类型，调用方可据此判断 HTTP 状态和重试策略。
    if (error instanceof AggregateError) throw error.errors[0];
    throw error;
  } finally {
    clearTimeout(timeout);
    caller?.removeEventListener("abort", cancel);
    cancel();
  }
}

class FullDownloadRequired extends Error {}
class InvalidRangeError extends Error {}

async function fetchByRange(
  input: RequestInfo,
  options: FetchOptions | undefined,
  chunkSize: number,
  reportProgress: (progress: number) => void,
  mirror?: string,
): Promise<Response> {
  const request = input instanceof Request ? input : undefined;
  const headers = new Headers(options?.init?.headers ?? request?.headers);
  const method = options?.init?.method ?? request?.method ?? "GET";
  if (method.toUpperCase() !== "GET" || headers.has("range"))
    throw new Error(i18next.t("Errors:Range"));

  let source = input;
  const otherSource = (current: RequestInfo) =>
    current === input ? mirror : input;
  let offset = 0;
  let bytes: Uint8Array<ArrayBuffer> | undefined;
  let responseHeaders: Headers | undefined;
  let etag: string | null = null;
  let lastModified: string | null = null;
  const reportLoaded = byteProgress(reportProgress);
  do {
    const end = Math.min(offset + chunkSize, bytes?.byteLength ?? Infinity) - 1;
    headers.set("Range", `bytes=${offset}-${end}`);
    let response: Response | undefined;
    let chunk: Uint8Array<ArrayBuffer> | undefined;
    // 首段成功后沿用该源。后续分段只有在强 ETag 可供比对时才能换源。
    const alternate =
      !offset || (etag && /^"[\x21\x23-\x7e\x80-\xff]*"$/.test(etag))
        ? otherSource(source)
        : undefined;
    let rangeEnd = 0;
    let total = 0;
    const checkHeaders = (partial: Response) => {
      const contentRange = partial.headers.get("content-range");
      if (partial.status === 200 && contentRange === null) return;
      const range = contentRange?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
      const encoding = partial.headers.get("content-encoding");
      if (
        partial.status !== 206 ||
        !range ||
        (encoding && encoding !== "identity")
      )
        throw new FullDownloadRequired();
      const start = Number(range[1]);
      rangeEnd = Number(range[2]);
      total = Number(range[3]);
      if (
        !Number.isSafeInteger(total) ||
        start !== offset ||
        rangeEnd < start ||
        rangeEnd > end ||
        rangeEnd >= total
      )
        throw new InvalidRangeError(i18next.t("Errors:Partial"));
      if (!bytes) return;
      // 在读取下一段之前核对版本，不记录实际响应头。
      if (total !== bytes.byteLength) throw new ResourceVersionError("length");
      if (partial.headers.get("etag") !== etag)
        throw new ResourceVersionError("etag");
      if (partial.headers.get("last-modified") !== lastModified)
        throw new ResourceVersionError("last_modified");
    };
    for (let attempt = 0; attempt < RANGE_ATTEMPTS; attempt++) {
      const lastAttempt = attempt === RANGE_ATTEMPTS - 1;
      const target = attempt === 1 && alternate ? alternate : source;
      try {
        response = await fetchResource(
          target,
          { ...options, init: { ...options?.init, headers } },
          (loaded, partial) => {
            if (partial.status === 206)
              reportProgress((offset + loaded) / total);
            else reportLoaded(loaded, partial);
          },
          {
            checkHeaders,
            onSlowConnect: !lastAttempt && alternate ? "retry" : undefined,
          },
        );
        // 服务器忽略 Range 时，响应体已经是完整文件。
        if (response.status === 200) return response;
        chunk = new Uint8Array(await response.arrayBuffer());
        if (chunk.byteLength !== rangeEnd - offset + 1)
          throw new InvalidRangeError(i18next.t("Errors:Partial"));
        source = target;
        break;
      } catch (error) {
        if ((options?.init?.signal ?? request?.signal)?.aborted) throw error;
        // 响应头已表明无法拼接时，丢弃分段，直接改用完整请求。
        if (error instanceof FullDownloadRequired)
          return fetchComplete(
            target,
            options,
            reportProgress,
            otherSource(target),
          );
        // 备用源的无效分段不写入缓冲区，最后一次仍可向原地址重试。
        if (
          error instanceof ResourceVersionError ||
          (error instanceof InvalidRangeError && target === source) ||
          lastAttempt
        )
          throw error;
      }
    }
    if (!response || !chunk) throw new Error(i18next.t("Errors:ChunkFailed"));
    if (!bytes) {
      bytes = new Uint8Array(total);
      responseHeaders = new Headers(response.headers);
      etag = response.headers.get("etag");
      lastModified = response.headers.get("last-modified");
    }
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  } while (offset < bytes.byteLength);

  // 合并后的响应代表完整文件，移除分段相关头以供普通 Response 调用方使用。
  responseHeaders!.delete("content-range");
  responseHeaders!.delete("content-encoding");
  responseHeaders!.set("content-length", String(bytes.byteLength));
  return new Response(bytes, {
    status: 200,
    statusText: "OK",
    headers: responseHeaders,
  });
}

/** 超时覆盖当前请求的响应头及响应体读取。 */
async function fetchResource(
  input: RequestInfo,
  options: FetchOptions | undefined,
  reportLoaded: (loaded: number, response: Response) => void,
  {
    onSlowConnect,
    checkHeaders,
  }: {
    onSlowConnect?: "retry" | (() => void);
    checkHeaders?: (response: Response) => void;
  } = {},
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal =
    options?.init?.signal ??
    (input instanceof Request ? input.signal : undefined);
  const abort = () => controller.abort();
  externalSignal?.addEventListener("abort", abort, { once: true });
  if (externalSignal?.aborted) abort();
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT;
  const timeout = setTimeout(abort, timeoutMs);
  // 最多等 8 秒，短请求为备用源保留一半时间。响应体仍沿用原时限。
  const connect = onSlowConnect
    ? setTimeout(
        onSlowConnect === "retry" ? abort : onSlowConnect,
        Math.min(CONNECT_TIMEOUT, timeoutMs / 2),
      )
    : undefined;
  try {
    const response = await fetch(input, {
      ...options?.init,
      signal: controller.signal,
    });
    clearTimeout(connect);
    // 无效的响应头已足以判定失败，不让停滞的响应体耗尽切换来源的时间。
    try {
      if (!response.ok) throw new ResourceHttpError(response.status);
      checkHeaders?.(response);
    } catch (error) {
      void response.body?.cancel().catch(() => undefined);
      throw error;
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error(i18next.t("Errors:Empty"));
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      reportLoaded(loaded, response);
    }
    const bytes = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new Response(bytes, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  } catch (error) {
    if (controller.signal.aborted) throw new Error(i18next.t("Errors:Timeout"));
    throw error;
  } finally {
    clearTimeout(connect);
    clearTimeout(timeout);
    externalSignal?.removeEventListener("abort", abort);
  }
}
