import { useLayoutEffect } from "react";

import { fitViewport } from "./viewportScale";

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
  duel = false,
}: AdaptiveViewportScaleOptions = {}) => {
  const root = document.documentElement;
  root.toggleAttribute("data-duel-landscape", duel);
  const visual = window.visualViewport;
  if (duel) {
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
    duel ? document.body.clientWidth : window.innerWidth,
    1,
  );
  const viewportHeight = Math.max(
    duel ? document.body.clientHeight : window.innerHeight,
    1,
  );
  const { rail, scale } = fitViewport(
    viewportWidth,
    viewportHeight,
    designWidth,
    designHeight,
    minScale,
    duel,
  );
  if (duel) root.style.setProperty("--duel-rail", `${rail}px`);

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
    const update = () =>
      setViewportScale({
        designWidth,
        designHeight,
        minScale,
        duel:
          duel &&
          landscape.matches &&
          (window.visualViewport?.height ?? window.innerHeight) <= 600,
      });
    let frame = 0;
    const scheduleUpdate = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };

    update();
    landscape.addEventListener("change", scheduleUpdate);
    const observer = new ResizeObserver(scheduleUpdate);
    if (duel) observer.observe(document.body);
    window.visualViewport?.addEventListener("scroll", scheduleUpdate);
    window.addEventListener("resize", scheduleUpdate);
    window.visualViewport?.addEventListener("resize", scheduleUpdate);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      landscape.removeEventListener("change", scheduleUpdate);
      document.documentElement.removeAttribute("data-duel-landscape");
      window.visualViewport?.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.visualViewport?.removeEventListener("resize", scheduleUpdate);
    };
  }, [designWidth, designHeight, minScale, duel]);
};
