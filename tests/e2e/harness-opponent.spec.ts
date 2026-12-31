import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";
import * as w from "ygopro-msg-encode";
import { observeAudio, playback } from "./helpers/audio";
import { clickCardAction, duelCard, getPlayerLife } from "./helpers/live";
import { openOpponent } from "./helpers/opponent";
test.use({ actionTimeout: 8000 });

const game = (msg: w.YGOProMsgBase) =>
  Buffer.from(new w.YGOProStocGameMsg().fromPartial({ msg }).toFullPayload());
const start = (playerType: number) =>
  game(
    new w.YGOProMsgStart().fromPartial({
      playerType,
      duelRule: 5,
      startLp0: 8000,
      startLp1: 8000,
      player0: { deckCount: 40, extraCount: 0 },
      player1: { deckCount: 40, extraCount: 0 },
    }),
  );
const win = game(new w.YGOProMsgWin().fromPartial({ player: 0, type: 4 }));
const turn = (player: number) =>
  game(new w.YGOProMsgNewTurn().fromPartial({ player }));
const phase = (phase: number) =>
  game(new w.YGOProMsgNewPhase().fromPartial({ phase }));
const damage = game(
  new w.YGOProMsgDamage().fromPartial({ player: 0, value: 700 }),
);
const enter = (name: string, pos: number) =>
  Buffer.from(
    new w.YGOProStocHsPlayerEnter().fromPartial({ name, pos }).toFullPayload(),
  );
const card = (sequence: number, controller = 0, location = 1) => ({
  code: sequence === 1 ? 46986414 : 89631139,
  controller,
  location,
  sequence,
  subsequence: 0,
});
const cards = [card(0), card(1), card(2)];
const pick = game(
  new w.YGOProMsgSelectCard().fromPartial({
    player: 0,
    count: 3,
    min: 2,
    max: 2,
    cards,
  }),
);
const chain = (player: number, forced: number) =>
  game(
    new w.YGOProMsgSelectChain().fromPartial({
      player,
      count: 1,
      specialCount: 0,
      chains: [{ ...card(0, player, 16), forced, desc: 0, edesc: 0 }],
    }),
  );
function framed(payload: number[]) {
  const data = Buffer.from([payload.length + 1, 0, 1, ...payload]);
  return data;
}
const blue = Buffer.alloc(4);
blue.writeUInt32LE(89631139);
const idle = framed([11, 0, 1, ...blue, 0, 2, 0, 0, 0, 0, 0, 0, 1, 1, 0]);
const battle = framed([10, 0, 0, 0, 1, 1]);
const ready = Buffer.concat(
  [9, 25].map((status) =>
    new w.YGOProStocHsPlayerChange().fromPartial({ status }).toFullPayload(),
  ),
);
const hand = new w.YGOProStocSelectHand().toFullPayload();
const tp = new w.YGOProStocSelectTp().toFullPayload();
const draw = (player: number, code: number) =>
  game(new w.YGOProMsgDraw().fromPartial({ player, count: 1, cards: [code] }));
const position = game(
  new w.YGOProMsgSelectPosition().fromPartial({
    player: 0,
    code: 89631139,
    positions: 5,
  }),
);
const places = game(
  new w.YGOProMsgSelectPlace().fromPartial({
    player: 0,
    count: 1,
    flag: 0xfffffffc,
  }),
);
const sort = game(
  new w.YGOProMsgSortCard().fromPartial({ player: 0, count: 3, cards }),
);
const number = game(
  new w.YGOProMsgAnnounceNumber().fromPartial({
    player: 0,
    count: 2,
    numbers: [3, 5],
  }),
);
const reveal = game(
  new w.YGOProMsgConfirmCards().fromPartial({
    player: 0,
    count: 4,
    cards: [...cards, card(3)],
  }),
);

async function mockPair(page: Page, fault = "") {
  const sockets: WebSocketRoute[] = [];
  const sends: Buffer[][] = [[], [], [], []];
  const names: string[] = [];
  const codes: string[] = [];
  const packets = (seat: number, op: number) =>
    sends[seat].filter((b) => b[2] === op);
  await page.routeWebSocket(/^wss:\/\//, (socket) => {
    const i = sockets.length;
    if (i === 2) names.length = 0;
    sockets.push(socket);
    socket.onMessage((bytes) => {
      const b = Buffer.from(bytes);
      sends[i].push(b);
      if (b[2] === 16)
        names[i % 2] = new w.YGOProCtosPlayerInfo().fromPayload(
          b.subarray(3),
        ).name;
      if (b[2] !== 18) return;
      codes.push(new w.YGOProCtosJoinGame().fromPayload(b.subarray(3)).pass);
      const info = {
        mode: 0,
        duel_rule: 5,
        start_lp: 8000,
        start_hand: 5,
        draw_count: 1,
        time_limit: 240,
        lflist: 123,
      };
      if (i === 1 && fault === "rules") info.lflist++;
      socket.send(
        Buffer.concat([
          new w.YGOProStocJoinGame().fromPartial({ info }).toFullPayload(),
          new w.YGOProStocTypeChange()
            .fromPartial({ type: i % 2 === 0 || fault === "host" ? 16 : 1 })
            .toFullPayload(),
          ...names.map(enter),
        ]),
      );
      if (i % 2 === 1 && fault !== "missing")
        sockets[i - 1].send(
          enter(fault === "intruder" ? "Stranger" : names[1], 1),
        );
    });
  });
  return { sockets, sends, packets, codes };
}

async function setup(
  page: Page,
  deck = "Drytron",
  fault = "",
  beforePick?: () => Promise<void>,
) {
  const { sockets, sends, packets, codes } = await mockPair(page, fault);
  const harness = await openOpponent(page, deck, beforePick);
  const call = await harness.invite();
  const respond = async (desc: string, decision?: any) => {
    const d = decision ?? (await call("waitForDecision"));
    expect(d, JSON.stringify(await call("status"))).toBeTruthy();
    const action = d.actions.find((a) => a.description.startsWith(desc));
    expect(action, JSON.stringify(d.actions)).toBeTruthy();
    const answer = {
      requestId: d.requestId,
      revision: d.revision,
      actionId: action.id,
    };
    expect(await call("act", answer)).toBe("submitted");
    expect(await call("act", answer)).toBe("rejected");
    return d;
  };
  const prepare = async () => {
    const r = await call("waitForAction");
    expect(r?.action).toBe("ready");
    expect(codes).toEqual([codes[0], codes[0]]);
    expect(packets(0, 2)).toHaveLength(0);
    expect(packets(1, 2)).toHaveLength(0);
    expect(await call("ready", r.requestId)).toBe("submitted");
    expect(await call("ready", r.requestId)).toBe("rejected");
    await page.getByTestId("waitroom-ready-toggle").click();
    await expect.poll(() => packets(0, 34).length).toBe(1);
    sockets.forEach((s) => s.send(ready));
    await page.getByTestId("waitroom-start").click();
    await expect.poll(() => packets(0, 37).length).toBe(1);
    expect(packets(1, 37)).toHaveLength(0);
  };
  const begin = async (guestFirst: boolean) => {
    await prepare();
    sockets.forEach((s) =>
      s.send(
        Buffer.concat([new w.YGOProStocDuelStart().toFullPayload(), hand]),
      ),
    );
    const h = await call("waitForAction");
    expect(await call("chooseHand", h.requestId, "rock")).toBe("submitted");
    await page.getByTestId("waitroom-mora-rock").click();
    sockets.forEach((s) => s.send(Buffer.from(hand)));
    const tie = await call("waitForAction");
    expect(tie.requestId).not.toBe(h.requestId);
    expect(await call("chooseHand", h.requestId, "rock")).toBe("rejected");
    expect(await call("chooseHand", tie.requestId, "rock")).toBe("submitted");
    await page.getByTestId("waitroom-mora-rock").click();
    await expect.poll(() => packets(0, 3).length).toBe(2);
    const self = Number(guestFirst);
    sockets[self].send(Buffer.from(tp));
    if (guestFirst)
      expect(
        await call(
          "chooseTurn",
          (await call("waitForAction")).requestId,
          "first",
        ),
      ).toBe("submitted");
    else await page.getByTestId("waitroom-tp-first").click();
    await expect.poll(() => packets(self, 4).length).toBe(1);
    sockets.forEach((s, i) =>
      s.send(
        Buffer.concat([
          start(i === self ? 0 : 1),
          draw(0, i === self ? 89631139 : 0),
          draw(1, i === self ? 0 : 46986414),
          turn(0),
          phase(4),
          damage,
        ]),
      ),
    );
    expect(await call("waitForAction")).toEqual({ action: "duel" });
    await expect(page.getByTestId("duel-toolbar")).toHaveCount(1);
    await expect
      .poll(() => getPlayerLife(page, guestFirst ? "op" : "me"))
      .toBe(7300);
    await expect
      .poll(async () => (await call("observe"))?.life)
      .toEqual(
        guestFirst
          ? { self: 7300, opponent: 8000 }
          : { self: 8000, opponent: 7300 },
      );
    expect(await harness.evaluate("!!window.neosDuelAgent")).toBe(false);
  };
  return { sockets, sends, packets, prepare, begin, respond, call, harness };
}

async function chooseServer(page: Page, name: string) {
  await page.getByTestId("harness-server").click();
  await page
    .locator(".neos-select-item-option:visible")
    .filter({ hasText: name })
    .click();
}

for (const [name, expected] of [
  ["Koishi服", "wss://koishi.momobako.com:7211/"],
  ["超先行服", "wss://koishi.momobako.com:889/"],
  ["408环境", "wss://koishi.momobako.com:1408/"],
  ["1103环境", "wss://ws.ocg1103nexus.com/neos"],
  ["自定义服务器", "wss://duel.example.test:2443/room?mode=single"],
]) {
  test("both invited seats use " + name, async ({ page }) => {
    const { sockets, codes, packets } = await mockPair(page);
    const harness = await openOpponent(page);
    await expect(page.getByTestId("harness-server")).toContainText("Koishi服");
    await chooseServer(page, name);
    if (name === "自定义服务器") {
      await page
        .getByTestId("harness-server-address")
        .fill("  duel.example.test:2443/room?mode=single  ");
    }
    const call = await harness.invite();
    const ready = await call("waitForAction");
    expect(ready?.action).toBe("ready");
    expect(sockets.map((s) => s.url())).toEqual([expected, expected]);
    expect(codes).toEqual([codes[0], codes[0]]);
    expect(packets(0, 2)).toHaveLength(0);
    expect(await call("ready", ready.requestId)).toBe("submitted");
    await expect.poll(() => packets(1, 2)).toHaveLength(1);
    await call("stop");
  });
}

test("a pending invitation expires exactly ten minutes after issue", async ({
  page,
}) => {
  await page.clock.install();
  const { sockets } = await mockPair(page);
  const harness = await openOpponent(page);
  const issuedAt = (await page.evaluate(() => Date.now())) + 5_000;
  await page.clock.pauseAt(issuedAt);
  const invite = page.getByTestId("harness-invite");
  await invite.click();
  const invitation = await harness.call("pending");
  expect(invitation.expiresAt).toBe(issuedAt + 600_000);
  await page.clock.fastForward(599_999);
  expect(await harness.call("pending")).toEqual(invitation);
  await page.clock.fastForward(1);
  expect(await harness.call("pending")).toBeNull();
  expect(await harness.call("create", invitation.inviteId)).toBeNull();
  await expect(invite).toBeEnabled();
  expect(sockets).toHaveLength(0);
});

test("only a valid endpoint enables an invitation and copied prompts are scoped to one guest", async ({
  page,
}) => {
  const { sockets } = await mockPair(page);
  const harness = await openOpponent(page);
  const dialog = page.getByRole("dialog", { name: "单人模式" });
  await expect(dialog).not.toContainText("主卡组 / 额外卡组");
  await expect(dialog).not.toContainText("CDP");
  await chooseServer(page, "自定义服务器");
  const input = page.getByTestId("harness-server-address");
  const invite = page.getByTestId("harness-invite");
  const copy = page.getByTestId("harness-copy-prompt");
  await expect(invite).toHaveText("确认卡组并邀请 Agent");
  await expect(invite).toBeDisabled();
  await expect(copy).toHaveCount(0);
  for (const bad of [
    "ws://example.test",
    "https://example.test",
    "wss://u:p@example.test",
    "host:99999",
    "//other.test",
  ]) {
    await input.fill(bad);
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(invite).toBeDisabled();
  }
  await input.fill("wss://duel.example.test:443/neos?secret=private");
  await expect(input).toHaveAttribute("aria-invalid", "false");
  await invite.click();
  const old = await harness.call("pending");
  expect(old.inviteId).toBeTruthy();
  await expect(input).toBeDisabled();
  await expect(dialog.getByRole("status")).toHaveText("等待 Agent 接入...");
  await expect(copy).toContainText("复制提示词给 Agent");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error("Denied");
        },
      },
    });
  });
  await copy.click();
  await expect(page.getByText("复制失败", { exact: true })).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          document.body.dataset.prompt = text;
        },
      },
    });
  });
  await copy.click();
  const prompt = await page.locator("body").getAttribute("data-prompt");
  expect(prompt).toContain(old.inviteId);
  expect(prompt).toContain("window.neosAgent.opponent");
  expect(prompt).toContain("waitForDecision");
  expect(prompt).not.toMatch(/duel.example.test|secret|private|Drytron|Hero/);
  expect(await harness.call("pending")).toEqual(old);
  await dialog.getByRole("button", { name: "取消邀请" }).click();
  await expect(copy).toHaveCount(0);
  await invite.click();
  await copy.click();
  const next = await harness.call("pending");
  await expect(page.locator("body")).toHaveAttribute(
    "data-prompt",
    new RegExp(next.inviteId),
  );
  expect(next.inviteId).not.toEqual(old.inviteId);
  expect(await harness.call("create", old.inviteId)).toBeNull();
  await dialog.getByRole("button", { name: "Winbot" }).click();
  expect(await harness.call("pending")).toBeNull();
  expect(sockets).toHaveLength(0);
});

for (const fault of ["intruder", "host", "rules", "missing"]) {
  test("no deck upload on " + fault, async ({ page }) => {
    const { sockets, packets, call } = await setup(page, "Hero", fault);
    await expect.poll(() => sockets.length).toBe(2);
    if (fault === "missing") {
      await expect(page.getByTestId("waitroom-ready-toggle")).toHaveCount(0);
      await call("stop");
    }
    await expect.poll(async () => (await call("status")).stage).toBe("stopped");
    for (const i of [0, 1]) expect(packets(i, 2)).toHaveLength(0);
    expect(await call("deck")).toBeNull();
  });
}

test("only the guest answers an off-turn chain while the player summons and retains an independent selection", async ({
  page,
}) => {
  const { sockets, packets, begin, respond, call } = await setup(page);
  await begin(false);
  expect(packets(0, 2)).toEqual(packets(1, 2));
  sockets[0].send(idle);
  await clickCardAction(
    page,
    duelCard(page, { controller: 0, zone: "HAND", idleAction: "SUMMON" }),
    "summon",
  );
  await expect.poll(() => packets(0, 1).length).toBe(1);
  sockets[0].send(pick);
  const options = page.getByTestId("duel-select-card-option");
  await options.nth(2).click();
  sockets[1].send(chain(1, 0));
  const d = await call("waitForDecision");
  expect(d.actor).toBe("opponent");
  expect(d.actions).toHaveLength(2);
  expect(
    d.cards.find((c) => c.zone === "HAND" && c.side === "opponent"),
  ).toBeUndefined();
  await respond("PASS", d);
  await expect.poll(() => packets(1, 1).length).toBe(1);
  expect(packets(0, 1)).toHaveLength(1);
  await expect(page.getByTestId("duel-select-card-progress")).toHaveText(
    "1 / 2",
  );
  sockets[1].send(chain(1, 1));
  const forced = await call("waitForDecision", d.requestId);
  expect(forced.actions).toHaveLength(1);
  await respond("CHAIN", forced);
  const waiting = call("waitForDecision", forced.requestId);
  await page.getByTestId("harness-stop").click();
  expect(await waiting).toBeNull();
  expect(await call("observe")).toBeNull();
  await options.nth(1).click();
  await page.getByTestId("duel-select-card-submit").click();
  await expect.poll(() => packets(0, 1).length).toBe(2);
  sockets[0].send(win);
  await expect(page.getByTestId("duel-end-modal")).toHaveCount(1);
});

test("compare real UI and CDP edits, legal actions, and full wire sequences for the same first player", async ({
  page,
}) => {
  test.setTimeout(120000);
  const traces: Buffer[][] = [];
  for (const ai of [false, true]) {
    const { sockets, begin, respond, packets, sends, call } = await setup(page);
    await begin(ai);
    // Match the guest seat's explicit chain setting before comparing prompts.
    await page.getByTestId("duel-chain-setting").click();
    await page.getByTestId("duel-chain-setting-available").click();
    await expect(page.getByTestId("duel-chain-setting")).toHaveAttribute(
      "data-chain-setting",
      "available",
    );
    const i = Number(ai);
    const socket = sockets[i];
    const sent = () => packets(i, 1);
    const check = async (
      msg: Uint8Array,
      desc: string,
      click: () => Promise<unknown>,
      local = false,
    ) => {
      const n = sent().length;
      socket.send(Buffer.from(msg));
      if (ai) await respond(desc);
      else await click();
      if (!local) await expect.poll(() => sent().length).toBe(n + 1);
      expect(sent()).toHaveLength(n + Number(!local));
    };
    const click = (id: string, n = 0) => page.getByTestId(id).nth(n).click();
    await check(idle, "SUMMON", () =>
      clickCardAction(
        page,
        duelCard(page, { zone: "HAND", idleAction: "SUMMON" }),
        "summon",
      ),
    );
    await check(places, "PLACE self MZONE[0]", () =>
      page
        .locator(
          '[data-testid="duel-zone"][data-place-selectable="true"][data-sequence="0"]',
        )
        .first()
        .click(),
    );
    await check(position, "POSITION FACEUP_ATTACK", () =>
      click("duel-position-option"),
    );
    await check(chain(0, 0), "PASS chain", () =>
      click("duel-select-card-cancel"),
    );
    await check(chain(0, 1), "CHAIN", async () => {
      await expect(page.getByTestId("duel-select-card-cancel")).toHaveCount(0);
      await click("duel-select-card-submit");
    });
    const n = sent().length;
    socket.send(pick);
    const selected: number[] = [];
    for (const [k, index] of [2, 2, 1, 0].entries()) {
      const undo = selected.includes(index);
      if (undo) selected.pop();
      else selected.push(index);
      if (ai) {
        const d = await respond(
          (undo ? "REMOVE" : "PICK") + " #" + (index + 1),
        );
        expect(
          d.actions.filter((a) => /PICK|REMOVE/.test(a.description)),
        ).toHaveLength(3);
        const now = await call("observe");
        expect(
          [...now.question.matchAll(/Picked: #(\d)/g)].map(
            (m) => Number(m[1]) - 1,
          ),
        ).toEqual(selected);
        expect(
          now.actions
            .filter((a) => /^(PICK|REMOVE)/.test(a.description))
            .map((a) => a.description.slice(0, a.description.indexOf(" self"))),
        ).toEqual(
          [0, 1, 2]
            .filter((j) => selected.length < 2 || selected.includes(j))
            .map(
              (j) =>
                (selected.includes(j) ? "REMOVE" : "PICK") + " #" + (j + 1),
            ),
        );
        expect(
          now.actions.some((a) => a.description.startsWith("SUBMIT")),
        ).toBe(k === 3);
      } else {
        await expect(page.getByTestId("duel-select-card-option")).toHaveCount(
          3,
        );
        await click("duel-select-card-option", index);
        await expect(page.getByTestId("duel-select-card-progress")).toHaveText(
          selected.length + " / 2",
        );
        for (const j of [0, 1, 2]) {
          const button = page.getByTestId("duel-select-card-option").nth(j);
          await expect(button).toHaveAttribute(
            "aria-pressed",
            String(selected.includes(j)),
          );
          await expect(button).toBeEnabled({
            enabled: selected.length < 2 || selected.includes(j),
          });
        }
        await expect(page.getByTestId("duel-select-card-submit")).toBeEnabled({
          enabled: k === 3,
        });
      }
      expect(sent()).toHaveLength(n);
    }
    if (ai) await respond("SUBMIT selection");
    else
      await page.getByTestId("duel-select-card-submit").evaluate((el) => {
        el.click();
        el.click();
      });
    await expect.poll(() => sent().length).toBe(n + 1);
    expect([...sent().at(-1)!.subarray(3)]).toEqual([2, 1, 0]);
    await check(number, "OPTION #2", async () => {
      await click("duel-option-item", 1);
      await click("duel-option-submit");
    });
    socket.send(sort);
    for (const j of [2, 0, 1])
      if (ai) await respond("ORDER #" + (j + 1));
      else await click("duel-sort-card-option", j);
    if (ai) await respond("SUBMIT sort");
    else await click("duel-sort-card-submit");
    await expect.poll(() => sent().length).toBe(n + 3);
    const announce = game(
      new w.YGOProMsgAnnounceCard().fromPartial({
        player: 0,
        count: 1,
        opcodes: [1],
      }),
    );
    socket.send(announce);
    if (ai) {
      const initial = await call("waitForDecision");
      const filtered = await call("declarations", initial.requestId, 89631139);
      await respond("DECLARE 89631139", filtered);
    } else {
      await page.getByTestId("duel-announce-search").fill("青眼白龙");
      await click("duel-announce-search-submit");
      await page
        .locator(
          '[data-testid="duel-announce-card-option"][data-card-code="89631139"] input',
        )
        .check();
      await click("duel-announce-submit");
    }
    await expect.poll(() => sent().length).toBe(n + 4);
    await check(
      reveal,
      "CONFIRM",
      () => click("duel-confirm-cards-finish"),
      true,
    );
    await check(idle, "PHASE battle", async () => {
      await click("duel-phase-select");
      await click("duel-phase-battle");
    });
    socket.send(phase(8));
    socket.send(framed([50, ...blue, 0, 2, 0, 1, 0, 4, 2, 1, 0, 0, 0, 0]));
    await check(
      framed([10, 0, 0, 1, ...blue, 0, 4, 2, 1, 1, 1]),
      "ATTACK",
      () =>
        clickCardAction(
          page,
          duelCard(page, { zone: "MZONE", controller: 0, sequence: 2 }),
          "attack",
        ),
    );
    await check(battle, "PHASE end", async () => {
      await click("duel-phase-select");
      await click("duel-phase-end");
    });
    expect(packets(1 - i, 1)).toHaveLength(0);
    traces.push(sends[i].filter((b) => ![16, 18, 37].includes(b[2])));
    sockets[1].send(win);
    await expect
      .poll(async () => (await call("status"))?.result)
      .toBe(ai ? "win" : "loss");
    sockets[0].send(win);
    await expect(page.getByTestId("duel-end-modal")).toHaveCount(1);
    await page.unrouteAll({ behavior: "wait" });
    if (!ai) await page.goto("about:blank");
  }
  expect(traces[0]).toEqual(traces[1]);
});

test("personal cloud snapshot uploads only the guest list, leaving the player's draft and side cache intact", async ({
  page,
}) => {
  const draft = () =>
    page.evaluate(async () => {
      const { editDeckStore } = await import("/src/ui/BuildDeck/store.ts");
      const { deckLibraryStore } = await import(
        "/src/stores/deckLibraryStore.ts"
      );
      return [
        deckLibraryStore.selectedDeck.deckName,
        editDeckStore.deckName,
        editDeckStore.edited,
        localStorage.getItem("side_deck"),
      ];
    });
  const name = "Personal Blue";
  const writes: string[] = [];
  const { sockets, call, packets } = await setup(page, name, "", async () => {
    await page.route("**/api/mdpro3/**", (r) => {
      if (r.request().method() !== "GET") writes.push(r.request().url());
      if (!r.request().url().endsWith("/sync/12345/nodel")) return r.fallback();
      return r.fulfill({
        json: {
          code: 0,
          data: [
            {
              deckId: "alpha",
              deckName: name,
              deckYdk: "#main\n89631139\n89631139\n#extra\n!side\n46986414\n",
              deckType: "",
              deckContributor: "user",
              userId: 12345,
              deckCase: 1082012,
              deckProtector: 0,
              isPublic: false,
              deckUpdateDate: 100,
            },
          ],
        },
      });
    });
    await page.evaluate(async () => {
      const { accountStore } = await import("/src/stores/index.ts");
      accountStore.login({
        id: 12345,
        token: "fixture",
        username: "user",
        name: "User",
        external_id: 12345,
        email: "",
        avatar_url: "",
      });
      const { editDeckStore } = await import("/src/ui/BuildDeck/store.ts");
      editDeckStore.deckName = "Draft";
      editDeckStore.edited = true;
      localStorage.setItem("side_deck", "{}");
    });
  });
  const r = await call("waitForAction");
  expect(await call("deck")).toEqual({
    main: [{ code: 89631139, count: 2 }],
    extra: [],
    side: [{ code: 46986414, count: 1 }],
  });
  expect(await call("ready", r.requestId)).toBe("submitted");
  await expect.poll(() => packets(1, 2).length).toBe(1);
  const frame = packets(1, 2)[0];
  expect([3, 7, 11, 15, 19].map((i) => frame.readUInt32LE(i))).toEqual([
    2, 1, 89631139, 89631139, 46986414,
  ]);
  expect(packets(0, 2)).toHaveLength(0);
  expect(await draft()).toEqual(["Drytron", "Draft", true, "{}"]);
  expect(writes).toEqual([]);
  await page.getByTestId("waitroom-ready-toggle").click();
  await expect.poll(() => packets(0, 2).length).toBe(1);
  expect(packets(0, 2)[0].readUInt32LE(3)).toBe(55);
  const error = Buffer.alloc(11);
  error[0] = 9;
  error[2] = 2;
  error[3] = 2;
  error.writeUInt32LE(0x40000000 | 89631139, 7);
  sockets[1].send(error);
  await expect
    .poll(async () => (await call("status"))?.reason)
    .toBe("GuestDeck");
  await expect(page).toHaveURL(/\/match\/?$/);
  expect(await call("deck")).toBeNull();
  expect(packets(0, 37)).toHaveLength(0);
});

test("cancel, reuse and account replacement revoke old invites and room IDs", async ({
  page,
}) => {
  const { call, harness } = await setup(page);
  const ready = await call("waitForAction");
  await expect(page.getByTestId("waitroom-ready-toggle")).toBeVisible();
  await call("stop");
  await expect(page).toHaveURL(/\/match\/?$/);
  await page.getByTestId("match-mode-single-player").click();
  await expect(
    page.getByRole("button", { name: "Winbot", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "本地 Agent", exact: true }).click();
  await page.getByTestId("harness-deck").click();
  await page
    .locator(".neos-select-item-option:visible")
    .filter({ hasText: "Hero" })
    .first()
    .click();
  await page.getByTestId("harness-invite").click();
  const old = await harness.call("pending");
  await page.getByRole("button", { name: /取消邀请|取消连接/ }).click();
  expect(await harness.call("create", old.inviteId)).toBeNull();
  await page.getByTestId("harness-invite").click();
  const next = await harness.call("pending");
  expect(next.inviteId).not.toBe(old.inviteId);
  const { sessionId } = await harness.call("create", next.inviteId);
  const { requestId } = await harness.call("waitForAction", sessionId);
  expect(await call("ready", requestId)).toBe("rejected");
  expect(await harness.call("ready", sessionId, ready.requestId)).toBe(
    "rejected",
  );
  await page.evaluate(async () => {
    const { accountStore } = await import("/src/stores/index.ts");
    accountStore.login({
      id: 12345,
      username: "user",
      name: "User",
      external_id: 12345,
      email: "",
      avatar_url: "",
      token: "fixture",
    });
  });
  expect(await harness.call("ready", sessionId, requestId)).toBe("rejected");
});

for (const fault of ["close", "expiry", "guest result"]) {
  test(
    fault + " revokes the guest and wakes waiters without a host send",
    async ({ page }) => {
      const { call, sockets, begin, packets } = await setup(page);
      await begin(true);
      sockets[1].send(
        game(
          new w.YGOProMsgSelectCard().fromPartial({
            player: 0,
            min: 1,
            max: 1,
            count: 2,
            cards: [card(0, 1, 2), card(0, 1, 1)],
          }),
        ),
      );
      const d = await call("waitForDecision");
      expect(d.actions[0].description).toContain("unknown card");
      expect(JSON.stringify(d)).not.toContain("46986414");
      expect(JSON.stringify(d.actions)).not.toContain("89631139");
      const wait = call("waitForDecision", d.requestId);
      expect(await call("waitForDecision", d.requestId)).toBeNull();
      if (fault === "close") await sockets[1].close();
      else if (fault === "expiry") {
        await page.evaluate(() => {
          const now = Date.now();
          Date.now = () => now + 61000;
        });
        expect(await call("heartbeat")).toBe(false);
      } else sockets[1].send(win);
      expect(await wait).toBeNull();
      expect(await call("observe")).toBeNull();
      expect(
        await call("act", {
          requestId: d.requestId,
          revision: d.revision,
          actionId: d.actions[0].id,
        }),
      ).toBe("rejected");
      expect(packets(1, 1)).toHaveLength(0);
      expect(packets(0, 1)).toHaveLength(0);
      sockets[0].send(win);
      await expect(page.getByTestId("duel-end-modal")).toHaveCount(1);
    },
  );
}

for (const ai of [false, true]) {
  test(
    (ai ? "CDP" : "UI") +
      " does not retry or send through the peer on a transport error",
    async ({ page }) => {
      const { call, sockets, begin, packets } = await setup(page);
      await begin(ai);
      await page.evaluate(() => {
        const send = WebSocket.prototype.send;
        window.__attempts = 0;
        WebSocket.prototype.send = function (data) {
          if (data[2] === 1) {
            window.__attempts++;
            throw new Error("send failed");
          }
          return send.call(this, data);
        };
      });
      sockets[Number(ai)].send(idle);
      if (ai) {
        const d = await call("waitForDecision");
        const answer = {
          requestId: d.requestId,
          revision: d.revision,
          actionId: d.actions.find((a) => a.description.startsWith("SUMMON"))
            .id,
        };
        expect(await call("act", answer)).toBe("rejected");
        expect(await call("act", answer)).toBe("rejected");
      } else
        await clickCardAction(
          page,
          duelCard(page, { controller: 0, zone: "HAND", idleAction: "SUMMON" }),
          "summon",
        );
      await expect.poll(() => page.evaluate(() => window.__attempts)).toBe(1);
      expect(packets(0, 1)).toHaveLength(0);
      expect(packets(1, 1)).toHaveLength(0);
      expect(await call("deck")).toBeNull();
    },
  );
}

test("a rejected start is retired when readiness changes, and unready blocks start while pending", async ({
  page,
}) => {
  const { sockets, prepare, packets, call } = await setup(page);
  const original = await call("waitForAction");
  await prepare();
  const start = page.getByTestId("waitroom-start");
  await start.evaluate((b) => b.click());
  expect(packets(0, 37)).toHaveLength(1);
  const change = (status: number) =>
    sockets.forEach((s) =>
      s.send(
        Buffer.from(
          new w.YGOProStocHsPlayerChange()
            .fromPartial({ status })
            .toFullPayload(),
        ),
      ),
    );
  change(26);
  await expect(start).toBeDisabled();
  const next = await call("waitForAction");
  expect(next.action).toBe("ready");
  expect(next.requestId).not.toBe(original.requestId);
  expect(await call("ready", original.requestId)).toBe("rejected");
  expect(packets(1, 2)).toHaveLength(1);
  expect(await call("ready", next.requestId)).toBe("submitted");
  expect(await call("ready", next.requestId)).toBe("rejected");
  await expect.poll(() => packets(1, 34).length).toBe(2);
  expect(packets(1, 2)).toHaveLength(2);
  change(25);
  await expect(start).toBeEnabled();
  const toggle = page.getByTestId("waitroom-ready-toggle");
  await toggle.click();
  await expect.poll(() => packets(0, 35).length).toBe(1);
  await expect(start).toBeDisabled();
  change(10);
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect.poll(() => packets(0, 34).length).toBe(2);
  change(9);
  await start.click();
  await expect.poll(() => packets(0, 37).length).toBe(2);
});

test("effect and ordering text respect hidden hands and set cards, including on retry", async ({
  page,
}) => {
  const { sockets, begin, call, respond, packets } = await setup(page);
  await begin(true);
  const secret = {
    code: 46986414,
    controller: 1,
    location: 2,
    sequence: 0,
    position: 0,
  };
  const socket = sockets[1];
  const check = (view: any) => {
    expect(JSON.stringify(view)).not.toMatch(/46986414|黑魔术师/);
    expect(JSON.stringify(view)).toContain("unknown card");
  };
  socket.send(
    game(
      new w.YGOProMsgSelectEffectYn().fromPartial({
        player: 0,
        ...secret,
        desc: 0,
      }),
    ),
  );
  const first = await call("waitForDecision");
  check(first);
  await respond("NO", first);
  socket.send(framed([1]));
  const retry = await call("waitForDecision", first.requestId);
  check(retry);
  expect(retry.requestId).not.toBe(first.requestId);
  await respond("NO", retry);
  const code = Buffer.alloc(4);
  code.writeUInt32LE(secret.code);
  socket.send(framed([50, ...code, 1, 2, 0, 0, 1, 4, 2, 8, 0, 0, 0, 0]));
  socket.send(
    game(
      new w.YGOProMsgSortCard().fromPartial({
        player: 0,
        count: 2,
        cards: [{ ...secret, location: 4, sequence: 2 }, card(0)],
      }),
    ),
  );
  const order = await call("waitForDecision", retry.requestId);
  check(order);
  await respond("ORDER #1", order);
  check(await call("observe"));
  await respond("ORDER #2");
  await respond("SUBMIT sort");
  await expect.poll(() => packets(1, 1).length).toBe(3);
  expect(packets(0, 1)).toHaveLength(0);
});

test("a short reveal reaches just the guest's next prompt without a separate response or a cached identity", async ({
  page,
}) => {
  const { sockets, begin, packets, call, respond } = await setup(page);
  await begin(true);
  const revealTop = (code: number) =>
    game(
      new w.YGOProMsgConfirmDeckTop().fromPartial({
        player: 0,
        count: 1,
        cards: [{ ...card(0), code }],
      }),
    );
  const question = game(
    new w.YGOProMsgSelectYesNo().fromPartial({ player: 0, desc: 1211 }),
  );
  sockets[1].send(Buffer.concat([revealTop(46986414), question]));
  const first = await call("waitForDecision");
  expect(first.prompt).toBe("yesNo");
  expect(first.question).toContain("Revealed cards: 46986414");
  expect(JSON.stringify(first.cards)).not.toContain("46986414");
  expect(packets(1, 1)).toHaveLength(0);
  await respond("NO", first);
  sockets[1].send(Buffer.concat([revealTop(0), question]));
  const second = await call("waitForDecision", first.requestId);
  expect(second.question).toContain("Revealed cards: unknown");
  expect(JSON.stringify(second)).not.toContain("46986414");
  await respond("NO", second);
  sockets[1].send(question);
  const last = await call("waitForDecision", second.requestId);
  expect(last.question).not.toContain("Revealed cards");
  await respond("NO", last);
  await expect.poll(() => packets(1, 1).length).toBe(3);
  expect(packets(0, 1)).toHaveLength(0);
});
test("interleaved time limits and stopping the guest leave the human clock running", async ({
  page,
}) => {
  const { sockets, begin, packets, call } = await setup(page);
  await begin(true);
  const clock = (player: number, left_time: number) =>
    Buffer.from(
      new w.YGOProStocTimeLimit()
        .fromPartial({ player, left_time })
        .toFullPayload(),
    );
  sockets[0].send(clock(1, 120));
  sockets[1].send(clock(0, 67));
  await expect.poll(() => packets(0, 21).length).toBe(1);
  await expect.poll(() => packets(1, 21).length).toBe(1);
  const timer = page.locator(
    '[data-testid="duel-player-timer"][data-player="me"]',
  );
  const seconds = async () =>
    Number(await timer.getByRole("progressbar").getAttribute("aria-valuenow"));
  await expect(timer).toBeVisible();
  const before = await seconds();
  expect(before).toBeGreaterThan(105);
  const guest = (await call("observe")).seconds.self;
  expect(guest).toBeGreaterThan(50);
  expect(guest).toBeLessThanOrEqual(67);
  await call("stop");
  expect(await call("observe")).toBeNull();
  await expect.poll(seconds).toBeLessThan(before);
  expect(await seconds()).toBeGreaterThan(95);
  expect(packets(0, 1)).toHaveLength(0);
});

test("guest damage and hand shuffle advance while only the host plays effects", async ({
  page,
}) => {
  await observeAudio(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      "__neo_setting_config__",
      JSON.stringify({
        audio: { enableSoundEffects: true },
        animation: { enabled: true, speed: 0.7 },
      }),
    );
  });
  const { sockets, begin, packets, call, respond } = await setup(page);
  await begin(true);
  const change = page.getByTestId("duel-life-change");
  await expect(change).toHaveCount(0);
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 1000);
  const before = (await playback(page)).length;
  sockets[0].send(damage);
  await expect(change).toHaveAttribute("data-player", "op");
  await expect.poll(async () => (await playback(page)).length).toBe(before + 1);

  // With the host animation frozen, guest packets must still reach the next prompt.
  const shuffled = [46986414, 89631139];
  sockets[1].send(
    Buffer.concat([
      damage,
      draw(0, shuffled[0]),
      game(
        new w.YGOProMsgShuffleHand().fromPartial({
          player: 0,
          count: 2,
          cards: shuffled,
        }),
      ),
      game(new w.YGOProMsgSelectYesNo().fromPartial({ player: 0, desc: 1211 })),
    ]),
  );
  const decision = await call("waitForDecision");
  expect(decision.life.self).toBe(6600);
  expect(
    decision.cards
      .filter((c) => c.side === "self" && c.zone === "HAND")
      .map((c) => c.code),
  ).toEqual(shuffled);
  await respond("NO", decision);
  await expect.poll(() => packets(1, 1).length).toBe(1);
  expect(packets(0, 1)).toHaveLength(0);
  await expect(change).toHaveAttribute("data-player", "op");
  await page.clock.runFor(1000);
  await expect(change).toHaveCount(0);
  expect(await getPlayerLife(page, "op")).toBe(6600);
  expect(await getPlayerLife(page, "me")).toBe(8000);
  expect(await playback(page)).toHaveLength(before + 1);
});
