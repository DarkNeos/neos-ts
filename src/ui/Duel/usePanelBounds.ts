import { useLayoutEffect, useState } from "react";

// Portals mount independently of the board, sometimes after the opening render.
export function usePanelBounds(
  element: HTMLElement | null,
  property:
    | "--duel-player-edge"
    | "--duel-op-height"
    | "--duel-me-height"
    | "--duel-field-choice-height"
    | "--duel-notice-height"
    | "--duel-prompt-height",
) {
  useLayoutEffect(() => {
    if (!element) return;
    const style = document.documentElement.style;
    const resize = () => {
      // Ignore drag translations and entrance transforms when reserving space.
      const size =
        property === "--duel-player-edge"
          ? element.offsetTop + element.offsetHeight + 4
          : element.offsetHeight;
      const value = `${size}px`;
      if (style.getPropertyValue(property) === value) return;
      style.setProperty(property, value);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    window.addEventListener("resize", resize);
    resize();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
      style.removeProperty(property);
    };
  }, [element, property]);
}

// Card choices and counter payments share one field prompt at a time.
export function useFieldChoiceBounds() {
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  usePanelBounds(bar, "--duel-field-choice-height");
  return setBar;
}
