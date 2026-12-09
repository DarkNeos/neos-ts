// Field coordinates leave room for the arc of a full hand above and below the mat.
export const DUEL_DESIGN_HEIGHT = 920;
const RAIL_DUEL_DESIGN_HEIGHT = 960;
const MIN_RAIL_WIDTH = 108;

function sideRoom(width: number, height: number, designWidth: number) {
  const boardWidth =
    designWidth * Math.min(1, height / RAIL_DUEL_DESIGN_HEIGHT);
  const preferred = Math.max(MIN_RAIL_WIDTH, Math.min(240, width * 0.2));
  return Math.max(0, Math.min(preferred, (width - boardWidth) / 2));
}

export function needsDuelRail(
  width: number,
  height: number,
  spaceAboveControls: number,
  designWidth: number,
) {
  // 半尺寸的手卡约宽 44px。底部能放下这个尺寸的牌面时，保留居中提示。
  // 侧栏至少容纳两个 48px 按钮及其间距，不能为它挤小牌面。
  return (
    width > height &&
    spaceAboveControls <
      DUEL_DESIGN_HEIGHT * Math.min(0.5, width / designWidth) &&
    sideRoom(width, height, designWidth) >= MIN_RAIL_WIDTH
  );
}

export function fitViewport(
  width: number,
  height: number,
  designWidth: number,
  designHeight: number,
  minScale: number,
  landscapeDuel: boolean,
) {
  const rail = landscapeDuel ? sideRoom(width, height, designWidth) : 0;
  const scale = Math.min(
    1,
    (width - 2 * rail) / designWidth,
    height / (landscapeDuel ? RAIL_DUEL_DESIGN_HEIGHT : designHeight),
  );
  return {
    rail,
    scale: Number(Math.max(landscapeDuel ? 0 : minScale, scale).toFixed(4)),
  };
}
