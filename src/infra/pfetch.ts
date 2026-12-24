import i18next from "./i18n.ts";

const DEFAULT_TIMEOUT = 30_000;
const CONNECT_TIMEOUT = 8_000;
const PRIMARY = "https://cdn02.moecube.com:444/";
const MIRROR = "https://cdncf.moecube.com/";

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

/** 只为公开的卡库和配置启用备用源。自定义地址和其他请求沿用原下载方式。 */
export function fetchCardResource(
  url: string,
  options?: Omit<FetchOptions, "init"> & {
    init?: Pick<RequestInit, "cache" | "signal">;
  },
) {
  const mirror = url.startsWith(PRIMARY)
    ? MIRROR + url.slice(PRIMARY.length)
    : undefined;
  return download(url, options, mirror);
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
  mirror?: string,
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
      mirror,
    );
  } else {
    response = await fetchComplete(input, options, reportProgress, mirror);
  }
  options?.progressCallback?.(1);
  return response;
}

async function fetchComplete(
  input: RequestInfo,
  options: FetchOptions | undefined,
  reportProgress: (progress: number) => void,
  alternate?: RequestInfo,
): Promise<Response> {
  const reportLoaded = (loaded: number, response: Response) => {
    const total = Number(response.headers.get("content-length")) || 0;
    if (total > 0) reportProgress(loaded / total);
  };

  if (!alternate) return fetchResource(input, options, reportLoaded);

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
        requireComplete: true,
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
  const otherSource = () => (source === input ? mirror : input);
  let offset = 0;
  let bytes: Uint8Array<ArrayBuffer> | undefined;
  let responseHeaders: Headers | undefined;
  let etag: string | null = null;
  let lastModified: string | null = null;
  do {
    const end = Math.min(offset + chunkSize, bytes?.byteLength ?? Infinity) - 1;
    headers.set("Range", `bytes=${offset}-${end}`);
    let response: Response | undefined;
    // 首段成功后沿用该源。后续分段只有在强 ETag 可供比对时才能换源。
    const alternate =
      !offset || (etag && /^"[\x21\x23-\x7e\x80-\xff]*"$/.test(etag))
        ? otherSource()
        : undefined;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const target = attempt === 1 && alternate ? alternate : source;
        response = await fetchResource(
          target,
          { ...options, init: { ...options?.init, headers } },
          (loaded, partial) => {
            const range = partial.headers.get("content-range");
            const total =
              partial.status === 206
                ? Number(range?.match(/\/(\d+)$/)?.[1])
                : Number(partial.headers.get("content-length"));
            if (total > 0)
              reportProgress(
                ((partial.status === 206 ? offset : 0) + loaded) / total,
              );
          },
          { onSlowConnect: attempt === 0 && alternate ? "retry" : undefined },
        );
        source = target;
        break;
      } catch (error) {
        if (
          (options?.init?.signal ?? request?.signal)?.aborted ||
          attempt === 2
        )
          throw error;
      }
    }
    if (!response) throw new Error(i18next.t("Errors:ChunkFailed"));
    // 服务器忽略 Range 时，响应体已经是完整文件。
    if (response.status === 200) {
      if (mirror && response.headers.has("content-range"))
        return fetchComplete(source, options, reportProgress, otherSource());
      return response;
    }

    const range = response.headers
      .get("content-range")
      ?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
    const encoding = response.headers.get("content-encoding");
    if (!range || (encoding && encoding !== "identity")) {
      // 跨域响应未开放 Content-Range，或返回了压缩表示时，重新完整下载。
      // 舍弃收到的所有分段，完整请求可独立换源。
      return fetchComplete(source, options, reportProgress, otherSource());
    }

    const [, startText, endText, totalText] = range;
    const start = Number(startText);
    const rangeEnd = Number(endText);
    const total = Number(totalText);
    const chunk = new Uint8Array(await response.arrayBuffer());
    if (
      response.status !== 206 ||
      !Number.isSafeInteger(total) ||
      start !== offset ||
      rangeEnd < start ||
      rangeEnd > end ||
      rangeEnd >= total ||
      chunk.byteLength !== rangeEnd - start + 1
    )
      throw new Error(i18next.t("Errors:Partial"));

    if (!bytes) {
      bytes = new Uint8Array(total);
      responseHeaders = new Headers(response.headers);
      etag = response.headers.get("etag");
      lastModified = response.headers.get("last-modified");
    } else {
      // 只记录首个不一致的字段名，不携带实际响应头。
      if (total !== bytes.byteLength) throw new ResourceVersionError("length");
      if (response.headers.get("etag") !== etag)
        throw new ResourceVersionError("etag");
      if (response.headers.get("last-modified") !== lastModified)
        throw new ResourceVersionError("last_modified");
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
    requireComplete,
  }: {
    onSlowConnect?: "retry" | (() => void);
    requireComplete?: boolean;
  } = {},
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal =
    options?.init?.signal ??
    (input instanceof Request ? input.signal : undefined);
  const abort = () => controller.abort();
  externalSignal?.addEventListener("abort", abort, { once: true });
  if (externalSignal?.aborted) abort();
  const timeout = setTimeout(abort, options?.timeoutMs ?? DEFAULT_TIMEOUT);
  // 端口不可达时尽早换源。已收到响应头的大文件仍享有原来的下载时限。
  const connect = onSlowConnect
    ? setTimeout(
        onSlowConnect === "retry" ? abort : onSlowConnect,
        CONNECT_TIMEOUT,
      )
    : undefined;
  try {
    const response = await fetch(input, {
      ...options?.init,
      signal: controller.signal,
    });
    clearTimeout(connect);
    // 无效的响应头已足以判定失败，不能让停滞的错误页耗尽切换来源的时间。
    if (
      !response.ok ||
      (requireComplete &&
        (response.status !== 200 || response.headers.has("content-range")))
    ) {
      // 取消响应体时保留原始错误，不等待远端关闭连接。
      void response.body?.cancel().catch(() => undefined);
      if (!response.ok) throw new ResourceHttpError(response.status);
      throw new Error(i18next.t("Errors:Partial"));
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
