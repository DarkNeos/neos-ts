import type { SpringApiProps } from "./types.ts";

export function deckShufflePath(
  { x, y, rz, height }: Pick<SpringApiProps, "x" | "y" | "rz" | "height">,
  sequence: number,
  size: number,
) {
  const side = y > 0 ? 1 : -1;
  const packet = sequence % 2 === 0 ? 1 : -1;
  const unit = side * height;
  const pose = (dx: number, dy: number, angle: number) => ({
    x: x + unit * (packet * dx - 0.32),
    y: y + unit * (packet * dy - 0.33),
    rz: rz + packet * angle,
  });
  return {
    split: pose(0.47, 0.06, 9),
    pass: pose(0, 0.34, 0),
    cross: pose(-0.4, 0.05, -8),
    // Lower cards close first while keeping the original depth order.
    delay: (0.45 * sequence) / Math.max(1, size - 1),
  };
}
