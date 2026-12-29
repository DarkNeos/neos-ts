import { pool408 } from "../assets/408/pool.ts";
import type { DeckEnvironment } from "../stores/banlistStore";
import type { CardMeta } from "./cards";

/** Card availability is independent of the selected list's copy limits. */
export function inDeckPool(
  card: CardMeta,
  environment: DeckEnvironment,
  cards1103?: ReadonlyMap<number, CardMeta>,
) {
  if (environment === "408") return pool408.has(card.id);
  if (environment === "1103") return cards1103?.has(card.id) ?? false;
  // Legacy databases without an ot column serve both modern formats.
  const { ot } = card.data;
  const mask = environment === "ocg" ? 1 : 2;
  return ot === undefined || (ot & mask) !== 0;
}
