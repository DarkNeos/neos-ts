// Field coordinates leave room for the arc of a full hand above and below the mat.
export const DUEL_DESIGN_HEIGHT = 920;
export const TOUCH_DUEL_DESIGN_HEIGHT = 960;

export type ViewportLayout = "default" | "landscapeDuel" | "portraitDuel";

export function fitViewport(
  width: number,
  height: number,
  designWidth: number,
  designHeight: number,
  minScale: number,
  layout: ViewportLayout,
) {
  const rail = layout === "landscapeDuel" ? Math.min(240, width * 0.2) : 0;
  // Reserve at least 140px on each end for inspection and the wrapped toolbar.
  const availableHeight =
    layout === "portraitDuel" ? Math.max(1, height - 280) : height;
  const scale = Math.min(
    1,
    (width - 2 * rail) / designWidth,
    availableHeight /
      (layout === "default" ? designHeight : TOUCH_DUEL_DESIGN_HEIGHT),
  );
  return {
    rail,
    scale: Number(
      Math.max(layout === "default" ? minScale : 0, scale).toFixed(4),
    ),
  };
}
