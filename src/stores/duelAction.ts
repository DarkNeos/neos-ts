/** Who performed this input, independent of the current player or controller. */
export type DuelActionInitiator = "human" | "agent";
export type SelectionKind = "chain" | "card" | "tribute" | "sum" | "toggle";
export type ChoiceKind =
  | "yesNo"
  | "option"
  | "position"
  | "counter"
  | "sort"
  | "announce"
  | "confirm";
export type DialogKind = SelectionKind | ChoiceKind;

export interface DuelAction {
  readonly initiator: DuelActionInitiator;
  readonly kind: "idle" | "battle" | "place" | DialogKind;
  readonly stage: "edit" | "submit";
}

const actions = new EventTarget();

/** Subscribe only to accepted business inputs. No answers or card data are retained. */
export function onDuelAction(listener: (action: DuelAction) => void) {
  const handle = (event: Event) =>
    listener((event as CustomEvent<DuelAction>).detail);
  actions.addEventListener("action", handle);
  return () => actions.removeEventListener("action", handle);
}

export function notifyDuelAction(
  kind: DuelAction["kind"],
  initiator: DuelActionInitiator,
  stage: DuelAction["stage"] = "submit",
) {
  const detail: DuelAction = Object.freeze({ kind, initiator, stage });
  actions.dispatchEvent(new CustomEvent("action", { detail }));
}
