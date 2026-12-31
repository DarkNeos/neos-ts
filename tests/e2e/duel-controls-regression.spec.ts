import { expect, type Page, test } from "@playwright/test";
import { collectPrivateActions } from "../../agent/src/duel/actions.ts";
import { observeDuel } from "../../agent/src/duel/observe.ts";

import { mockLobbyResources } from "./helpers/lobbyResources";

// Exercise the real UI and protocol adapters with a captured transport.
async function setup(page: Page) {
  await page.goto("/match");
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  await page.evaluate(async () => {
    await (await import("/src/ui/Layout/utils.ts")).initializeApp();
    const stores = await import("/src/stores/index.ts");
    const { initUIContainer } = await import("/src/container/compat.ts");
    const { ygopro } = await import("/src/api/index.ts");
    window.__packets = [];
    initUIContainer({
      isClosed: () => false,
      close: () => {},
      ws: {
        readyState: WebSocket.OPEN,
        send: (data: Uint8Array) => window.__packets.push([...data]),
      },
    });
    stores.deckStore.decks = [
      { deckName: "Deck A", main: [89631139], extra: [], side: [] },
      {
        deckName: "Deck B",
        main: [46986414],
        extra: [23995346],
        side: [15025844],
      },
    ];
    stores.deckStore.selectedDeckName = "Deck A";
    stores.roomStore.selfType = ygopro.StocTypeChange.SelfType.PLAYER1;
    stores.roomStore.players = [
      {
        name: "Me",
        isMe: true,
        state: ygopro.StocHsPlayerChange.State.NO_READY,
      },
      {
        name: "Opponent",
        isMe: false,
        state: ygopro.StocHsPlayerChange.State.NO_READY,
      },
    ];
    window.__phaseMessage = async (bytes: number[]) => {
      const { default: handle } = await import("/src/service/onSocketMessage.ts");
      const { getUIContainer } = await import("/src/container/compat.ts");
      const wire = new Uint8Array(bytes.length + 3);
      new DataView(wire.buffer).setUint16(0, bytes.length + 1, true);
      wire[2] = 1;
      wire.set(bytes, 3);
      await handle(getUIContainer(), new MessageEvent("message", {data: wire.buffer}));
    };
    stores.matStore.turnCount = 3;
    stores.matStore.selfType = 1;
    stores.matStore.currentPlayer = 0;
    stores.matStore.phase.currentPhase =
      ygopro.StocGameMessage.MsgNewPhase.PhaseType.MAIN1;
  });
}

async function navigate(page: Page, path: string) {
  await page.evaluate(async (path) => {
    if (path === "/waitroom") {
      const { roomStore } = await import("/src/stores/index.ts");
      roomStore.mode = 0;
      roomStore.joined = true;
    }
    history.pushState({}, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

async function packets(page: Page) {
  return page.evaluate(() => window.__packets as number[][]);
}

test("searching the shared deck picker preserves selection in the room and sends the correct cards", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await setup(page);
  const select = page.getByTestId("match-deck-select");
  await select.click();
  await expect(select.locator("input")).toBeEditable();
  await select.locator("input").fill("Deck B");
  await page.locator('.neos-select-item-option[title="Deck B"]').click();
  await navigate(page, "/waitroom");
  const roomSelect = page.getByTestId("waitroom-deck-select");
  await expect(roomSelect).toContainText("Deck B");
  for (const player of ["me", "op"]) {
    const seat = page.getByTestId("waitroom-player-" + player);
    await expect(seat).toHaveCSS("border-width", "1px");
    await expect(seat).toHaveCSS("border-color", "rgba(144, 194, 231, 0.36)");
  }
  await expect
    .poll(async () => (await packets(page)).filter((p) => p[2] === 2).length)
    .toBeGreaterThan(0);
  const updates = (await packets(page)).filter((p) => p[2] === 2);
  const data = new DataView(Uint8Array.from(updates.at(-1)!).buffer);
  expect(data.getUint32(3, true)).toBe(2);
  expect(data.getUint32(7, true)).toBe(1);
  expect(data.getUint32(11, true)).toBe(46986414);
  expect(data.getUint32(15, true)).toBe(23995346);
  expect(data.getUint32(19, true)).toBe(15025844);
  await roomSelect.click();
  await expect(roomSelect.locator("input")).toBeEditable();
  await roomSelect.locator("input").fill("Deck A");
  await page.locator('.neos-select-item-option[title="Deck A"]').click();
  await expect(roomSelect).toContainText("Deck A");
  await page.getByTestId("waitroom-ready-toggle").click();
  const sent = await packets(page);
  expect(sent.at(-1)![2]).toBe(0x22);
  expect(
    new DataView(Uint8Array.from(sent.at(-2)!).buffer).getUint32(11, true),
  ).toBe(89631139);
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("side_deck")!).deckName,
    ),
  ).toBe("Deck A");
});

test("empty deck list does not crash the room or send a ready packet", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { deckStore } = await import("/src/stores/index.ts");
    deckStore.decks = [];
  });
  await navigate(page, "/waitroom");
  await page.getByTestId("waitroom-ready-toggle").click();
  await expect(page.getByText("请先选择卡组")).toBeVisible();
  expect(await packets(page)).toEqual([]);
});

test("rock, scissors and paper use the server's wire values and display each player's result", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await setup(page);
  await navigate(page, "/waitroom");
  await expect(page.getByTestId("waitroom-ready-toggle")).toBeVisible();
  for (const [mora, wire, opponent] of [
    ["rock", 2, "scissors"],
    ["scissors", 1, "paper"],
    ["paper", 3, "rock"],
  ] as const) {
    await page.evaluate(async () => {
      const { default: selectHand } = await import("/src/service/mora/selectHand.ts");
      const { getUIContainer } = await import("/src/container/compat.ts");
      selectHand(getUIContainer(), {
        msg: "stoc_select_hand",
        stoc_select_hand: {},
      });
    });
    await page.getByTestId(`waitroom-mora-${mora}`).click();
    expect((await packets(page)).at(-1)!.slice(2)).toEqual([3, wire]);
    await page.evaluate(
      async ({ wire, other }) => {
        const { adaptStoc } = await import(
          "/src/api/ocgcore/ocgAdapter/adapter.ts"
        );
        const { default: handleResult } = await import(
          "/src/service/room/handResult.ts"
        );
        const { getUIContainer } = await import("/src/container/compat.ts");
        const msg = adaptStoc({proto: 5,
          exData: new Uint8Array([wire, other]),
        });
        handleResult(getUIContainer(), msg);
      },
      { wire, other: { scissors: 1, rock: 2, paper: 3 }[opponent] },
    );
    await expect(
      page
        .getByTestId("waitroom-player-me")
        .getByTestId("waitroom-mora-result"),
    ).toHaveAttribute("data-hand", mora);
    await expect(
      page
        .getByTestId("waitroom-player-op")
        .getByTestId("waitroom-mora-result"),
    ).toHaveAttribute("data-hand", opponent);
  }
});

test.describe("landscape player controls", () => {
  test.use({ hasTouch: true, isMobile: true });

  test("a scrolled room keeps hand and turn choices clear of the prompt", async ({
    page,
  }) => {
    // Safari reports the width between the two landscape insets.
    await page.setViewportSize({ width: 750, height: 280 });
    await mockLobbyResources(page);
    await setup(page);
    await navigate(page, "/waitroom");
    const start = page.getByTestId("waitroom-start");
    await expect(start).toBeVisible();
    await start.evaluate((element) => element.scrollIntoView({ block: "end" }));
    const popup = page.locator(".neos-popover:visible");
    async function expectChoices(labels: string[]) {
      await expect(start).toBeInViewport({ ratio: 1 });
      await expect(popup).toBeInViewport({ ratio: 1 });
      await expect(popup).toHaveCSS("border-color", "rgb(255, 218, 130)");
      const panel = (await popup.boundingBox())!;
      const prompt = (await start.boundingBox())!;
      expect(panel.y + panel.height).toBeLessThan(prompt.y);
      const buttons = popup.getByRole("button");
      await expect(buttons).toHaveText(labels);
      for (const button of await buttons.all()) {
        await expect(button).toBeInViewport({ ratio: 1 });
        await expect(button).not.toHaveCSS("border-color", "rgba(0, 0, 0, 0)");
      }
    }

    for (const hand of ["rock", "scissors", "paper"]) {
      await page.evaluate(async () => {
        const { default: selectHand } = await import(
          "/src/service/mora/selectHand.ts"
        );
        const { getUIContainer } = await import("/src/container/compat.ts");
        selectHand(getUIContainer(), {
          msg: "stoc_select_hand",
          stoc_select_hand: {},
        });
      });
      await expect(start).toHaveText("请猜拳");
      await expectChoices(["石头", "剪刀", "布"]);
      await page.getByTestId(`waitroom-mora-${hand}`).tap();
      await expect(popup).toBeHidden();
    }
    for (const turn of ["first", "second"]) {
      await page.evaluate(async () => {
        const { default: selectTp } = await import(
          "/src/service/mora/selectTp.ts"
        );
        const { getUIContainer } = await import("/src/container/compat.ts");
        selectTp(getUIContainer(), {
          msg: "stoc_select_tp",
          stoc_select_tp: {},
        });
      });
      await expect(start).toHaveText("请选择先后手");
      await expectChoices(["先手", "后手"]);
      await page.getByTestId(`waitroom-tp-${turn}`).tap();
      await expect(popup).toBeHidden();
      expect((await packets(page)).at(-1)!.slice(2)).toEqual([
        4,
        turn === "first" ? 1 : 0,
      ]);
    }
  });

  test("surrender fits beside diagnostics and requires a separate confirmation", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await setup(page);
    await page.evaluate(async () => {
      const { beginLive } = await import("/src/infra/diagnostics/index.ts");
      beginLive();
    });
    await page.addStyleTag({
      content:
        "html[data-duel-landscape] { --duel-safe-left: 47px; --duel-safe-right: 47px; }",
    });
    await navigate(page, "/duel");
    const toolbar = page.getByTestId("duel-toolbar");
    const surrender = page.getByTestId("duel-surrender");
    const confirm = page.getByTestId("duel-surrender-confirm");
    await expect(toolbar).toContainText("诊断编号");
    await expect(toolbar.getByRole("button")).toHaveCount(4);
    // Check before tap(), which would scroll a clipped button into view.
    for (const button of await toolbar.getByRole("button").all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
    }
    const box = (await surrender.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(36);
    expect(box.x + box.width).toBeLessThanOrEqual(844 - 47);
    const sent = await packets(page);
    await surrender.tap();
    await expect(confirm).toBeInViewport({ ratio: 1 });
    const menu = page.getByRole("menu");
    const popup = (await menu.boundingBox())!;
    expect(popup.y + popup.height).toBeLessThan(
      (await toolbar.boundingBox())!.y,
    );
    const question = menu.getByText("是否投降？");
    expect(
      await question.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getClientRects().length;
      }),
    ).toBe(1);
    await page.getByRole("menuitem", { name: "取消" }).tap();
    await expect(confirm).toBeHidden();
    expect(await packets(page)).toEqual(sent);
    await surrender.tap();
    await confirm.tap();
    expect(await packets(page)).toEqual([...sent, [1, 0, 0x14]]);
  });
});

test("field controls follow the EX zone and own deck across viewport sizes and remain operable", async ({
  page,
}, testInfo) => {
  await mockLobbyResources(page);
  await setup(page);
  await navigate(page, "/duel");
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    cardStore.inner = [0, 1]
      .flatMap((controller) => [
        {
          controller,
          zone: ygopro.CardZone.MZONE,
          sequence: 2,
          position: ygopro.CardPosition.FACEUP_DEFENSE,
        },
        {
          controller,
          zone: ygopro.CardZone.DECK,
          sequence: 0,
          position: ygopro.CardPosition.FACEDOWN_ATTACK,
        },
      ])
      .map((location, index) => ({
        uuid: `fixture-${index}`,
        code: 46986414,
        location: new ygopro.CardLocation(location),
        meta: {
          id: 46986414,
          data: { atk: 2500, def: 2100, type: 1 },
          text: { name: "黑魔术师" },
        },
        counters: {},
        idleInteractivities: [],
        isToken: false,
        targeted: false,
        selectInfo: { selectable: false, selected: false },
        status: 0,
      }));
  });
  for (const [controller, angle] of [
    [0, -90],
    [1, 90],
  ]) {
    await expect(
      page.locator(
        `[data-testid="duel-card"][data-card-zone="MZONE"][data-card-controller="${controller}"]`,
      ),
    ).toHaveAttribute("style", new RegExp(`rotateZ\\(${angle}deg\\)`));
  }
  const phase = page.getByTestId("duel-phase-select");
  const chain = page.getByTestId("duel-chain-setting");
  await expect(phase).toBeVisible();
  for (const size of [
    { width: 1440, height: 1000 },
    { width: 1000, height: 620 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    const ex = page.locator(
      '[data-testid="duel-zone"][data-zone="MZONE"][data-sequence="6"]',
    );
    const deck = page.locator(
      '[data-testid="duel-zone"][data-zone="DECK"][data-controller="0"]',
    );
    await expect
      .poll(async () => {
        const a = (await phase.boundingBox())!;
        const b = (await ex.boundingBox())!;
        const c = (await chain.boundingBox())!;
        const d = (await deck.boundingBox())!;
        const outside = (await page.locator('[data-testid="duel-zone"][data-zone="REMOVED"][data-controller="0"]').boundingBox())!;
        const scale = b.width / 120;
        return (
          a.x > b.x + b.width &&
          Math.abs(a.y + a.height / 2 + 3.5 * scale - b.y - b.height / 2) < 1 &&
          Math.abs(a.x + a.width / 2 - (b.x + b.width + outside.x) / 2) < 1 &&
          c.x + c.width / 2 > d.x + d.width / 2 &&
          c.y + c.height / 2 < d.y &&
          c.x + c.width <= size.width &&
          c.y >= 0 &&
          Math.abs(c.width - c.height) < 1
        );
      })
      .toBe(true);
    await expect(chain).toHaveCSS("border-radius", "50%");
    await chain.click();
    await page.getByTestId("duel-chain-setting-all").click();
    await expect(chain).toHaveAttribute("data-chain-setting", "all");
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => window.__phaseMessage([11,0,0,0,0,0,0,0,1,1,0]));
  await expect(chain).toHaveCSS("border-color", "rgb(115, 225, 255)");
  await expect(phase).toHaveCSS("border-color", "rgb(115, 225, 255)");
  const inactive = page.locator(
    '[data-testid="duel-player-life"] > div:first-child:not(.life-bar-activated)',
  );
  const active = page.locator(".life-bar-activated");
  for (const bar of [active, inactive]) {
    await expect(bar).toHaveCSS("border-inline-start-width", "1px");
  }
  await expect(active).toHaveCSS(
    "border-inline-start-color",
    await inactive.evaluate(
      (bar) => getComputedStyle(bar).borderInlineStartColor,
    ),
  );
  await expect(active.locator("div[title]")).toHaveCSS(
    "color",
    "rgb(255, 218, 130)",
  );
  await expect(inactive.locator("div[title]")).toHaveCSS(
    "color",
    "rgb(255, 255, 255)",
  );
  await phase.click();
  await expect(page.getByTestId("duel-phase-picker")).toBeVisible();
  await expect(page.getByRole("dialog", {name: "选择阶段"})).toHaveCSS("transform", "none");
  await page.screenshot({ path: testInfo.outputPath("phase-picker-desktop.png") });
  await page.getByTestId("duel-phase-battle").click();
  expect((await packets(page)).at(-1)!.slice(2)).toEqual([1, 6, 0, 0, 0]);
  await page.screenshot({ path: testInfo.outputPath("field-controls.png") });
});

test("position choices show the actual card or its back with counterclockwise defense and send the selected position", async ({
  page,
}, testInfo) => {
  await mockLobbyResources(page);
  await setup(page);
  await navigate(page, "/duel");
  await expect(page.getByTestId("duel-phase-select")).toBeVisible();
  // NeosModal's existing mount animation takes one second.
  await page.waitForTimeout(1100);
  await page.evaluate(async () => {
    const { default: selectPosition } = await import(
      "/src/service/duel/selectPosition.ts"
    );
    void selectPosition({
      code: 46986414,
      positions: [0, 1, 2, 3].map((position) => ({ position })),
    });
  });
  const choices = page.getByTestId("duel-position-option");
  await expect(choices).toHaveCount(4);
  await expect(choices.nth(0).locator("img")).toHaveAttribute(
    "src",
    /46986414/,
  );
  await expect(choices.nth(1).locator("img")).not.toHaveAttribute(
    "src",
    /46986414/,
  );
  await expect(choices.nth(2).locator("img")).toHaveCSS(
    "transform",
    "matrix(0, -1, 1, 0, 0, 0)",
  );
  await expect(choices.nth(3).locator("img")).toHaveCSS(
    "transform",
    "matrix(0, -1, 1, 0, 0, 0)",
  );
  await choices
    .locator("img")
    .evaluateAll((images) =>
      Promise.all(
        images.map((image) =>
          (image as HTMLImageElement).decode().catch(() => {}),
        ),
      ),
    );
  await choices.nth(3).hover();
  await expect(choices.nth(3)).toHaveCSS("border-color", "rgb(115, 225, 255)");
  await page.screenshot({ path: testInfo.outputPath("position-choices.png") });
  await choices.nth(3).click();
  expect((await packets(page)).at(-1)!.slice(2)).toEqual([1, 8, 0, 0, 0]);
  await expect(page.getByTestId("duel-position-modal")).not.toBeVisible();
});

test("card-effect rock-paper-scissors uses the same protocol mapping", async ({
  page,
}) => {
  await setup(page);
  await navigate(page, "/duel");
  await expect(page.getByTestId("duel-phase-select")).toBeVisible();
  await page.waitForTimeout(1100);
  await page.evaluate(async () => {
    const { default: select } = await import(
      "/src/service/duel/rockPaperScissors.ts"
    );
    void select({ player: 0 });
  });
  await page
    .getByTestId("duel-option-item")
    .filter({ hasText: "石头" })
    .dblclick();
  expect((await packets(page)).at(-1)!.slice(2)).toEqual([1, 2, 0, 0, 0]);
  await page.evaluate(async () => {
    const { decodeGame } = await import(
      "/src/api/ocgcore/ocgAdapter/decodeGame.ts"
    );
    const { default: handle } = await import("/src/service/duel/handResult.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    handle(getUIContainer(), decodeGame(new Uint8Array([133, 2 | (1 << 2)])).hand_res);
  });
  await expect(page.getByText(/我方出示拳头，对方出示剪刀/)).toBeVisible();
});

test("Taiwan waiting room, phases and declarations keep response values", async ({
  page,
}, info) => {
  await mockLobbyResources(page);
  await page.addInitScript(() => localStorage.setItem("language", "tw"));
  await setup(page);
  await navigate(page, "/waitroom");
  await expect(page.getByTestId("waitroom-ready-toggle")).toHaveText(
    "準備決鬥",
  );
  await expect(page.getByRole("heading", { name: "房間聊天" })).toBeVisible();
  await page.screenshot({
    path: info.outputPath("taiwan-room.png"),
    animations: "disabled",
  });
  await navigate(page, "/duel");
  const phase = page.getByTestId("duel-phase-select");
  await expect(phase).toHaveAccessibleName("第 3 回合，主要階段 1，選擇階段");
  await page.evaluate(() =>
    window.__phaseMessage([11, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0]),
  );
  await phase.click();
  await expect(page.getByTestId("duel-phase-end")).toHaveAccessibleName(
    "結束階段",
  );
  await page.screenshot({
    path: info.outputPath("taiwan-phase.png"),
    animations: "disabled",
  });
  await page.getByTestId("duel-phase-end").click();
  expect((await packets(page)).at(-1)!.slice(2)).toEqual([1, 7, 0, 0, 0]);
  await page.evaluate(() => {
    void window.__phaseMessage([140, 0, 2, 7, 0, 0, 0]);
  });
  await expect(page.getByText("請宣言 2 個種族")).toBeVisible();
  const choices = page.getByTestId("duel-option-item");
  await choices.filter({ hasText: "戰士" }).click();
  await choices.filter({ hasText: "魔法師" }).click();
  await page.screenshot({
    path: info.outputPath("taiwan-prompt.png"),
    animations: "disabled",
  });
  await page.getByTestId("duel-option-submit").click();
  expect((await packets(page)).at(-1)!.slice(2)).toEqual([1, 3, 0, 0, 0]);
});

test("Japanese waiting room and duel prompts preserve the response and turn number", async ({
  page,
}, info) => {
  await mockLobbyResources(page);
  await page.route("**/strings.conf", (route) =>
    route.fulfill({
      body: [
        "!system 1010 地",
        "!system 1011 水",
        "!system 1012 炎",
        "!system 1020 戦士族",
        "!system 1021 魔法使い族",
        "!system 1022 天使族",
        "!system 1340 リプレイを保存しますか？",
        "!system 1500 デュエルを終了します。",
        "!victory 0x0 がサレンダーしました。",
      ].join("\n"),
    }),
  );
  await page.addInitScript(() => localStorage.setItem("language", "ja"));
  await setup(page);
  await navigate(page, "/waitroom");
  await expect(page.getByTestId("waitroom-ready-toggle")).toHaveText(
    "準備完了",
  );
  await expect(
    page.getByRole("heading", { name: "ルームチャット" }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("room.png"),
    animations: "disabled",
  });
  await roomPacket(page, 0x21, [0x1b]);
  const emptySeat = page.getByTestId("waitroom-player-op");
  await expect(emptySeat).toContainText("参加待ち");
  await expect(emptySeat.getByRole("img")).toHaveCount(0);
  await navigate(page, "/duel");
  const phase = page.getByTestId("duel-phase-select");
  await expect(phase).toHaveAccessibleName(
    "ターン3、メインフェイズ1、フェイズ選択",
  );
  await page.getByTestId("duel-chain-setting").click();
  const available = page.getByTestId("duel-chain-setting-available");
  await expect(available).toHaveAccessibleName("チェーン確認・発動可能時");
  await available.click();
  await page.evaluate(() =>
    window.__phaseMessage([11, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0]),
  );
  await phase.click();
  await expect(page.getByTestId("duel-phase-end")).toHaveAccessibleName(
    "エンドフェイズ",
  );
  await page.screenshot({
    path: info.outputPath("phase.png"),
    animations: "disabled",
  });
  await page.getByTestId("duel-phase-end").click();
  expect((await packets(page)).at(-1)!.slice(2)).toEqual([1, 7, 0, 0, 0]);
  await page.evaluate(async () => {
    const { default: select } = await import(
      "/src/service/duel/rockPaperScissors.ts"
    );
    void select({ player: 0 });
  });
  await expect(page.getByText("じゃんけんの手を選んでください")).toBeVisible();
  await page
    .getByTestId("duel-option-item")
    .filter({ hasText: "グー" })
    .dblclick();
  expect((await packets(page)).at(-1)!.slice(2)).toEqual([1, 2, 0, 0, 0]);
  for (const [message, label] of [
    [140, "種族"],
    [141, "属性"],
  ] as const) {
    await page.evaluate((id) => {
      void window.__phaseMessage([id, 0, 2, 7, 0, 0, 0]);
    }, message);
    await expect(
      page.getByText(`${label}を2種類宣言してください`),
    ).toBeVisible();
    const choices = page.getByTestId("duel-option-item");
    const submit = page.getByTestId("duel-option-submit");
    await choices.first().click();
    await expect(submit).toBeDisabled();
    await choices.nth(2).click();
    await submit.click();
    expect((await packets(page)).at(-1)!.slice(2)).toEqual([1, 5, 0, 0, 0]);
  }
  await page.evaluate(() => {
    void window.__phaseMessage([5, 1, 0]);
  });
  const end = page.getByTestId("duel-end-modal");
  await expect(end).toContainText("サレンダー");
  await expect(end).not.toContainText("がサレンダー");
  await page.screenshot({
    path: info.outputPath("result.png"),
    animations: "disabled",
  });
});

test("Japanese chat and unsupported message feedback keep the surrender action", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await page.addInitScript(() => localStorage.setItem("language", "ja"));
  await setup(page);
  await navigate(page, "/duel");
  await page.getByRole("button", { name: "チャット", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "送信", exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    const { chatStore, matStore } = await import("/src/stores/index.ts");
    chatStore.sender = 8;
    chatStore.message = "server message";
    matStore.unimplemented = 254;
  });
  await expect(page.locator(".duel-chat")).toContainText("システム");
  const alert = page.getByRole("alert").filter({ hasText: "コード 254" });
  await expect(alert).toContainText("サレンダーしてロビーに戻ります");
  await expect(alert).toHaveCSS("border-width", "1px");
  await expect(alert.getByRole("img")).toHaveCount(0);
  await alert.getByRole("button", { name: "閉じる" }).click();
  await expect(page).toHaveURL(/\/match/);
  expect(await packets(page)).toContainEqual([1, 0, 20]);
});

test("MDPRO3 phase picker respects server flags and sends each phase response only once", async ({page}, info) => {
  await setup(page);
  await navigate(page, "/duel");
  const button = page.getByTestId("duel-phase-select");
  const picker = page.getByTestId("duel-phase-picker");
  await expect(button).toBeDisabled();
  await page.evaluate(() => window.__phaseMessage([11,0,0,0,0,0,0,0,0,1,0]));
  await expect(button).toHaveAttribute("data-available-phases", "end");
  await expect(page.getByTestId("duel-phase-turn")).toHaveText("TURN 3");
  await expect(button).toHaveAttribute("data-hint", "true");
  await button.click();
  await expect(picker.locator("button[data-phase]")).toHaveCount(6);
  await expect(page.getByTestId("duel-phase-main1")).toHaveAttribute("aria-current", "step");
  for (const phase of ["draw", "standby", "battle", "main2"]) await expect(page.getByTestId(`duel-phase-${phase}`)).toBeDisabled();
  await page.getByTestId("duel-phase-main1").click();
  await expect(picker).not.toBeVisible();
  expect(await packets(page)).toEqual([]);
  const agentActions = await collectPrivateActions(page, await observeDuel(page));
  expect(agentActions.filter(action => action.kind === "phase").map(action => action.phase)).toEqual(["end"]);
  await button.click();
  await expect(picker).toBeVisible();
  await expect(page.getByRole("dialog", {name: "选择阶段"})).toHaveCSS("transform", "none");
  await page.keyboard.press("Escape");
  await expect(picker).not.toBeVisible();
  await button.click();
  await page.getByRole("button", {name: /^取\s*消$/}).click();
  expect(await packets(page)).toEqual([]);
  await page.setViewportSize({width: 390, height: 844});
  await button.click();
  for (const phase of ["draw", "standby", "main1", "battle", "main2", "end"]) {
    const box = (await page.getByTestId(`duel-phase-${phase}`).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
  await expect(page.getByRole("dialog", {name: "选择阶段"})).toHaveCSS("transform", "none");
  await page.getByTestId("duel-phase-end").hover();
  await page.screenshot({path: info.outputPath("phase-picker-mobile.png"), animations: "disabled"});
  await page.getByTestId("duel-phase-end").click();
  expect((await packets(page)).at(-1)!.slice(2)).toEqual([1,7,0,0,0]);
  await expect(button).toBeDisabled();
  await expect(picker).not.toBeVisible();
  await button.evaluate(element => { element.click(); element.click(); });
  expect((await packets(page)).length).toBe(1);
  await page.setViewportSize({width: 1280, height: 720});
  for (const [target, response] of [["main2",2],["end",3]] as const) {
    await page.evaluate(async () => {
      const {matStore} = await import("/src/stores/index.ts");
      const {ygopro} = await import("/src/api/index.ts");
      matStore.phase.currentPhase = ygopro.StocGameMessage.MsgNewPhase.PhaseType.BATTLE_START;
      await window.__phaseMessage([10,0,0,0,1,1]);
    });
    await button.click();
    await expect(page.getByTestId("duel-phase-battle")).toHaveAttribute("aria-current", "step");
    await expect(page.getByTestId("duel-phase-main1")).toBeDisabled();
    await page.getByTestId(`duel-phase-${target}`).click();
    expect((await packets(page)).at(-1)!.slice(2)).toEqual([1,response,0,0,0]);
    await expect(button).toBeDisabled();
  }
});

test("phase commands expire on other choices, card responses, turn changes and disconnect", async ({page}) => {
  await setup(page);
  await navigate(page,"/duel");
  const button = page.getByTestId("duel-phase-select");
  await page.evaluate(() => window.__phaseMessage([11,0,0,0,0,0,0,0,1,1,0]));
  await button.click();
  // A new card-selection prompt must close and invalidate the phase picker.
  await page.evaluate(async () => {
    const { default: gameMsg } = await import("/src/service/duel/gameMsg.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    void gameMsg(getUIContainer(), {msg: "stoc_game_msg",stoc_game_msg: {gameMsg: "select_yes_no",select_yes_no: {player: 0, effect_description: 0}}});
  });
  await expect(button).toBeDisabled();
  await expect(page.getByTestId("duel-phase-picker")).not.toBeVisible();
  await page.evaluate(async () => {
    const {resetDuelDialogs} = await import("/src/stores/duelDialogs.ts");
    resetDuelDialogs();
    await window.__phaseMessage([11,0,0,0,0,0,0,0,1,1,0]);
    const {sendSelectIdleCmdResponse} = await import("/src/api/index.ts");
    const {getUIContainer} = await import("/src/container/compat.ts");
    sendSelectIdleCmdResponse(getUIContainer().conn, 5);
  });
  await expect(button).toBeDisabled();
  await page.evaluate(() => window.__phaseMessage([11,0,0,0,0,0,0,0,1,1,0]));
  await button.click();
  await page.evaluate(() => window.__phaseMessage([40,1]));
  await expect(button).toBeDisabled();
  await expect(button.locator("..")).toHaveAttribute("data-owner", "opponent");
  await expect(page.getByTestId("duel-phase-turn")).toHaveText("TURN 4");
  await expect(page.getByTestId("duel-phase-picker")).not.toBeVisible();
  await page.evaluate(async () => {
    const {matStore} = await import("/src/stores/index.ts");
    matStore.currentPlayer = 0;
    await window.__phaseMessage([11,0,0,0,0,0,0,0,1,1,0]);
  });
  await button.click();
  await page.evaluate(async () => {
    const {resetDuelDialogs} = await import("/src/stores/duelDialogs.ts");
    resetDuelDialogs(true);
  });
  await expect(button).toBeDisabled();
  await expect(page.getByTestId("duel-phase-picker")).not.toBeVisible();
  expect((await packets(page)).length).toBe(1);
});

test("phase status remains visible for spectators and replays and shows battle substeps", async ({page}) => {
  await setup(page);
  await navigate(page,"/duel");
  const button = page.getByTestId("duel-phase-select");
  for (const [phase, step] of [[16,"01"],[32,"02"],[64,"03"]] as const) {
    await page.evaluate(phase => window.__phaseMessage([41,phase,0]), phase);
    await expect(button).toContainText("Battle");
    await expect(page.getByTestId("duel-phase-step")).toHaveText(step);
  }
  await page.evaluate(async () => {
    const {matStore} = await import("/src/stores/index.ts");
    matStore.selfType = 3;
    await window.__phaseMessage([10,0,0,0,1,1]);
  });
  await expect(button).toBeVisible();
  await expect(button).toBeDisabled();
  await page.evaluate(async () => {
    const {matStore, replayStore} = await import("/src/stores/index.ts");
    matStore.selfType = 1;
    replayStore.isReplay = true;
  });
  await expect(button).toBeDisabled();
  await page.evaluate(async () => {
    const {matStore, replayStore} = await import("/src/stores/index.ts");
    replayStore.isReplay = false;
    matStore.selfType = 2;
    matStore.currentPlayer = 1;
    await window.__phaseMessage([10,1,0,0,0,1]);
  });
  await expect(button).toBeEnabled();
  await expect(button).toHaveAttribute("data-available-phases", "end");
  await expect(button.locator("..")).toHaveAttribute("data-owner", "self");
});

async function roomPacket(
  page: Page,
  type: number,
  payload: number[] | Buffer,
) {
  const wire = Buffer.alloc(payload.length + 3);
  wire.writeUInt16LE(payload.length + 1);
  wire[2] = type;
  Buffer.from(payload).copy(wire, 3);
  await page.evaluate(
    async (wire) => {
      const { default: dispatch } = await import(
        "/src/service/onSocketMessage.ts"
      );
      const { getUIContainer } = await import("/src/container/compat.ts");
      await dispatch(
        getUIContainer(),
        new MessageEvent("message", {
          data: Uint8Array.from(wire).buffer,
        }),
      );
    },
    [...wire],
  );
}

function seatEntry(pos: number, name: string) {
  const payload = Buffer.alloc(41);
  payload.write(name, 0, 40, "utf16le");
  payload[40] = pos;
  return payload;
}

test("waiting remains visible across a public dice result until this seat receives a choice", async ({
  page,
}) => {
  await setup(page);
  await navigate(page, "/duel");
  const waiting = page.getByTestId("duel-waiting");
  await page.evaluate(() => window.__phaseMessage([3]));
  await expect(waiting).toBeVisible();
  await page.evaluate(() => window.__phaseMessage([131, 1, 1, 6]));
  const result = page.locator(".neos-message-notice").filter({ hasText: /6/ });
  await expect(result).toBeVisible();
  await page.evaluate(() => window.__phaseMessage([3]));
  await expect(result).toBeHidden();
  await expect(waiting).toBeVisible();
  await page.evaluate(() => window.__phaseMessage([11, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0]));
  await expect(waiting).toBeHidden();
});

test("waiting room preserves seat IDs and confirmed readiness across role and roster packets", async ({
  page,
}) => {
  await setup(page);
  await navigate(page, "/waitroom");
  const me = page.getByTestId("waitroom-player-me");
  const other = page.getByTestId("waitroom-player-op");
  await roomPacket(page, 0x13, [0x11]); // The local host occupies seat 2.
  await roomPacket(page, 0x20, seatEntry(1, "Atlas"));
  await roomPacket(page, 0x20, seatEntry(0, "Vega"));
  await expect(me).toHaveAttribute("data-player-name", "Atlas");
  await expect(other).toHaveAttribute("data-player-name", "Vega");
  await roomPacket(page, 0x21, [0x19]);
  await roomPacket(page, 0x13, [0x11]);
  await expect(me).toHaveAttribute("data-player-ready", "true");
  await expect(page.getByTestId("waitroom-start")).toBeDisabled();
  await roomPacket(page, 0x21, [0x09]);
  await expect(page.getByTestId("waitroom-start")).toBeEnabled();
  await roomPacket(page, 0x20, seatEntry(0, "Atlas")); // Two players can have the same nickname.
  await expect(other).toHaveAttribute("data-player-ready", "false");
  await roomPacket(page, 0x13, [7]);
  await expect(me).toHaveCount(0);
  await expect(other).toHaveCount(2);
  await expect(page.getByTestId("waitroom-ready-toggle")).toHaveCount(0);
  await roomPacket(page, 0x21, [0x0b]);
  await expect(other.nth(0)).toHaveAttribute("data-player-name", "");
  await roomPacket(page, 0x21, [0x15]); // A move to seat 6 must not alias seat 2.
  await roomPacket(page, 0x20, seatEntry(5, "Atlas"));
  await roomPacket(page, 0x21, [0x59]);
  await expect(other.nth(5)).toHaveAttribute("data-player-ready", "true");
  await expect(other.nth(1)).toHaveAttribute("data-player-name", "");
});

test("Koishi server menu entries are excluded from waiting-room identities", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { roomStore } = await import("/src/stores/index.ts");
    roomStore.players = [];
    roomStore.localPlayerName = "Neos-QA";
    roomStore.mode = 2;
  });
  await roomPacket(page, 0x13, [0x17]);
  for (const [index, name] of [
    "房间列表",
    "随机对战",
    "人机对战",
    "更多",
  ].entries()) {
    await roomPacket(page, 0x20, seatEntry(index, name));
  }
  await navigate(page, "/waitroom");
  await expect(page.getByTestId("waitroom-player-me")).toHaveAttribute(
    "data-player-name",
    "Neos-QA",
  );
  await expect(page.getByTestId("waitroom-player-op")).toHaveAttribute(
    "data-player-name",
    "",
  );
  await expect(page.getByTestId("waitroom-ready-toggle")).toHaveCount(0);
  await page.getByRole("button", { name: "选择房间" }).click();
  await expect(page.getByTestId("match-modal-player")).toHaveValue("Neos-QA");
  await page.goto("/waitroom");
  await page.getByRole("button", { name: "返回大厅" }).click();
  await expect(page).toHaveURL(/\/match$/);
});

test("waiting room preloads only the seated player's current deck and locale", async ({
  page,
}) => {
  await setup(page);
  await roomPacket(page, 0x13, [7]); // Observer
  await page.evaluate(async () => {
    const { roomStore, deckStore } = await import("/src/stores/index.ts");
    const { connectionStore } = await import("/src/stores/connectionStore.ts");
    roomStore.joined = true;
    connectionStore.set("connected");
    deckStore.decks[0].main.push(89631139, 0, 999999999, 15025844, 55144522);
    // Hold only speculative requests. Keep the callbacks to simulate late events.
    window.__images = [];
    const proto = HTMLImageElement.prototype;
    const src = Object.getOwnPropertyDescriptor(proto, "src")!;
    Object.defineProperty(proto, "src", {
      ...src,
      set(url) {
        if (this.fetchPriority !== "low") return src.set!.call(this, url);
        window.__images.push({ url, fail: this.onerror });
      },
    });
  });
  const urls = () =>
    page.evaluate(() =>
      window.__images.map((image) => image.url.split("/").slice(-2).join("/")),
    );
  await navigate(page, "/waitroom");
  const picker = page.getByTestId("waitroom-deck-select");
  await expect(picker).toContainText("Deck A");
  expect(await urls()).toEqual([]);

  await roomPacket(page, 0x13, [0]);
  const zh = "ygopro-images-zh-CN/";
  const en = "ygopro-images-en-US/";
  const first = [zh + "89631139.webp", zh + "15025844.webp"];
  await expect.poll(urls).toEqual(first);
  await page.getByTestId("waitroom-ready-toggle").click();
  expect((await packets(page)).at(-1)![2]).toBe(0x22);

  await page.evaluate(() => {
    localStorage.setItem("language", "en");
    dispatchEvent(new StorageEvent("storage", { key: "language" }));
  });
  const second = [...first, en + "89631139.webp", en + "15025844.webp"];
  await expect.poll(urls).toEqual(second);
  await picker.click();
  await page.locator('.neos-select-item-option[title="Deck B"]').click();
  const third = [...second, en + "46986414.webp", en + "23995346.webp"];
  await expect.poll(urls).toEqual(third);
  await roomPacket(page, 0x13, [7]);
  await expect(page.getByTestId("waitroom-ready-toggle")).toHaveCount(0);
  await page.evaluate(() => {
    for (const image of window.__images.slice()) image.fail();
  });
  expect(await urls()).toEqual(third);
});
