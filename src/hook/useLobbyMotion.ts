import { useSyncExternalStore } from "react";
import { useSnapshot } from "valtio";

import { settingStore } from "@/stores/settingStore";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const subscribe = (listener: () => void) => {
  reducedMotion.addEventListener("change", listener);
  return () => reducedMotion.removeEventListener("change", listener);
};
const isReduced = () => reducedMotion.matches;

export function useLobbyMotion() {
  const reduced = useSyncExternalStore(subscribe, isReduced);
  const { enabled } = useSnapshot(settingStore.animation);
  return enabled && !reduced;
}
