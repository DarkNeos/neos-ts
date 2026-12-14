import type { SpringApiProps } from "./types.ts";

/** 收拢到手牌中央，再将奇偶两叠错开、交叉。双方都朝场内提起。 */
export function handShufflePath(
  { height, y }: Pick<SpringApiProps, "height" | "y">,
  sequence: number,
) {
  const side = y > 0 ? 1 : -1;
  const upright = side === 1 ? 0 : 180;
  const packet = sequence % 2 === 0 ? 1 : -1;
  const center = y - side * height * 0.15;
  return {
    gather: { x: 0, y: center, rz: upright, ry: 180 },
    split: {
      x: packet * height * 0.46,
      y: center + packet * height * 0.08,
      rz: upright + packet * 9,
    },
    cross: {
      x: -packet * height * 0.18,
      y: center,
      rz: upright - packet * 4,
    },
  };
}
