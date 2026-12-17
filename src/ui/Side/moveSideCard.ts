import type { IDeck } from "../../stores/deckStore.ts";
import type { Type } from "../Shared/DeckZone/index.tsx";

/** Keep the selected copy distinct even when identical cards are separated. */
export function moveSideCard(
  deck: IDeck,
  source: Type,
  destination: Type,
  code: number,
  index = deck[source].indexOf(code),
): IDeck {
  if (source === destination || deck[source][index] !== code) return deck;
  return {
    ...deck,
    [source]: deck[source].filter((_, i) => i !== index),
    [destination]: [...deck[destination], code],
  };
}
