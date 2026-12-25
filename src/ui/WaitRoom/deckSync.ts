export interface WaitingDeckShape {
  readonly deckName: string;
  readonly main: readonly number[];
  readonly extra: readonly number[];
  readonly side: readonly number[];
}

export type WaitingDeckAction = "upload" | "cancel-ready" | "idle";

/** Seat, name and all three zones identify the deck sitting in a waiting room. */
export function waitingDeckKey(seat: number, deck: WaitingDeckShape): string {
  return JSON.stringify([
    seat,
    deck.deckName,
    deck.main,
    deck.extra,
    deck.side,
  ]);
}

/**
 * Decide what a joined seat must do after its selected deck or its readiness
 * changes. An unknown previous upload must not withdraw readiness by itself.
 */
export function waitingDeckAction({
  uploaded,
  current,
  ready,
  notReady,
}: {
  uploaded: string | undefined;
  current: string;
  ready: boolean;
  notReady: boolean;
}): WaitingDeckAction {
  if (uploaded === current) return "idle";
  if (notReady) return "upload";
  if (ready && uploaded !== undefined) return "cancel-ready";
  return "idle";
}
