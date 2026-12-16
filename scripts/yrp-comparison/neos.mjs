// Loaded in the actual lobby by the diagnostic runner only.

import { subscribeKey } from "valtio/utils";

import {
  getReleasedCardCodeMap,
  resolveReleasedCardCode,
} from "../../src/api/releasedCardCode.ts";
import {
  cardStore,
  matStore,
  replayStore,
  replayPlayback,
  roomStore,
  placeStore,
} from "../../src/stores/index.ts";
import { replayImport } from "../../src/service/replayImport.ts";
import { waitForBoardWrite } from "./acknowledgement.mjs";
import { zones, sortAddress } from "./core.mjs";

const unavailable = "not-exposed";
export function releasedCardCodes() {
  const resolved = {};
  for (const code of Object.keys(getReleasedCardCodeMap()).map(Number)) {
    const official = resolveReleasedCardCode(code);
    if (official !== code) resolved[code] = official;
  }
  return resolved;
}

const positions = [1, 2, 4, 8, 5, 10, 3, 12];
function address(loc) {
  return (
    loc && {
      controller: loc.controller,
      zone: zones[loc.zone] ?? loc.zone,
      slot: loc.sequence,
      ...(loc.is_overlay ? { material: loc.overlay_sequence } : {}),
    }
  );
}
// Inspect the face selected by the mat's CSS transform. Art URLs identify
// the selected surface even when the offline test suppresses image downloads.
function visibleIdentity(el) {
  if (getComputedStyle(el).visibility !== "visible") return "not-displayed";
  const preview = el.querySelector('[data-testid="duel-set-card-preview"] img');
  const stack = el.querySelector('[data-testid="duel-stack-surface"]');
  const face = el.querySelector('[style*="rotateY("]');
  const image =
    preview ??
    stack ??
    (face && new DOMMatrixReadOnly(getComputedStyle(face).transform).m33 > 0
      ? face.querySelector("img")
      : null);
  if (!image) return "unknown";
  const match = new URL(image.src, location.href).pathname.match(
    /\/(\d+)\.(?:webp|jpg)$/i,
  );
  return match ? Number(match[1]) : "unknown";
}
export function snapshot() {
  const byId = new Map(cardStore.inner.map((c) => [c.uuid, c]));
  const dom = new Map(
    [...document.querySelectorAll('[data-testid="duel-card"]')].map((el) => [
      el.dataset.cardUuid,
      el,
    ]),
  );
  const target = (uuid) =>
    uuid ? address(byId.get(uuid)?.location) ?? "missing-target" : null;
  const decks = replayStore.decks.filter((d) => d.game === replayStore.game);
  const players = [0, 1].map((controller) => {
    const fields = Object.fromEntries(
      zones.map((zone) => [
        zone,
        Array(zone === "MZONE" ? 7 : zone === "SZONE" ? 8 : 0).fill(null),
      ]),
    );
    for (const card of cardStore.inner) {
      const loc = card.location;
      if (loc.controller !== controller || loc.is_overlay || !zones[loc.zone])
        continue;
      const el = dom.get(card.uuid),
        d = el?.dataset;
      const data = card.meta.data,
        zone = zones[loc.zone];
      const materials = cardStore
        .findOverlay(loc.zone, controller, loc.sequence)
        .sort(
          (a, b) => a.location.overlay_sequence - b.location.overlay_sequence,
        );
      const position = positions[loc.position];
      fields[zone][loc.sequence] = {
        location: address(loc),
        code: card.code,
        position,
        faceDown: Boolean(position & 10),
        revealFlags: loc.revealed ? 128 : 0,
        alias: data.alias,
        type: data.type,
        level: data.level,
        rank: data.rank,
        attribute: data.attribute,
        race: data.race,
        attack: data.atk,
        defense: data.def,
        baseAttack: card.originalData?.atk,
        baseDefense: card.originalData?.def,
        lscale: data.lscale,
        rscale: data.rscale,
        link: data.link,
        linkMarkers: data.linkMarkers,
        token: card.isToken,
        reason: unavailable,
        reasonCard: unavailable,
        owner: unavailable,
        status: card.status,
        counters: { ...card.counters },
        materials: materials.map((c) => c.code),
        equipTarget: target(card.equipTarget),
        targets: (card.effectTargets ?? []).map(target).sort(sortAddress),
        observations: {
          sleeveOwner: card.sleeveOwner ?? null,
          identity: card.code ? "known" : "unknown",
          publicIdentity:
            position & 5 || loc.revealed ? card.code || "unknown" : "unknown",
          materialDetails: materials.map((m) => ({
            location: address(m.location),
            code: m.code,
            status: m.status,
            counters: { ...m.counters },
          })),
          hints: card.descriptionHints ?? {},
          hint: card.hint ?? null,
          ui: d
            ? {
                code: Number(d.cardCode),
                location: {
                  controller: Number(d.cardController),
                  zone: d.cardZone,
                  slot: Number(d.cardSequence),
                },
                position: positions[Number(d.cardPositionValue)],
                status: Number(d.cardStatus),
                token: d.cardIsToken === "true",
                visibleIdentity: visibleIdentity(el),
                details: d.cardDetailsVisible === "true",
                facePreview: Boolean(
                  el.querySelector('[data-testid="duel-set-card-preview"]'),
                ),
                displayed: getComputedStyle(el).visibility === "visible",
                targeted: d.cardTargeted === "true",
              }
            : null,
        },
      };
    }
    const counts = Object.fromEntries(
      Object.entries(fields).map(([zone, slots]) => [
        zone,
        slots.filter(Boolean).length,
      ]),
    );
    counts.faceUpExtra = fields.EXTRA.filter((c) => c && c.position & 5).length;
    const team = decks
      .slice(
        (controller * decks.length) / 2,
        ((controller + 1) * decks.length) / 2,
      )
      .map((d) => d.player);
    const activeName = roomStore.players[controller]?.name;
    const lifeBar = document.querySelector(
      '[data-testid="duel-player-life"][data-player="' +
        (controller ? "op" : "me") +
        '"]',
    );
    const activeSeat = team.indexOf(activeName);
    return {
      controller,
      team,
      activeName,
      activeSeat:
        team.lastIndexOf(activeName) === activeSeat ? activeSeat : unavailable,
      life: matStore.initInfo.of(controller).life,
      counts,
      zones: fields,
      observations: { uiLife: lifeBar ? Number(lifeBar.dataset.life) : null },
    };
  });
  const active = matStore.chainCards.filter((c) => !c.solved);
  const chains = active.map((c, i) => ({
    code: c.code,
    source: target(c.cardUuid),
    trigger: address(matStore.chains[i]) ?? null,
    description: unavailable,
  }));
  const { attackMessage, attackDeclaration } = matStore;
  return {
    players,
    chains,
    rule: unavailable,
    turn: matStore.turnCount,
    turnPlayer: matStore.currentPlayer < 0 ? null : matStore.currentPlayer,
    disabledField: [0, 1].reduce((mask, side) => {
      for (const [zone, offset] of [
        [2, 0],
        [3, 8],
      ])
        placeStore.inner[zone][side ? "op" : "me"].forEach((block, slot) => {
          if (block.disabled) mask |= 1 << (side * 16 + offset + slot);
        });
      return mask >>> 0;
    }, 0),
    deckReversed: matStore.deckReserved,
    phase: matStore.phase.currentPhase
      ? 2 ** (matStore.phase.currentPhase - 1)
      : null,
    winner: unavailable,
    prompt: unavailable,
    attack: attackMessage
      ? {
          attacker: address(attackMessage.attacker_location),
          target: address(attackMessage.target_location) ?? null,
          direct: attackMessage.direct_attack,
        }
      : null,
    chainHistory: matStore.chainCards.map((c) => ({
      code: c.code,
      source: unavailable,
      trigger: c.solved
        ? unavailable
        : address(matStore.chains[active.indexOf(c)]),
      description: unavailable,
      targets: (c.targetLocations ?? []).map(address),
      solved: c.solved,
      resolving: !!c.resolving,
      negated: c.negated ?? null,
      observations: {
        building: !!c.building,
        currentTargets: (c.targets ?? []).map(target),
      },
    })),
    observations: {
      attackIndicator: attackDeclaration
        ? {
            attacker: target(attackDeclaration.attackerUuid),
            target: target(attackDeclaration.targetUuid),
            direct: attackDeclaration.directAttack,
          }
        : null,
      phaseCommand: matStore.phase.command,
      hint: { ...matStore.hint },
      playerHints: { ...matStore.playerHints },
      deckReversed: matStore.deckReserved,
      phaseControl:
        document.querySelector('[data-testid="duel-phase-select"]')?.dataset
          .currentPhase ?? null,
    },
  };
}

export function install() {
  // Autoplay can dispatch a card movement before the lazy duel route has mounted
  // its listeners. A seek cannot interrupt a handler already waiting for them.
  const stop = subscribeKey(
    replayStore,
    "playbackReady",
    (ready) => {
      if (ready) {
        stop();
        replayPlayback.pause();
      }
    },
    true,
  );
  window.importError = () => replayImport.state.error;
  window.inspectTimeline = async (records) => {
    const inspected = await replayPlayback.seek(records.at(-1), {
      records: new Set(records),
      afterRender: (index) =>
        waitForBoardWrite(
          index,
          window.receiveNeos(index, JSON.parse(JSON.stringify(snapshot()))),
          window.lastWrittenRecord,
        ),
    });
    if (!inspected)
      throw Error("Replay reconstruction failed or was cancelled");
  };
}
