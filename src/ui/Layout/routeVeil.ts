import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigation, useOutlet } from "react-router-dom";

import { useLobbyMotion } from "@/hook/useLobbyMotion";

const routeSection = (pathname: string) => pathname.split("/")[1];
const lobbySections = new Set(["", "match", "build"]);
const CLOSE_MS = 340;
const HOLD_MS = 90;
const OPEN_MS = 560;

interface RouteVeil {
  phase: "closing" | "covered" | "opening";
  closedAt: number;
}

export function useRouteVeil(
  pathname: string,
  locationKey: string,
  entranceVisible: boolean,
) {
  const outlet = useOutlet();
  const navigation = useNavigation();
  const section = routeSection(pathname);
  const loading =
    navigation.state === "loading" &&
    routeSection(navigation.location.pathname) !== section;
  const motion = useLobbyMotion();
  const previousSection = useRef(section);
  const [veil, setVeil] = useState<RouteVeil | null>(null);
  const [revealBase, setRevealBase] = useState(entranceVisible ? 0.74 : 0.2);

  const [presentedSection, setPresentedSection] = useState(section);
  const lastOutlet = useRef({ outlet, locationKey });
  // Live sessions must mount immediately. Lobby sections can retain their
  // previous view while the router commits a ready destination behind it.
  const holdOutlet =
    motion &&
    presentedSection !== section &&
    lobbySections.has(section) &&
    lobbySections.has(presentedSection);
  useLayoutEffect(() => {
    if (!holdOutlet) {
      lastOutlet.current = { outlet, locationKey };
      setPresentedSection(section);
    }
  }, [holdOutlet, outlet, locationKey, section]);

  useLayoutEffect(() => {
    const committed = previousSection.current !== section;
    previousSection.current = section;
    if (!motion) {
      setVeil(null);
      setRevealBase(0);
    } else if (loading || committed) {
      const now = performance.now();
      // Reuse the current close when a loader commits or its target changes.
      const close: RouteVeil =
        veil && veil.phase !== "opening"
          ? veil
          : {
              phase: entranceVisible ? "covered" : "closing",
              closedAt: now + (entranceVisible ? 0 : CLOSE_MS),
            };
      setVeil(close);
      if (committed) {
        setRevealBase(
          (Math.max(0, close.closedAt - now) + HOLD_MS) / 1000 + 0.12,
        );
      }
    }
  }, [section, loading, motion, entranceVisible, veil]);

  // Both the remaining travel and the pending route must finish before opening.
  useEffect(() => {
    if (!veil || loading) return;
    const opening = veil.phase === "opening";
    const wait = opening
      ? OPEN_MS
      : Math.max(0, veil.closedAt - performance.now()) + HOLD_MS;
    const timer = window.setTimeout(() => {
      if (!opening && holdOutlet) {
        setPresentedSection(section);
        setRevealBase(0.12);
      }
      setVeil(opening ? null : { ...veil, phase: "opening" });
    }, wait);
    return () => window.clearTimeout(timer);
  }, [loading, veil, section, holdOutlet]);

  return {
    outletSection: holdOutlet ? presentedSection : section,
    outlet: holdOutlet ? lastOutlet.current.outlet : outlet,
    locationKey: holdOutlet ? lastOutlet.current.locationKey : locationKey,
    phase: veil?.phase ?? "idle",
    revealBase,
    closeMs: CLOSE_MS,
    openMs: OPEN_MS,
  };
}
