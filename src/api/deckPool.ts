import type { DeckEnvironment } from "../stores/banlistStore";
import type { CardMeta } from "./cards";

interface DeckPoolState {
  environment: DeckEnvironment;
  pool408?: ReadonlySet<number> | null;
  pool1103?: { cards: ReadonlyMap<number, CardMeta> };
}

export function deckPoolIssue({
  environment,
  pool408,
  pool1103,
}: DeckPoolState) {
  if (environment === "408" && pool408 === null)
    return "BuildDeck:Load408Failed";
  if (
    (environment === "408" && !pool408) ||
    (environment === "1103" && !pool1103)
  )
    return "DeckSelect:Loading";
}

/** Card availability is independent of the selected list's copy limits. */
export function inDeckPool(
  card: CardMeta,
  { environment, pool408, pool1103 }: DeckPoolState,
) {
  if (environment === "408") return pool408?.has(card.id) ?? false;
  if (environment === "1103") return pool1103?.cards.has(card.id) ?? false;
  // Legacy databases without an ot column serve both modern formats.
  const { ot } = card.data;
  const mask = environment === "ocg" ? 1 : 2;
  return ot === undefined || (ot & mask) !== 0;
}
