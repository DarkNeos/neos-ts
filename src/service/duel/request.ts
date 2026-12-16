import type { Container } from "@/container";
import { currentUIContainer } from "@/container/compat";
import {
  markDuelPromptChange,
  registerDuelDialogReset,
  runDuelCleanup,
} from "@/stores/duelDialogs";
import { duelSelection } from "@/stores/duelSelection";

import { resetPlacement } from "./choosePlace";
import { resetCounters } from "./counters";
import { resetDecisions } from "./decisions";

let generation = 0;
registerDuelDialogReset(() => {
  generation++;
});

/** Capture the owner before presentation or asynchronous card lookup. */
export function captureRequest(container: Container) {
  const id = generation;
  const owner = currentUIContainer();
  return () =>
    !container.conn.cancelled &&
    generation === id &&
    (!owner || owner === container) &&
    currentUIContainer() === owner;
}

export function retireRequest(container: Container) {
  if (currentUIContainer() !== container) return;
  generation++;
  const { matStore } = container.context;
  if (!runDuelCleanup(() => matStore.clearPhaseCommands()))
    runDuelCleanup(() => matStore.activeActions.reset());
  runDuelCleanup(resetPlacement);
  runDuelCleanup(resetCounters);
  resetDecisions();
  runDuelCleanup(() => duelSelection.reset());
  // Release the retiring selection’s hints before changing their owner.
  markDuelPromptChange();
}
