import { pfetch } from "@/infra/pfetch";
import { hasReleasedCard } from "@/middleware/sqlite";

const changelogUrl =
  "https://ygocdb-mirror.moecube.com/api/v0/idChangelog.jsonp";
let changes: Record<number, unknown> = {};
let loading: Promise<void> | undefined;

// 正式卡密码最多八位；更长的编号可能是先行卡，也可能没有对应的正式卡。
export const mayHaveReleasedCode = (code: number) => code >= 100_000_000;

/** 百鸽的历史对照表也包含已经从超先行卡库移除的旧密码。 */
export function loadReleasedCardCodes(): Promise<void> {
  return (loading ??= pfetch(changelogUrl, { timeoutMs: 3_000 })
    .then((response) => response.json())
    .then((data: unknown) => {
      if (!data || typeof data !== "object" || Array.isArray(data))
        throw new Error("卡号变更记录格式无效");
      changes = data as Record<number, unknown>;
    })
    .catch(() => {
      // 查询失败时仍可打开原卡组，下次加载卡组时再试。
      loading = undefined;
    }));
}

export function resolveReleasedCardCode(code: number): number {
  if (!mayHaveReleasedCode(code)) return code;
  const target = changes[code];
  return typeof target === "number" &&
    Number.isSafeInteger(target) &&
    target > 0 &&
    !mayHaveReleasedCode(target) &&
    hasReleasedCard(target)
    ? target
    : code;
}
