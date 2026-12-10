import { pfetch } from "@/infra/pfetch";
import { hasReleasedCard } from "@/middleware/sqlite";

import {
  mayHaveReleasedCode,
  parseReleasedCardCodes,
  type ReleasedCardCodeMap,
  resolveReleasedCardCodeFromMap,
  resolveReleasedCardDescription,
} from "./releasedCardCodeMap";

export {
  mayHaveReleasedCode,
  type ReleasedCardCodeMap,
  resolveReleasedCardCodeFromMap,
  resolveReleasedCardDescription,
};

const changelogUrl =
  "https://ygocdb-mirror.moecube.com/api/v0/idChangelog.jsonp";
let changes: ReleasedCardCodeMap = {};
let loading: Promise<void> | undefined;

/** 百鸽的历史对照表也包含已经从超先行卡库移除的旧密码。 */
export function loadReleasedCardCodes(): Promise<void> {
  // 对照表全量 JSON 跨节点传输耗时可能超过 3 秒，按需查询需留足超时余量以免静默回退。
  return (loading ??= pfetch(changelogUrl, { timeoutMs: 15_000 })
    .then((response) => response.json())
    .then((data: unknown) => {
      changes = parseReleasedCardCodes(data);
    })
    .catch(() => {
      // 查询失败时仍可打开原卡组或录像，下次需要时再试。
      loading = undefined;
    }));
}

export function getReleasedCardCodeMap(): ReleasedCardCodeMap {
  return changes;
}

export function resolveReleasedCardCode(code: number): number {
  return resolveReleasedCardCodeFromMap(code, changes, hasReleasedCard);
}
