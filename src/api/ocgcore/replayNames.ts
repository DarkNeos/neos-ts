// A YRP3D name record has three fixed UTF-16LE slots per team: first seat,
// second seat, and current player. TagDuel starts with seats A and D.
export function encodeReplayNames(
  teams: readonly (readonly string[])[],
  active: readonly boolean[],
) {
  const bytes = new Uint8Array(600);
  const view = new DataView(bytes.buffer);
  for (const [side, [first, second = ""]] of teams.entries()) {
    const names = [first, second, (active[side] && second) || first];
    names.forEach((name, slot) => {
      for (let i = 0; i < Math.min(name.length, 49); i++)
        view.setUint16(
          300 * side + 100 * slot + 2 * i,
          name.charCodeAt(i),
          true,
        );
    });
  }
  return bytes;
}
