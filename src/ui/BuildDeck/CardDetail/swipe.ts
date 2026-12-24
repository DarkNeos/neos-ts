export type DismissDirection = "left" | "down";

/** Once reading starts, the same touch cannot dismiss the panel. */
export function isReadingGesture(dx: number, dy: number, canPullDown: boolean) {
  return (
    Math.abs(dy) >= 12 &&
    Math.abs(dy) >= Math.abs(dx) &&
    (dy < 0 || !canPullDown)
  );
}

export function dismissDirection(
  dx: number,
  dy: number,
  canPullDown: boolean,
): DismissDirection | undefined {
  if (dx <= -48 && -dx > Math.abs(dy) * 1.5) return "left";
  if (canPullDown && dy >= 48 && dy > Math.abs(dx) * 1.5) return "down";
}
