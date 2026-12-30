import type { Container } from "@/container";
import { isCurrent } from "@/container/compat";
import { runDuelCleanup } from "@/stores/duelDialogs";
import { selectionFor } from "@/stores/duelSelection";

import { choosePlaceFor } from "./choosePlace";
import { countersFor } from "./counters";
import { createDecisions } from "./decisions";

export function captureRequest(container: Container) {
  const { scope } = container.context;
  const id = scope.generation;
  return () =>
    !container.conn.cancelled &&
    scope.generation === id &&
    isCurrent(container);
}

export function retireRequest(container: Container) {
  if (!isCurrent(container)) return;
  const { scope, matStore } = container.context;
  scope.generation++;
  if (!runDuelCleanup(() => matStore.clearPhaseCommands()))
    runDuelCleanup(() => matStore.activeActions.reset());
  runDuelCleanup(choosePlaceFor(container).resetPlacement);
  runDuelCleanup(countersFor(container).resetCounters);
  scope.use(createDecisions).resetDecisions();
  runDuelCleanup(() => selectionFor(container).reset());
  scope.version++;
}
