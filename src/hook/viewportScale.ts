// Field coordinates leave room for the arc of a full hand above and below the mat.
export const DUEL_DESIGN_HEIGHT = 920;
export const TOUCH_DUEL_DESIGN_HEIGHT = 960;

export const DUEL_CONTROLS_RESIZED = "neos:duel-controls-resized";
// Includes the outer inset, fixed heading or close button, and a scrollable row.
const INSPECTION_SPACE = 104;

export type ViewportLayout = "default" | "landscapeDuel" | "portraitDuel";

export function fitViewport(
  width: number,
  height: number,
  designWidth: number,
  designHeight: number,
  minScale: number,
  layout: ViewportLayout,
  controlsTop = height,
  upperSpace = INSPECTION_SPACE,
) {
  // Reserve a readable column on narrow phones, without squeezing a square board.
  const rail =
    layout === "landscapeDuel"
      ? Math.min(240, width * 0.28, Math.max(156, width * 0.2))
      : 0;
  const bottom = Math.min(height, controlsTop);
  const availableHeight =
    layout === "portraitDuel"
      ? Math.max(1, bottom - upperSpace - INSPECTION_SPACE)
      : height;
  const scale = Math.min(
    1,
    (width - 2 * rail) / designWidth,
    availableHeight /
      (layout === "default" ? designHeight : TOUCH_DUEL_DESIGN_HEIGHT),
  );
  const halfBoard = (TOUCH_DUEL_DESIGN_HEIGHT * scale) / 2;
  return {
    rail,
    offsetY:
      layout === "portraitDuel"
        ? Math.max(
            upperSpace + halfBoard,
            Math.min(height / 2, bottom - INSPECTION_SPACE - halfBoard),
          ) -
          height / 2
        : 0,
    scale: Number(
      Math.max(layout === "default" ? minScale : 0, scale).toFixed(4),
    ),
  };
}
