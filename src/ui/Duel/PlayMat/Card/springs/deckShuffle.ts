// Keep both packets together through the crossing. Only the last third
// spreads their arrival times, with the bottom cards settling first.
export function deckShuffleProgress(t: number, sequence: number, size: number) {
  const depth = sequence / Math.max(1, size - 1);
  const close = Math.max(0, (t - 0.65) / 0.35);
  return Math.min(1, t + 0.09 * (1 - depth) * close * close);
}

export function deckShuffleOffset(
  progress: number,
  sequence: number,
  y: number,
  height: number,
) {
  const packet = sequence % 2 === 0 ? 1 : -1;
  const unit = y > 0 ? height : -height;
  const phase = Math.PI * progress;
  const lift = Math.sin(phase) ** 2;
  // One continuous arc. At the midpoint horizontal speed peaks while
  // the vertical separation is greatest. Both ends have zero velocity.
  const swing = packet * lift * Math.cos(phase);
  return {
    x: unit * (1.25 * swing - 0.36 * lift),
    y: unit * lift * (packet * 0.29 * lift - 0.32),
    rz: 22 * swing,
  };
}
