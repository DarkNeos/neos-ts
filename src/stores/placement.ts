import type { DuelActionInitiator } from "./duelAction.ts";
import type { DuelChoice } from "./duelChoice.ts";

export interface Slot {
  controller: number;
  zone: number;
  sequence: number;
}

export function openPlacement<T extends Slot>(
  choice: DuelChoice<T[]>,
  places: readonly T[],
  selected: T[],
  count: number,
  monsterZone: number,
  cancel: T | undefined,
  adapter: { eligible(): boolean; respond(places: T[]): boolean },
) {
  const request = choice.open({ ...adapter, kind: "place" })!;
  function available(place: T) {
    return (
      request.editable() &&
      !selected.some(
        (item) =>
          item.zone === place.zone &&
          (item.controller === place.controller
            ? item.sequence === place.sequence
            : item.zone === monsterZone &&
              item.sequence >= 5 &&
              place.sequence >= 5 &&
              item.sequence + place.sequence === 11),
      )
    );
  }
  return {
    current: request.current,
    result: request.result,
    cancelPlacement: cancel
      ? (initiator: DuelActionInitiator = "human") =>
          request.submit([cancel], initiator)
      : undefined,
    // Each board slot holds only the operation belonging to its advertised place.
    candidates: places.map((place) => ({
      response: place,
      local: () => selected.length + 1 < count,
      available: () => available(place),
      pick(initiator: DuelActionInitiator = "human") {
        if (!available(place)) return false;
        if (selected.length + 1 >= count)
          return request.submit([...selected, place], initiator);
        selected.push(place);
        request.edited(initiator);
        return true;
      },
    })),
  };
}
