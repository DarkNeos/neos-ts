// Field coordinates leave room for the arc of a full hand above and below the mat.
export const DUEL_DESIGN_HEIGHT = 920;
export const FULL_HAND_DESIGN_HEIGHT = 960;

// Hand gap (4), action (44 + 4), separate chain (60 + 4) and toolbar (40).
export const PORTRAIT_STACKED_SPACE = 156;

export type ViewportLayout =
  | "desktopDuel"
  | "default"
  | "landscapeDuel"
  | "portraitDuel";

export function fitViewport(
  width: number,
  height: number,
  designWidth: number,
  designHeight: number,
  minScale: number,
  layout: ViewportLayout,
  bottomInset = 0,
) {
  if (layout === "desktopDuel") {
    // Match CardModal's drawer breakpoints. The chain and life panels
    // are narrower. Keep the same gutter when the inspector closes.
    const inspector =
      width >= 1200 ? Math.min(280, width * 0.22) : Math.max(164, width * 0.19);
    const uiScale = Math.max(1, Math.min(width / 1536, height / 864));
    const rail = (inspector + 16) * uiScale;
    // Allow the full hand arc, including the depth of the outer cards.
    const scale = Math.min(
      (width - 2 * rail) / designWidth,
      height / FULL_HAND_DESIGN_HEIGHT,
    );
    return {
      rail,
      uiScale,
      offsetY: 0,
      scale: Number(Math.max(minScale, scale).toFixed(4)),
    };
  }
  // Reserve a readable column on narrow phones, without squeezing a square board.
  const rail =
    layout === "landscapeDuel"
      ? Math.min(240, width * 0.28, Math.max(156, width * 0.2))
      : 0;
  // Portrait phones need less horizontal margin beyond the tilted stacks.
  // Keep a fixed budget for life + a dock above, and actions + toolbar below.
  // Even a one-frame change in either budget moves the player's tap target.
  const portrait = layout === "portraitDuel";
  const fieldWidth = portrait ? 960 : designWidth;
  const top = portrait ? Math.min(200, height * 0.32, 104 + height * 0.1) : 0;
  // 4px hand gap + 44px action + 4px gap + 40px tools + 8px inset.
  // Above 920px the 18% budget also fits a separate 64px chain row.
  const bottom = portrait
    ? Math.min(176, Math.max(100, height * 0.18)) + Math.max(0, bottomInset - 8)
    : 0;
  const availableHeight = Math.max(1, height - top - bottom);
  const scale = Math.min(
    1,
    (width - 2 * rail) / fieldWidth,
    availableHeight /
      (layout === "default" ? designHeight : FULL_HAND_DESIGN_HEIGHT),
  );
  const fittedScale = Number(
    Math.max(layout === "default" ? minScale : 0, scale).toFixed(4),
  );
  // A width-limited field can leave a large gap above the actions. Give
  // the unused space to the reader, keeping room for even a stacked menu.
  let offsetY = (top - bottom) / 2;
  if (portrait) {
    const gap = (height - FULL_HAND_DESIGN_HEIGHT * fittedScale) / 2;
    offsetY = Math.max(
      offsetY,
      gap - Math.max(8, bottomInset) - PORTRAIT_STACKED_SPACE,
    );
  }
  return { rail, uiScale: 1, offsetY, scale: fittedScale };
}

// Fit the live target rows below a centered picker. Row coordinates are in
// mat units relative to its center, while the free interval is in CSS pixels.
export function fitTargetRows(
  first: number,
  last: number,
  start: number,
  end: number,
  scale: number,
) {
  const fitted = Math.min(scale, (end - start) / (last - first));
  // Offer the full field instead of shrinking a 120-unit row below 24px.
  if (fitted < Math.min(scale, 24 / 120)) return null;
  return {
    zoom: fitted / scale,
    offset: (start - first * fitted) / scale,
  };
}
