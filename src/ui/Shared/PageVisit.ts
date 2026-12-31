import { useEffect, useRef } from "react";

import { useConfig } from "@/config";
import { canCollect } from "@/infra/collection";
import { recordVisit } from "@/infra/visits";
import { routeSection } from "@/ui/Layout/routeVeil";

// The parent is keyed by the displayed section, independent of history state.
export function PageVisit({ section }: { section: string }) {
  const counted = useRef(false);
  const { diagnosticsUrl } = useConfig();
  useEffect(() => {
    if (!import.meta.env.PROD || !canCollect()) return;
    function report() {
      // Storage and delivery failures must never enter the diagnostic pipeline.
      void recordVisit(diagnosticsUrl).catch(() => undefined);
    }
    function activate() {
      if (counted.current) return;
      counted.current = true;
      report();
    }
    if ("prerendering" in document && document.prerendering)
      document.addEventListener("prerenderingchange", activate, { once: true });
    else activate();
    let restoration: number | undefined;
    function restore(event: PageTransitionEvent) {
      if (!event.persisted) return;
      // A multi-entry traversal can restore this document before popstate
      // selects a different section. That section counts itself on mount.
      restoration = window.setTimeout(() => {
        if (routeSection(location.pathname) === section) report();
      }, 0);
    }
    window.addEventListener("pageshow", restore);
    return () => {
      document.removeEventListener("prerenderingchange", activate);
      window.removeEventListener("pageshow", restore);
      window.clearTimeout(restoration);
    };
  }, [diagnosticsUrl, section]);
  return null;
}
