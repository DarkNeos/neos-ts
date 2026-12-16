import type { CardData } from "@/api";
import { isLinkMonster, isMonster } from "@/common";

// The DEF column holds Link arrows.
export function monsterStats(data: CardData) {
  const type = data.type ?? 0;
  if (!isMonster(type)) return {};
  return isLinkMonster(type)
    ? { attack: data.atk }
    : { attack: data.atk, defense: data.def };
}
