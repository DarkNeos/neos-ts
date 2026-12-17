// Keep each packet together through the crossing. Only the last third
// spreads their arrival times, with the bottom cards settling first.
export function deckShuffleProgress(t: number, sequence: number, size: number) {
  const depth = sequence / Math.max(1, size - 1);
  const close = Math.max(0, (t - 0.65) / 0.35);
  return Math.min(1, t + 0.09 * (1 - depth) * close * close);
}

export function deckShuffleX(
  progress: number,
  sequence: number,
  y: number,
  height: number,
) {
  const unit = y > 0 ? height : -height;
  const phase = Math.PI * progress;
  const envelope = Math.sin(phase) ** 2;
  const packet = sequence % 3;
  // The short stroke stays clear of the two longer strokes as they cross.
  if (packet === 2) return -unit * 0.18 * envelope ** 3;
  const direction = packet === 0 ? 1 : -1;
  return unit * direction * 0.85 * envelope * Math.cos(phase);
}
