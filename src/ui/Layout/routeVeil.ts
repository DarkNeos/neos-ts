import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigation } from "react-router-dom";

/** First path segment: sub-routes of one page never replay the transition. */
export const routeSection = (pathname: string) =>
  pathname.split("/").filter(Boolean)[0] ?? "";

const motionAllowed = () =>
  document.documentElement.dataset.neosAnimation !== "disabled" &&
  !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Halves meet over the current page while the next route loads. */
const VEIL_CLOSE_MS = 340;
/** Beat on the closed veil before it parts. */
const VEIL_HOLD_MS = 90;
/** Halves part over the new page. */
const VEIL_OPEN_MS = 560;
/** The next page was ready at once: close and open in one motion. */
const VEIL_CUT_MS = 860;

/** Page reveals wait for the first-load shutter. */
const ENTRANCE_REVEAL_S = 0.74;
/** Page reveals under a cut veil. */
const CUT_REVEAL_S = 0.2;
/** Page reveals start this long after an opening veil begins to part. */
const OPEN_REVEAL_LEAD_S = 0.12;

export type VeilPhase = "closing" | "opening" | "cut";

export interface RouteVeil {
  id: number;
  phase: VeilPhase;
  startedAt: number;
  /** Time the opening waits for the closing to finish, in ms. */
  delayMs: number;
}

const remainingClose = (veil: RouteVeil) =>
  Math.max(0, VEIL_CLOSE_MS - (performance.now() - veil.startedAt)) +
  VEIL_HOLD_MS;

/**
 * Drives the page-to-page veil. Closes over the current page as soon as the
 * router starts loading another section, then parts once the new page has
 * committed. When the next page commits without a loading phase, the veil
 * covers it before the first paint and plays the full close/open in one go.
 */
export function useRouteVeil(pathname: string, entranceVisible: boolean) {
  const navigation = useNavigation();
  const section = routeSection(pathname);
  const pending =
    navigation.state === "loading"
      ? routeSection(navigation.location.pathname)
      : null;

  const [veil, setVeilState] = useState<RouteVeil | null>(null);
  const veilRef = useRef(veil);
  const setVeil = (next: RouteVeil | null) => {
    veilRef.current = next;
    setVeilState(next);
  };
  const [revealBase, setRevealBase] = useState(
    entranceVisible ? ENTRANCE_REVEAL_S : CUT_REVEAL_S,
  );

  // Another section is loading: close over the page still on screen.
  useEffect(() => {
    if (pending === null || pending === section) return;
    if (entranceVisible || !motionAllowed()) return;
    if (veilRef.current?.phase === "closing") return;
    const now = performance.now();
    setVeil({ id: now, phase: "closing", startedAt: now, delayMs: 0 });
  }, [pending, section]);

  // New section committed. Layout effect, so it is never painted uncovered.
  const previousSection = useRef(section);
  useLayoutEffect(() => {
    if (previousSection.current === section) return;
    previousSection.current = section;
    if (entranceVisible || !motionAllowed()) {
      setVeil(null);
      setRevealBase(entranceVisible ? ENTRANCE_REVEAL_S : 0);
      return;
    }
    const current = veilRef.current;
    if (current?.phase === "closing") {
      const delayMs = remainingClose(current);
      setVeil({ ...current, phase: "opening", delayMs });
      setRevealBase(delayMs / 1000 + OPEN_REVEAL_LEAD_S);
    } else {
      const now = performance.now();
      setVeil({ id: now, phase: "cut", startedAt: now, delayMs: 0 });
      setRevealBase(CUT_REVEAL_S);
    }
  }, [section]);

  // Navigation abandoned or redirected to the same section: reopen in place.
  useEffect(() => {
    if (navigation.state !== "idle") return;
    const current = veilRef.current;
    if (current?.phase !== "closing") return;
    setVeil({ ...current, phase: "opening", delayMs: remainingClose(current) });
  }, [navigation.state]);

  // Retire the veil once it has fully parted.
  useEffect(() => {
    if (!veil || veil.phase === "closing") return;
    const total =
      veil.phase === "cut" ? VEIL_CUT_MS : veil.delayMs + VEIL_OPEN_MS;
    const timeout = window.setTimeout(() => {
      if (veilRef.current?.id === veil.id) setVeil(null);
    }, total + 40);
    return () => window.clearTimeout(timeout);
  }, [veil]);

  return { veil, revealBase };
}
