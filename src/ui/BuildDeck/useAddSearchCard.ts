import type { CardMeta } from "@/api";
import { useFeedback } from "@/ui/controls";
import type { Type } from "@/ui/Shared/DeckZone";

import { editDeckStore } from "./store";

/** Mouse shortcuts and the touch inspector add one copy under the same rules. */
export function useAddSearchCard() {
  const { message } = useFeedback();
  return (card: CardMeta, zone: Type) => {
    const { result, reason } = editDeckStore.canAdd(card, zone, "search");
    if (result) editDeckStore.add(zone, card);
    else message.error(reason);
    return result;
  };
}
