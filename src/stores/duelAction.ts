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

export function createActionEvents() {
  const actions = new EventTarget();

  /** Subscribe only to accepted business inputs. No answers or card data are retained. */
  function onDuelAction(listener: (action: DuelAction) => void) {
    const handle = (event: Event) =>
      listener((event as CustomEvent<DuelAction>).detail);
    actions.addEventListener("action", handle);
    return () => actions.removeEventListener("action", handle);
  }

  function notifyDuelAction(
    kind: DuelAction["kind"],
    initiator: DuelActionInitiator,
    stage: DuelAction["stage"] = "submit",
  ) {
    const detail: DuelAction = Object.freeze({ kind, initiator, stage });
    actions.dispatchEvent(new CustomEvent("action", { detail }));
  }

  /** A sent answer is final even if a presentation adapter fails while closing. */
  function finishDuelAction(
    kind: DuelAction["kind"],
    initiator: DuelActionInitiator,
    close: () => void,
  ) {
    try {
      close();
    } catch {
      console.warn("Could not clear the completed duel prompt");
    }
    notifyDuelAction(kind, initiator);
    return true;
  }
  return { onDuelAction, notifyDuelAction, finishDuelAction };
}
export const uiEvents = createActionEvents();
export const { onDuelAction, notifyDuelAction, finishDuelAction } = uiEvents;
