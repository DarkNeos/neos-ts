import * as wire from "ygopro-msg-encode";
// The native core's little-endian query ABI. Keep independent of Neos' packet decoder.
export const zones = [
  "DECK",
  "HAND",
  "MZONE",
  "SZONE",
  "GRAVE",
  "REMOVED",
  "EXTRA",
];
const prompts = new Map(
  Object.entries(wire)
    .filter(
      ([, Type]) =>
        Type.prototype instanceof wire.YGOProMsgResponseBase &&
        Number.isInteger(Type.identifier),
    )
    .map(([name, Type]) => [
      Type.identifier,
      { Type, name: name.replace("YGOProMsg", "") },
    ]),
);
const queryFlags = 0xefffff;
class Cursor {
  constructor(bytes) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.at = 0;
  }
  byte() {
    return this.view.getUint8(this.at++);
  }
  word() {
    const n = this.view.getUint32(this.at, true);
    this.at += 4;
    return n;
  }
  list(read) {
    return Array.from({ length: this.word() }, read);
  }
  end() {
    if (this.at !== this.view.byteLength)
      throw Error("Unexpected WASM query length");
  }
}
function address(controller, location, slot, fourth) {
  if (!location) return null;
  return {
    controller,
    zone: zones[Math.log2(location & 127)] ?? location,
    slot,
    ...(location & 128 ? { material: fourth } : {}),
  };
}
function packed(n) {
  return address(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24);
}
const scalars = [
  "code",
  "location",
  "alias",
  "type",
  "level",
  "rank",
  "attribute",
  "race",
  "attack",
  "defense",
  "baseAttack",
  "baseDefense",
  "reason",
  "reasonCard",
  "equipTarget",
  "targets",
  "materials",
  "counters",
  "owner",
  "status",
  null,
  "lscale",
  "rscale",
  "link",
];
function queryZone(duel, player, location) {
  const { raw } = duel.queryFieldCard(
    { player, location, queryFlag: queryFlags, useCache: 0 },
    { noParse: true },
  );
  const r = new Cursor(raw);
  const slots = [];
  while (r.at < raw.length) {
    const start = r.at;
    const size = r.word();
    if (size === 4) {
      slots.push(null);
      continue;
    }
    const flags = r.word();
    const card = { equipTarget: null };
    for (const [bit, key] of scalars.entries()) {
      if (!(flags & (1 << bit))) continue;
      if (key === "targets") {
        card.targets = r.list(() => packed(r.word())).sort(sortAddress);
      } else if (key === "materials") {
        card.materials = r.list(() => r.word());
      } else if (key === "counters") {
        card.counters = Object.fromEntries(
          r.list(() => {
            const value = r.word();
            return [value & 65535, value >>> 16];
          }),
        );
      } else {
        const value = r.word();
        if (key === "location") {
          card.location = packed(value);
          card.position = (value >>> 24) & 15;
          card.revealFlags = (value >>> 24) & 240;
        } else if (key === "reasonCard" || key === "equipTarget")
          card[key] = packed(value);
        else if (key === "link") {
          card.link = value;
          card.linkMarkers = r.word();
        } else card[key] = bit >= 8 && bit <= 11 ? value | 0 : value;
      }
    }
    if (r.at !== start + size)
      throw Error("Unexpected WASM card query flags or length");
    card.faceDown = Boolean(card.position & 10);
    card.observations = {
      identity: card.code ? "known-to-core" : "unknown",
      publicIdentity:
        card.position & 5 || card.revealFlags ? card.code : "unknown",
    };
    card.token = Boolean(card.type & 0x4000);
    slots.push(card);
  }
  return slots;
}
export function sortAddress(a, b) {
  return JSON.stringify(a).localeCompare(JSON.stringify(b));
}
function queryField(duel) {
  const r = new Cursor(duel.queryFieldInfo({ noParse: true }).raw);
  if (r.byte() !== 162) throw Error("Missing field info");
  const rule = r.byte();
  const players = [0, 1].map((controller) => {
    const life = r.word() | 0;
    for (let slot = 0; slot < 7; slot++) if (r.byte()) r.at += 2;
    for (let slot = 0; slot < 8; slot++) if (r.byte()) r.at++;
    const counts = Object.fromEntries(
      ["DECK", "HAND", "GRAVE", "REMOVED", "EXTRA", "faceUpExtra"].map((k) => [
        k,
        r.byte(),
      ]),
    );
    const field = Object.fromEntries(
      zones.map((zone, i) => [zone, queryZone(duel, controller, 1 << i)]),
    );
    counts.MZONE = field.MZONE.filter(Boolean).length;
    counts.SZONE = field.SZONE.filter(Boolean).length;
    return { controller, life, counts, zones: field };
  });
  const chains = Array.from({ length: r.byte() }, () => ({
    code: r.word(),
    source: packed(r.word()),
    trigger: address(r.byte(), r.byte(), r.byte()),
    description: r.word(),
  }));
  r.end();
  return { rule, players, chains };
}
export function coreObserver(yrp, write) {
  const teams = yrp.isTag
    ? [
        [yrp.hostName, yrp.tagHostName],
        [yrp.tagClientName, yrp.clientName],
      ]
    : [[yrp.hostName], [yrp.clientName]];
  let active,
    turn,
    turnPlayer,
    phase,
    winner,
    attack,
    links,
    disabledField,
    deckReversed;
  return async ({ duel, batch, response, record, messages, status }) => {
    if (batch === -1) {
      active = [0, yrp.isTag ? 1 : 0];
      turn = 0;
      turnPlayer = null;
      phase = null;
      winner = null;
      attack = null;
      links = [];
      disabledField = 0;
      deckReversed = false;
    }
    let prompt = null;
    const waits = [];
    const events = messages.map((bytes) => {
      const id = bytes[0],
        r = new Cursor(bytes);
      r.at = 1;
      const event = { id, bytes: Array.from(bytes.subarray(1)) };
      if (id === 37) deckReversed = !deckReversed;
      if (id === 56) disabledField = r.word();
      if (id === 50)
        Object.assign(event, {
          code: r.word(),
          from: packed(r.word()),
          to: packed(r.word()),
          reason: r.word(),
        });
      if (id === 101 || id === 102) {
        Object.assign(event, {
          counterType: r.byte() + (r.byte() << 8),
          card: address(r.byte(), r.byte(), r.byte()),
          count: r.byte() + (r.byte() << 8),
        });
      }
      if (id === 110 || id === 111) {
        event.attacker = packed(r.word());
        if (id === 111) {
          event.attack = r.word() | 0;
          event.defense = r.word() | 0;
          event.attackerDestroyed = Boolean(r.byte());
        }
        event.target = packed(r.word());
        event.direct = event.target === null;
        if (id === 111) {
          event.targetAttack = r.word() | 0;
          event.targetDefense = r.word() | 0;
          event.targetDestroyed = Boolean(r.byte());
        }
        r.at = 1;
      }
      if (id === 40) {
        turn++;
        turnPlayer = r.byte();
      }
      if (id === 41) phase = bytes[1] | (bytes[2] << 8);
      if (id === 111) phase = 0x40;
      if (id === 113) phase = 0x20;
      if (id === 114) phase = 0x10;
      if (id === 5) winner = { controller: r.byte(), reason: r.byte() };
      if (id === 161) active[bytes[1]] ^= 1;
      if (id === 70) {
        const code = r.word(),
          source = packed(r.word()),
          trigger = address(r.byte(), r.byte(), r.byte()),
          description = r.word();
        links[r.byte() - 1] = {
          code,
          source,
          trigger,
          description,
          targets: [],
          solved: false,
          resolving: false,
          negated: null,
          observations: { built: false },
        };
      }
      if (id === 71 && links[bytes[1] - 1])
        links[bytes[1] - 1].observations.built = true;
      if ([72, 73, 75, 76].includes(id) && links[bytes[1] - 1]) {
        const link = links[bytes[1] - 1];
        if (id === 72) link.resolving = true;
        if (id === 73) {
          link.solved = true;
          link.resolving = false;
        }
        if (id >= 75) link.negated = id === 75 ? "activation" : "effect";
      }
      if (id === 83 && links.length)
        links
          .at(-1)
          .targets.push(
            ...Array.from({ length: r.byte() }, () => packed(r.word())),
          );
      if ([74, 5].includes(id)) links = [];
      if (id === 110) {
        const attacker = packed(r.word()),
          target = packed(r.word());
        attack = { attacker, target, direct: target === null };
      }
      if ([5, 10, 11, 40, 41, 111, 112, 114, 162].includes(id)) attack = null;
      const decoder = prompts.get(id);
      if (decoder) {
        const details = new decoder.Type().fromPayload(bytes);
        prompt = {
          id,
          kind: decoder.name,
          controller: details.responsePlayer(),
          ...details,
        };
        waits.push({ response: response + waits.length, prompt });
      }
      return event;
    });
    const board = queryField(duel);
    // A negated activation may never receive MSG_CHAIN_SOLVED. The raw
    // query still includes it at MSG_CHAIN_SOLVING, then drops its slot.
    for (const link of links.slice(board.chains.length)) {
      if (link?.negated === "activation" && link.resolving) {
        link.solved = true;
        link.resolving = false;
      }
    }
    board.players.forEach((player, i) =>
      Object.assign(player, {
        team: teams[i],
        activeName: teams[i][active[i]],
        activeSeat: active[i],
      }),
    );
    const termination = winner
      ? "win"
      : status === 2
      ? "engine-ended"
      : waits.some((wait) => wait.response >= yrp.responses.length)
      ? "responses-exhausted"
      : null;
    await write({
      batch,
      response,
      record,
      events,
      waits,
      timing: batch === -1 ? "opening" : "after-batch-refresh",
      termination,
      responses: yrp.responses.length,
      coreState: {
        ...board,
        // The field query can retain a link after MSG_CHAIN_SOLVED, even
        // across more batches. Its stack slots use the original link numbers.
        // MSG_WIN interrupts any remaining links without a final MSG_CHAIN_END.
        chains: winner ? [] : board.chains.filter((_, i) => !links[i]?.solved),
        observations: { queriedChains: board.chains },
        disabledField,
        deckReversed,
        turn,
        turnPlayer,
        phase,
        winner,
        attack,
        prompt,
        chainHistory: links,
      },
    });
  };
}
