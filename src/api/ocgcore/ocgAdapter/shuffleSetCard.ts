import i18next from "../../../infra/i18n.ts";
// Both the server and the local core write all old addresses before any destinations.
// The codec expects an interleaved pair per card. Keep the original packet for replay.
export function normalizeShuffleSetCard(data: Uint8Array) {
  const count = data[2];
  if (data.length !== 3 + count * 8)
    throw new Error(i18next.t("Errors:ShuffleLength"));
  const normalized = Uint8Array.from(data);
  for (let index = 0; index < count; index++) {
    normalized.set(data.subarray(3 + index * 4, 7 + index * 4), 3 + index * 8);
    normalized.set(
      data.subarray(3 + (count + index) * 4, 7 + (count + index) * 4),
      7 + index * 8,
    );
  }
  return normalized;
}
