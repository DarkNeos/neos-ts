import type { ygopro } from "../../api/ocgcore/protocol.ts";

export interface Seat {
  joined: boolean;
  rules?: ygopro.StocJoinGame;
  confirmedSingleSeat?: number;
  isHost: boolean;
  players: readonly ({ name: string } | undefined)[];
}

export function standard(rules: ygopro.StocJoinGame) {
  return (
    rules.mode === 0 &&
    !rules.no_check_deck &&
    !rules.no_shuffle_deck &&
    rules.start_lp === 8000 &&
    rules.start_hand === 5 &&
    rules.draw_count === 1 &&
    rules.time_limit > 0
  );
}

export function paired(host: Seat, guest: Seat, names: readonly string[]) {
  const rules = host.rules;
  return (
    !!rules &&
    standard(rules) &&
    !!guest.rules &&
    (Object.keys(rules) as (keyof typeof rules)[]).every(
      (key) => guest.rules?.[key] === rules[key],
    ) &&
    [host, guest].every(
      (room, i) =>
        room.joined &&
        room.confirmedSingleSeat === i &&
        room.isHost === (i === 0) &&
        room.players.filter(Boolean).length === 2 &&
        names.every((name, j) => room.players[j]?.name === name),
    )
  );
}

export function counts(cards: readonly number[]) {
  const map = new Map<number, number>();
  for (const code of cards) map.set(code, (map.get(code) ?? 0) + 1);
  return [...map]
    .sort(([a], [b]) => a - b)
    .map(([code, count]) => ({ code, count }));
}
