import { fetchCard, searchCards } from "@/api";
import { isExtraDeckCard, isToken } from "@/common";
import { emptySearchConditions } from "@/middleware/sqlite/fts";
import { monsterStats } from "@/service/duel/agent/card";
import { deckStore, type IDeck } from "@/stores";
import { deckDraftStore } from "@/stores/deckDraftStore";
import { deckLibraryStore, localDeckId } from "@/stores/deckLibraryStore";

import { editDeckStore } from "../BuildDeck/store";

export function localDeck(name: string) {
  const deck = deckStore.get(name);
  if (!deck) return null;
  const { deckName, main, extra, side } = deck;
  return { deckName, main: [...main], extra: [...extra], side: [...side] };
}

export function findCards(query: string) {
  if (typeof query !== "string" || !query.trim() || query.length > 120)
    return [];
  return searchCards({ query, conditions: emptySearchConditions })
    .filter(({ data }) => !isToken(data.type ?? 0))
    .slice(0, 24)
    .map(({ id, text, data }) => ({
      code: id,
      name: text.name,
      effect: text.desc,
      zone: isExtraDeckCard(data.type ?? 0) ? "extra" : "main",
      ...monsterStats(data),
    }));
}

export function canSelect() {
  const { loading, saving } = deckDraftStore.state;
  return (
    !editDeckStore.edited &&
    !loading &&
    !saving &&
    !deckLibraryStore.selectingId
  );
}

export function selectedLocal() {
  const entry = deckLibraryStore.selectedEntry;
  return entry?.source === "local" ? entry.deck : undefined;
}

// Apply the file import limits. A practice deck may intentionally be short
// or contain repeated cards. The room still enforces its own deck rules.
export function parseDeck(input: IDeck): IDeck | null {
  const { deckName, main, extra = [], side = [] } = structuredClone(input);
  if (
    typeof deckName !== "string" ||
    !deckName.trim() ||
    deckName.length > 80 ||
    !Array.isArray(main) ||
    !main.length ||
    main.length > 60 ||
    !Array.isArray(extra) ||
    extra.length > 15 ||
    !Array.isArray(side) ||
    side.length > 15
  )
    return null;
  const zones = { main, extra, side };
  for (const zone of ["main", "extra", "side"] as const) {
    for (const code of zones[zone]) {
      if (!Number.isSafeInteger(code) || code <= 0 || code > 0xffffffff)
        return null;
      const { data, text } = fetchCard(code);
      if (
        !text.name ||
        !data.type ||
        isToken(data.type) ||
        (zone !== "side" && isExtraDeckCard(data.type) !== (zone === "extra"))
      )
        return null;
    }
  }
  return { deckName: deckName.trim(), main, extra, side };
}

export async function selectLocal(name: string) {
  if (!canSelect() || !deckStore.get(name)) return null;
  const id = localDeckId(name);
  // Await the editor transaction on every route. Selecting just the library
  // can return while its subscriber is still installing the same local draft.
  await deckDraftStore.select(id);
  if (deckDraftStore.state.entryId !== id) return null;
  return selectedLocal()?.deckName === name && canSelect()
    ? localDeck(name)
    : null;
}
