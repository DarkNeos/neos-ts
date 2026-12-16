import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { ActiveActionProcess } from "../../src/stores/activeActionProcess.ts";
import {
  CardSelectionProcess,
  type SelectionResponse,
} from "../../src/stores/cardSelectionProcess.ts";
import { notifyDuelAction, onDuelAction } from "../../src/stores/duelAction.ts";
import { DuelChoice } from "../../src/stores/duelChoice.ts";
import {
  openDuelList,
  optionMask,
  sortRanks,
} from "../../src/stores/duelList.ts";
import {
  openAnswers,
  openCounters,
  openDeclaration,
} from "../../src/stores/duelPrompts.ts";
import { openPlacement, type Slot } from "../../src/stores/placement.ts";

function observe(t: TestContext) {
  const events: string[] = [];
  t.after(
    onDuelAction(({ kind, initiator, stage }) =>
      events.push([kind, stage, initiator].join(" ")),
    ),
  );
  return events;
}

const eligible = () => true;
const entries = (...values: number[]) =>
  values.map((response) => ({ response }));

test("menu and exact choices agree on card commands, phase transitions and source", async (t) => {
  const events = observe(t);
  for (const actor of ["human", "agent"] as const) {
    const actions = new ActiveActionProcess<string>();
    const sent: [string, number][] = [];
    const adapter = {
      eligible,
      clear() {},
      send(source: string, response: number) {
        sent.push([source, response]);
        return true;
      },
      chooseCard: async () => undefined,
      chooseEffect: async () => undefined,
    };
    for (const [source, card, response] of [
      ["idle", "summon", 0],
      ["idle", "set", 4],
      ["battle", "attack", 1],
    ] as const) {
      const phase = source === "idle" ? "battle" : "main2";
      const open = () =>
        actions.open(
          {
            source,
            actions: [{ card, interactType: 1, response }],
            phases: { [phase]: source === "idle" ? 6 : 2 },
          },
          adapter,
        );
      const id = open();
      const [menu] = actions.options([card]);
      const [exact] = actions.choices();
      assert.deepEqual(
        [menu.response, menu.responseSource],
        [exact.response, source],
      );
      assert.deepEqual(actions.phases(), [phase]);
      assert.equal(
        actor === "human" ? await menu.choose() : exact.submit(actor),
        true,
      );
      assert.equal(actions.submitPhase(id, phase), false);
      if (card !== "summon")
        assert.equal(
          actions.submitPhase(open(), phase, undefined, actor),
          true,
        );
      assert.equal(exact.submit(actor), false);
    }
    assert.deepEqual(sent, [
      ["idle", 0],
      ["idle", 4],
      ["idle", 6],
      ["battle", 1],
      ["battle", 2],
    ]);
    assert.deepEqual(
      events.splice(0),
      sent.map(([source]) => source + " submit " + actor),
    );
  }
});

test("sort completion, option masks and reset follow the current ordered edits", (t) => {
  const events = observe(t);
  const choice = new DuelChoice<number[]>(() => {});
  const sent: (number | number[])[] = [];
  const sort = () =>
    openDuelList(choice, entries(0, 1, 2), 3, {
      kind: "sort",
      respond(values) {
        sent.push(sortRanks(values));
        return true;
      },
    })!.list;
  const first = sort();
  assert.equal(first.toggle(2, "agent"), true);
  assert.equal(first.toggle(3), false);
  assert.equal(first.submit(), false);
  assert.deepEqual(sent, []);
  assert.equal(first.fill(), true);
  const second = sort();
  assert.equal(first.keep(), false);
  second.toggle(0);
  second.toggle(0, "agent");
  second.toggle(2);
  second.clear();
  assert.deepEqual([...second.selected], []);
  second.keep("agent");
  const mask = openDuelList(choice, entries(1, 2, 4), 2, {
    kind: "option",
    respond(values) {
      sent.push(optionMask(values));
      return true;
    },
  })!.list;
  mask.toggle(1);
  mask.toggle(2, "agent");
  assert.equal(mask.available(4), false);
  assert.equal(mask.submit("agent"), true);
  assert.equal(mask.submit(), false);
  assert.deepEqual(sent, [[1, 2, 0], [255], 3]);
  assert.deepEqual(events, [
    "sort edit agent",
    "sort submit human",
    "sort edit human",
    "sort edit agent",
    "sort edit human",
    "sort edit human",
    "sort submit agent",
    "option edit human",
    "option edit agent",
    "option submit agent",
  ]);
});

test("placement rejects a mirrored extra slot, a failed send and an identical stale prompt", (t) => {
  const events = observe(t);
  const choice = new DuelChoice<Slot[]>(() => {});
  const selected: Slot[] = [];
  const places = [
    { controller: 0, zone: 4, sequence: 5 },
    { controller: 1, zone: 4, sequence: 6 },
    { controller: 0, zone: 4, sequence: 0 },
  ];
  const cancel = { controller: 0, zone: 0, sequence: 0 };
  const sent: Slot[][] = [];
  let online = false;
  const open = () =>
    openPlacement(choice, places, selected, 2, 4, cancel, {
      eligible,
      respond(values) {
        if (!online) return false;
        sent.push(values);
        return true;
      },
    });
  const first = open();
  const [left, mirror, next] = first.candidates;
  assert.equal(left.pick("agent"), true);
  assert.equal(mirror.available(), false);
  assert.equal(mirror.pick(), false);
  assert.equal(next.pick(), false);
  assert.deepEqual(selected, [places[0]]);
  online = true;
  assert.equal(next.pick(), true);
  selected.length = 0;
  const second = open();
  assert.equal(first.cancelPlacement!(), false);
  assert.equal(left.pick(), false);
  assert.equal(second.cancelPlacement!("agent"), true);
  assert.deepEqual(sent, [[places[0], places[2]], [cancel]]);
  assert.deepEqual(events, [
    "place edit agent",
    "place submit human",
    "place submit agent",
  ]);
});

test("a failed selection keeps the original edits and a reentrant send only closes its owner", async (t) => {
  const events = observe(t);
  const selection = new CardSelectionProcess<{ response: number }>(
    notifyDuelAction,
  );
  const request = {
    min: 1,
    max: 1,
    single: false,
    cancelable: true,
    mustSelects: [],
    selectables: entries(3),
    totalLevels: 0,
    overflow: false,
  };
  let online = false;
  const sent: SelectionResponse[] = [];
  const result = selection.open(
    request,
    ({ response }) => {
      if (!online || !response) return false;
      sent.push(response);
      assert.equal(selection.submit(), false);
      selection.open(request);
      return true;
    },
    { preselect: true },
  );
  const old = selection.controls(selection.state.id);
  assert.deepEqual([...selection.state.selected], [0]);
  assert.equal(old.quick(0, "agent"), false);
  assert.deepEqual([...selection.state.selected], [0]);
  assert.deepEqual(events, []);
  online = true;
  assert.equal(old.submit(), true);
  assert.deepEqual(await result, request.selectables);
  assert.equal(old.toggle(0), false);
  assert.equal(old.cancel("agent"), false);
  assert.deepEqual(sent, [{ kind: "multiple", values: [3] }]);
  assert.equal(selection.state.active, true);
  assert.deepEqual([...selection.state.selected], []);
  selection.reset();
  assert.deepEqual(events, ["card submit human"]);
});

test("mandatory sums, tributes, chain targets and pass have the same responses on both paths", (t) => {
  const events = observe(t);
  for (const actor of ["human", "agent"] as const) {
    const sent: SelectionResponse[] = [];
    const selection = new CardSelectionProcess<{
      response: number;
      level1?: number;
      level2?: number;
      tributeValue?: number;
    }>(notifyDuelAction);
    const open = (overrides: Partial<Parameters<typeof selection.open>[0]>) => {
      selection.open(
        {
          min: 1,
          max: 1,
          single: false,
          overflow: false,
          totalLevels: 0,
          cancelable: false,
          selectables: entries(7, 8),
          mustSelects: [],
          ...overrides,
        },
        ({ response }) => {
          if (response) sent.push(response);
        },
      );
      return selection.controls(selection.state.id);
    };
    const sum = open({
      selectionKind: "sum",
      totalLevels: 7,
      mustSelects: [{ response: 9, level1: 3 }],
      selectables: [
        { response: 7, level1: 1 },
        { response: 8, level1: 2, level2: 4 },
      ],
    });
    assert.equal(sum.answer(0, actor), false);
    assert.equal(sum.answer(1, actor), true);
    assert.equal(sum.submit(actor), true);
    const tribute = open({
      selectionKind: "tribute",
      min: 2,
      selectables: [{ response: 5, tributeValue: 2 }],
    });
    tribute.answer(0, actor);
    tribute.submit(actor);
    open({ isChain: true, cancelable: true }).cancel(actor);
    const forced = open({ isChain: true });
    assert.ok(!forced.cancel(actor));
    forced.answer(0, actor);
    open({}).answer(1, actor);
    assert.deepEqual(sent, [
      { kind: "multiple", values: [9, 8] },
      { kind: "multiple", values: [5] },
      { kind: "single", value: -1 },
      { kind: "single", value: 7 },
      { kind: "multiple", values: [8] },
    ]);
    assert.deepEqual(
      events.splice(0),
      [
        "sum edit",
        "sum submit",
        "tribute edit",
        "tribute submit",
        "chain submit",
        "chain submit",
        "card submit",
      ].map((step) => step + " " + actor),
    );
  }
});

test("counter edits and declaration validation survive takeover and reject old commands", (t) => {
  const events = observe(t);
  const sent: (number[] | number)[] = [];
  const adapter = {
    eligible,
    respond(value: number[] | number) {
      sent.push(value);
      return true;
    },
  };
  const payment = openCounters(
    new DuelChoice<number[]>(() => {}),
    { min: 2, options: [{ max: 1 }, { max: 2 }] },
    adapter,
    () => {},
  );
  assert.equal(payment.adjust(0, 1, "agent"), true);
  assert.equal(payment.adjust(0, 1, "agent"), false);
  assert.equal(payment.set(1, -1), false);
  assert.equal(payment.set(1, 0.5), false);
  assert.equal(payment.submit(), false);
  payment.pick(1);
  assert.equal(payment.submit(), true);
  assert.equal(payment.set(1, 0), false);
  const cards = [{ id: 7 }, { id: 8 }];
  const request = openDeclaration(
    new DuelChoice<number>(() => {}),
    {
      search: () => cards,
      find: (id) => ({ id }),
      legal: (card) => card.id === 7,
    },
    adapter,
  );
  assert.deepEqual(request.search(""), [cards[0]]);
  assert.deepEqual(request.lookup(8), []);
  assert.equal(request.submit(8, "agent"), false);
  request.select(cards[0]);
  assert.equal(request.submit(7, "agent"), true);
  assert.equal(request.confirm(), false);
  assert.deepEqual(sent, [[1, 1], 7]);
  assert.deepEqual(events, [
    "counter edit agent",
    "counter edit human",
    "counter submit human",
    "announce edit human",
    "announce submit agent",
  ]);
});

test("position, yes/no and purely local confirmations validate and resolve even if closing throws", async (t) => {
  const events = observe(t);
  const warnings = t.mock.method(console, "warn", () => {});
  const sent: (number | boolean)[] = [];
  const adapter = {
    eligible,
    respond(value: number | boolean) {
      sent.push(value);
      return true;
    },
  };
  const position = openAnswers(
    new DuelChoice<number>(() => {
      throw Error("exit animation");
    }),
    "position",
    [1, 4],
    adapter,
  );
  assert.equal(position.submit(2), false);
  assert.equal(position.submit(4, "agent"), true);
  assert.equal(await position.result, 4);
  assert.equal(position.submit(1), false);
  assert.equal(warnings.mock.callCount(), 1);
  const choice = new DuelChoice<boolean>(() => {});
  assert.equal(
    openAnswers(choice, "yesNo", [true, false], adapter).submit(false),
    true,
  );
  const local = openAnswers(choice, "confirm", [true], {
    eligible,
    respond: () => true,
  });
  assert.equal(local.submit(false), false);
  assert.equal(local.submit(true, "agent"), true);
  assert.deepEqual(sent, [4, false]);
  assert.deepEqual(events, [
    "position submit agent",
    "yesNo submit human",
    "confirm submit agent",
  ]);
});

test("throwing completions release only their original card wait", async (t) => {
  const events = observe(t);
  const selection = new CardSelectionProcess<{ response: number }>(
    notifyDuelAction,
  );
  const request = {
    min: 1,
    max: 1,
    single: false,
    cancelable: false,
    mustSelects: [],
    selectables: entries(3),
    totalLevels: 0,
    overflow: false,
  };
  for (const replace of [false, true]) {
    const pending = selection.open(request, () => {
      if (replace) selection.open(request);
      throw new Error("interrupted completion");
    });
    assert.throws(() => selection.quickSubmit(0), /interrupted completion/);
    assert.equal(selection.state.active, replace);
    assert.deepEqual(await pending, []);
    selection.reset();
  }
  assert.deepEqual(events, []);
});
