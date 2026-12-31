import { expect, type Page, test } from "@playwright/test";
import initSqlJs from "sql.js";

import { expectReadableInspector } from "./helpers/card-geometry";
import { clickCardAction } from "./helpers/live";

test.use({ viewport: { width: 1280, height: 1000 } });

let database: Buffer;
let preReleaseDatabase: Buffer;
test.beforeAll(async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(
    "CREATE TABLE datas (id INTEGER, type INTEGER, alias INTEGER DEFAULT 0, setcode INTEGER DEFAULT 0); CREATE TABLE texts (id INTEGER, name TEXT, desc TEXT);",
  );
  preReleaseDatabase = Buffer.from(db.export());
  for (const code of Array.from(
    { length: 12 },
    (_, index) => 1000001 + index,
  )) {
    db.run("INSERT INTO datas (id, type) VALUES (?, 33)", [code]);
    db.run("INSERT INTO texts VALUES (?, ?, ?)", [
      code,
      `候选 ${code}`,
      `候选 ${code} 的效果文本`,
    ]);
  }
  for (const [id, name] of [
    [8662794, "零日"],
    [84121193, "病毒剑士"],
  ]) {
    db.run("INSERT INTO datas (id, type) VALUES (?, 33)", [id]);
    db.run("INSERT INTO texts VALUES (?, ?, '')", [id, name]);
  }
  db.run("INSERT INTO datas (id, type) VALUES (1000020, 16385)");
  db.run("INSERT INTO texts VALUES (1000020, '候选衍生物', '')");
  db.run("ALTER TABLE texts ADD COLUMN str1 TEXT");
  db.run("ALTER TABLE texts ADD COLUMN str2 TEXT");
  // 两张卡的可发动效果都使用 Stringid(cardId, 1)，描述来源由完整编号区分。
  for (const [code, effect] of [
    [92472273, "特殊召唤"],
    [68831625, "破坏卡片并提升攻击力"],
  ] as const) {
    db.run("INSERT INTO datas (id, type) VALUES (?, 33)", [code]);
    db.run("INSERT INTO texts (id, name, desc, str2) VALUES (?, ?, ?, ?)", [
      code,
      `卡片 ${code}`,
      effect,
      effect,
    ]);
  }
  database = Buffer.from(db.export());
  db.close();
});

async function setup(page: Page) {
  await page.route("**/ygopro-super-pre/data/version.txt", (route) =>
    route.fulfill({ body: "1792173550" }),
  );
  await page.route(/\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({
      body: route.request().url().includes("test-release.cdb")
        ? preReleaseDatabase
        : database,
    }),
  );
  await page.route("**/*.conf", (route) =>
    route.fulfill({
      body: "!system 212 已选择的卡\n!system 501 请选择要丢弃的手卡\n!system 506 请选择要加入手卡的卡\n!system 1211 确认\n!system 1295 取消\n!system 1004 墓地",
    }),
  );
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route(/\/\d+\.webp(?:\?.*)?$/, (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="438"><rect width="300" height="438" fill="gray"/></svg>',
    }),
  );
  await page.goto("/match");
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  await page.evaluate(async () => {
    const { initializeApp } = await import("/src/ui/Layout/utils.ts");
    await initializeApp();
    const { initUIContainer } = await import("/src/container/compat.ts");
    const { matStore } = await import("/src/stores/index.ts");
    window.__sent = [];
    initUIContainer({
      isClosed: () => false,
      close: () => {},
      ws: {
        readyState: WebSocket.OPEN,
        send: (data: Uint8Array) => window.__sent.push([...data]),
      },
    });
    matStore.selfType = 1;
    matStore.currentPlayer = 0;
    history.pushState({}, "", "/duel");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByTestId("duel-toolbar")).toBeVisible();
  await page.waitForTimeout(1100);
}

for (const command of ["idle", "battle"] as const) {
  test(`${command} activation distinguishes a card's own effect from a granted effect`, async ({
    page,
  }) => {
    await setup(page);
    await page.evaluate(async (command) => {
      const { fetchCard, ygopro } = await import("/src/api/index.ts");
      const { cardStore } = await import("/src/stores/index.ts");
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { genCard } = await import("/src/service/utils/genCard.ts");
      cardStore.inner = [
        genCard({
          uuid: "granted-effect",
          code: 92472273,
          meta: fetchCard(92472273),
          location: new ygopro.CardLocation({
            controller: 0,
            zone: ygopro.CardZone.MZONE,
            sequence: 0,
            position: ygopro.CardPosition.FACEUP_ATTACK,
          }),
          counters: {},
          idleInteractivities: [],
          selectInfo: { selectable: false, selected: false },
          status: 0,
          isToken: false,
          targeted: false,
        }),
      ];
      const u32 = (value: number) => {
        const bytes = new Uint8Array(4);
        new DataView(bytes.buffer).setUint32(0, value, true);
        return [...bytes];
      };
      // 装备卡赋予的效果仍由 92472273 发动，描述编号引用 68831625。
      const effects = [92472273, 68831625].flatMap((code) => [
        ...u32(92472273),
        0,
        4,
        0,
        ...u32(code * 16 + 1),
      ]);
      if (command === "idle") {
        const { decodeGame } = await import(
          "/src/api/ocgcore/ocgAdapter/decodeGame.ts"
        );
        const parse = (bytes: Uint8Array) =>
          decodeGame(Uint8Array.of(11, ...bytes)).select_idle_cmd;
        const { default: handle } = await import(
          "/src/service/duel/selectIdleCmd.ts"
        );
        await handle(
          getUIContainer(),
          parse(new Uint8Array([0, 0, 0, 0, 0, 0, 2, ...effects, 0, 1, 0])),
        );
      } else {
        const { decodeGame } = await import(
          "/src/api/ocgcore/ocgAdapter/decodeGame.ts"
        );
        const parse = (bytes: Uint8Array) =>
          decodeGame(Uint8Array.of(10, ...bytes)).select_battle_cmd;
        const { default: handle } = await import(
          "/src/service/duel/selectBattleCmd.ts"
        );
        await handle(
          getUIContainer(),
          parse(new Uint8Array([0, 2, ...effects, 0, 0, 1])),
        );
      }
    }, command);
    await page
      .locator('[data-testid="duel-card"][data-card-code="92472273"]')
      .click();
    const activate = page.getByTestId("duel-action-activate");
    await activate.hover();
    await expect(activate).toHaveClass(/neos-dropdown-menu-item-active/);
    await expect(activate).toHaveCSS("background-color", "rgb(35, 73, 98)");
    await expect(activate).toHaveCSS("box-shadow", "none");
    await expect(activate).toHaveCSS("border-width", "0px");
    await activate.click();
    const options = page.getByTestId("duel-option-item");
    await expect(options).toHaveText(["特殊召唤", "破坏卡片并提升攻击力"]);
    await options.last().dblclick();
    await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
    expect(await page.evaluate(() => window.__sent[0].slice(-4))).toEqual([
      command === "idle" ? 5 : 0,
      0,
      1,
      0,
    ]);
  });
}

test("chain choices describe granted effects while retaining the activating card and response", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { matStore, ChainSetting } = await import("/src/stores/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { decodeGame } = await import(
      "/src/api/ocgcore/ocgAdapter/decodeGame.ts"
    );
    const parse = (bytes: Uint8Array) =>
      decodeGame(Uint8Array.of(16, ...bytes)).select_chain;
    const { default: handle } = await import(
      "/src/service/duel/selectChain.ts"
    );
    matStore.chainSetting = ChainSetting.CHAIN_AVAILABLE;
    const u32 = (value: number) => {
      const bytes = new Uint8Array(4);
      new DataView(bytes.buffer).setUint32(0, value, true);
      return [...bytes];
    };
    const effects = [92472273, 68831625].flatMap((code) => [
      0,
      0,
      ...u32(92472273),
      0,
      4,
      0,
      1,
      ...u32(code * 16 + 1),
    ]);
    void handle(
      getUIContainer(),
      parse(new Uint8Array([0, 2, 0, ...u32(0), ...u32(0), ...effects])),
    );
  });
  const options = page.getByTestId("duel-select-card-option");
  await expect(options).toHaveCount(2);
  await expect(options.first()).toHaveAttribute("data-card-code", "92472273");
  await expect(options.last()).toHaveAttribute("data-card-code", "92472273");
  await options.first().hover();
  await expect(page.getByRole("tooltip")).toHaveText("特殊召唤");
  await options.last().hover();
  await expect(
    page.getByRole("tooltip", { name: "破坏卡片并提升攻击力", exact: true }),
  ).toBeVisible({ timeout: 3000 });
  await options.last().click();
  await expect(
    options.last().getByTestId("duel-select-card-mark"),
  ).toBeInViewport({ ratio: 1 });
  await options.last().dblclick();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  expect(await page.evaluate(() => window.__sent[0].slice(-4))).toEqual([
    1, 0, 0, 0,
  ]);
});

test("all effect options remain accessible and reopening with fewer options resets selection", async ({
  page,
}) => {
  await setup(page);
  async function openOptions(count: number) {
    await page.evaluate(async (count) => {
      const { displayOptionModal } = await import(
        "/src/ui/Duel/Message/index.ts"
      );
      void displayOptionModal(
        "请选择要发动或处理的效果",
        Array.from({ length: count }, (_, response) => ({
          info: `效果选择 ${response + 1}：将所选卡片加入手牌`,
          response,
        })),
        1,
      );
    }, count);
  }
  await openOptions(24);
  const surface = page.getByTestId("duel-option-modal");
  const options = surface.getByTestId("duel-option-item");
  const submit = page.getByTestId("duel-option-submit");
  await expect(options).toHaveCount(24);
  await expect(
    surface.locator("[role=radiogroup], .neos-pagination"),
  ).toHaveCount(0);
  await expect
    .poll(() =>
      surface
        .locator("[data-overlayscrollbars-viewport]")
        .evaluate((node) => node.scrollHeight > node.clientHeight),
    )
    .toBe(true);
  await options.last().dblclick();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  expect(await page.evaluate(() => window.__sent[0].slice(-4))).toEqual([
    23, 0, 0, 0,
  ]);
  await expect(
    page.locator('[data-testid="duel-option-modal"]:visible'),
  ).toHaveCount(0);

  await openOptions(2);
  await expect(options).toHaveCount(2);
  await expect(surface.getByRole("button", { pressed: true })).toHaveCount(0);
  await expect(submit).toBeDisabled();
  await options.first().click();
  await expect(submit).toBeEnabled();
  await options.last().click();
  await expect(submit).toBeEnabled();
  await expect(surface.getByRole("button", { pressed: true })).toHaveCount(1);
  await expect(options.first()).toHaveAttribute("aria-pressed", "false");
  await expect(options.last()).toHaveAttribute("aria-pressed", "true");
  await options.first().click();
  await expect(submit).toBeEnabled();
  await expect(options.last()).toHaveAttribute("aria-pressed", "false");
  await submit.click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(2);
  // 第一个选项的协议值为 0，仍应作为有效选择发送。
  expect(await page.evaluate(() => window.__sent[1].slice(-4))).toEqual([
    0, 0, 0, 0,
  ]);
});

test("multi-option choices combine bit masks across the full list", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { displayOptionModal } = await import(
      "/src/ui/Duel/Message/index.ts"
    );
    void displayOptionModal(
      "请选择两个属性",
      Array.from({ length: 12 }, (_, index) => ({
        info: `属性 ${index + 1}`,
        response: 1 << index,
      })),
      2,
    );
  });
  const options = page.getByTestId("duel-option-item");
  const submit = page.getByTestId("duel-option-submit");
  await expect(options).toHaveCount(12);
  await options.first().click();
  await expect(submit).toBeDisabled();
  await options.last().click();
  await expect(submit).toBeEnabled();
  await options.nth(1).click();
  await expect(submit).toBeDisabled();
  await options.nth(1).click();
  await submit.click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  expect(await page.evaluate(() => window.__sent[0].slice(-4))).toEqual([
    1, 8, 0, 0,
  ]);
});

test("card declaration shows every result without pagination and keeps declaration constraints", async ({
  page,
}) => {
  await setup(page);
  async function search(opcodes: number[]) {
    await page.evaluate(async (opcodes) => {
      const { displayAnnounceModal } = await import(
        "/src/ui/Duel/Message/index.ts"
      );
      void displayAnnounceModal(opcodes);
    }, opcodes);
    await page.getByTestId("duel-announce-search").fill("候选");
    await page.getByTestId("duel-announce-search-submit").click();
  }
  await search([1]);
  const surface = page.getByTestId("duel-announce-modal");
  const results = surface.getByTestId("duel-announce-card-option");
  const submit = page.getByTestId("duel-announce-submit");
  await expect(results).toHaveCount(12);
  await expect(surface.locator(".neos-pagination")).toHaveCount(0);
  await results.last().getByRole("checkbox").check();
  await expect(submit).toBeEnabled();
  await page.getByTestId("duel-announce-name-only").check();
  await expect(submit).toBeDisabled();
  await expect(results).toHaveCount(12);
  await surface
    .locator('[data-card-code="1000012"]')
    .getByRole("checkbox")
    .check();
  await submit.click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  expect(await page.evaluate(() => window.__sent[0].slice(-4))).toEqual([
    76, 66, 15, 0,
  ]);
  await expect(
    page.locator('[data-testid="duel-announce-modal"]:visible'),
  ).toHaveCount(0);

  await search([1000001, 0x40000100]);
  await expect(results).toHaveCount(1);
  await expect(results.first()).toHaveAttribute("data-card-code", "1000001");
  await expect(submit).toBeDisabled();
  await results.first().getByRole("checkbox").check();
  await submit.click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(2);
  expect(await page.evaluate(() => window.__sent[1].slice(-4))).toEqual([
    65, 66, 15, 0,
  ]);
});

for (const kind of ["yesno", "position", "option", "announce"] as const) {
  test(`${kind} retains its choice after an offline send and completes once on retry`, async ({
    page,
  }, info) => {
    await setup(page);
    await page.evaluate(async (kind) => {
      const dialogs = await import("/src/ui/Duel/Message/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      window.__choiceDone = false;
      const pending =
        kind === "yesno"
          ? dialogs.displayYesNoModal("离线重试")
          : kind === "position"
          ? dialogs.displayPositionModal(
              [
                ygopro.CardPosition.FACEUP_ATTACK,
                ygopro.CardPosition.FACEUP_DEFENSE,
                ygopro.CardPosition.FACEDOWN_DEFENSE,
              ],
              1000001,
            )
          : kind === "option"
          ? dialogs.displayOptionModal(
              "离线重试",
              [{ info: "选项", response: 7 }],
              1,
            )
          : dialogs.displayAnnounceModal([1]);
      void pending.then(() => {
        window.__choiceDone = true;
      });
      Object.defineProperty(navigator, "onLine", {
        configurable: true,
        value: false,
      });
    }, kind);
    const surface =
      kind === "yesno"
        ? page
            .locator(".neos-modal:visible")
            .filter({ has: page.getByTestId("duel-yesno-modal") })
        : page.locator(`[data-testid="duel-${kind}-modal"]:visible`);
    if (kind === "position") {
      await expect(surface).toBeVisible();
      console.log(
        "Position card sizes:",
        await surface.locator("img").evaluateAll((images) =>
          images.map((image) => {
            const style = getComputedStyle(image);
            return { width: style.width, height: style.height };
          }),
        ),
      );
      await page.screenshot({ path: info.outputPath("position-desktop.png") });
      await page.setViewportSize({ width: 375, height: 812 });
      await expect
        .poll(() =>
          surface.evaluate((element) => {
            const rect = element
              .closest(".neos-modal")!
              .getBoundingClientRect();
            return rect.left >= 0 && rect.right <= innerWidth;
          }),
        )
        .toBe(true);
      await page.screenshot({ path: info.outputPath("position-mobile.png") });
    }
    if (kind === "option")
      await surface.getByTestId("duel-option-item").click();
    if (kind === "announce") {
      await page.getByTestId("duel-announce-search").fill("候选");
      await page.getByTestId("duel-announce-search-submit").click();
      await surface
        .getByTestId("duel-announce-card-option")
        .first()
        .getByRole("checkbox")
        .check();
    }
    const submit =
      kind === "yesno"
        ? page.getByTestId("duel-yesno-yes")
        : kind === "position"
        ? page.getByTestId("duel-position-option").last()
        : page.getByTestId(`duel-${kind}-submit`);
    await submit.click();
    await expect(surface).toBeVisible();
    expect(
      await page.evaluate(() => ({
        done: window.__choiceDone,
        sent: window.__sent.length,
      })),
    ).toEqual({ done: false, sent: 0 });
    if (kind === "announce") {
      await expect(page.getByTestId("duel-announce-search")).toHaveValue(
        "候选",
      );
      await expect(submit).toBeEnabled();
    }
    await page.evaluate(async () => {
      Object.defineProperty(navigator, "onLine", {
        configurable: true,
        value: true,
      });
      const { connectionStore } = await import(
        "/src/stores/connectionStore.ts"
      );
      connectionStore.offline = false;
    });
    await submit.click();
    await expect(surface).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => window.__choiceDone))
      .toBe(true);
    expect(await page.evaluate(() => window.__sent.length)).toBe(1);
  });
}

test("single-option choices remain retryable if sending is rejected", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { default: handle } = await import(
      "/src/service/duel/selectOption.ts"
    );
    const { getUIContainer } = await import("/src/container/compat.ts");
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: false,
    });
    void handle(getUIContainer(), { options: [{ code: 0, response: 7 }] });
  });
  await expect(page.getByTestId("duel-option-modal")).toBeVisible();
  await page.getByTestId("duel-option-item").dblclick();
  await expect(page.getByTestId("duel-option-modal")).toBeVisible();
  expect(await page.evaluate(() => window.__sent.length)).toBe(0);
  await page.evaluate(async () => {
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: true,
    });
    const { connectionStore } = await import("/src/stores/connectionStore.ts");
    connectionStore.offline = false;
  });
  await page.getByTestId("duel-option-item").dblclick();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  expect(await page.evaluate(() => window.__sent[0].slice(-4))).toEqual([
    7, 0, 0, 0,
  ]);
});

for (const [zone, source, command] of [
  ["EXTRA", "idle", "sp_summon"],
  ["GRAVE", "idle", "activate"],
  ["REMOVED", "idle", "activate"],
  ["GRAVE", "battle", "activate"],
  ["REMOVED", "battle", "activate"],
] as const) {
  test(`single candidate ${zone} ${source} ${command} shows only the card image before responding`, async ({
    page,
  }, info) => {
    await setup(page);
    await page.evaluate(
      async ({ zone, source, command }) => {
        const { fetchCard, ygopro } = await import("/src/api/index.ts");
        const { cardStore } = await import("/src/stores/index.ts");
        const { getUIContainer } = await import("/src/container/compat.ts");
        const { genCard } = await import("/src/service/utils/genCard.ts");
        const { openActiveActions } = await import(
          "/src/service/duel/activeActions.ts"
        );
        // 区域里保留另一张卡，验证判断依据是操作候选数。
        cardStore.inner = [92472273, 1000001].map((code, sequence) =>
          genCard({
            uuid: `single-action-${sequence}`,
            code,
            meta: fetchCard(code),
            location: new ygopro.CardLocation({
              controller: 0,
              zone: ygopro.CardZone[zone],
              sequence,
              position: ygopro.CardPosition.FACEUP_ATTACK,
            }),
            counters: {},
            idleInteractivities: [],
            selectInfo: { selectable: false, selected: false },
            status: 0,
            isToken: false,
            targeted: false,
          }),
        );
        const data = {
          card_info: {
            code: 0,
            controller: 0,
            location: ygopro.CardZone[zone],
            sequence: 0,
          },
          effect_description: command === "activate" ? 68831625 * 16 + 1 : 0,
          response: source === "battle" ? 0 : command === "sp_summon" ? 1 : 5,
        };
        if (source === "idle") {
          const G = ygopro.StocGameMessage.MsgSelectIdleCmd;
          openActiveActions(getUIContainer(), {
            source,
            message: {
              enable_bp: false,
              enable_shuffle: false,
              player: 0,
              enable_ep: true,
              idle_cmds: [
                {
                  idle_type:
                    command === "sp_summon"
                      ? G.IdleCmd.IdleType.SPSUMMON
                      : G.IdleCmd.IdleType.ACTIVATE,
                  idle_datas: [data],
                },
              ],
            },
          });
        } else {
          const G = ygopro.StocGameMessage.MsgSelectBattleCmd;
          openActiveActions(getUIContainer(), {
            source,
            message: {
              enable_m2: false,
              player: 0,
              enable_ep: true,
              battle_cmds: [
                {
                  battle_type: G.BattleCmd.BattleType.ACTIVATE,
                  battle_datas: [data],
                },
              ],
            },
          });
        }
      },
      { zone, source, command },
    );
    const pile = page.getByTestId("duel-card").last();
    await pile.click();
    const menu = page.getByTestId(`duel-action-${command}`).last();
    await expect(menu).toBeVisible();
    await expect(menu.locator("xpath=ancestor::ul[1]")).toHaveCSS(
      "background-color",
      "rgba(10, 23, 44, 0.76)",
    );
    await menu.click();
    const modal = page.locator(
      '[data-testid="duel-select-cards-modal"]:visible',
    );
    const option = modal.getByTestId("duel-select-card-option");
    await expect(option).toHaveAttribute("data-card-code", "92472273");
    await expect(option.locator("img")).toBeVisible();
    await expect(option.locator("img")).toHaveAttribute(
      "src",
      /\/92472273\.webp(?:\?.*)?$/,
    );
    await expect(modal).not.toContainText("卡片 92472273");
    await expect(modal).not.toContainText("破坏卡片并提升攻击力");
    expect(await page.evaluate(() => window.__sent)).toEqual([]);
    if (zone === "EXTRA") {
      await expect(
        page.locator(".neos-modal").filter({ has: modal }),
      ).toHaveCSS("opacity", "1");
      await page.screenshot({
        path: info.outputPath("single-summon.png"),
        animations: "disabled",
      });
    }
    await page.getByTestId("duel-select-card-cancel").click();
    await expect(modal).toHaveCount(0);
    expect(await page.evaluate(() => window.__sent)).toEqual([]);
    await clickCardAction(page, pile, command);
    const submit = page.getByTestId("duel-select-card-submit");
    await expect(option.locator(".neos-choice")).toHaveClass(/checked/);
    await expect(submit).toBeEnabled();
    await option.click();
    await expect(submit).toBeDisabled();
    await expect(option.locator(".neos-choice")).not.toHaveClass(/checked/);
    await option.click();
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
    expect(await page.evaluate(() => window.__sent[0].slice(-4))).toEqual([
      source === "battle" ? 0 : command === "sp_summon" ? 1 : 5,
      0,
      0,
      0,
    ]);
  });
}

test("a single effect option displays its source and description until confirmed", async ({
  page,
}, info) => {
  await setup(page);
  await page.evaluate(async () => {
    const { default: handle } = await import(
      "/src/service/duel/selectOption.ts"
    );
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { matStore } = await import("/src/stores/index.ts");
    matStore.hint.esHint = "卡片 92472273 发动时";
    void handle(getUIContainer(), {
      options: [{ code: 68831625 * 16 + 1, response: 7 }],
    });
  });
  const modal = page.getByTestId("duel-option-modal");
  await expect(modal).toBeVisible();
  await expect(modal).toContainText("卡片 92472273 发动时");
  await expect(modal.getByTestId("duel-option-card")).toHaveAttribute(
    "data-card-code",
    "68831625",
  );
  await expect(modal).toContainText("卡片 68831625");
  await expect(modal).toContainText("破坏卡片并提升攻击力");
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
  await page.screenshot({
    path: info.outputPath("single-effect-option.png"),
    animations: "disabled",
  });
  await modal.getByTestId("duel-option-item").click();
  await page.getByTestId("duel-option-submit").click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  expect(await page.evaluate(() => window.__sent[0].slice(-4))).toEqual([
    7, 0, 0, 0,
  ]);
});

test("a single forced effect displays only the activating card image without a decline action", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { ChainSetting, matStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: handle } = await import(
      "/src/service/duel/selectChain.ts"
    );
    matStore.chainSetting = ChainSetting.CHAIN_IGNORE;
    void handle(getUIContainer(), {
      special_count: 0,
      hint0: 0,
      hint1: 0,
      chains: [
        {
          code: 92472273,
          effect_description: 68831625 * 16 + 1,
          forced: true,
          response: 7,
          location: new ygopro.CardLocation({
            controller: 0,
            zone: ygopro.CardZone.GRAVE,
            sequence: 0,
          }),
        },
      ],
    });
  });
  const modal = page.getByTestId("duel-select-cards-modal");
  const option = modal.getByTestId("duel-select-card-option");
  await expect(option).toHaveAttribute("data-card-code", "92472273");
  await expect(option.locator("img")).toBeVisible();
  await expect(option.locator("img")).toHaveAttribute(
    "src",
    /\/92472273\.webp(?:\?.*)?$/,
  );
  await expect(modal).not.toContainText("卡片 92472273");
  await expect(modal).not.toContainText("破坏卡片并提升攻击力");
  await expect(page.getByTestId("duel-select-card-cancel")).toHaveCount(0);
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
  await expect(option.locator(".neos-choice")).toHaveClass(/checked/);
  await expect(page.getByTestId("duel-select-card-submit")).toBeEnabled();
  await page.getByTestId("duel-select-card-submit").click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  expect(await page.evaluate(() => window.__sent[0].slice(-4))).toEqual([
    7, 0, 0, 0,
  ]);
});

test("deck selection previews revealed cards while preserving hidden board data", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { fetchCard, ygopro } = await import("/src/api/index.ts");
    const { cardStore } = await import("/src/stores/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: selectCard } = await import(
      "/src/service/duel/selectCard.ts"
    );
    cardStore.inner = [0, 1000003].map((code, sequence) => ({
      uuid: `deck-preview-${sequence}`,
      code,
      meta: fetchCard(code),
      location: new ygopro.CardLocation({
        controller: 0,
        zone: ygopro.CardZone.DECK,
        sequence,
        position: ygopro.CardPosition.FACEDOWN_DEFENSE,
      }),
      counters: {},
      idleInteractivities: [],
      selectInfo: { selectable: false, selected: false },
      status: 0,
      isToken: false,
      targeted: false,
    }));
    void selectCard(getUIContainer(), {
      cancelable: true,
      min: 1,
      max: 1,
      cards: [1000001, 1000002].map((code, response) => ({
        code,
        location: cardStore.inner[response].location,
        response,
      })),
    });
  });

  const options = page.getByTestId("duel-select-card-option");
  const detail = page.getByTestId("duel-card-detail");
  for (const [index, code] of [1000001, 1000002].entries()) {
    await options.nth(index).click();
    await expect(detail).toHaveAttribute("data-card-code", String(code));
    await expect(page.getByTestId("duel-card-name")).toContainText(
      `候选 ${code}`,
    );
    await expect(detail).toContainText(`候选 ${code} 的效果文本`);
  }
  expect(
    await page.evaluate(async () => {
      const { cardStore } = await import("/src/stores/index.ts");
      return cardStore.inner.map((card) => [card.code, card.meta.id]);
    }),
  ).toEqual([
    [0, 0],
    [1000003, 1000003],
  ]);
  await page.locator('[data-testid="duel-select-card-submit"]:visible').click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  expect(await page.evaluate(() => window.__sent[0].slice(3))).toEqual([1, 1]);
});

test("counter allocation keeps untouched cards at zero and resets on reopening", async ({
  page,
}) => {
  await setup(page);
  async function openCounter() {
    await page.evaluate(async () => {
      const { displayCheckCounterModal } = await import(
        "/src/ui/Duel/Message/index.ts"
      );
      void displayCheckCounterModal({
        min: 1,
        counterType: 1,
        options: [
          { code: 1000001, max: 2 },
          { code: 1000002, max: 2 },
        ],
      });
    });
  }
  const surface = page.locator(
    '[data-testid="duel-movable-selection"]:visible',
  );
  const inputs = surface.getByRole("spinbutton");
  const finish = surface.getByRole("button", { name: "finish", exact: true });
  await openCounter();
  await expect(inputs).toHaveCount(2);
  await expect(finish).toBeDisabled();
  await inputs.first().fill("1");
  await inputs.first().press("Tab");
  await expect(inputs.last()).toHaveValue("0");
  await expect(finish).toBeEnabled();
  await finish.click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  expect(await page.evaluate(() => window.__sent[0].slice(3))).toEqual([
    1, 0, 0, 0,
  ]);
  await expect(surface).toHaveCount(0);

  await openCounter();
  await expect(inputs.first()).toHaveValue("0");
  await expect(inputs.last()).toHaveValue("0");
  await expect(finish).toBeDisabled();
  await inputs.last().fill("1");
  await inputs.last().press("Tab");
  await expect(finish).toBeEnabled();
  await finish.click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(2);
  expect(await page.evaluate(() => window.__sent[1].slice(3))).toEqual([
    0, 0, 1, 0,
  ]);
});

test("incremental selection retains highlighted frames across requests and sends only the clicked card", async ({
  page,
}) => {
  await setup(page);
  async function openSelection(selected: number[]) {
    await page.evaluate(async (selected) => {
      const { ygopro } = await import("/src/api/index.ts");
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { matStore } = await import("/src/stores/index.ts");
      const { default: selectUnselectCard } = await import(
        "/src/service/duel/selectUnselectCard.ts"
      );
      const candidates = [
        {
          code: 1000001,
          controller: 0,
          zone: ygopro.CardZone.GRAVE,
          sequence: 0,
        },
        {
          code: 1000001,
          controller: 0,
          zone: ygopro.CardZone.GRAVE,
          sequence: 1,
        },
        {
          code: 1000002,
          controller: 0,
          zone: ygopro.CardZone.REMOVED,
          sequence: 0,
        },
        {
          code: 1000001,
          controller: 1,
          zone: ygopro.CardZone.GRAVE,
          sequence: 0,
        },
        {
          code: 1000003,
          controller: 1,
          zone: ygopro.CardZone.REMOVED,
          sequence: 1,
        },
      ];
      const selectable = candidates
        .map((_, index) => index)
        .filter((index) => !selected.includes(index));
      const make = (index: number, response: number) => {
        const { code, ...location } = candidates[index];
        return { code, location: new ygopro.CardLocation(location), response };
      };
      matStore.hint.esSelectHint = "请选择要返回卡组的卡";
      void selectUnselectCard(getUIContainer(), {
        finishable: selected.length === 3,
        cancelable: true,
        min: 3,
        max: 3,
        selectable_cards: selectable.map((index, response) =>
          make(index, response),
        ),
        selected_cards: selected.map((index, response) =>
          make(index, selectable.length + response),
        ),
      });
    }, selected);
    await expect(surface).toBeVisible();
    await expect(options).toHaveCount(5);
    await expect(submit).toBeDisabled();
  }
  const surface = page.locator(
    '[data-testid="duel-select-cards-modal"]:visible',
  );
  const options = surface.getByTestId("duel-select-card-option");
  const submit = page.locator(
    '[data-testid="duel-select-card-submit"]:visible',
  );
  // 同名卡按控制者、区域和位置区分，避免一张卡选中后所有副本一起高亮。
  const ownGrave = (sequence: number) =>
    surface.locator(
      `[data-testid="duel-select-card-option"][data-card-controller="0"][data-card-zone="GRAVE"][data-card-sequence="${sequence}"]`,
    );
  const ownRemoved = surface.locator(
    '[data-testid="duel-select-card-option"][data-card-code="1000002"]',
  );
  const opponentGrave = surface.locator(
    '[data-testid="duel-select-card-option"][data-card-controller="1"][data-card-zone="GRAVE"]',
  );
  const expectSelected = async (selected: number[]) => {
    const identities = [ownGrave(0), ownGrave(1), ownRemoved, opponentGrave];
    for (const [index, option] of identities.entries()) {
      const card = option.locator(".neos-choice");
      await expect
        .poll(() =>
          card.evaluate((node) =>
            getComputedStyle(node).borderColor.includes("rgb(115, 225, 255)"),
          ),
        )
        .toBe(selected.includes(index));
    }
  };
  let responses = 0;
  const expectResponse = async (response: number[]) => {
    responses += 1;
    await expect
      .poll(() => page.evaluate(() => window.__sent.length))
      .toBe(responses);
    expect(await page.evaluate(() => window.__sent.at(-1).slice(3))).toEqual(
      response,
    );
    await expect(surface).toHaveCount(0);
  };

  await openSelection([]);
  const row = surface.getByTestId("field-selection-choices");
  await expect(row.getByRole("button")).toHaveCount(5);
  await expect(row.locator("img")).toHaveCount(5);
  expect(
    await options.evaluateAll(
      (cards) =>
        new Set(cards.map((card) => card.getBoundingClientRect().top)).size,
    ),
  ).toBe(1);

  await ownGrave(0).click();
  await submit.click();
  await expectResponse([1, 0]);

  await openSelection([0]);
  await expectSelected([0]);
  await ownRemoved.click();
  await submit.click();
  await expectResponse([1, 1]);

  await openSelection([0, 2]);
  await expectSelected([0, 2]);
  await opponentGrave.click();
  await submit.click();
  await expectResponse([1, 1]);

  await openSelection([0, 2, 3]);
  await expectSelected([0, 2, 3]);
  await expect(page.getByTestId("duel-select-card-finish")).toBeVisible();
  await ownGrave(0).click();
  await submit.click();
  await expectResponse([1, 2]);

  await openSelection([2, 3]);
  await expectSelected([2, 3]);
  await expect(page.getByTestId("duel-select-card-finish")).toHaveCount(0);
  await ownGrave(1).dblclick();
  await expectResponse([1, 1]);

  await openSelection([1, 2, 3]);
  await expectSelected([1, 2, 3]);
  await page.getByTestId("duel-select-card-finish").click();
  await expectResponse([255, 255, 255, 255]);

  await openSelection([]);
  await expectSelected([]);
  await page.locator('[data-testid="duel-select-card-cancel"]:visible').click();
  await expectResponse([255, 255, 255, 255]);
});

test("click sorting renumbers removed cards, supports reset and preserves original response indices", async ({
  page,
}) => {
  await setup(page);
  async function openSort(codes: number[]) {
    await page.evaluate(async (codes) => {
      const { default: sortCard } = await import(
        "/src/service/duel/sortCard.ts"
      );
      void sortCard({
        options: codes.map((code, response) => ({ code, response })),
      });
    }, codes);
  }
  await openSort([1000001, 1000002, 1000003]);
  const surface = page.locator(
    '[data-testid="duel-movable-selection"]:visible',
  );
  const cards = surface.getByTestId("duel-sort-card-option");
  const submit = surface.getByTestId("duel-sort-card-submit");
  const reset = surface.getByTestId("duel-sort-card-reset");
  const quick = surface.getByTestId("duel-sort-card-quick-select");
  await expect(cards).toHaveCount(3);
  await expect(submit).toBeDisabled();
  await expect(reset).toBeDisabled();
  await expect(quick).toBeEnabled();
  const footer = await Promise.all(
    [reset, quick, submit].map((button) => button.boundingBox()),
  );
  expect(footer[0]!.x).toBeLessThan(footer[1]!.x);
  expect(footer[1]!.x).toBeLessThan(footer[2]!.x);
  await cards.last().click();
  await expect(page.getByTestId("duel-card-detail")).toContainText(
    "候选 1000003 的效果文本",
  );
  await cards.first().click();
  await expect(submit).toBeDisabled();
  await cards.nth(1).click();
  await expect(submit).toBeEnabled();
  await cards.first().click();
  await expect(cards.first()).toHaveAttribute("aria-pressed", "false");
  await expect(cards.nth(1)).toHaveAttribute("data-card-order", "2");
  await expect(cards.last()).toHaveAttribute("data-card-order", "1");
  await expect(submit).toBeDisabled();
  await cards.first().click();
  await expect(cards.first()).toHaveAttribute("data-card-order", "3");
  await expect(submit).toBeEnabled();
  expect(await page.evaluate(() => window.__sent.length)).toBe(0);

  await reset.click();
  await expect(cards.first()).toHaveAttribute("aria-pressed", "false");
  await expect(cards.nth(1)).toHaveAttribute("aria-pressed", "false");
  await expect(cards.last()).toHaveAttribute("aria-pressed", "false");
  await expect(submit).toBeDisabled();
  await cards.last().focus();
  await cards.last().press("Enter");
  await cards.first().focus();
  await cards.first().press("Space");
  await cards.nth(1).click();
  await expect(cards.first()).toHaveAttribute("data-card-order", "2");
  await expect(cards.nth(1)).toHaveAttribute("data-card-order", "3");
  await expect(cards.last()).toHaveAttribute("data-card-order", "1");
  await submit.click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  expect(await page.evaluate(() => window.__sent[0].slice(3))).toEqual([
    1, 2, 0,
  ]);
  await expect(surface).toHaveCount(0);

  // 同名卡按候选序号独立排序，重新打开时清除上次编号。
  await openSort([1000001, 1000001]);
  await expect(cards).toHaveCount(2);
  await expect(submit).toBeDisabled();
  await expect(reset).toBeDisabled();
  await cards.last().click();
  await cards.first().click();
  await submit.click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(2);
  expect(await page.evaluate(() => window.__sent[1].slice(3))).toEqual([1, 0]);

  // 未选择时按列表顺序提交，同名候选仍保留各自的位置；连续点击只响应一次。
  await openSort([1000001, 1000001, 1000002]);
  await expect(quick).toBeEnabled();
  await quick.evaluate((button) => {
    button.click();
    button.click();
  });
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(3);
  expect(await page.evaluate(() => window.__sent[2].slice(3))).toEqual([
    0, 1, 2,
  ]);
  await expect(surface).toHaveCount(0);

  // 手动选中的顺序作为前缀，快速选择只补齐剩余候选并立即确认。
  await openSort([1000001, 1000002, 1000003]);
  await cards.last().click();
  await quick.click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(4);
  expect(await page.evaluate(() => window.__sent[3].slice(3))).toEqual([
    1, 2, 0,
  ]);
  await expect(surface).toHaveCount(0);
});

test.describe("optional multiple cards", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 1180, height: 680 },
    deviceScaleFactor: 2,
  });

  test("shows what each graveyard tap will submit and allows stopping at one", async ({
    page,
  }) => {
    await setup(page);
    const options = page.getByTestId("duel-select-card-option");
    const progress = page.getByTestId("duel-select-card-progress");
    const submit = page.getByTestId("duel-select-card-submit");
    const sent = () =>
      page.evaluate(() => window.__sent.map((packet) => packet.slice(3)));
    const responses: number[][] = [];

    for (const { taps, chosen } of [
      { taps: [1], chosen: [1] },
      { taps: [0], chosen: [0] },
      { taps: [1, 0], chosen: [1, 0] },
      { taps: [0, 1], chosen: [0, 1] },
      { taps: [1, 0, 1], chosen: [0] },
    ]) {
      await page.evaluate(async () => {
        const { decodeGame } = await import(
          "/src/api/ocgcore/ocgAdapter/decodeGame.ts"
        );
        const { default: selectCard } = await import(
          "/src/service/duel/selectCard.ts"
        );
        const { getUIContainer } = await import("/src/container/compat.ts");
        // MSG_SELECT_CARD during Virus Berserker's resolution.
        const zeroDay = [10, 47, 132, 0, 0, 16, 3, 5];
        const swordsman = [105, 150, 3, 5, 0, 16, 2, 5];
        const packet = Uint8Array.of(
          15,
          0,
          0,
          1,
          2,
          2,
          ...zeroDay,
          ...swordsman,
        );
        void selectCard(getUIContainer(), decodeGame(packet).select_card);
      });
      await expect(options.first()).toHaveAccessibleName(/零日/);
      await expect(options.last()).toHaveAccessibleName(/病毒剑士/);
      await expect(progress).toHaveText("已选 0 张，请选 1–2 张");
      await expect(submit).toBeDisabled();
      await expect(submit).toHaveText("确认（0 张）");
      for (const index of taps) await options.nth(index).tap();
      for (const index of [0, 1]) {
        const checked = chosen.includes(index);
        await expect(options.nth(index)).toHaveAttribute(
          "aria-pressed",
          String(checked),
        );
        await expect(
          options.nth(index).getByTestId("duel-select-card-mark"),
        ).toHaveCount(checked ? 1 : 0);
      }
      await expect(progress).toHaveText(
        chosen.length === 1 ? "已选 1 张，还可选 1 张" : "已选 2 张，已达上限",
      );
      await expect(submit).toHaveText(`确认（${chosen.length} 张）`);
      await expect(submit).toBeEnabled();
      expect(await sent()).toEqual(responses);
      await submit.tap();
      responses.push([chosen.length, ...chosen]);
      await expect.poll(sent).toEqual(responses);
    }
  });

  test("caps remaining picks at the candidate count and warns about excess picks", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 568, height: 240 });
    await setup(page);
    const progress = page.getByTestId("duel-select-card-progress");
    const submit = page.getByTestId("duel-select-card-submit");
    for (const max of [4, 2]) {
      await page.evaluate(async (max) => {
        const { default: selectCard } = await import(
          "/src/service/duel/selectCard.ts"
        );
        const { getUIContainer } = await import("/src/container/compat.ts");
        const { ygopro } = await import("/src/api/index.ts");
        void selectCard(getUIContainer(), {
          min: 1,
          max,
          cancelable: true,
          cards: [0, 1, 2].map((response) => ({
            response,
            code: 1000001 + response,
            location: new ygopro.CardLocation({
              controller: 0,
              zone: ygopro.CardZone.GRAVE,
              sequence: response,
            }),
          })),
        });
      }, max);
      await expect(progress).toHaveText(
        `已选 0 张，请选 1–${Math.min(max, 3)} 张`,
      );
      for (const option of await page
        .getByTestId("duel-select-card-option")
        .all())
        await option.tap();
      await expect(progress).toHaveText(
        max === 4 ? "已选 3 张，已达上限" : "已选 3 张，请取消 1 张",
      );
      await expect(progress).toBeInViewport({ ratio: 1 });
      await expect(submit).toBeInViewport({ ratio: 1 });
      await expect(submit).toBeEnabled({ enabled: max === 4 });
      await page.getByTestId("duel-select-card-cancel").tap();
    }
  });
});

test("off-field tribute progress uses the same contribution as confirmation", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { ygopro } = await import("/src/api/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: selectTribute } = await import(
      "/src/service/duel/selectTribute.ts"
    );
    void selectTribute(getUIContainer(), {
      min: 2,
      max: 2,
      cancelable: true,
      selectable_cards: [1, 2].map((level, response) => ({
        code: 1000001 + response,
        response,
        level,
        location: new ygopro.CardLocation({
          zone: ygopro.CardZone.DECK,
          controller: 0,
          sequence: response,
        }),
      })),
    });
  });
  const cards = page.getByTestId("duel-select-card-option");
  const progress = page.getByTestId("duel-select-card-progress");
  const submit = page.getByTestId("duel-select-card-submit");
  await cards.first().click();
  await expect(progress).toHaveText("1 / 2");
  await expect(submit).toBeDisabled();
  await cards.first().click();
  await cards.last().click();
  await expect(progress).toHaveText("2 / 2");
  await expect(submit).toBeEnabled();
  await submit.click();
  expect(await page.evaluate(() => window.__sent.at(-1).slice(3))).toEqual([
    1, 1,
  ]);
});

test("mobile sorting keeps every card clickable after opening the detail panel", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.evaluate(async () => {
    const { default: sortCard } = await import("/src/service/duel/sortCard.ts");
    void sortCard({
      options: Array.from({ length: 8 }, (_, response) => ({
        code: 1000001 + response,
        response,
      })),
    });
  });
  const cards = page.getByTestId("duel-sort-card-option");
  const submit = page.getByTestId("duel-sort-card-submit");
  await expect(cards).toHaveCount(8);
  const quick = page.getByTestId("duel-sort-card-quick-select");
  await quick.click({ trial: true });
  const [quickBox, submitBox] = await quick
    .or(submit)
    .evaluateAll((buttons) =>
      buttons.map((button) => button.getBoundingClientRect().toJSON()),
    );
  expect(quickBox.y).toBe(submitBox.y);
  expect(quickBox.x + quickBox.width).toBeLessThanOrEqual(submitBox.x);
  await cards.last().click();
  await expect(page.getByTestId("duel-card-detail")).toHaveAttribute(
    "data-card-code",
    "1000008",
  );
  await expect
    .poll(() =>
      page
        .locator(".neos-drawer-content-wrapper")
        .evaluate((node) => node.getBoundingClientRect().left),
    )
    .toBe(0);
  await cards.first().click();
  await expect(cards.first()).toHaveAttribute("data-card-order", "2");
  await expect(page.getByTestId("duel-card-detail")).toHaveAttribute(
    "data-card-code",
    "1000001",
  );
  for (const index of [1, 2, 3, 4, 5, 6]) await cards.nth(index).click();
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  expect(await page.evaluate(() => window.__sent[0].slice(3))).toEqual([
    1, 2, 3, 4, 5, 6, 7, 0,
  ]);
});

test("sum popup displays locked mandatory cards and submits them once", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { ygopro } = await import("/src/api/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: selectSum } = await import(
      "/src/service/duel/selectSum.ts"
    );
    const make = (code: number, sequence: number, level1: number) => ({
      code,
      location: new ygopro.CardLocation({
        controller: 0,
        zone: ygopro.CardZone.GRAVE,
        sequence,
      }),
      level1,
      response: 0,
    });
    void selectSum(getUIContainer(), {
      overflow: 0,
      level_sum: 8,
      min: 1,
      max: 1,
      must_select_cards: [make(1000001, 0, 3)],
      selectable_cards: [make(1000002, 1, 5)],
    });
  });
  const surface = page.locator(
    '[data-testid="duel-select-cards-modal"]:visible',
  );
  const mandatory = surface.getByTestId("duel-select-card-mandatory-option");
  const submit = page.locator(
    '[data-testid="duel-select-card-submit"]:visible',
  );
  await expect(mandatory).toHaveCount(1);
  await expect(mandatory).toHaveAttribute("data-card-code", "1000001");
  await expect(mandatory.locator(".neos-choice")).toHaveClass(/checked/);
  await expect(submit).toBeEnabled();
  await surface.getByTestId("duel-select-card-option").click();
  await expect(submit).toBeDisabled();
  await mandatory.click();
  await expect(mandatory.locator(".neos-choice")).toHaveClass(/checked/);
  await expect(page.getByTestId("duel-card-detail")).toHaveAttribute(
    "data-card-code",
    "1000001",
  );
  await expect(submit).toBeDisabled();
  await expect(surface.getByTestId("duel-select-card-option")).toHaveCount(1);
  await surface.getByTestId("duel-select-card-option").click();
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  // 必选项与可选项各有自己的序号，响应中各出现一次。
  expect(await page.evaluate(() => window.__sent[0].slice(3))).toEqual([
    2, 0, 0,
  ]);
});

async function openActivePrompt(
  page: Page,
  source: "idle" | "battle",
  multipleCards = false,
) {
  await page.evaluate(
    async ({ source, multipleCards }) => {
      const { fetchCard, ygopro } = await import("/src/api/index.ts");
      const { cardStore } = await import("/src/stores/index.ts");
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { genCard } = await import("/src/service/utils/genCard.ts");
      const zone = multipleCards
        ? ygopro.CardZone.GRAVE
        : ygopro.CardZone.MZONE;
      const wireZone = multipleCards ? 16 : 4;
      cardStore.inner = Array.from(
        { length: multipleCards ? 2 : 1 },
        (_, sequence) =>
          genCard({
            uuid: `active-choice-${sequence}`,
            code: 92472273,
            meta: fetchCard(92472273),
            location: new ygopro.CardLocation({
              controller: 0,
              zone,
              sequence,
              position: ygopro.CardPosition.FACEUP_ATTACK,
            }),
            counters: {},
            idleInteractivities: [],
            selectInfo: { selectable: false, selected: false },
            status: 0,
            isToken: false,
            targeted: false,
          }),
      );
      const u32 = (value: number) => {
        const bytes = new Uint8Array(4);
        new DataView(bytes.buffer).setUint32(0, value, true);
        return [...bytes];
      };
      const effect = (code: number) => [
        ...u32(92472273),
        0,
        wireZone,
        0,
        ...u32(code * 16 + 1),
      ];
      const cards = [0, 1].flatMap((sequence) => [
        ...u32(92472273),
        0,
        wireZone,
        sequence,
      ]);
      window.__activePrompt = async () => {
        if (source === "idle") {
          const { decodeGame } = await import(
            "/src/api/ocgcore/ocgAdapter/decodeGame.ts"
          );
          const parse = (bytes: Uint8Array) =>
            decodeGame(Uint8Array.of(11, ...bytes)).select_idle_cmd;
          const { default: handle } = await import(
            "/src/service/duel/selectIdleCmd.ts"
          );
          const bytes = multipleCards
            ? [0, 0, 2, ...cards, 0, 0, 0, 0, 0, 1, 0]
            : [
                0,
                0,
                0,
                0,
                0,
                0,
                2,
                ...effect(92472273),
                ...effect(68831625),
                0,
                1,
                0,
              ];
          await handle(getUIContainer(), parse(new Uint8Array(bytes)));
        } else {
          const { decodeGame } = await import(
            "/src/api/ocgcore/ocgAdapter/decodeGame.ts"
          );
          const parse = (bytes: Uint8Array) =>
            decodeGame(Uint8Array.of(10, ...bytes)).select_battle_cmd;
          const { default: handle } = await import(
            "/src/service/duel/selectBattleCmd.ts"
          );
          await handle(
            getUIContainer(),
            parse(
              new Uint8Array([
                0,
                2,
                ...effect(92472273),
                ...effect(68831625),
                0,
                0,
                1,
              ]),
            ),
          );
        }
      };
      await window.__activePrompt();
    },
    { source, multipleCards },
  );
}

for (const source of ["idle", "battle"] as const) {
  test(`${source} replacement cancels the old effect dialog and submits the current effect once`, async ({
    page,
  }) => {
    await setup(page);
    await openActivePrompt(page, source);
    const card = page
      .locator('[data-testid="duel-card"][data-card-code="92472273"]')
      .first();
    await expect(card).toHaveAttribute("data-card-idle-actions", /ACTIVATE/);
    await clickCardAction(page, card, "activate");
    const modal = page.getByTestId("duel-option-modal");
    await expect(modal).toBeVisible();
    const oldOption = await page
      .getByTestId("duel-option-item")
      .last()
      .elementHandle();
    await page.evaluate(() => window.__activePrompt());
    await expect(modal).not.toBeVisible();
    await oldOption?.evaluate((node) =>
      node.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })),
    );
    expect(await page.evaluate(() => window.__sent.length)).toBe(0);
    await expect(card).toHaveAttribute("data-card-idle-actions", /ACTIVATE/);
    await clickCardAction(page, card, "activate");
    await page.getByTestId("duel-option-item").last().dblclick();
    await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
    expect(await page.evaluate(() => window.__sent[0].slice(-4))).toEqual([
      source === "idle" ? 5 : 0,
      0,
      1,
      0,
    ]);
    await expect(modal).not.toBeVisible();
    await oldOption?.dispose();
  });
}

test("multi-candidate special summons open with a steady card picker", async ({
  page,
}, info) => {
  await setup(page);
  await openActivePrompt(page, "idle", true);
  const pile = page.getByTestId("duel-card").last();
  const options = page.getByTestId("duel-select-card-option");
  const submit = page.getByTestId("duel-select-card-submit");

  for (const index of [0, 1]) {
    if (index === 1) await page.evaluate(() => window.__activePrompt());
    const [frames] = await Promise.all([
      page.evaluate(async () => {
        const samples = [];
        let start: number | undefined;
        do {
          const now = await new Promise<number>(requestAnimationFrame);
          const option = document.querySelector(
            '[data-testid="duel-select-card-option"]',
          );
          const panel = option?.closest('[role="dialog"]');
          if (!panel || !option?.getClientRects().length) {
            if (start !== undefined)
              throw new Error("Card picker disappeared during entry");
            continue;
          }
          start ??= now;
          const { x, y, width, height } = option.getBoundingClientRect();
          samples.push({
            opacity: getComputedStyle(panel).opacity,
            maskOpacity: getComputedStyle(
              panel
                .closest(".neos-modal-root")!
                .querySelector(".neos-modal-mask")!,
            ).opacity,
            x,
            y,
            width,
            height,
          });
          if (now - start >= 400) return samples;
        } while (true);
      }),
      clickCardAction(page, pile, "sp_summon"),
    ]);
    expect(frames.length).toBeGreaterThan(1);
    for (const frame of frames)
      expect(frame).toEqual({ ...frames[0], opacity: "1", maskOpacity: "1" });

    await expect(options).toHaveCount(2);
    await expect(submit).toBeDisabled();
    await options.nth(index).click();
    await expect(submit).toBeEnabled();
    await page.screenshot({
      path: info.outputPath(`summon-choice-${index + 1}.png`),
    });
    await submit.click();
    await expect(options).toHaveCount(0);
    const responses = await page.evaluate(() => window.__sent);
    expect(responses).toHaveLength(index + 1);
    expect(responses[index].slice(-4)).toEqual([1, 0, index, 0]);
  }
});

test("replacing an idle request closes a pending zone-card choice without responding", async ({
  page,
}) => {
  await setup(page);
  await openActivePrompt(page, "idle", true);
  const card = page
    .locator('[data-testid="duel-card"][data-card-code="92472273"]')
    .last();
  await expect(card).toHaveAttribute("data-card-idle-actions", /SP_SUMMON/);
  await clickCardAction(page, card, "sp_summon");
  const modal = page.locator('[data-testid="duel-select-cards-modal"]:visible');
  await expect(modal.getByTestId("duel-select-card-option")).toHaveCount(2);
  await page.evaluate(() => window.__activePrompt());
  await expect(modal).toHaveCount(0);
  expect(await page.evaluate(() => window.__sent.length)).toBe(0);
  await expect(card).toHaveAttribute("data-card-idle-actions", /SP_SUMMON/);
  await clickCardAction(page, card, "sp_summon");
  await modal.getByTestId("duel-select-card-option").last().dblclick();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  expect(await page.evaluate(() => window.__sent[0].slice(-4))).toEqual([
    1, 0, 1, 0,
  ]);
});

test("sizes desktop duel controls before the large-screen portal zoom takes over", async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await setup(page);
  const label = page.getByTestId("duel-player-life-value").first();
  const size = () =>
    label.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const small = await size();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(size).toBeGreaterThan(small);
});

test.describe("landscape touch dialogs", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 844, height: 295 },
  });

  test("scales duel copy together while keeping the short landscape question readable", async ({
    page,
  }) => {
    await setup(page);
    await page.evaluate(async () => {
      const { fetchCard } = await import("/src/api/index.ts");
      const { matStore, trainingStore } = await import("/src/stores/index.ts");
      const { defaultTrainingOptions } = await import(
        "/src/ui/Training/util.ts"
      );
      const { showCardModal, displayYesNoModal } = await import(
        "/src/ui/Duel/Message/index.ts"
      );
      const { beginLive } = await import("/src/infra/diagnostics/index.ts");
      beginLive();
      matStore.waitingForPlayer = true;
      trainingStore.start({
        ...defaultTrainingOptions,
        deck: { deckName: "训练", main: [1000001], extra: [], side: [] },
      });
      matStore.chainCards = [{ code: 1000002, controller: 0, solved: false }];
      showCardModal({ meta: fetchCard(1000001) });
      void displayYesNoModal(
        "怪兽召唤成功 是否在怪兽区发动『鹰身女郎-魅惑之舞-』的诱发类效果？",
        false,
        1000001,
      );
    });
    const question = page.getByTestId("duel-selection-prompt");
    const labels = [
      question,
      page.getByTestId("duel-yesno-yes"),
      page.getByTestId("duel-card-name"),
      page.getByText("候选 1000001 的效果文本", { exact: true }),
      page.getByTestId("duel-chain-card").first(),
      page.getByTestId("duel-player-life-value").first(),
      page.getByTestId("training-restart"),
    ];
    const sizes = () =>
      Promise.all(
        labels.map((label) =>
          label.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
        ),
      );
    await expect(question).toBeVisible();
    await expect(page.getByTestId("duel-toolbar")).toContainText("诊断编号");
    await expect(page.getByTestId("duel-waiting")).toBeVisible();
    for (const [small, large] of [
      [
        [568, 240],
        [924, 505],
      ],
      [
        [320, 568],
        [430, 932],
      ],
    ]) {
      await page.setViewportSize({ width: small[0], height: small[1] });
      await expect(page.locator("html")).toHaveAttribute(
        small[0] > small[1] ? "data-duel-landscape" : "data-duel-portrait",
        "",
      );
      await expect
        .poll(() =>
          question.evaluate((el) => el.scrollHeight - el.clientHeight),
        )
        .toBe(0);
      // Check before a tap can scroll the toolbar to reveal the clipped label.
      await expect(page.getByTestId("training-return-editor")).toBeInViewport({
        ratio: 1,
      });
      const compact = await sizes();
      expect(Math.min(...compact)).toBeGreaterThanOrEqual(10);
      for (const answer of ["no", "yes"]) {
        const button = page.getByTestId("duel-yesno-" + answer);
        await button.tap({ trial: true });
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(36);
        if (small[0] > small[1]) {
          const face = button.locator("span");
          await expect(face).toBeVisible();
          expect((await face.boundingBox())!.height).toBeLessThanOrEqual(26);
          await button.tap({ position: { x: 10, y: 3 }, trial: true });
        }
      }
      await page.setViewportSize({ width: large[0], height: large[1] });
      await expect
        .poll(async () => (await sizes()).every((size, i) => size > compact[i]))
        .toBe(true);
    }
    // A touch tablet has neither phone dock. Its portals still need duel type.
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-duel-portrait",
      "",
    );
    expect((await sizes())[1]).toBeGreaterThan(14);
    await page.getByTestId("duel-yesno-no").tap();
    await expect(question).toBeHidden();
    await page.goBack();
    await expect(page.getByTestId("match-deck-select")).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute("data-duel", "");
  });

  test("fits translated answers and keeps them still when a notice fits below", async ({
    page,
  }) => {
    await setup(page);
    await page.evaluate(async () => {
      const { default: i18n } = await import("/src/ui/I18N/resources.ts");
      await i18n.changeLanguage("br");
      const { displayYesNoModal } = await import(
        "/src/ui/Duel/Message/index.ts"
      );
      void displayYesNoModal("Ativar?", false, 1000001);
    });
    const confirm = page.getByTestId("duel-yesno-yes");
    const cancel = page.getByTestId("duel-yesno-no");
    await expect(confirm).toHaveText("Confirmar");
    await expect(cancel).toHaveText("Cancelar");
    const answerBounds = () =>
      Promise.all(
        [cancel, confirm, page.getByTestId("duel-yesno-card")].map((item) =>
          item.evaluate((el) => {
            const { x, y, width, height } = el.getBoundingClientRect();
            return [x, y, width, height].map(Math.round);
          }),
        ),
      );
    const waiting = page.getByTestId("duel-waiting");
    const setWaiting = (show: boolean) =>
      page.evaluate(async (value) => {
        const { matStore } = await import("/src/stores/index.ts");
        matStore.waitingForPlayer = value;
      }, show);
    for (const [width, height] of [
      [844, 330],
      [568, 248],
      [1200, 272],
    ]) {
      await page.setViewportSize({ width, height });
      await cancel.tap({ trial: true });
      const before = await answerBounds();
      await setWaiting(true);
      await expect(waiting).toBeVisible();
      await cancel.tap({ trial: true });
      await expect.poll(answerBounds).toEqual(before);
      await setWaiting(false);
      await expect(waiting).toBeHidden();
    }
    await setWaiting(true);
    for (const [width, height] of [
      [568, 240],
      [640, 360],
      [924, 505],
    ]) {
      await page.setViewportSize({ width, height });
      for (const button of [cancel, confirm]) {
        await button.tap({ trial: true });
        expect(
          await button.evaluate(
            (el) =>
              el.scrollWidth <= el.clientWidth &&
              el.scrollHeight <= el.clientHeight,
          ),
        ).toBe(true);
      }
    }
    await confirm.tap();
    await expect(confirm).toBeHidden();
  });

  test("centers a summon question above the training toolbar and preserves both answers", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 924, height: 505 });
    await setup(page);
    const question =
      "怪兽召唤成功 是否在怪兽区发动『鹰身女郎-魅惑之舞-』的诱发类效果？";
    await page.evaluate(async () => {
      const { trainingStore } = await import("/src/stores/index.ts");
      const { defaultTrainingOptions } = await import(
        "/src/ui/Training/util.ts"
      );
      trainingStore.start({
        ...defaultTrainingOptions,
        deck: { deckName: "训练", main: [1000001], extra: [], side: [] },
      });
    });
    const panel = page.getByTestId("duel-movable-selection");
    const prompt = page.getByTestId("duel-selection-prompt");
    const card = page.getByTestId("duel-yesno-card");
    await expect(page.getByTestId("training-restart")).toBeVisible();
    for (const answer of ["no", "yes"]) {
      if (answer === "yes") {
        await page.evaluate(async () => {
          const { settingStore } = await import(
            "/src/stores/settingStore/index.ts"
          );
          settingStore.saveDuelConfig({ showFps: true });
        });
        await expect(page.getByTestId("duel-fps")).toBeVisible();
      }
      await page.evaluate(async (text) => {
        const { fetchCard } = await import("/src/api/index.ts");
        const { showCardModal, displayYesNoModal } = await import(
          "/src/ui/Duel/Message/index.ts"
        );
        showCardModal({ meta: fetchCard(1000001) });
        void displayYesNoModal(text, false, 1000001);
      }, question);
      await expect(prompt).toHaveText(question);
      await expect(card).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId("duel-card-detail")).toBeVisible();
      await expect
        .poll(() =>
          prompt.evaluate((node) => {
            const box = node
              .closest(".neos-modal-content")!
              .getBoundingClientRect();
            const fps = document.querySelector('[data-testid="duel-fps"]');
            const top = fps
              ? fps.getBoundingClientRect().bottom + 4
              : document.body.getBoundingClientRect().top;
            const bar = document
              .querySelector('[data-testid="duel-toolbar"]')!
              .getBoundingClientRect();
            return (
              Math.abs(box.left - bar.left) < 1 &&
              Math.abs(box.top - top - (bar.top - box.bottom)) < 6 &&
              node.scrollHeight === node.clientHeight
            );
          }),
        )
        .toBe(true);
      if (answer === "yes") {
        // A short question still leaves room for a chain below the centered panel.
        await page.evaluate(async () => {
          const { matStore } = await import("/src/stores/index.ts");
          matStore.chainCards = [
            { code: 1000002, controller: 1, solved: false },
          ];
        });
        const chain = page.getByTestId("duel-chain-cards");
        await expect(chain).toBeVisible();
        await expect
          .poll(async () => {
            const box = (await panel.boundingBox())!;
            return (await chain.boundingBox())!.y - (box.y + box.height);
          })
          .toBeGreaterThan(0);
        const start = (await panel.boundingBox())!;
        const grip = (await panel.locator("[data-drag-grip]").boundingBox())!;
        await page.mouse.move(grip.x + 12, grip.y + 12);
        await page.mouse.down();
        await page.mouse.move(grip.x - 40, grip.y + 42, { steps: 5 });
        await page.mouse.up();
        await expect
          .poll(async () => (await panel.boundingBox())!.x)
          .toBeLessThan(start.x - 30);
        const minimize = panel.locator(".neos-modal-close");
        await expect(minimize).toHaveCSS(
          "background-color",
          "rgba(0, 0, 0, 0)",
        );
        expect((await minimize.boundingBox())!.height).toBeGreaterThanOrEqual(
          36,
        );
        await minimize.tap();
        await expect(card).toBeHidden();
        await minimize.tap();
        await expect(card).toBeVisible();
      }
      // The unpainted edge is still part of the answer's touch target.
      await page.getByTestId("duel-yesno-" + answer).tap({
        position: { x: 10, y: 2 },
      });
      await expect(prompt).toBeHidden();
    }
    expect(
      await page.evaluate(() => window.__sent.map((p) => p.slice(3))),
    ).toEqual([
      [0, 0, 0, 0],
      [1, 0, 0, 0],
    ]);
  });

  test("scrolls only the question beside a chain and keeps the request through rotation", async ({
    page,
  }) => {
    await setup(page);
    await page.evaluate(async () => {
      const { matStore } = await import("/src/stores/index.ts");
      matStore.chainCards = [1000001, 1000002].map((code) => ({
        code,
        controller: 0,
        solved: false,
      }));
    });
    const prompt = page.getByTestId("duel-selection-prompt");
    for (const [width, height] of [
      [844, 330],
      [568, 240],
    ]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(async () => {
        const { displayYesNoModal } = await import(
          "/src/ui/Duel/Message/index.ts"
        );
        void displayYesNoModal(
          "请核对以下效果条件。".repeat(50) + "是否发动？",
          false,
          1000001,
        );
      });
      await expect(prompt).toBeVisible();
      await expect(prompt).toHaveJSProperty("scrollTop", 0);
      await expect
        .poll(() =>
          prompt.evaluate((node) => {
            const panel = node
              .closest(".neos-modal-content")!
              .getBoundingClientRect();
            const chain = document
              .querySelector(".duel-chain-panel")!
              .getBoundingClientRect();
            const bar = document
              .querySelector('[data-testid="duel-toolbar"]')!
              .getBoundingClientRect();
            return (
              (innerHeight > 300
                ? panel.bottom <= chain.top
                : chain.right <= panel.left) &&
              chain.height >= 48 &&
              chain.bottom <= bar.top &&
              panel.bottom < bar.top &&
              bar.bottom <= innerHeight &&
              node.scrollHeight > node.clientHeight &&
              node.clientHeight > 20
            );
          }),
        )
        .toBe(true);
      await prompt.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      await expect
        .poll(() =>
          prompt.evaluate(
            (el) => el.scrollHeight - el.clientHeight - el.scrollTop,
          ),
        )
        .toBeLessThan(1);
      await expect(page.getByTestId("duel-yesno-card")).toBeInViewport({
        ratio: 0.99,
      });
      for (const answer of ["no", "yes"]) {
        await page.getByTestId("duel-yesno-" + answer).tap({ trial: true });
      }
      if (height === 330) {
        await page.getByTestId("duel-yesno-yes").tap();
        await expect(prompt).toBeHidden();
      }
    }
    await page.setViewportSize({ width: 390, height: 797 });
    await expect(page.locator("html")).toHaveAttribute(
      "data-duel-portrait",
      "",
    );
    await page.getByTestId("duel-yesno-no").tap();
    await expect(prompt).toBeHidden();
    expect(
      await page.evaluate(() => window.__sent.map((p) => p.slice(3))),
    ).toEqual([
      [1, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
  });

  test("reads the last effect, submits a sort and dismisses a long yes/no prompt", async ({
    page,
    browserName,
  }, info) => {
    await setup(page);
    await page.evaluate(async () => {
      const { displayOptionModal } = await import(
        "/src/ui/Duel/Message/index.ts"
      );
      void displayOptionModal(
        "请选择本次连锁要发动的效果",
        Array.from({ length: 40 }, (_, response) => ({
          info: `选项 ${response + 1} · 将所选卡片加入手牌`,
          response,
        })),
        1,
      );
    });
    const options = page.getByTestId("duel-option-modal");
    const scroll = options.locator("[data-overlayscrollbars-viewport]");
    if (browserName === "chromium") {
      const session = await page.context().newCDPSession(page);
      await expect(scroll).toBeVisible();
      const box = (await scroll.boundingBox())!;
      const x = box.x + box.width / 4;
      const y = box.y + box.height / 2;
      await expect
        .poll(() =>
          scroll.evaluate(
            (el, { x, y }) => el.contains(document.elementFromPoint(x, y)),
            { x, y },
          ),
        )
        .toBe(true);
      await session.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      for (const distance of [10, 22, 35, 50]) {
        await session.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y: y - distance }],
        });
      }
      await session.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await session.detach();
      await expect
        .poll(() => scroll.evaluate((el) => el.scrollTop))
        .toBeGreaterThan(0);
    }
    await scroll.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect
      .poll(() => scroll.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0);
    await options.getByTestId("duel-option-item").last().tap();
    await expect(page.getByTestId("duel-option-submit")).toBeEnabled();
    await page.screenshot({
      path: info.outputPath("last-effect.png"),
      animations: "disabled",
    });
    await page.getByTestId("duel-option-submit").tap();
    expect(await page.evaluate(() => window.__sent.at(-1).slice(3))).toEqual([
      39, 0, 0, 0,
    ]);
    await page.evaluate(async () => {
      const { default: sort } = await import("/src/service/duel/sortCard.ts");
      void sort({
        options: Array.from({ length: 12 }, (_, response) => ({
          code: 1000001 + response,
          response,
        })),
      });
    });
    const cards = page.getByTestId("duel-sort-card-option");
    await cards.last().tap();
    await expect(cards.last()).toHaveAttribute("data-card-order", "1");
    const artwork = cards.last().locator("img").first();
    const order = cards.last().getByText("1", { exact: true });
    await expect(order).toBeInViewport({ ratio: 0.95 });
    const face = (await artwork.boundingBox())!;
    expect(face.y + face.height).toBeLessThanOrEqual(
      (await order.boundingBox())!.y + 0.5,
    );
    await page.getByTestId("duel-sort-card-quick-select").tap();
    expect(await page.evaluate(() => window.__sent.at(-1).slice(3))).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0,
    ]);
    for (const answer of ["no", "yes"]) {
      await page.evaluate(async () => {
        const { displayYesNoModal } = await import(
          "/src/ui/Duel/Message/index.ts"
        );
        void displayYesNoModal("是否发动效果？".repeat(50), false, 1000001);
      });
      await page.getByTestId(`duel-yesno-${answer}`).tap();
      await expect(page.getByTestId("duel-yesno-modal")).not.toBeVisible();
      expect(await page.evaluate(() => window.__sent.at(-1).slice(3))).toEqual([
        Number(answer === "yes"),
        0,
        0,
        0,
      ]);
    }
    expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual(
      [0, 0],
    );
  });

  test("submits and cancels a long card list, then closes the duel result", async ({
    page,
  }) => {
    await setup(page);
    for (const action of ["submit", "cancel"]) {
      await page.evaluate(async () => {
        const { default: selectCard } = await import(
          "/src/service/duel/selectCard.ts"
        );
        const { getUIContainer } = await import("/src/container/compat.ts");
        const { ygopro } = await import("/src/api/index.ts");
        void selectCard(getUIContainer(), {
          cancelable: true,
          min: 2,
          max: 2,
          cards: Array.from({ length: 24 }, (_, response) => ({
            code: 1000001 + (response % 12),
            response,
            location: new ygopro.CardLocation({
              zone: ygopro.CardZone.GRAVE,
              controller: 0,
              sequence: response,
            }),
          })),
        });
      });
      const options = page.getByTestId("duel-select-card-option");
      await expect(options).toHaveCount(24);
      await options.first().tap();
      await options.last().tap();
      await page.getByTestId(`duel-select-card-${action}`).tap();
      expect(await page.evaluate(() => window.__sent.at(-1).slice(3))).toEqual(
        action === "submit" ? [2, 0, 23] : [255, 255, 255, 255],
      );
      await expect(
        page.getByTestId("duel-select-cards-modal"),
      ).not.toBeVisible();
    }
    await page.evaluate(async () => {
      const { displayEndModal } = await import("/src/ui/Duel/Message/index.ts");
      void displayEndModal(true, "结算说明。".repeat(180));
    });
    const result = page
      .getByRole("dialog")
      .filter({ has: page.getByTestId("duel-end-result") });
    await result
      .locator(".neos-modal-body")
      .evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await result.getByRole("button", { name: "不保存" }).tap();
    await expect(result).not.toBeVisible();
  });
});

async function dispatchSelectionMessage(page: Page, payload: number[]) {
  await page.evaluate(async (payload) => {
    const { default: handleSocketMessage } = await import(
      "/src/service/onSocketMessage.ts"
    );
    const { getUIContainer } = await import("/src/container/compat.ts");
    const packet = new Uint8Array([0, 0, 1, ...payload]);
    new DataView(packet.buffer).setUint16(0, payload.length + 1, true);
    void handleSocketMessage(
      getUIContainer(),
      new MessageEvent("message", { data: packet.buffer }),
    );
  }, payload);
}

for (const mode of [
  "single candidate",
  "identical copies",
  "manual choice",
  "a new discard hint",
] as const) {
  test(`discard selection clears the search hint after ${mode}`, async ({
    page,
  }) => {
    await setup(page);
    const u32 = (value: number) => {
      const bytes = new Uint8Array(4);
      new DataView(bytes.buffer).setUint32(0, value, true);
      return [...bytes];
    };
    const select = (zone: number, codes: number[]) => [
      15,
      0,
      0,
      1,
      1,
      codes.length,
      ...codes.flatMap((code, sequence) => [
        ...u32(code),
        0,
        zone,
        sequence,
        1,
      ]),
    ];
    // c23856331：检索前发送 HINTMSG_ATOHAND，之后从手卡选弃牌，没有新的提示。
    await dispatchSelectionMessage(page, [2, 3, 0, ...u32(506)]);
    const codes =
      mode === "single candidate"
        ? [1000001]
        : mode === "manual choice"
        ? [1000001, 1000002]
        : [1000001, 1000001];
    await dispatchSelectionMessage(page, select(1, codes));
    if (mode === "manual choice") {
      await expect(
        page.getByRole("dialog").locator(".neos-modal-title"),
      ).toContainText("请选择要加入手卡的卡");
      await page.getByTestId("duel-select-card-option").first().dblclick();
    }
    await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
    if (mode === "a new discard hint")
      await dispatchSelectionMessage(page, [2, 3, 0, ...u32(501)]);
    await dispatchSelectionMessage(page, select(2, [1000001, 1000002]));
    const dialog = page
      .getByRole("dialog")
      .filter({ has: page.getByTestId("duel-select-cards-modal") });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(".neos-modal-title")).not.toContainText(
      "加入手卡",
      { timeout: 2000 },
    );
    await expect(dialog.locator(".neos-modal-title")).toContainText(
      mode === "a new discard hint" ? "请选择要丢弃的手卡" : "请选择卡片",
    );
    await expect(dialog.getByTestId("duel-select-card-option")).toHaveCount(2);
    await expect(
      dialog.getByTestId("duel-select-card-option").first(),
    ).toHaveAttribute("data-card-zone", "HAND");
    await dialog.getByTestId("duel-select-card-option").last().dblclick();
    await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(2);
  });
}

test("text-only duel prompt opens without the emblem or an empty card row in a narrow window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 797 });
  await setup(page);
  const question = "怪兽特殊召唤成功 是否从卡组把仪式魔法卡加入手卡？";
  await page.evaluate(async (text) => {
    const { displayYesNoModal } = await import("/src/ui/Duel/Message/index.ts");
    void displayYesNoModal(text);
  }, question);
  const prompt = page.getByTestId("duel-selection-prompt");
  await expect(prompt).toHaveText(question);
  const dialog = page.getByRole("dialog").filter({ has: prompt });
  await expect(dialog.locator(".neos-modal-header img")).toHaveCount(0);
  await expect(dialog.locator(".neos-modal-body")).toHaveCSS("height", "0px");
  await expect
    .poll(() =>
      prompt.evaluate((node) =>
        Math.round(
          node.scrollHeight / parseFloat(getComputedStyle(node).lineHeight),
        ),
      ),
    )
    .toBeLessThanOrEqual(3);
  await page.getByTestId("duel-yesno-yes").click();
  await expect(prompt).toBeHidden();
  expect(
    await page.evaluate(() => window.__sent.map((packet) => packet.slice(3))),
  ).toEqual([[1, 0, 0, 0]]);
});

test.describe("touch duel decisions", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 797 },
  });

  test("keeps the full effect question and both answers clear of the inspector", async ({
    page,
  }) => {
    await setup(page);
    const question =
      "怪兽召唤成功 是否在怪兽区发动『宣告者的神巫』的诱发类效果？";
    for (const answer of ["no", "yes"]) {
      await page.evaluate(async (text) => {
        const { fetchCard } = await import("/src/api/index.ts");
        const { showCardModal, displayYesNoModal } = await import(
          "/src/ui/Duel/Message/index.ts"
        );
        showCardModal({ meta: fetchCard(1000001) });
        void displayYesNoModal(text, false, 1000001);
      }, question);
      const prompt = page.getByTestId("duel-selection-prompt");
      await expect(prompt).toHaveText(question);
      await expect(page.getByTestId("duel-yesno-card")).toBeInViewport({
        ratio: 1,
      });
      await expect
        .poll(() =>
          prompt.evaluate((node) => {
            const line = parseFloat(getComputedStyle(node).lineHeight);
            const panel = node
              .closest(".neos-modal-content")!
              .getBoundingClientRect();
            const detail = document
              .querySelector(".duel-inspection-detail")!
              .getBoundingClientRect();
            return (
              node.scrollHeight <= 2 * line + 1 &&
              node.scrollHeight === node.clientHeight &&
              panel.height <= 155 &&
              panel.bottom < detail.top
            );
          }),
        )
        .toBe(true);
      await page.getByTestId("duel-yesno-" + answer).tap();
      await expect(prompt).toBeHidden();
    }
    expect(
      await page.evaluate(() => window.__sent.map((packet) => packet.slice(3))),
    ).toEqual([
      [0, 0, 0, 0],
      [1, 0, 0, 0],
    ]);
  });

  test("closing a docked question does not flash a centered dialog or mask", async ({
    page,
  }) => {
    await setup(page);
    await page.evaluate(async () => {
      const { displayYesNoModal } = await import(
        "/src/ui/Duel/Message/index.ts"
      );
      void displayYesNoModal("是否发动效果？");
    });
    const answer = page.getByTestId("duel-yesno-no");
    await expect(answer).toBeVisible();
    const covered = await answer.evaluate(async (button) => {
      const panel = button.closest(".neos-modal-content")!;
      const root = button.closest(".duel-docked")!;
      const top = panel.getBoundingClientRect().top;
      button.click();
      for (let frame = 0; frame < 6; frame++) {
        await new Promise(requestAnimationFrame);
        const mask = root.querySelector(".neos-modal-mask");
        if (mask?.checkVisibility({ visibilityProperty: true })) return true;
        if (
          panel.checkVisibility({ visibilityProperty: true }) &&
          panel.getBoundingClientRect().top > top + 30
        )
          return true;
      }
      return false;
    });
    expect(covered).toBe(false);
    await expect(answer).toBeHidden();
  });

  test("keeps a disconnect message and all three recovery actions readable", async ({
    page,
  }, info) => {
    await setup(page);
    await page.evaluate(async () => {
      const { beginLive } = await import("/src/infra/diagnostics/index.ts");
      const { replayStore } = await import("/src/stores/index.ts");
      const { connectionStore } = await import(
        "/src/stores/connectionStore.ts"
      );
      beginLive();
      replayStore.recordedCount = 1;
      connectionStore.set(
        "disconnected",
        "连接已断开，当前对局无法继续。请保存录像并返回大厅。",
      );
    });
    const banner = page.getByTestId("connection-status");
    const actions = banner.getByRole("button");
    await expect(actions).toHaveCount(3);
    for (const [width, height] of [
      [844, 330],
      [568, 240],
      [320, 480],
    ]) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() =>
          banner.evaluate((node) => {
            const message = node.querySelector(".neos-alert-message")!;
            const code = node.querySelector("code")!;
            return (
              message.getBoundingClientRect().width > node.clientWidth * 0.7 &&
              node.scrollWidth <= node.clientWidth &&
              node.scrollHeight <= node.clientHeight &&
              code.getBoundingClientRect().top >=
                message.getBoundingClientRect().bottom
            );
          }),
        )
        .toBe(true);
      for (const action of await actions.all())
        await action.tap({ trial: true });
      await page.screenshot({
        path: info.outputPath(`disconnect-${width}.png`),
      });
    }
    await actions.last().tap();
    await expect(page).toHaveURL(/\/match/);
  });

  test("brings the requested portrait panel forward without losing a chat draft", async ({
    page,
  }) => {
    await setup(page);
    const history = page.getByRole("button", { name: "操作历史" });
    const chat = page.getByRole("button", { name: "聊天室" });
    const closeHistory = page.locator(".duel-history .neos-drawer-close");
    const draft = page.locator(".duel-chat textarea");
    await chat.tap();
    await draft.fill("未发送的草稿");
    await history.tap();
    await closeHistory.tap({ trial: true });
    await page.evaluate(async () => {
      const { displayYesNoModal } = await import(
        "/src/ui/Duel/Message/index.ts"
      );
      void displayYesNoModal("是否发动？");
    });
    await page.getByTestId("duel-yesno-no").tap();
    await closeHistory.tap({ trial: true });
    await chat.tap();
    await draft.tap();
    await expect(draft).toHaveValue("未发送的草稿");
    await history.tap();
    await closeHistory.tap({ trial: true });
    await chat.tap();
    await draft.tap();
    await expect(draft).toHaveValue("未发送的草稿");
    await page.locator(".duel-chat .neos-drawer-close").tap();
    await closeHistory.tap();
    await expect(closeHistory).toBeHidden();

    await chat.tap();
    await history.tap();
    await closeHistory.tap();
    await draft.tap({ trial: true });
    await chat.tap();
    await expect(draft).toBeHidden();

    // A sticky touch tooltip used to cover the center of the input here.
    await page.setViewportSize({ width: 844, height: 330 });
    await chat.tap();
    await draft.tap();
    await history.tap();
    await closeHistory.tap({ trial: true });
    await chat.tap();
    await draft.tap();
    await expect(draft).toHaveValue("未发送的草稿");
  });

  test("docked questions let keyboard users leave and ignore touch context menus", async ({
    page,
  }) => {
    await setup(page);
    await page.evaluate(async () => {
      const { displayYesNoModal } = await import(
        "/src/ui/Duel/Message/index.ts"
      );
      void displayYesNoModal("是否发动？");
    });
    const dock = page.locator(".duel-docked");
    const yes = page.getByTestId("duel-yesno-yes");
    await expect(yes).toBeVisible();
    await page.locator(".duel-mat").evaluate((el) =>
      el.dispatchEvent(
        new PointerEvent("contextmenu", {
          pointerType: "touch",
          button: 2,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    await page
      .getByTestId("duel-toolbar")
      .dispatchEvent("contextmenu", { button: 2 });
    await expect(yes).toBeVisible();
    expect(await page.evaluate(() => window.__sent)).toEqual([]);
    await expect(dock.getByRole("dialog")).toHaveAttribute(
      "aria-modal",
      "false",
    );
    await yes.focus();
    await page.keyboard.press("Tab");
    await expect(dock.locator(":focus")).toHaveCount(0);
    await page.setViewportSize({ width: 1280, height: 860 });
    await expect(dock.getByRole("dialog")).toHaveAttribute(
      "aria-modal",
      "true",
    );
    await yes.click();
  });

  test("a new decision takes priority over an open history in landscape", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 568, height: 240 });
    await setup(page);
    await page.getByRole("button", { name: "操作历史" }).tap();
    const history = page.locator(".duel-history .neos-drawer-close");
    await expect(history).toBeVisible();
    await page.getByRole("button", { name: "聊天室" }).tap();
    const draft = page.locator(".duel-chat textarea");
    await draft.fill("保留草稿");
    await page.getByRole("button", { name: "操作历史" }).tap();
    await history.tap();
    await expect(draft).toHaveValue("保留草稿");
    await page.locator(".duel-chat .neos-drawer-close").tap();
    await page.getByRole("button", { name: "操作历史" }).tap();
    await expect(history).toBeVisible();
    await page.evaluate(async () => {
      const { displayYesNoModal } = await import(
        "/src/ui/Duel/Message/index.ts"
      );
      void displayYesNoModal("是否发动？", false, 1000001);
    });
    await expect(history).toBeHidden();
    await expect(page.getByTestId("duel-yesno-no")).toBeVisible();
    await page.mouse.click(284, 120, { button: "right" });
    await expect(page.getByTestId("duel-yesno-no")).toBeHidden();
    await history.tap();
    await page.mouse.click(284, 120, { button: "right" });
    expect(
      await page.evaluate(() => window.__sent.map((packet) => packet.slice(3))),
    ).toEqual([[0, 0, 0, 0]]);
  });

  test("inspects a later chain link, rotates and submits the last candidate", async ({
    page,
  }) => {
    await setup(page);
    await page.evaluate(async () => {
      const { matStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { default: selectCard } = await import(
        "/src/service/duel/selectCard.ts"
      );
      matStore.chainCards = Array.from({ length: 6 }, (_, index) => ({
        code: 1000001 + index,
        controller: index % 2,
        solved: index === 5,
      }));
      void selectCard(getUIContainer(), {
        cancelable: true,
        min: 1,
        max: 1,
        cards: Array.from({ length: 24 }, (_, response) => ({
          code: 1000001 + (response % 12),
          response,
          location: new ygopro.CardLocation({
            zone: ygopro.CardZone.DECK,
            controller: 0,
            sequence: response,
          }),
        })),
      });
    });
    const candidate = page.getByTestId("duel-select-card-option").last();
    const link = page.getByTestId("duel-chain-card").last();
    await expect(link).toHaveAccessibleName(/连锁 6.*已处理/);
    const history = page.getByRole("button", { name: "操作历史" });
    const closeHistory = page.locator(".duel-history .neos-drawer-close");
    await history.tap();
    await closeHistory.tap({ trial: true });
    await link.tap();
    await page
      .locator(".duel-inspection-detail .neos-drawer-close")
      .tap({ trial: true });
    await history.tap();
    await closeHistory.tap();
    await expect(page.getByTestId("duel-card-detail")).toHaveAttribute(
      "data-card-code",
      "1000006",
    );
    await candidate.tap();
    await expect(candidate).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("duel-select-card-progress")).toContainText(
      "1 / 1",
    );
    for (const [width, height] of [
      [390, 797],
      [844, 330],
      [568, 240],
    ]) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() =>
          page.evaluate(() => {
            const box = (s: string) =>
              document.querySelector(s)!.getBoundingClientRect();
            const picker = box(".neos-modal-content");
            const chain = box('[data-testid="duel-chain-cards"]');
            const toolbar = box('[data-testid="duel-toolbar"]');
            // The centered gallery covers the disabled phase disc. Active
            // chain and toolbar controls remain beside or below it.
            const clear = (rect: DOMRect) =>
              rect.top >= picker.bottom - 1 ||
              rect.right <= picker.left + 1 ||
              rect.left >= picker.right - 1 ||
              rect.bottom <= picker.top + 1;
            return (
              (innerWidth < innerHeight
                ? chain.height >= 40 &&
                  chain.right <= toolbar.left &&
                  Math.abs(chain.top - toolbar.top) < 1
                : chain.height >= 48 && chain.bottom <= toolbar.top + 1) &&
              clear(chain) &&
              clear(toolbar) &&
              Math.abs(picker.left + picker.width / 2 - innerWidth / 2) < 2 &&
              Math.abs(picker.top + picker.height / 2 - innerHeight / 2) < 2
            );
          }),
        )
        .toBe(true);
      await expect(page.getByTestId("duel-phase-select")).toBeDisabled();
      await expect(candidate).toBeInViewport({ ratio: 0.98 });
      if (width > height) {
        await page.evaluate(
          async (message) => {
            const { chatStore } = await import("/src/stores/index.ts");
            chatStore.sender = 8;
            chatStore.message = message;
          },
          width === 844
            ? "正在确认发动条件，请稍候。"
            : "正在选择待解放的卡片。",
        );
        const notice = page.locator(".neos-notification-notice");
        await expect(
          notice.locator(".neos-notification-notice-description"),
        ).toBeInViewport({ ratio: 0.95 });
        await expect(page.getByTestId("duel-toolbar")).toBeInViewport({
          ratio: 0.99,
        });
        await notice.locator(".neos-notification-notice-close").tap();
        await expect(notice).toBeHidden();
      }
      await link.tap();
      await expect(candidate).toHaveAttribute("aria-pressed", "true");
    }
    await page.evaluate(async () => {
      const { matStore } = await import("/src/stores/index.ts");
      matStore.playerHints[1] = { 1211: 1, 1295: 1 };
      matStore.playerHints[0] = { 1211: 1 };
    });
    await expect(page.getByTestId("duel-player-hint")).toHaveCount(3);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const bounds = (selector: string) =>
            document.querySelector(selector)!.getBoundingClientRect();
          const chain = bounds(".duel-chain-panel");
          const detail = bounds(".duel-inspection-detail .neos-drawer-content");
          return (
            bounds('[data-testid="duel-player-life"][data-player="op"]')
              .bottom <= chain.top &&
            chain.bottom <= detail.top &&
            detail.height >= 40 &&
            detail.bottom <=
              bounds('[data-testid="duel-player-life"][data-player="me"]').top
          );
        }),
      )
      .toBe(true);
    await expectReadableInspector(page.locator(".duel-inspection-detail"), 18);
    for (const [name, selector] of [
      ["操作历史", ".duel-history"],
      ["聊天室", ".duel-chat"],
    ]) {
      await page.getByRole("button", { name }).tap();
      const panel = page.locator(selector);
      const body = panel.locator(".neos-drawer-body");
      await expect
        .poll(() => body.evaluate((el) => el.clientHeight))
        .toBeGreaterThan(100);
      if (selector === ".duel-chat")
        await panel.locator("textarea").fill("查看连锁");
      await panel.locator(".neos-drawer-close").tap();
      await expect(body).toBeHidden();
      await expect(candidate).toHaveAttribute("aria-pressed", "true");
    }
    await page.getByTestId("duel-select-card-submit").tap();
    expect(
      await page.evaluate(() => window.__sent.map((packet) => packet.slice(3))),
    ).toEqual([[1, 23]]);
  });
});

test.describe("add-to-hand dialog scrollbar", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 797 },
  });

  test("drags the bottom scrollbar to reveal a deck card without changing the selection", async ({
    page,
  }, info) => {
    await setup(page);
    await page.evaluate(async () => {
      const { default: selectCard } = await import(
        "/src/service/duel/selectCard.ts"
      );
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { ygopro } = await import("/src/api/index.ts");
      const { matStore } = await import("/src/stores/index.ts");
      matStore.hint.esSelectHint = "请选择要加入手卡的卡";
      void selectCard(getUIContainer(), {
        cancelable: true,
        min: 1,
        max: 1,
        cards: Array.from({ length: 8 }, (_, response) => ({
          code: 1000001 + response,
          response,
          location: new ygopro.CardLocation({
            zone: ygopro.CardZone.DECK,
            controller: 0,
            sequence: response,
          }),
        })),
      });
    });
    const dialog = page.getByRole("dialog").filter({
      has: page.getByTestId("duel-select-cards-modal"),
    });
    await expect(dialog.locator(".neos-modal-title")).toContainText(
      "请选择要加入手卡的卡",
    );
    const row = dialog.getByTestId("field-selection-choices");
    const options = dialog.getByTestId("duel-select-card-option");
    const track = dialog.getByTestId("field-selection-scroll-track");
    const progress = dialog.getByTestId("duel-select-card-progress");
    const submit = dialog.getByTestId("duel-select-card-submit");
    await expect(options).toHaveCount(8);
    await expect(options.nth(2)).toBeInViewport({ ratio: 1 });
    await expect(options.nth(3)).not.toBeInViewport({ ratio: 0.8 });
    await expect(track).toBeVisible();
    expect((await track.boundingBox())!.height).toBe(8);
    const measureHitBand = () =>
      track.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const x = box.left + box.width / 2;
        let top = Number.NaN;
        let bottom = Number.NaN;
        for (let y = box.top - 10; y <= box.bottom + 10; y += 0.25) {
          if (document.elementFromPoint(x, y) !== el) continue;
          if (Number.isNaN(top)) top = y;
          bottom = y;
        }
        return {
          top,
          bottom,
          height: bottom - top + 0.25,
          boxTop: box.top,
          boxBottom: box.bottom,
        };
      });
    const initialBand = await measureHitBand();
    expect(initialBand.height).toBeGreaterThanOrEqual(15.5);
    expect(initialBand.top).toBeLessThanOrEqual(initialBand.boxTop - 3.5);
    expect(initialBand.bottom).toBeGreaterThanOrEqual(
      initialBand.boxBottom + 3.5,
    );
    await expect(progress).toHaveText("0 / 1");
    await expect(submit).toHaveText("确认");
    await expect(submit).toBeDisabled();

    const range = await row.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(range).toBeGreaterThan(0);
    const scrollLeft = () => row.evaluate((el) => el.scrollLeft);
    for (const [width, height] of [
      [390, 600],
      [390, 560],
      [320, 480],
    ]) {
      await page.setViewportSize({ width, height });
      const optionBox = (await options.first().boundingBox())!;
      const band = await measureHitBand();
      expect(band.height).toBeGreaterThanOrEqual(15.5);
      expect(band.top).toBeGreaterThanOrEqual(optionBox.y + optionBox.height);
      expect(
        await page.evaluate(
          ({ x, y }) =>
            document
              .elementFromPoint(x, y)
              ?.closest('[data-testid="duel-select-card-option"]') != null,
          {
            x: optionBox.x + optionBox.width / 2,
            y: optionBox.y + optionBox.height - 1,
          },
        ),
      ).toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 797 });
    await expect.poll(scrollLeft).toBe(0);
    const thumbProgress = () =>
      track.evaluate((el) => {
        const thumb = el.firstElementChild!.getBoundingClientRect();
        const bar = el.getBoundingClientRect();
        return (thumb.left - bar.left) / (bar.width - thumb.width);
      });

    const drag = async (direction: 1 | -1) => {
      const bar = (await track.boundingBox())!;
      const thumb = (await track.locator(":scope > div").boundingBox())!;
      const y = bar.y - 3;
      const startX = thumb.x + thumb.width / 2;
      const travel = bar.width - thumb.width;
      await page.mouse.move(startX, y);
      await page.mouse.down();
      await page.mouse.move(startX + (direction * travel) / 2, y, {
        steps: 4,
      });
      await expect.poll(thumbProgress).toBeCloseTo(0.5, 1);
      await page.mouse.move(startX + direction * travel, y, { steps: 4 });
      await expect.poll(scrollLeft).toBe(direction === 1 ? range : 0);
      await page.mouse.up();
    };

    await drag(1);
    await expect.poll(thumbProgress).toBeCloseTo(1);
    await expect(options.last()).toBeInViewport({ ratio: 1 });
    await expect(progress).toHaveText("0 / 1");
    await expect(
      dialog.locator(
        '[data-testid="duel-select-card-option"][aria-pressed="true"]',
      ),
    ).toHaveCount(0);
    await page.screenshot({
      path: info.outputPath("add-to-hand-scrolled.png"),
    });
    await drag(-1);
    await expect.poll(thumbProgress).toBeCloseTo(0);
    await expect(options.nth(3)).not.toBeInViewport({ ratio: 0.8 });
    await drag(1);
    await expect(options.last()).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.__sent.length)).toBe(0);

    await options.last().tap();
    await expect(progress).toHaveText("1 / 1");
    await expect(submit).toBeEnabled();
    await drag(-1);
    await expect(progress).toHaveText("1 / 1");
    await expect(options.last()).toHaveAttribute("aria-pressed", "true");
    await drag(1);
    await expect(options.last()).toBeInViewport({ ratio: 1 });
    await submit.tap();
    expect(await page.evaluate(() => window.__sent.length)).toBe(1);
    expect(await page.evaluate(() => window.__sent[0].slice(3))).toEqual([
      1, 7,
    ]);
  });
});
