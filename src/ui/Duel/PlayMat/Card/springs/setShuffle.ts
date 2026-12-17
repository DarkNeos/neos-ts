import type { SpringApiProps } from "./types.ts";

type Point = Pick<SpringApiProps, "x" | "y">;

export interface SetShuffleSlot {
  slots: readonly Point[];
  index: number;
}

/** 按参与洗切的次序分叠，隔一个卡位的两张盖卡也要交错。 */
export function setShufflePath(
  { slots, index }: SetShuffleSlot,
  { height, rz }: Pick<SpringApiProps, "height" | "rz">,
) {
  const x = slots.reduce((sum, slot) => sum + slot.x, 0) / slots.length;
  const y = slots.reduce((sum, slot) => sum + slot.y, 0) / slots.length;
  const packet = index % 2 === 0 ? 1 : -1;
  const layer = index - (slots.length - 1) / 2;
  const lift = 80 + 3 * layer + packet * 10;
  const stack = {
    x: x + layer * 5,
    y: y - layer * 3,
    rz: rz + layer * 3,
    z: lift,
  };
  const separate = (side: number) => ({
    x: stack.x + side * height * 0.56,
    y: stack.y + packet * height * 0.13,
    rz: stack.rz + side * 12,
    z: lift + packet * 14,
  });
  return {
    gather: stack,
    split: separate(packet),
    cross: separate(-packet),
    square: stack,
  };
}
