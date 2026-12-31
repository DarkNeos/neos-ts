import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { text } from "node:stream/consumers";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { waitForBoardWrite } from "../../../scripts/yrp-comparison/acknowledgement.mjs";
import { differences } from "../../../scripts/yrp-comparison/compare.mjs";
import { coreObserver } from "../../../scripts/yrp-comparison/core.mjs";
import { shutdown } from "../../../scripts/yrp-comparison/shutdown.mjs";
import { generate } from "./generate.ts";

test("lobby reconstruction writes independently readable core and rendered boards", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "neos-test-comparison-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await generate(dir);
  async function invoke(name, expected, ...args) {
    const file = path.join(dir, name + ".json");
    const result = spawnSync(
      process.execPath,
      ["scripts/yrp-comparison/run.mjs", ...args, "--output", file],
      { encoding: "utf8" },
    );
    const doc = JSON.parse(await readFile(file, "utf8"));
    assert.equal(
      result.status,
      expected,
      doc.error ?? JSON.stringify(doc.firstDifference) ?? result.stderr,
    );
    assert.doesNotMatch(
      result.stderr,
      /Failed to close|Forcing replay comparison exit/,
    );
    assert.equal(doc.checkpoints.length, doc.checkpointCount);
    return doc;
  }
  function compare(name, expected, resources = dir) {
    return invoke(
      name,
      expected,
      path.join(dir, name + ".yrp"),
      "--resources",
      resources,
    );
  }
  for (const name of ["zero", "finished", "tag"]) {
    const doc = await compare(name, 0);
    assert.ok(doc.checkpointCount > 1);
    assert.equal(doc.firstDifference, null);
    assert.equal(
      doc.termination,
      name === "finished" ? "win" : "responses-exhausted",
    );
    for (const c of doc.checkpoints) {
      assert.equal(c.outcome, "equal");
      assert.deepEqual(c.differences, []);
      for (const side of [c.coreState, c.neosState])
        for (const player of side.players) {
          assert.equal(Object.keys(player.zones).length, 7);
          assert.equal(player.zones.MZONE.length, 7);
          assert.equal(player.zones.SZONE.length, 8);
        }
    }
  }
  function withStall(kind, replay, output, env = {}) {
    return spawnSync(
      process.execPath,
      [
        "--import",
        new URL(`./stall-${kind}.mjs`, import.meta.url).href,
        "scripts/yrp-comparison/run.mjs",
        path.join(dir, replay + ".yrp"),
        "--resources",
        dir,
        "--output",
        output,
      ],
      {
        encoding: "utf8",
        timeout: 90000,
        killSignal: "SIGKILL",
        env: { ...process.env, ...env },
      },
    );
  }

  const resumedFile = path.join(dir, "resumed.json");
  const resumed = withStall("reply", "finished", resumedFile);
  assert.equal(resumed.status, 0, resumed.stderr);
  assert.match(resumed.stderr, /Withheld reply for record/);
  const recovered = JSON.parse(await readFile(resumedFile, "utf8"));
  const ordinary = JSON.parse(
    await readFile(path.join(dir, "finished.json"), "utf8"),
  );
  const records = [...new Set(ordinary.checkpoints.map((c) => c.record))];
  assert.ok(records.length > 4);
  assert.deepEqual(recovered, ordinary);

  for (const scenario of ["once", "twice", "changed"]) {
    const file = path.join(dir, "reload-" + scenario + ".json");
    const result = withStall("reload", "finished", file, {
      RELOAD_CASE: scenario,
    });
    assert.equal(result.status, scenario === "once" ? 0 : 2, result.stderr);
    assert.equal(
      result.stderr.match(/Inspection page/g)?.length,
      2,
      result.stderr,
    );
    const report = JSON.parse(await readFile(file, "utf8"));
    if (scenario === "once") {
      assert.deepEqual(report, ordinary);
      continue;
    }
    assert.equal(report.result, "execution-error");
    assert.match(
      report.error,
      scenario === "twice"
        ? /Execution context was destroyed/
        : /reference changed/,
    );
    const { compared, unpaired } = report.coverage;
    // Each loss follows two more rendered records. A changed reference
    // must be rejected before taking any boards from the second page.
    const missing = records[scenario === "twice" ? 4 : 2];
    assert.equal(
      compared,
      ordinary.checkpoints.findIndex((c) => c.record === missing),
    );
    assert.ok(unpaired > 0);
    assert.equal(compared + unpaired, ordinary.checkpointCount);
    assert.deepEqual(
      report.checkpoints.slice(0, compared),
      ordinary.checkpoints.slice(0, compared),
    );
    for (const [i, point] of report.checkpoints.entries()) {
      assert.deepEqual(point.coreState, ordinary.checkpoints[i].coreState);
      if (i >= compared) assert.equal(point.neosState, null);
    }
  }

  // Interrupt a real inspection with a binding reply still outstanding.
  const partialFile = path.join(dir, "partial.json");
  const child = spawn(
    process.execPath,
    [
      "--import",
      new URL("./stall-reply.mjs", import.meta.url).href,
      "scripts/yrp-comparison/run.mjs",
      path.join(dir, "finished.yrp"),
      "--resources",
      dir,
      "--output",
      partialFile,
    ],
    { timeout: 90000, killSignal: "SIGKILL" },
  );
  const closed = once(child, "close");
  let diagnostics = "";
  child.stderr.setEncoding("utf8").on("data", (chunk) => {
    diagnostics += chunk;
    if (!child.killed && diagnostics.includes("Withheld reply for record"))
      child.kill("SIGINT");
  });
  assert.deepEqual(await closed, [130, null], diagnostics);
  assert.doesNotMatch(
    diagnostics,
    /Failed to close|Forcing replay comparison exit/,
  );
  const partial = JSON.parse(await readFile(partialFile, "utf8"));
  assert.equal(partial.result, "execution-error");
  assert.equal(partial.error, "Interrupted by SIGINT");
  assert.equal(partial.checkpoints.length, ordinary.checkpointCount);
  assert.ok(partial.coverage.compared > 0);
  assert.ok(partial.coverage.unpaired > 0);

  // Keep a live Node handle after Chrome disconnects and withhold the close
  // acknowledgement. Even in this case publication must precede shutdown.
  const output = path.join(dir, "stalled.json");
  const stalled = withStall("close", "zero", output);
  assert.equal(stalled.status, 0, stalled.stderr);
  const published = JSON.parse(await readFile(output, "utf8"));
  assert.equal(published.result, "equal");
  assert.ok(published.checkpointCount > 1);
  assert.equal(published.checkpoints.length, published.checkpointCount);
  assert.deepEqual(JSON.parse(stalled.stdout), {
    output,
    result: "equal",
    checkpoints: published.checkpointCount,
  });
  assert.match(stalled.stderr, /Report at browser close: equal/);
  assert.match(stalled.stderr, /Failed to close Chrome: timed out/);
  assert.match(stalled.stderr, /Forcing replay comparison exit/);

  async function compareActivationCost(name) {
    const doc = await compare(name, 0, path.join(dir, name + "-resources"));
    assert.equal(doc.termination, "responses-exhausted");
    const index = doc.checkpoints.findIndex((point) =>
      point.events.some((event) => event.id === 2 && event.bytes[0] === 4),
    );
    assert.ok(index > 0);
    const [before, hint, paid] = doc.checkpoints.slice(index - 1, index + 2);
    assert.equal(paid.batch, hint.batch + 1);
    assert.equal(paid.events[0].id, 100);
    return { before, hint, paid };
  }
  const { hint, paid } = await compareActivationCost("hand-cost");
  for (const [point, life] of [
    [hint, 8000],
    [paid, 7000],
  ]) {
    assert.equal(point.response, 5);
    for (const side of [point.coreState, point.neosState]) {
      assert.equal(side.chains[1].code, 90000163);
      assert.equal(side.players[0].life, life);
      assert.equal(side.players[0].zones.MZONE[2].attack, 3300);
    }
  }

  const setTurn = await compareActivationCost("set-turn-cost");
  for (const point of [setTurn.before, setTurn.hint, setTurn.paid]) {
    assert.equal(point.response, 1);
    for (const side of [point.coreState, point.neosState]) {
      assert.equal(side.chains[0].code, 90000163);
      assert.equal(side.chains[0].trigger.zone, "SZONE");
      assert.equal(side.players[0].zones.MZONE[0].attack, 3600);
      assert.equal(side.players[0].life, point === setTurn.paid ? 7500 : 8000);
    }
  }

  const shuffleSet = await compare(
    "shuffle-set",
    0,
    path.join(dir, "shuffle-set-resources"),
  );
  const permutations = new Set();
  for (const [index, point] of shuffleSet.checkpoints.entries()) {
    if (!point.events.some((event) => event.id === 36)) continue;
    const prior = shuffleSet.checkpoints[index - 1];
    // A single step to the shuffle must include the query, even after a swap.
    assert.equal(point.record, prior.record + 1);
    const slots = (p) => p.players[1].zones.SZONE.slice(1, 3);
    const expected = slots(point.coreState).map((card) => card.code);
    assert.deepEqual([...expected].sort(), [90000163, 90000164]);
    permutations.add(expected[0] === slots(prior.coreState)[0].code);
    for (const [i, card] of slots(point.neosState).entries()) {
      assert.equal(card.code, expected[i]);
      assert.equal(card.alias, expected[i]);
      assert.equal(card.type, 4);
      assert.equal(card.position, 10);
      assert.equal(card.revealFlags, 0);
      assert.equal(card.observations.ui.facePreview, true);
      assert.equal(card.observations.ui.visibleIdentity, expected[i]);
    }
  }
  assert.deepEqual(permutations, new Set([true, false]));

  const sort = await compare(
    "deck-sort",
    0,
    path.join(dir, "deck-sort-resources"),
  );
  const prompt = sort.checkpoints.findIndex((point) =>
    point.events.some((event) => event.id === 25),
  );
  assert.ok(prompt > 0);
  const [beforeSort, sorted, bottom] = sort.checkpoints.slice(
    prompt,
    prompt + 3,
  );
  assert.deepEqual(
    sorted.events.map(({ id, code, from, to }) => [
      id,
      code,
      from.slot,
      to.slot,
    ]),
    [
      [50, 0, 3, 3],
      [50, 0, 2, 2],
      [50, 0, 1, 1],
    ],
  );
  const order = [46986414, 90000102, 89631139];
  for (const point of [beforeSort, sorted, bottom]) {
    const deck = point.neosState.players[0].zones.DECK;
    const cards = point === bottom ? deck.slice(0, 3) : deck.slice(1);
    assert.deepEqual(
      cards.map((card) => card.code),
      order,
    );
    assert.equal(cards[1].alias, 46986414);
    assert.equal(cards[1].rank, 0);
    assert.equal(deck.at(-1).observations.ui.visibleIdentity, "unknown");
  }

  const released = await compare("released", 0);
  assert.deepEqual(released.releasedCardCodes, {
    101000001: 89631139,
    101000002: 89631139,
  });
  const opening = released.checkpoints[0];
  const slot = opening.coreState.players[0].zones.DECK.findIndex(
    (card) => card.code === 101000001,
  );
  const deck = opening.neosState.players[0].zones.DECK;
  assert.equal(deck[slot].code, 89631139);
  assert.equal(deck[slot].observations.ui.code, 89631139);
  const input = path.join(dir, "opening.json");
  const report = { ...released, checkpoints: [opening], checkpointCount: 1 };
  await writeFile(input, JSON.stringify(report));
  assert.equal(
    (await invoke("checked", 0, input, "--recheck")).result,
    "equal",
  );

  // Swap just the identities in the two occupied slots. Keep their addresses.
  [deck[0].code, deck[1].code] = [deck[1].code, deck[0].code];
  await writeFile(input, JSON.stringify(report));
  const swapped = await invoke("swapped", 1, input, "--recheck");
  assert.deepEqual(
    swapped.checkpoints[0].differences.map((d) => d.path),
    ["/players/0/zones/DECK/0/code", "/players/0/zones/DECK/1/code"],
  );

  const doc = await compare("board", 0, path.join(dir, "board-resources"));
  assert.equal(doc.termination, "win");
  for (const feature of [
    "counters",
    "nonzeroStatus",
    "modifiedAttack",
    "modifiedDefense",
    "materials",
    "equip",
    "multiLink",
  ])
    assert.equal(doc.coverage.features[feature], "compared");
  const negatedIndex = doc.checkpoints.findIndex((point) =>
    point.events.some((event) => event.id === 72 && event.bytes[0] === 3),
  );
  assert.ok(negatedIndex > 0);
  const negated = doc.checkpoints[negatedIndex];
  const next = doc.checkpoints[negatedIndex + 1];
  assert.deepEqual(next.events, [{ id: 72, bytes: [2] }]);
  for (const key of ["coreState", "neosState"]) {
    assert.equal(negated[key].chains.length, 3);
    assert.equal(negated[key].chainHistory[2].negated, "activation");
    assert.equal(negated[key].chainHistory[2].resolving, true);
    assert.deepEqual(next[key].chains, negated[key].chains.slice(0, 2));
    assert.equal(next[key].chainHistory[1].resolving, true);
    assert.equal(next[key].chainHistory[2].resolving, false);
    assert.equal(next[key].chainHistory[2].solved, true);
    assert.equal(next[key].chainHistory[2].negated, "activation");
  }
  const stale = structuredClone(next.neosState);
  stale.chains.push(negated.neosState.chains[2]);
  assert.deepEqual(
    differences(next.coreState, stale).map((diff) => diff.path),
    ["/chains/2"],
  );

  const solved = doc.checkpoints.find((point) =>
    point.events.some((event) => event.id === 73 && event.bytes[0] === 2),
  );
  assert.ok(solved);
  const sent = doc.checkpoints[doc.checkpoints.indexOf(solved) - 1];
  for (const side of ["coreState", "neosState"]) {
    const card = sent[side].players[0].zones.GRAVE[0];
    assert.deepEqual(card.equipTarget, {
      controller: 0,
      zone: "MZONE",
      slot: 2,
    });
    const resolved = solved[side].players[0].zones.GRAVE[0];
    assert.equal(resolved.code, card.code);
    assert.equal(resolved.equipTarget, null);
  }
  assert.equal(solved.coreState.observations.queriedChains.length, 2);
  for (const side of [solved.coreState, solved.neosState]) {
    assert.deepEqual(
      side.chainHistory.map((link) => link.solved),
      [false, true, true, true],
    );
    assert.deepEqual(
      side.chains.map((link) => link.code),
      [side.chainHistory[0].code],
    );
  }

  const wrongLink = structuredClone(solved.neosState);
  wrongLink.chains[0].code++;
  wrongLink.chainHistory[1].solved = false;
  assert.deepEqual(
    differences(solved.coreState, wrongLink).map((diff) => diff.path),
    ["/chains/0/code", "/chainHistory/1/solved"],
  );

  const shuffleIndex = doc.checkpoints.findIndex((point) =>
    point.events.some((event) => event.id === 33),
  );
  assert.ok(shuffleIndex > 0);
  const shuffled = doc.checkpoints[shuffleIndex];
  const { code, source, trigger } = shuffled.coreState.chains[0];
  assert.equal(source.zone, "HAND");
  assert.equal(
    shuffled.coreState.players[source.controller].zones.HAND.filter(
      (card) => card.code === code,
    ).length,
    2,
  );
  assert.notDeepEqual(
    source,
    doc.checkpoints[shuffleIndex - 1].coreState.chains[0].source,
  );
  const moved = doc.checkpoints[shuffleIndex + 1];
  assert.equal(moved.coreState.chains[0].source.zone, "GRAVE");
  assert.deepEqual(moved.neosState.chains[0].trigger, trigger);
  assert.deepEqual(moved.neosState.chainHistory[1].targets, [trigger]);

  const returned = doc.checkpoints[shuffleIndex + 2];
  const deckSource = { controller: 1, zone: "DECK", slot: 0 };
  for (const side of [returned.coreState, returned.neosState]) {
    assert.deepEqual(side.chains[0].source, deckSource);
    assert.deepEqual(side.chains[0].trigger, trigger);
    assert.deepEqual(side.chainHistory[1].targets, [trigger]);
  }
  const deckShuffle = doc.checkpoints.find(
    (point) =>
      point.batch > returned.batch &&
      point.events.some((event) => event.id === 32),
  );
  assert.ok(deckShuffle);
  assert.equal(deckShuffle.coreState.chains[0].source.zone, "DECK");
  assert.deepEqual(
    deckShuffle.neosState.chains[0].source,
    deckShuffle.coreState.chains[0].source,
  );

  const single = doc.checkpoints.find((point) =>
    point.events.some((event) => event.id === 33 && event.bytes[1] === 1),
  );
  assert.ok(single);
  assert.equal(single.neosState.players[0].zones.HAND[0].rank, 0);

  const handIndex = doc.checkpoints.findIndex((point) =>
    point.events.some(
      ({ id, bytes }) => id === 33 && bytes[0] === 0 && bytes[1] === 3,
    ),
  );
  assert.ok(handIndex > 0);
  const handShuffle = doc.checkpoints[handIndex];
  assert.deepEqual(
    handShuffle.events.map((event) => event.id),
    [33, 32],
  );
  for (const index of [handIndex - 1, handIndex, handIndex + 1]) {
    const { coreState, neosState } = doc.checkpoints[index];
    for (const side of [coreState, neosState]) {
      const hand = side.players[0].zones.HAND;
      assert.deepEqual(
        hand.map(({ code, alias, rank, link, linkMarkers }) => [
          code,
          alias,
          rank,
          link,
          linkMarkers,
        ]),
        [
          [89631139, 89631139, 0, 0, 0],
          [46986414, 46986414, 0, 0, 0],
          [90000102, 46986414, 0, 0, 0],
        ],
      );
    }
  }

  const cleared = structuredClone(handShuffle.neosState);
  const card = cleared.players[0].zones.HAND[0];
  card.alias = 0;
  delete card.rank;
  delete card.link;
  delete card.linkMarkers;
  assert.deepEqual(
    differences(handShuffle.coreState, cleared).map((diff) => diff.path),
    ["alias", "rank", "link", "linkMarkers"].map(
      (field) => "/players/0/zones/HAND/0/" + field,
    ),
  );

  const extraShuffle = doc.checkpoints.findIndex((point) =>
    point.events.some(
      ({ id, bytes }) => id === 39 && bytes[0] === 0 && bytes[1] === 1,
    ),
  );
  assert.ok(extraShuffle > 0);
  for (const index of [extraShuffle - 1, extraShuffle, extraShuffle + 1]) {
    const { coreState, neosState } = doc.checkpoints[index];
    for (const side of [coreState, neosState]) {
      const cards = side.players[0].zones.EXTRA;
      assert.equal(cards.length, 1);
      const { code, alias, level, rank, link, linkMarkers } = cards[0];
      assert.deepEqual(
        [code, alias, level, rank, link, linkMarkers],
        [90000101, 90000101, 0, 4, 0, 0],
      );
    }
  }

  const extraIndex = doc.checkpoints.findIndex((point) =>
    point.events.some(
      ({ from, to }) => from?.zone === "MZONE" && to?.zone === "EXTRA",
    ),
  );
  const attachedIndex = doc.checkpoints.findIndex((point) =>
    point.events.some(
      (event) => event.to?.zone === "EXTRA" && event.to.material === 0,
    ),
  );
  assert.ok(extraIndex > 0);
  assert.ok(attachedIndex > extraIndex + 1);
  const activation = { controller: 0, zone: "MZONE", slot: 2 };
  const extraSource = { controller: 0, zone: "EXTRA", slot: 1 };
  const extra = doc.checkpoints[extraIndex];
  for (const key of ["coreState", "neosState"]) {
    assert.deepEqual(
      doc.checkpoints[extraIndex - 1][key].chains[0].source,
      activation,
    );
    assert.deepEqual(
      extra[key].players[0].zones.EXTRA.map((card) => card.code),
      [90000101, 90000101],
    );
    for (const point of doc.checkpoints.slice(extraIndex, attachedIndex)) {
      const link = point[key].chains[0];
      assert.equal(link.code, 90000101);
      assert.deepEqual(link.source, extraSource);
      assert.deepEqual(link.trigger, activation);
    }
  }

  const wrongSource = structuredClone(extra.neosState);
  wrongSource.chains[0].source = null;
  assert.deepEqual(differences(extra.coreState, wrongSource), [
    { path: "/chains/0/source", core: extraSource, neos: null },
  ]);
  wrongSource.chains[0].source = { ...extraSource, slot: 0 };
  assert.deepEqual(differences(extra.coreState, wrongSource), [
    { path: "/chains/0/source/slot", core: 1, neos: 0 },
  ]);

  const attached = doc.checkpoints[attachedIndex];
  for (const side of [attached.coreState, attached.neosState]) {
    assert.deepEqual(side.chains[0].source, {
      ...extraSource,
      material: 0,
    });
    assert.deepEqual(side.chains[0].trigger, activation);
  }

  const amounts = doc.checkpoints.map(
    (c) => c.coreState.players[0].zones.MZONE[2]?.counters["1"] ?? 0,
  );
  assert.ok(
    amounts.includes(3) &&
      amounts.some((value, i) => value > 0 && value < amounts[i - 1]) &&
      amounts.slice(amounts.indexOf(3)).includes(0),
  );
  const sample = doc.checkpoints.find(
    (c) =>
      c.outcome === "equal" &&
      c.coreState.players[0].zones.MZONE[2]?.counters["1"] === 3 &&
      c.coreState.chains.length,
  );
  assert.ok(sample);
  for (const side of [sample.coreState, sample.neosState]) {
    const xyz = side.players[0].zones.MZONE[2];
    assert.equal(xyz.attack, 1500);
    assert.equal(xyz.defense, 1200);
    assert.equal(xyz.counters["1"], 3);
    assert.deepEqual(xyz.materials, [46986414]);
    assert.ok(side.players.some((p) => p.zones.HAND.length));
    assert.ok(side.chains.length);
  }
  // Recompare the same standalone passing snapshot after changing only Neos.
  for (const [field, value] of [
    ["attack", 1501],
    ["counters/1", 4],
    ["observations/ui/visibleIdentity", 90000102],
  ]) {
    const copy = structuredClone(sample);
    const card = copy.neosState.players[0].zones.MZONE[2];
    if (field === "attack") card.attack = value;
    else if (field === "counters/1") card.counters["1"] = value;
    else card.observations.ui.visibleIdentity = value;
    const input = path.join(dir, "edited.json");
    await writeFile(
      input,
      JSON.stringify({ ...doc, checkpoints: [copy], checkpointCount: 1 }),
    );
    const mismatch = await invoke("checked", 1, input, "--recheck");
    const first = mismatch.firstDifference;
    assert.equal(first.record, sample.record);
    assert.equal(first.response, sample.response);
    assert.equal(first.path, "/players/0/zones/MZONE/2/" + field);
    assert.equal(first.neos, value);
    assert.equal(first.core, value - 1);
  }
  const missing = await invoke(
    "missing",
    2,
    path.join(dir, "zero.yrp"),
    "--resources",
    path.join(dir, "absent"),
  );
  assert.equal(missing.checkpointCount, 0);
  assert.ok(missing.error);
  await writeFile(path.join(dir, "bad.yrp"), Buffer.from("yrp2"));
  assert.equal((await compare("bad", 2)).result, "execution-error");
});

test("store and rendered life must each match the signed core query", () => {
  const core = { players: [{ life: -100, zones: {} }] };
  const compare = (life, uiLife) =>
    differences(core, {
      players: [{ life, observations: { uiLife }, zones: {} }],
    });
  const store = "/players/0/life";
  const bar = "/players/0/observations/uiLife";
  assert.deepEqual(compare(-100, -100), []);
  assert.deepEqual(compare(0, -100), [{ path: store, core: -100, neos: 0 }]);
  assert.deepEqual(compare(-100, 0), [{ path: bar, core: -100, neos: 0 }]);
  assert.deepEqual(compare(-99, null), [
    { path: store, core: -100, neos: -99 },
    { path: bar, core: -100, neos: null },
  ]);
});

test("only card identities use release redirects at their own addresses", () => {
  const old = 101000001,
    official = 89631139;
  const redirects = { [old]: official };
  const board = (code) => ({
    players: [
      {
        life: 8000,
        observations: { uiLife: 8000 },
        zones: {
          HAND: [
            {
              code,
              alias: code,
              materials: [code],
              attack: code,
              observations: { ui: { code, visibleIdentity: code } },
            },
          ],
        },
      },
    ],
    chains: [{ code }],
    chainHistory: [{ code }],
  });
  const core = board(old),
    neos = board(official);
  const card = neos.players[0].zones.HAND[0];
  const at = "/players/0/zones/HAND/0/";
  assert.deepEqual(differences(core, neos, redirects), [
    { path: at + "attack", core: old, neos: official },
  ]);
  card.attack = old;
  assert.ok(differences(core, neos).some((d) => d.path === at + "code"));
  for (const face of ["unknown", 46986414]) {
    card.observations.ui.visibleIdentity = face;
    assert.deepEqual(differences(core, neos, redirects), [
      { path: at + "observations/ui/visibleIdentity", core: old, neos: face },
    ]);
  }
});

function emptyFieldDuel(chains = []) {
  // MSG_RELOAD_FIELD, rule, two empty player fields, then the queried stack.
  const field = Uint8Array.of(
    162,
    5,
    ...new Uint8Array(50),
    chains.length,
    ...chains.flat(),
  );
  return {
    queryFieldInfo: () => ({ raw: field }),
    queryFieldCard: () => ({ raw: new Uint8Array() }),
  };
}

test("MSG_WIN interrupts unresolved links but preserves the raw field query", async () => {
  const boards = [];
  const observe = coreObserver(
    { hostName: "A", clientName: "B", responses: [] },
    (point) => boards.push(structuredClone(point.coreState)),
  );
  // Each field entry also forms the payload of MSG_CHAINING before its index.
  const links = [1, 2, 3].map((code) => {
    const location = [0, 4, code]; // controller 0, MZONE, distinct slots
    return [code, 0, 0, 0, ...location, 1, ...location, 0, 0, 0, 0];
  });
  const pending = links.slice(0, 2);
  await observe({ duel: emptyFieldDuel(), batch: -1, messages: [] });
  // The query can expose a link before the first MSG_CHAINING.
  await observe({ duel: emptyFieldDuel([links[0]]), batch: 0, messages: [] });
  assert.equal(boards.at(-1).chains[0].code, 1);
  await observe({
    duel: emptyFieldDuel(links),
    batch: 1,
    messages: links.map((link, i) => Uint8Array.of(70, ...link, i + 1)),
  });
  await observe({
    duel: emptyFieldDuel(links),
    batch: 2,
    messages: [Uint8Array.of(73, 3)],
  });
  await observe({
    duel: emptyFieldDuel(pending),
    batch: 3,
    messages: [Uint8Array.of(5, 0, 2)],
  });

  const [solved, won] = boards.slice(-2);
  assert.deepEqual(
    solved.chains.map((link) => link.code),
    [1, 2],
  );
  assert.deepEqual(
    solved.chainHistory.map((link) => link.solved),
    [false, false, true],
  );
  assert.deepEqual(won.winner, { controller: 0, reason: 2 });
  assert.deepEqual(won.observations.queriedChains, solved.chains);
  assert.deepEqual(won.chainHistory, []);
  assert.deepEqual(won.chains, []);
  const stale = { players: [], chains: solved.chains };
  assert.deepEqual(
    differences({ players: [], chains: won.chains }, stale).map((d) => d.path),
    ["/chains/0", "/chains/1"],
  );
});

test("attack keeps its declared target through a move and clears at damage-step end or cancellation", async () => {
  const duel = emptyFieldDuel();
  const boards = [];
  const observe = coreObserver(
    { hostName: "A", clientName: "B", responses: [] },
    async (point) => boards.push(point.coreState),
  );
  const attacked = Uint8Array.of(110, 0, 4, 1, 1, 1, 4, 2, 4);
  for (const [i, msg] of [
    null,
    attacked,
    Uint8Array.of(113),
    Uint8Array.of(50, 1, 0, 0, 0, 1, 4, 2, 4, 1, 1, 0, 2, 0, 0, 0, 0),
    Uint8Array.of(114),
    attacked,
    Uint8Array.of(112),
  ].entries()) {
    await observe({
      duel,
      batch: i - 1,
      response: 0,
      record: i,
      messages: msg ? [msg] : [],
      status: 0,
    });
  }
  assert.deepEqual(boards[1].attack, {
    attacker: { controller: 0, zone: "MZONE", slot: 1 },
    target: { controller: 1, zone: "MZONE", slot: 2 },
    direct: false,
  });
  assert.deepEqual(boards[2].attack, boards[1].attack);
  assert.equal(boards[2].phase, 0x20);
  assert.deepEqual(boards[3].attack, boards[1].attack);
  const core = { players: [], attack: boards[3].attack };
  const neos = structuredClone(core);
  neos.attack.target.slot = 0;
  assert.deepEqual(differences(core, neos), [
    { path: "/attack/target/slot", core: 2, neos: 0 },
  ]);
  assert.equal(boards[4].attack, null);
  assert.deepEqual(boards[5].attack, boards[1].attack);
  assert.equal(boards[6].attack, null);
});

test("a normal write cancels the progress probe and a rejected write stays failed", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const probe = t.mock.fn();
  await waitForBoardWrite(136, Promise.resolve(), probe);
  await assert.rejects(
    waitForBoardWrite(138, Promise.reject(Error("write failed")), probe),
    /write failed/,
  );
  t.mock.timers.runAll();
  await Promise.resolve();
  assert.equal(probe.mock.callCount(), 0);
});

test("a missing reply requires confirmation of the same written record", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const first = Promise.withResolvers();
  const confirmed = waitForBoardWrite(136, first.promise, async () => 136);
  t.mock.timers.runAll();
  await confirmed;

  const second = Promise.withResolvers();
  const stale = t.mock.fn(async () => 136);
  const pending = waitForBoardWrite(138, second.promise, stale);
  first.resolve();
  t.mock.timers.runAll();
  await delay(0);
  assert.equal(stale.mock.callCount(), 1);
  second.reject(Error("record 138 failed"));
  await assert.rejects(pending, /record 138 failed/);
});

test("a failed browser close cannot skip or indefinitely await Vite shutdown", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const browser = {
    close: async () => {
      throw Error("disconnected");
    },
  };
  const server = { close: t.mock.fn(() => new Promise(() => {})) };
  await shutdown(browser, server, 10);
  assert.equal(server.close.mock.callCount(), 1);
  assert.deepEqual(
    warn.mock.calls.map((call) => call.arguments[0]),
    [
      "Failed to close Chrome: disconnected",
      "Failed to close Vite: timed out after 10 ms",
    ],
  );
});

test(
  "a slow summary pipe drains before the leaked-handle deadline",
  { timeout: 15000 },
  async (t) => {
    const child = spawn(process.execPath, [
      "--input-type=module",
      "-e",
      `
      import { guardAgainstLeakedHandles } from "./scripts/yrp-comparison/shutdown.mjs";
      process.stdout.write("x".repeat(4 * 1024 * 1024));
      console.log("summary");
      console.error("ready");
      await guardAgainstLeakedHandles();
    `,
    ]);
    t.after(() => child.kill());
    const closed = once(child, "close");
    await once(child.stderr, "data");
    // Hold the read end longer than the guard's one-second grace period.
    await delay(1500);
    const output = await text(child.stdout);
    assert.deepEqual(await closed, [0, null]);
    assert.ok(output.endsWith("summary\n"));
  },
);
