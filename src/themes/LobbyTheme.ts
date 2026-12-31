import { type ComponentType, createElement } from "react";

type Slot = "backdrop" | "home" | "match" | "build";
export type LobbyTheme = Partial<Record<Slot, ComponentType>>;

export function createLobbyDecoration(theme: LobbyTheme) {
  return function LobbyDecoration({ slot }: { slot: Slot }) {
    const Artwork = theme[slot];
    if (!Artwork) return null;

    return createElement(
      "span",
      {
        "data-theme-slot": slot,
        "aria-hidden": true,
        inert: "",
        style: {
          display: "contents",
          pointerEvents: "none",
          userSelect: "none",
        },
      },
      createElement(Artwork),
    );
  };
}
