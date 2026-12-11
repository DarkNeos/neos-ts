/** Room seats grouped by engine side after the choice of first player.
 * For an observer the start packet gives the engine side of room seat zero.
 */
export function roomSeatsBySide(seat: number, localSide: number, size: 1 | 2) {
  const firstTeam = Math.floor(seat / size) ^ localSide;
  return [firstTeam, 1 - firstTeam].map((team) =>
    Array.from({ length: size }, (_, index) => team * size + index),
  );
}
