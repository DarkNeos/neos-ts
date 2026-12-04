// Field coordinates leave room for the arc of a full hand above and below the mat.
export const DUEL_DESIGN_HEIGHT = 920;
const TOUCH_DUEL_DESIGN_HEIGHT = 960;

export function fitViewport(
  width: number,
  height: number,
  designWidth: number,
  designHeight: number,
  minScale: number,
  landscapeDuel: boolean,
) {
  const rail = landscapeDuel ? Math.min(240, width * 0.2) : 0;
  const scale = Math.min(
    1,
    (width - 2 * rail) / designWidth,
    height / (landscapeDuel ? TOUCH_DUEL_DESIGN_HEIGHT : designHeight),
  );
  return {
    rail,
    scale: Number(Math.max(landscapeDuel ? 0 : minScale, scale).toFixed(4)),
  };
}
