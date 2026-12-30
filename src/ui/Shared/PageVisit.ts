import { useEffect, useRef } from "react";

import { useConfig } from "@/config";
import { canCollect } from "@/infra/collection";
import { recordVisit } from "@/infra/visits";

// The parent is keyed by the displayed section, independent of history state.
export function PageVisit() {
  const counted = useRef(false);
  const { diagnosticsUrl } = useConfig();
  useEffect(() => {
    if (!import.meta.env.PROD || !canCollect()) return;
    function report() {
      // Storage and delivery failures must never enter the diagnostic pipeline.
      void recordVisit(diagnosticsUrl).catch(() => undefined);
    }
    if (!counted.current) {
      counted.current = true;
      report();
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) report();
    }
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [diagnosticsUrl]);
  return null;
}
