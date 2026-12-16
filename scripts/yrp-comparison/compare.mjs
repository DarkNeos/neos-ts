// JSON Pointer paths identify an exact member of either embedded snapshot.
const absent = "missing";
const lifePath = /^\/players\/\d+\/(life|observations\/uiLife)$/;
const cardCodePath =
  /^\/players\/\d+\/zones\/[^/]+\/\d+\/(code|alias|materials\/\d+|observations\/ui\/(code|visibleIdentity))$/;
const chainCodePath = /^\/(chains|chainHistory)\/\d+\/code$/;

export function differences(core, neos, releasedCardCodes = {}) {
  const result = [];
  function visit(path, a, b) {
    if (a === undefined) a = absent;
    if (b === undefined) b = absent;
    // Damage can leave the signed core query below zero through the win batch.
    const expected =
      typeof a === "number" && a < 0 && lifePath.test(path) ? 0 : a;
    if (expected === b || a === "not-exposed" || b === "not-exposed") return;
    if (
      typeof a === "number" &&
      typeof b === "number" &&
      (cardCodePath.test(path) || chainCodePath.test(path)) &&
      (releasedCardCodes[a] ?? a) === (releasedCardCodes[b] ?? b)
    )
      return;
    if (
      a &&
      b &&
      typeof a === "object" &&
      typeof b === "object" &&
      Array.isArray(a) === Array.isArray(b)
    ) {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (key !== "observations")
          visit(
            path + "/" + key.replaceAll("~", "~0").replaceAll("/", "~1"),
            Object.hasOwn(a, key) ? a[key] : absent,
            Object.hasOwn(b, key) ? b[key] : absent,
          );
      }
    } else result.push({ path, core: a, neos: b });
  }
  visit("", core, neos);
  for (const [i, player] of neos.players.entries()) {
    const path = "/players/" + i;
    visit(
      path + "/observations/uiLife",
      core.players[i]?.life,
      player.observations.uiLife,
    );
    for (const [zone, cards] of Object.entries(player.zones))
      cards.forEach((card, j) => {
        const expected = core.players[i]?.zones[zone]?.[j];
        if (!card || !expected) return;
        const ui = card.observations.ui;
        const at = path + "/zones/" + zone + "/" + j + "/observations/ui";
        if (!ui) {
          visit(at, "rendered", null);
          return;
        }
        // Every field slot and hand card is rendered individually. In piles only
        // the top face can be judged independently of overlap and stack layout.
        const faceUp =
          Boolean(expected.position & 5) || Boolean(expected.revealFlags);
        const top = j === core.players[i].zones[zone].length - 1;
        let expectedFace;
        if (zone === "MZONE") expectedFace = faceUp ? expected.code : "unknown";
        if (zone === "SZONE" || zone === "HAND")
          expectedFace = expected.code || "unknown";
        if (top && ["DECK", "GRAVE", "REMOVED"].includes(zone))
          expectedFace =
            faceUp || (zone === "DECK" && core.deckReversed)
              ? expected.code
              : "unknown";
        if (expectedFace !== undefined)
          visit(at + "/visibleIdentity", expectedFace, ui.visibleIdentity);
        for (const k of ["location", "code", "status", "position", "token"])
          visit(at + "/" + k, expected[k], ui[k]);
      });
  }
  return result;
}

export function compareCheckpoint(checkpoint, index, summary) {
  const { coreState, neosState, response, batch, record } = checkpoint;
  checkpoint.differences =
    coreState && neosState
      ? differences(coreState, neosState, summary.releasedCardCodes)
      : [];
  checkpoint.outcome =
    !coreState || !neosState || checkpoint.error
      ? "execution-error"
      : checkpoint.differences.length
      ? "different"
      : "equal";
  if (checkpoint.differences.length)
    summary.firstDifference ??= {
      index,
      response,
      batch,
      record,
      ...checkpoint.differences[0],
    };
}
