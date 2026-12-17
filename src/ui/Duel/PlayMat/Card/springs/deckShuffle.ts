// Keep each packet together through the crossing. Only the last third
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
  const unit = y > 0 ? height : -height;
  // Open and close smoothly while the packets trade places on a small ellipse.
  const spread = 1 - Math.cos(Math.PI * progress) ** 4;
  const angle = Math.PI * (1.5 * (progress - 0.5) + ((sequence % 3) * 2) / 3);
  const swing = Math.sin(angle);
  return {
    x: unit * spread * (0.3 * swing - 0.13),
    y: unit * spread * (-0.2 * Math.cos(angle) - 0.13),
    rz: 7 * spread * swing,
  };
}
