export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function intersection(a: Rect, b: Rect) {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.right, b.right);
  const bottom = Math.min(a.bottom, b.bottom);
  return left < right && top < bottom
    ? { left, top, right, bottom }
    : undefined;
}

// WebKit pans the fixed layer when the keyboard appears. Client rects
// then have a different origin from the coordinates of its children.
export function inLayer(rect: Rect, origin: Pick<Rect, "top" | "left">): Rect {
  return {
    left: rect.left - origin.left,
    right: rect.right - origin.left,
    top: rect.top - origin.top,
    bottom: rect.bottom - origin.top,
  };
}

const clamp = (n: number, low: number, high: number) =>
  Math.max(low, Math.min(n, high));

/** All measurements are in unscaled CSS pixels, including Safari's viewport offset. */
export function placeCallout(
  screen: Rect,
  { width, height }: { width: number; height: number },
  target?: Rect,
  destination?: Rect,
) {
  const margin = 12;
  const gap = 18;
  const x = (left: number) =>
    clamp(left, screen.left + margin, screen.right - width - margin);
  const y = (top: number) =>
    clamp(top, screen.top + margin, screen.bottom - height - margin);
  if (!target)
    return {
      left: x((screen.left + screen.right - width) / 2),
      top: y(screen.bottom),
      arrow: undefined,
    };
  const cx = (target.left + target.right) / 2;
  const cy = (target.top + target.bottom) / 2;
  const left = x(cx - width / 2);
  const top = y(cy - height / 2);
  const candidates = [
    { left: x(target.right + gap), top, edge: "left" },
    { left: x(target.left - gap - width), top, edge: "right" },
    { left, top: y(target.top - gap - height), edge: "bottom" },
    { left, top: y(target.bottom + gap), edge: "top" },
  ];
  // On a short screen keep the source usable even if the drop zone is partly obscured.
  const score = (p: (typeof candidates)[number]) => {
    const box = {
      left: p.left - 10,
      top: p.top - 10,
      right: p.left + width + 10,
      bottom: p.top + height + 10,
    };
    return (
      (intersection(box, target) ? 2 : 0) +
      (destination && intersection(box, destination) ? 1 : 0)
    );
  };
  const best = candidates.sort((a, b) => score(a) - score(b))[0];
  const horizontal = best.edge === "top" || best.edge === "bottom";
  const offset = horizontal
    ? clamp(cx - best.left, 20, width - 20)
    : clamp(cy - best.top, 20, height - 20);
  return {
    left: best.left,
    top: best.top,
    arrow: score(best) < 2 ? { edge: best.edge, offset } : undefined,
  };
}
