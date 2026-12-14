import { useLayoutEffect } from "react";

import {
  DUEL_CONTROLS_RESIZED,
  fitViewport,
  TOUCH_DUEL_DESIGN_HEIGHT,
  type ViewportLayout,
} from "./viewportScale";

const DESIGN_WIDTH = 1000;
const DESIGN_HEIGHT = 620;
const MIN_SCALE = 0.3;

export interface AdaptiveViewportScaleOptions {
  designWidth?: number;
  designHeight?: number;
  minScale?: number;
  duel?: boolean;
}

const setViewportScale = ({
  designWidth = DESIGN_WIDTH,
  designHeight = DESIGN_HEIGHT,
  minScale = MIN_SCALE,
  layout,
}: Pick<
  AdaptiveViewportScaleOptions,
  "designWidth" | "designHeight" | "minScale"
> & {
  layout: ViewportLayout;
}) => {
  const landscapeDuel = layout === "landscapeDuel";
  const root = document.documentElement;
  root.toggleAttribute("data-duel-landscape", landscapeDuel);
  root.toggleAttribute("data-duel-portrait", layout === "portraitDuel");
  const visual = window.visualViewport;
  if (landscapeDuel) {
    root.style.setProperty(
      "--duel-visible-height",
      `${visual?.height ?? window.innerHeight}px`,
    );
    root.style.setProperty(
      "--duel-visible-width",
      `${visual?.width ?? window.innerWidth}px`,
    );
    root.style.setProperty("--duel-offset-x", `${visual?.offsetLeft ?? 0}px`);
    root.style.setProperty("--duel-offset-y", `${visual?.offsetTop ?? 0}px`);
  }
  const viewportWidth = Math.max(
    landscapeDuel ? document.body.clientWidth : window.innerWidth,
    1,
  );
  const viewportHeight = Math.max(
    landscapeDuel ? document.body.clientHeight : window.innerHeight,
    1,
  );
  const controlsTop = root.style.getPropertyValue("--duel-controls-top");
  // A docked choice moves the inspector to the other side of the board.
  const players =
    parseFloat(root.style.getPropertyValue("--duel-player-edge")) || 0;
  const prompt =
    parseFloat(root.style.getPropertyValue("--duel-prompt-height")) || 0;
  // A field action occupies the lower rail rather than the modal dock.
  const inField = root.hasAttribute("data-duel-decision") && !prompt;
  const { rail, scale, offsetY } = fitViewport(
    viewportWidth,
    viewportHeight,
    designWidth,
    designHeight,
    minScale,
    layout,
    controlsTop ? parseFloat(controlsTop) : viewportHeight,
    players + (prompt || (inField ? 0 : 88)) + 6,
    prompt ? "dock" : inField ? "field" : undefined,
    inField && root.hasAttribute("data-duel-inspecting"),
  );
  if (layout === "portraitDuel") {
    root.style.setProperty("--duel-board-offset-y", `${offsetY}px`);
    root.style.setProperty(
      "--duel-scaled-height",
      `${TOUCH_DUEL_DESIGN_HEIGHT * scale}px`,
    );
  }
  if (landscapeDuel) {
    // A height-limited board leaves additional room to either side.
    const free = (viewportWidth - designWidth * scale) / 2 - 4;
    root.style.setProperty(
      "--duel-rail",
      `${Math.max(rail, Math.min(300, free))}px`,
    );
  }

  root.style.setProperty("--neos-adaptive-scale", `${scale}`);
  root.style.setProperty("--neos-adaptive-width", `${viewportWidth / scale}px`);
  root.style.setProperty(
    "--neos-adaptive-height",
    `${viewportHeight / scale}px`,
  );
};

export const useAdaptiveViewportScale = (
  options?: AdaptiveViewportScaleOptions,
) => {
  const designWidth = options?.designWidth;
  const designHeight = options?.designHeight;
  const minScale = options?.minScale;
  const duel = options?.duel;

  useLayoutEffect(() => {
    const landscape = window.matchMedia(
      "(orientation: landscape) and (any-pointer: coarse)",
    );
    const portrait = window.matchMedia(
      "(max-width: 600px) and (orientation: portrait) and (any-pointer: coarse)",
    );
    const update = () => {
      let layout: ViewportLayout = "default";
      if (duel && portrait.matches) layout = "portraitDuel";
      if (
        duel &&
        landscape.matches &&
        (window.visualViewport?.height ?? window.innerHeight) <= 600
      )
        layout = "landscapeDuel";
      setViewportScale({ designWidth, designHeight, minScale, layout });
    };
    let frame = 0;
    const scheduleUpdate = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };

    update();
    if (duel) window.addEventListener(DUEL_CONTROLS_RESIZED, scheduleUpdate);
    portrait.addEventListener("change", scheduleUpdate);
    landscape.addEventListener("change", scheduleUpdate);
    const observer = new ResizeObserver(scheduleUpdate);
    if (duel) observer.observe(document.body);
    window.visualViewport?.addEventListener("scroll", scheduleUpdate);
    window.addEventListener("resize", scheduleUpdate);
    window.visualViewport?.addEventListener("resize", scheduleUpdate);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener(DUEL_CONTROLS_RESIZED, scheduleUpdate);
      document.documentElement.style.removeProperty("--duel-board-offset-y");
      portrait.removeEventListener("change", scheduleUpdate);
      landscape.removeEventListener("change", scheduleUpdate);
      document.documentElement.style.removeProperty("--duel-scaled-height");
      document.documentElement.removeAttribute("data-duel-reader");
      document.documentElement.removeAttribute("data-duel-landscape");
      document.documentElement.removeAttribute("data-duel-portrait");
      window.visualViewport?.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.visualViewport?.removeEventListener("resize", scheduleUpdate);
    };
  }, [designWidth, designHeight, minScale, duel]);
};
