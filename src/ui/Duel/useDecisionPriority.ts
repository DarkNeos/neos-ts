import { useLayoutEffect } from "react";

// Only one duel request owns the choice column. Readers opened before that
// request stay mounted so their contents and scroll position can be restored.
export function useDecisionPriority(request: object | number | undefined) {
  useLayoutEffect(() => {
    if (request === undefined) return;
    const root = document.documentElement;
    root.dataset.duelDecision = "choice";
    return () => {
      delete root.dataset.duelDecision;
    };
  }, [request]);
}

export function focusReader(reader: "history" | "chat" | "inspection-list") {
  const root = document.documentElement;
  const previous = root.dataset.duelDecision;
  if (previous) root.dataset.duelDecision = reader;
  return (
    root.hasAttribute("data-duel-landscape") &&
    !!previous &&
    previous !== reader
  );
}
