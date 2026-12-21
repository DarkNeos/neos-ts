import { get, set } from "idb-keyval";
import { v4 as uuid } from "uuid";

import {
  type CompressedDatabase,
  downloadSnapshot,
} from "./compressedDatabase.ts";
import { pfetch, ResourceHttpError, ResourceVersionError } from "./pfetch.ts";

interface CachedResource {
  bytes: ArrayBuffer | null;
  savedAt: number;
  url?: string;
  version?: string;
}
const MAX_AGE = 24 * 60 * 60 * 1000;

export type CardDatabase = "release" | "prerelease";

export class DatabaseVersionError extends ResourceVersionError {
  readonly kind: `cdb_${CardDatabase}_${ResourceVersionError["field"]}`;

  constructor(database: CardDatabase, mismatch: ResourceVersionError) {
    super(mismatch.field);
    this.name = "DatabaseVersionError";
    this.kind = `cdb_${database}_${mismatch.field}`;
  }
}

interface CachedBinaryOptions {
  /** 所有构建共用一个脚本缓存位，只能用相同 URL 的内容。 */
  cacheSlot?: "replay-scripts";
  signal?: AbortSignal;
  database?: CardDatabase;
  snapshot?: CompressedDatabase;
  /** 校验引擎加载失败时，下载相同数据库无法恢复。 */
  validationReady?: Promise<unknown>;
  progress?: (progress: number) => void;
  validate?: (
    bytes: ArrayBuffer,
    source: "cache" | "download" | "recovery",
  ) => void | Promise<void>;
  /** 版本变化时刷新，下载失败仍保留旧版本供下次重试。 */
  version?: string;
  /** 缓存可选脚本的 404；其他 HTTP 错误仍按失败处理。 */
  allowNotFound?: boolean;
}

export function cachedBinary(
  url: string,
  options?: CachedBinaryOptions & { allowNotFound?: false },
): Promise<ArrayBuffer>;
export function cachedBinary(
  url: string,
  options: CachedBinaryOptions & { allowNotFound: boolean },
): Promise<ArrayBuffer | null>;
/** 缓存完整下载的资源；更新失败时允许使用上一份完整缓存。 */
export async function cachedBinary(
  url: string,
  options: CachedBinaryOptions = {},
): Promise<ArrayBuffer | null> {
  const key = `neos-replay-resource-v1:${options.cacheSlot ?? url}`;
  let cached: CachedResource | undefined;
  try {
    cached = await get<CachedResource>(key);
    if (options.cacheSlot && cached?.url !== url) cached = undefined;
    if (cached?.bytes === null && !options.allowNotFound) cached = undefined;
    if (cached?.bytes) await options.validate?.(cached.bytes, "cache");
  } catch {
    cached = undefined;
  }
  if (options.signal?.aborted) throw new Error("资源加载已取消");
  if (
    cached &&
    (options.version === undefined || cached.version === options.version) &&
    Date.now() - cached.savedAt < MAX_AGE
  ) {
    options.progress?.(1);
    return cached.bytes;
  }
  const save = async (bytes: ArrayBuffer | null) => {
    try {
      await set(key, {
        bytes,
        url,
        savedAt: Date.now(),
        version: options.version,
      });
    } catch {
      /* 缓存失败不影响本次播放。 */
    }
  };
  try {
    let requestUrl = url;
    if (options.version !== undefined) {
      const versioned = new URL(url, globalThis.location.href);
      versioned.searchParams.set("v", options.version);
      requestUrl = versioned.href;
    }
    const bytes = await downloadBinary(requestUrl, options);
    if (options.signal?.aborted) throw new Error("资源加载已取消");
    await save(bytes);
    return bytes;
  } catch (error) {
    if (
      !options.signal?.aborted &&
      options.allowNotFound &&
      error instanceof ResourceHttpError &&
      error.status === 404
    ) {
      if (cached?.bytes) return cached.bytes;
      await save(null);
      return null;
    }
    if (cached && !options.signal?.aborted) return cached.bytes;
    if (options.database && error instanceof ResourceVersionError)
      throw new DatabaseVersionError(options.database, error);
    throw error;
  }
}

async function downloadBinary(url: string, options: CachedBinaryOptions) {
  let rejectedSnapshot = false;
  if (
    options.database === "release" &&
    options.snapshot?.url === url &&
    options.validate
  ) {
    const bytes = await downloadSnapshot(
      options.snapshot,
      options.signal,
    ).catch(() => undefined);
    if (options.signal?.aborted) throw new Error("资源加载已取消");
    if (bytes) {
      await options.validationReady;
      if (options.signal?.aborted) throw new Error("资源加载已取消");
      try {
        await options.validate(bytes, "recovery");
      } catch {
        // 原地址可能也提供同一份损坏的数据库，回退后仍须完整校验。
        rejectedSnapshot = true;
      }
      if (options.signal?.aborted) throw new Error("资源加载已取消");
      if (!rejectedSnapshot) {
        options.progress?.(1);
        return bytes;
      }
    }
  }
  const init: RequestInit = {
    signal: options.signal,
    // WebKit 可分别缓存版本不一致的 206 响应。卡库只复用 IndexedDB 中的完整文件。
    cache: options.database
      ? "no-store"
      : options.version === undefined
      ? undefined
      : "no-cache",
  };
  let response: Response;
  try {
    response = await pfetch(url, {
      init,
      chunkSize: 5_000_000,
      progressCallback: rejectedSnapshot ? undefined : options.progress,
    });
  } catch (error) {
    if (
      options.database !== "release" ||
      !options.validate ||
      !(error instanceof ResourceVersionError) ||
      options.signal?.aborted
    )
      throw error;

    // 原地址可能持续返回冲突的分段。只尝试一次新地址整包，不复用分段，不改变缓存键。
    const fresh = new URL(url, globalThis.location?.href);
    fresh.searchParams.append("retry", uuid());
    try {
      const full = await pfetch(fresh.href, { init });
      if (full.status !== 200 || full.headers.has("content-range"))
        throw new Error("卡片数据库下载不完整，请重试");
      const bytes = await full.arrayBuffer();
      if (!bytes.byteLength) throw new Error("卡片数据库内容为空，请重试");
      await options.validate(bytes, "recovery");
      if (!options.signal?.aborted) options.progress?.(1);
      return bytes;
    } catch (failure) {
      if (options.signal?.aborted) throw failure;
      // 保留最初冲突的字段，供初始化失败诊断使用。
      throw error;
    }
  }
  const bytes = await response.arrayBuffer();
  await options.validate?.(bytes, rejectedSnapshot ? "recovery" : "download");
  if (rejectedSnapshot && !options.signal?.aborted) options.progress?.(1);
  return bytes;
}
