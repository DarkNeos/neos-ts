import type { CardData } from "@/api";
import { isLinkMonster, isMonster } from "@/common";

// SQLite stores Link arrows in the DEF column. Use the same monster
// classification for deck search and the current on-field values.
export function monsterStats(data: CardData) {
  const type = data.type ?? 0;
  if (!isMonster(type)) return {};
  return isLinkMonster(type)
    ? { attack: data.atk }
    : { attack: data.atk, defense: data.def };
}
