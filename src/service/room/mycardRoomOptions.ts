import type { Options } from "@/api";

// The MyCard create-room header packs start_lp into 16 bits and start_hand /
// draw_count into one nibble each. Values outside these bounds would wrap
// when `getCreateRoomPasswd` writes the header, so the form rejects them.
export type MycardRoomNumberField =
  | "start_lp"
  | "start_lp_tag"
  | "start_hand"
  | "draw_count";

export interface MycardRoomNumberLimit {
  min: number;
  max: number;
}

export const mycardRoomNumberLimits: Record<
  MycardRoomNumberField,
  MycardRoomNumberLimit
> = {
  start_lp: { min: 1, max: 65535 },
  start_lp_tag: { min: 1, max: 65535 },
  start_hand: { min: 0, max: 15 },
  draw_count: { min: 0, max: 15 },
};

export interface MycardRoomNumberIssue extends MycardRoomNumberLimit {
  field: MycardRoomNumberField;
  value: number;
}

export function validateMycardRoomNumbers(
  options: Pick<Options, MycardRoomNumberField | "mode">,
): MycardRoomNumberIssue[] {
  const fields: MycardRoomNumberField[] = [
    options.mode === 2 ? "start_lp_tag" : "start_lp",
    "start_hand",
    "draw_count",
  ];
  const issues: MycardRoomNumberIssue[] = [];
  for (const field of fields) {
    const { min, max } = mycardRoomNumberLimits[field];
    const value = options[field];
    if (!Number.isInteger(value) || value < min || value > max)
      issues.push({ field, min, max, value });
  }
  return issues;
}
