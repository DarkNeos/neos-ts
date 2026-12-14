/** Ignore finger jitter. Once reading starts, the same touch cannot dismiss the panel. */
export function isReadingGesture(dx: number, dy: number) {
  return Math.abs(dy) >= 12 && Math.abs(dy) >= Math.abs(dx);
}

export function isDismissGesture(dx: number, dy: number) {
  return dx <= -48 && -dx > Math.abs(dy) * 1.5;
}
