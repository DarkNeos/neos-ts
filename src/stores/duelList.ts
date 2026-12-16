import { proxy } from "valtio";

import type { DuelActionInitiator } from "./duelAction.ts";
import type { DuelChoice } from "./duelChoice.ts";

export type ListRequest = NonNullable<ReturnType<DuelChoice<number[]>["open"]>>;

/** The server identifies choices by response value, even when labels repeat. */
export function toggleOption(
  selected: readonly number[],
  response: number,
  count: number,
) {
  if (selected.includes(response))
    return selected.filter((item) => item !== response);
  return count === 1 ? [response] : [...selected, response];
}

/** Both the dialog and the bridge edit this request's ordered responses. */
export function createDuelList(request: ListRequest, count: number) {
  const list = proxy({
    count,
    selected: [] as number[],
    toggle(response: number, initiator: DuelActionInitiator = "human") {
      if (!request.current()) return false;
      list.selected = toggleOption(list.selected, response, count);
      request.edited(initiator);
      return true;
    },
    clear() {
      if (!request.current() || !list.selected.length) return;
      list.selected = [];
      request.edited("human");
    },
  });
  return list;
}

export type DuelList = ReturnType<typeof createDuelList>;
