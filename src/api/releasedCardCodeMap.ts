import i18next from "../infra/i18n.ts";
export type ReleasedCardCodeMap = Readonly<Record<number, number>>;

// 正式卡密码最多八位；更长的编号可能是先行卡，也可能没有对应的正式卡。
export const mayHaveReleasedCode = (code: number) => code >= 100_000_000;

export const DESCRIPTION_LIMIT = 10_000;
const MAX_REDIRECT_HOPS = 4;

/** 仅保留合法的临时卡号映射，过滤无效项以便安全传递给 Worker。 */
export function parseReleasedCardCodes(data: unknown): ReleasedCardCodeMap {
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Error(i18next.t("Errors:CodeMap"));
  const parsed: Record<number, number> = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    const source = Number(key);
    if (
      Number.isSafeInteger(source) &&
      mayHaveReleasedCode(source) &&
      typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value > 0
    )
      parsed[source] = value;
  }
  return parsed;
}

/** 仅当对照表最终指向已收录在正式卡库中的正式卡号时才替换。 */
export function resolveReleasedCardCodeFromMap(
  code: number,
  changes: Readonly<Record<number, unknown>>,
  hasReleased: (target: number) => boolean,
): number {
  if (!mayHaveReleasedCode(code)) return code;
  let current = code;
  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop++) {
    const next = changes[current];
    if (typeof next !== "number" || !Number.isSafeInteger(next) || next <= 0)
      return code;
    if (!mayHaveReleasedCode(next)) return hasReleased(next) ? next : code;
    if (next === current) return code;
    current = next;
  }
  return code;
}

/** 将携带旧临时卡号的效果描述编码转换为正式卡号，保留低 4 位文案序号。 */
export function resolveReleasedCardDescription(
  description: number,
  resolveCode: (code: number) => number,
): number {
  if (description >>> 0 < DESCRIPTION_LIMIT) return description;
  const code = description >>> 4;
  if (!mayHaveReleasedCode(code)) return description;
  const resolved = resolveCode(code);
  return resolved === code
    ? description
    : ((resolved << 4) | (description & 0xf)) >>> 0;
}
