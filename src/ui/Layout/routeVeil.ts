import {
  type TransitionEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useNavigation, useOutlet } from "react-router-dom";

export const routeSection = (pathname: string) => pathname.split("/")[1];
const lobbySections = new Set(["", "match", "build"]);
export const isLobbyPage = (path: string) =>
  lobbySections.has(routeSection(path));
export const ENTRANCE_HOLD_MS = 340;
const CLOSE_MS = 240;
const HOLD_MS = 48;
const OPEN_MS = 360;
const REVEAL_MS = 40;

type Phase = "idle" | "closing" | "covered" | "opening";

function afterTravel(phase: Phase): Phase {
  if (phase === "closing") return "covered";
  if (phase === "opening") return "idle";
  return phase;
}

export function useRouteVeil(
  pathname: string,
  locationKey: string,
  entranceVisible: boolean,
  motionEnabled: boolean,
) {
  const outlet = useOutlet();
  const navigation = useNavigation();
  const section = routeSection(pathname);
  const loading =
    navigation.state === "loading" &&
    routeSection(navigation.location.pathname) !== section;
  const motion =
    motionEnabled &&
    isLobbyPage(pathname) &&
    (navigation.state !== "loading" ||
      isLobbyPage(navigation.location.pathname));
  const [phase, setPhase] = useState<Phase>("idle");
  const [revealBase, setRevealBase] = useState(
    entranceVisible ? ENTRANCE_HOLD_MS / 1000 : 0,
  );

  const [presentedSection, setPresentedSection] = useState(section);
  const lastOutlet = useRef({ outlet, locationKey });
  // Live sessions must mount immediately. Lobby sections can retain their
  // previous view while the router commits a ready destination behind it.
  const holdOutlet =
    motion &&
    presentedSection !== section &&
    lobbySections.has(presentedSection);
  useLayoutEffect(() => {
    if (!holdOutlet) {
      lastOutlet.current = { outlet, locationKey };
      setPresentedSection(section);
    }
  }, [holdOutlet, outlet, locationKey, section]);

  useLayoutEffect(() => {
    if (!motion) {
      setPhase("idle");
      setRevealBase(0);
    } else if (loading || holdOutlet) {
      // Reuse the current close when a loader commits or its target changes.
      setPhase((current) => {
        if (current === "covered" || current === "closing") return current;
        return entranceVisible ? "covered" : "closing";
      });
    }
  }, [loading, motion, entranceVisible, holdOutlet]);

  // Mounting the editor can occupy a frame. Follow the actual pane instead of
  // counting that work as part of its travel. Both halves move together.
  function onTransitionEnd(event: TransitionEvent<HTMLDivElement>) {
    if (
      event.target === event.currentTarget &&
      event.propertyName === "transform" &&
      event.nativeEvent.pseudoElement === "::before"
    ) {
      setPhase(afterTravel);
    }
  }

  useEffect(() => {
    if (phase !== "closing" && phase !== "opening") return;
    // Some browsers drop transitionend when travel is interrupted.
    const duration = phase === "closing" ? CLOSE_MS : OPEN_MS;
    const timer = window.setTimeout(
      () => setPhase(afterTravel),
      duration + 120,
    );
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== "covered" || loading) return;
    const timer = window.setTimeout(() => {
      if (holdOutlet) {
        setPresentedSection(section);
        setRevealBase(REVEAL_MS / 1000);
      }
      setPhase("opening");
    }, HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [loading, phase, section, holdOutlet]);

  return {
    outletSection: holdOutlet ? presentedSection : section,
    outlet: holdOutlet ? lastOutlet.current.outlet : outlet,
    locationKey: holdOutlet ? lastOutlet.current.locationKey : locationKey,
    phase,
    onTransitionEnd,
    revealBase,
    closeMs: CLOSE_MS,
    openMs: OPEN_MS,
  };
}
