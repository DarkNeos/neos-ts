import i18next from "../../infra/i18n.ts";
// Fluorohydride core returns concatenated messages with no length prefix.
// Positive entries skip fixed bytes. Negative entries consume a u8 count
// followed by that many records of the indicated width (see docs/protocol-audit.md).
const layouts: Record<number, readonly number[]> = {
  1: [],
  2: [6],
  3: [],
  4: [18],
  5: [2],
  10: [1, -11, -8, 2],
  11: [1, -7, -7, -7, -7, -7, -11, 3],
  12: [13],
  13: [5],
  14: [1, -4],
  15: [4, -8],
  18: [6],
  19: [6],
  20: [4, -8],
  22: [5, -9],
  23: [8, -11, -11],
  24: [6],
  25: [1, -7],
  26: [5, -8, -8],
  30: [1, -7],
  31: [2, -7],
  32: [1],
  33: [1, -4],
  34: [1],
  35: [1],
  36: [1, -8],
  37: [],
  38: [6],
  39: [1, -4],
  40: [1],
  41: [2],
  42: [1, -7],
  50: [16],
  53: [9],
  54: [8],
  55: [16],
  56: [4],
  60: [8],
  61: [],
  62: [8],
  63: [],
  64: [8],
  65: [],
  70: [16],
  71: [1],
  72: [1],
  73: [1],
  74: [],
  75: [1],
  76: [1],
  80: [1, -4],
  81: [1, -4],
  83: [-4],
  90: [1, -4],
  91: [5],
  92: [5],
  93: [8],
  94: [5],
  95: [4],
  96: [8],
  97: [8],
  100: [5],
  101: [7],
  102: [7],
  110: [8],
  111: [26],
  112: [],
  113: [],
  114: [],
  120: [8],
  130: [1, -1],
  131: [1, -1],
  132: [1],
  133: [1],
  140: [6],
  141: [6],
  142: [1, -4],
  143: [1, -4],
  160: [9],
  165: [6],
  170: [4],
  221: [3],
};

function endOfMessage(bytes: Uint8Array, start: number): number | undefined {
  let pos = start + 1;
  function skip(size: number) {
    if (pos + size > bytes.length)
      throw new Error(i18next.t("Errors:ShortMessage", { id: bytes[start] }));
    pos += size;
  }
  function byte() {
    skip(1);
    return bytes[pos - 1];
  }
  switch (bytes[start]) {
    case 16: {
      // player, count, special count, two hints, chain entries
      skip(1);
      const n = byte();
      skip(9 + n * 14);
      break;
    }
    case 161: {
      // player, deck, extra, face-up extra, hand, top, codes
      skip(2);
      const extra = byte();
      skip(1);
      const hand = byte();
      skip(4 + 4 * (extra + hand));
      break;
    }
    case 162: {
      skip(1);
      for (let p = 0; p < 2; p++) {
        skip(4);
        for (let i = 0; i < 7; i++) if (byte()) skip(2);
        for (let i = 0; i < 8; i++) if (byte()) skip(1);
        skip(6);
      }
      skip(byte() * 15);
      break;
    }
    case 163:
    case 164: {
      const n = byte() + 256 * byte();
      skip(n);
      if (byte() !== 0) throw new Error(i18next.t("Errors:Terminator"));
      break;
    }
    default: {
      const layout = layouts[bytes[start]];
      if (!layout) return undefined;
      for (const width of layout) skip(width < 0 ? byte() * -width : width);
    }
  }
  return pos;
}

// Unknown, already framed messages can be kept as opaque extensions. In
// contrast, an unknown core opcode has no trustworthy next-message boundary.
export function validateGameFrame(bytes: Uint8Array): void {
  if (bytes[0] === 4 && bytes.length === 18) return; // pre-duel-rule START
  const end = endOfMessage(bytes, 0);
  if (end !== undefined && end !== bytes.length)
    throw new Error(i18next.t("Errors:Unread", { id: bytes[0] }));
}
export function splitCoreMessages(bytes: Uint8Array): Uint8Array[] {
  const messages: Uint8Array[] = [];
  for (let pos = 0; pos < bytes.length; ) {
    const end = endOfMessage(bytes, pos);
    if (end === undefined)
      throw new Error(
        i18next.t("Errors:UnknownMessage", { id: bytes[pos], offset: pos }),
      );
    messages.push(bytes.subarray(pos, end));
    pos = end;
  }
  return messages;
}
export function requiresCoreResponse(id: number): boolean {
  return (
    (id >= 10 && id <= 26 && id !== 17 && id !== 21) ||
    id === 132 ||
    (id >= 140 && id <= 143)
  );
}
