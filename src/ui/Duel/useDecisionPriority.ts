import { useLayoutEffect } from "react";

// Only one duel request owns the choice column. Readers opened before that
// request stay mounted so their contents and scroll position can be restored.
export function useDecisionPriority(request: object | number | undefined) {
  useLayoutEffect(() => {
    if (request === undefined) return;
    const root = document.documentElement;
    root.toggleAttribute("data-duel-decision", true);
    delete root.dataset.duelReader;
    return () => {
      delete root.dataset.duelDecision;
    };
  }, [request]);
}

export function isTouchDuel() {
  const root = document.documentElement;
  return (
    root.hasAttribute("data-duel-landscape") ||
    root.hasAttribute("data-duel-portrait")
  );
}

export function focusReader(reader: "history" | "chat" | "inspection-list") {
  const root = document.documentElement;
  const previous = root.dataset.duelReader;
  root.dataset.duelReader = reader;
  // A closed drawer can leave its name behind. An already visible chat
  // should toggle closed on the first tap, even after dismissing history.
  if (previous === reader || !isTouchDuel()) return false;
  return (
    (root.hasAttribute("data-duel-landscape") &&
      root.hasAttribute("data-duel-decision")) ||
    (!!previous &&
      !!document.querySelector(`.duel-${previous}.ant-drawer-open`))
  );
}
