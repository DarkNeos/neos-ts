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

// Leave room for the controls and one scrollable line when a keyboard is open.
export function panelHeight(
  screen: Rect,
  width: number,
  source?: Rect,
  destination?: Rect,
) {
  const target = source ?? destination;
  const full = screen.bottom - screen.top - 24;
  if (!target) return full;
  const other = destination ?? target;
  const left = Math.min(target.left, other.left) - screen.left;
  const right = screen.right - Math.max(target.right, other.right);
  if (Math.max(left, right) >= width + 30) return full;
  // Reserve a screen margin and arrow gap outside the pair, or two gaps
  // between them. Only shrink if the instructions would hide a control.
  const available = Math.max(
    Math.min(target.top, other.top) - screen.top - 30,
    screen.bottom - Math.max(target.bottom, other.bottom) - 30,
    other.top - target.bottom - 36,
    target.top - other.bottom - 36,
  );
  return Math.min(full, Math.max(60, available));
}

/** All measurements are in unscaled CSS pixels, including Safari's viewport offset. */
export function placeCallout(
  screen: Rect,
  { width, height }: { width: number; height: number },
  source?: Rect,
  destination?: Rect,
) {
  const target = source ?? destination;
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
  if (source && destination) {
    // Either zone can extend beyond the other. Try all four sides of the
    // pair before accepting a partially covered drop target.
    candidates.push(
      {
        left: x(Math.max(target.right, destination.right) + gap),
        top,
        edge: "left",
      },
      {
        left: x(Math.min(target.left, destination.left) - gap - width),
        top,
        edge: "right",
      },
      {
        left,
        top: y(Math.min(target.top, destination.top) - gap - height),
        edge: "bottom",
      },
      {
        left,
        top: y(Math.max(target.bottom, destination.bottom) + gap),
        edge: "top",
      },
    );
    // A short viewport can leave just enough space for the panel between
    // the cards, without the usual arrow gap.
    const [upper, lower] =
      source.top < destination.top
        ? [source, destination]
        : [destination, source];
    if (lower.top - upper.bottom >= height) {
      candidates.push({
        left,
        top: (upper.bottom + lower.top - height) / 2,
        edge: upper === source ? "top" : "bottom",
      });
    }
  }
  // When space is tight, prefer a smaller overlap to covering the entire field.
  const overlap = (a: Rect, b: Rect) => {
    const part = intersection(a, b);
    return part ? (part.right - part.left) * (part.bottom - part.top) : 0;
  };
  const score = (p: (typeof candidates)[number]) => {
    const box = {
      left: p.left,
      top: p.top,
      right: p.left + width,
      bottom: p.top + height,
    };
    const padding = {
      left: box.left - 10,
      top: box.top - 10,
      right: box.right + 10,
      bottom: box.bottom + 10,
    };
    return {
      source: overlap(box, target),
      drop: destination ? overlap(box, destination) : 0,
      arrow: overlap(padding, target),
    };
  };
  const best = candidates.sort((a, b) => {
    const first = score(a);
    const second = score(b);
    return (
      first.source - second.source ||
      first.drop - second.drop ||
      first.arrow - second.arrow
    );
  })[0];
  const horizontal = best.edge === "top" || best.edge === "bottom";
  const offset = horizontal
    ? clamp(cx - best.left, 20, width - 20)
    : clamp(cy - best.top, 20, height - 20);
  return {
    left: best.left,
    top: best.top,
    arrow: !score(best).arrow ? { edge: best.edge, offset } : undefined,
  };
}
