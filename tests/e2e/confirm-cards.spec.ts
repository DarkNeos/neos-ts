import { expect, type Page, test } from "@playwright/test";
import initSqlJs from "sql.js";

import { kashtiraReveals } from "../helpers/kashtira";
import { prepareMainPhase } from "./helpers/duel-agent";
import { expectCardFace } from "./helpers/card-geometry";

let database: Buffer;
test.beforeAll(async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(
    "CREATE TABLE datas (id INTEGER, type INTEGER, alias INTEGER DEFAULT 0); CREATE TABLE texts (id INTEGER, name TEXT, desc TEXT);",
  );
  const codes = [
    ...Array.from({ length: 12 }, (_, i) => 1000001 + i),
    ...kashtiraReveals.flatMap((effect) => effect.codes),
  ];
  for (const [i, code] of codes.entries()) {
    db.run("INSERT INTO datas (id, type) VALUES (?, 1)", [code]);
    db.run("INSERT INTO texts VALUES (?, ?, ?)", [
      code,
      `展示卡片 ${i + 1}`,
      "公开手卡的测试说明。",
    ]);
  }
  database = Buffer.from(db.export());
  db.close();
});

async function setup(page: Page, source = "custom") {
  await page.route("**/ygopro-super-pre/data/version.txt", (route) =>
    route.fulfill({ body: "1792173550" }),
  );
  await page.route(/\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({ body: database }),
  );
  await page.route("**/*.conf", (route) =>
    route.fulfill({ body: "!system 1001 手牌\n!system 1002 怪兽区" }),
  );
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route(/\/\d+\.(jpg|png|webp)(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 146"><rect width="100" height="146" fill="#9d7544"/><rect x="8" y="20" width="84" height="75" fill="#385164"/><rect x="8" y="103" width="84" height="35" fill="#e7d5ad"/></svg>',
    }),
  );
  await page.goto("/match");
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  await page.evaluate(async (source) => {
    const { initializeApp } = await import("/src/ui/Layout/utils.ts");
    await initializeApp();
    const { initUIContainer, getUIContainer } = await import(
      "/src/container/compat.ts"
    );
    const { matStore, cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const { default: handleMessage } = await import(
      "/src/service/onSocketMessage.ts"
    );
    window.__sent = [];
    window.__closed = false;
    initUIContainer(
      {
        isClosed: () => window.__closed,
        close: () => {
          window.__closed = true;
        },
        ws: {
          readyState: WebSocket.OPEN,
          send: (data: Uint8Array) => window.__sent.push([...data]),
        },
      },
      source,
    );
    matStore.selfType = ygopro.StocTypeChange.SelfType.PLAYER1;
    const make = (
      uuid: string,
      sequence: number,
      controller: number,
      zone: number,
    ) => ({
      uuid,
      code: 0,
      meta: { id: 0, data: {}, text: {} },
      location: new ygopro.CardLocation({
        controller,
        zone,
        sequence,
        position: ygopro.CardPosition.FACEDOWN_ATTACK,
      }),
      idleInteractivities: [],
      counters: {},
      isToken: false,
      targeted: false,
      selectInfo: { selectable: false, selected: false },
      status: 0,
    });
    cardStore.inner = Array.from({ length: 4 }, (_, i) => [
      make(`hand-${i}`, i, 1, ygopro.CardZone.HAND),
      make(`deck-${i}`, i, 0, ygopro.CardZone.DECK),
    ]).flat();
    window.__makeCard = make;
    window.__sendGame = (payload: Uint8Array) => {
      const wire = new Uint8Array(payload.length + 3);
      new DataView(wire.buffer).setUint16(0, payload.length + 1, true);
      wire[2] = 1;
      wire.set(payload, 3);
      return handleMessage(
        getUIContainer(),
        new MessageEvent("message", { data: wire.buffer }),
      );
    };
    window.__startConfirm = (
      count: number,
      deckTop = false,
      fromDeck = false,
    ) => {
      const payload = new Uint8Array((deckTop ? 3 : 4) + count * 7);
      payload.set(deckTop ? [30, 0, count] : [31, 1, 0, count]);
      const view = new DataView(payload.buffer);
      for (let i = 0; i < count; i++) {
        const offset = (deckTop ? 3 : 4) + i * 7;
        view.setUint32(offset, 1000001 + i, true);
        payload.set(deckTop || fromDeck ? [0, 1, i] : [1, 2, i], offset + 4);
      }
      window.__confirmDone = false;
      window.__confirmStartedAt = performance.now();
      void window.__sendGame(payload).then(() => {
        window.__confirmElapsed = performance.now() - window.__confirmStartedAt;
        window.__confirmDone = true;
      });
    };
    history.pushState({}, "", "/duel");
    dispatchEvent(new PopStateEvent("popstate"));
  }, source);
  await expect(page.getByTestId("duel-toolbar")).toBeVisible();
  await page.waitForTimeout(1100);
}

const card = (page: Page, uuid: string) =>
  page.locator(`[data-testid="duel-card"][data-card-uuid="${uuid}"]`);
const done = (page: Page) => page.evaluate(() => window.__confirmDone);

test("enabled animations ignore system reduced motion and reveal hands sequentially", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setup(page);
  const first = card(page, "hand-0");
  const second = card(page, "hand-1");
  const initial = (await first.getAttribute("style"))!;
  const initialTransform = await first.evaluate((element) => {
    const matrix = new DOMMatrix(getComputedStyle(element).transform);
    return { angle: Math.atan2(matrix.b, matrix.a), y: matrix.f };
  });
  await page.evaluate(() => window.__startConfirm(2));
  await expect(first).toHaveAttribute("data-card-confirming", "true");
  await page.waitForTimeout(250);
  await expect(first).toHaveAttribute("data-card-confirming", "true");
  await expectCardFace(first, true);
  await expect(second).toHaveAttribute("data-card-confirming", "false");
  await expect(first.locator('[class*="focus_"]')).toHaveCSS("display", "none");
  await first.evaluate((element) => {
    window.__returnAngles = [];
    const sample = () => {
      window.__returnAngles.push(
        (Math.acos(
          Math.min(
            1,
            Math.max(
              -1,
              new DOMMatrix(
                getComputedStyle(
                  element.querySelector('[class*="img-wrap"]')!,
                ).transform,
              ).m33,
            ),
          ),
        ) *
          180) /
          Math.PI,
      );
      if (element.getAttribute("data-card-confirming") === "true")
        requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  const revealedTransform = await first.evaluate((element) => {
    const matrix = new DOMMatrix(getComputedStyle(element).transform);
    return { angle: Math.atan2(matrix.b, matrix.a), y: matrix.f };
  });
  expect(revealedTransform.angle).toBeCloseTo(initialTransform.angle, 3);
  expect(revealedTransform.y - initialTransform.y).toBeGreaterThan(30);
  expect(revealedTransform.y - initialTransform.y).toBeLessThan(80);
  await expect(second).toHaveAttribute("data-card-confirming", "true");
  expect(await done(page)).toBe(false);
  await expect(second).toHaveAttribute("data-card-confirming", "true");
  await expect(first).toHaveAttribute("data-card-confirming", "false");
  await expect(first).toHaveAttribute("style", initial!);
  expect(
    await page.evaluate(() => Math.max(...window.__returnAngles)),
  ).toBeLessThan(1);
  await page.screenshot({ path: info.outputPath("hand-reveal.png") });
  await expect.poll(() => done(page)).toBe(true);
  await expectCardFace(second, true);
  expect(await page.evaluate(() => window.__confirmElapsed)).toBeGreaterThan(
    1900,
  );
  expect(await page.evaluate(() => window.__confirmElapsed)).toBeLessThan(3000);
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
});

test("four cards wait for local confirmation without sending a response", async ({
  page,
}, info) => {
  await setup(page);
  await page.evaluate(() => window.__startConfirm(4));
  await expect(
    page.locator('[data-card-zone="HAND"][data-card-confirming="true"]'),
  ).toHaveCount(4);
  const modal = page.getByTestId("duel-confirm-cards-modal");
  await expect(modal).toBeVisible();
  await expect(page.getByTestId("duel-confirm-card")).toHaveCount(4);
  await page.waitForTimeout(1200);
  expect(await done(page)).toBe(false);
  const first = page.getByTestId("duel-confirm-card").first();
  await page.keyboard.press("Tab");
  await first.focus();
  await expect(first).toHaveCSS("outline-color", "rgb(115, 225, 255)");
  await page.screenshot({ path: info.outputPath("confirm-cards.png") });
  await first.press("Enter");
  await expect(page.getByTestId("duel-card-detail")).toBeVisible();
  await page.getByTestId("duel-confirm-cards-finish").click();
  await expect(modal).not.toBeVisible();
  await expect.poll(() => done(page)).toBe(true);
  for (let i = 0; i < 4; i++)
    await expectCardFace(card(page, `hand-${i}`), true);
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
});

async function startKashtira(
  page: Page,
  effect: (typeof kashtiraReveals)[number],
) {
  const { zone, codes, confirm, select } = effect;
  await page.evaluate(
    async ({ zone, count }) => {
      const { cardStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      cardStore.inner = Array.from({ length: count }, (_, i) =>
        window.__makeCard(`opponent-${i}`, i, 1, ygopro.CardZone[zone]),
      );
    },
    { zone, count: codes.length },
  );
  // A real duel has a mounted stack before the effect is activated.
  await expect(card(page, "opponent-0")).toBeVisible();
  await page.evaluate(
    ({ reveal, choice }) => {
      void window.__sendGame(Uint8Array.from(reveal));
      void window.__sendGame(Uint8Array.from(choice));
    },
    {
      reveal: [...Buffer.from(confirm, "hex")],
      choice: [...Buffer.from(select, "hex")],
    },
  );
}

for (const effect of kashtiraReveals) {
  const { name, codes, response } = effect;
  test(`${name} shows one ordered reveal before the separate banish prompt`, async ({
    page,
  }, info) => {
    await setup(page);
    await startKashtira(page, effect);
    const cards = page.getByTestId("duel-confirm-card");
    const options = page.getByTestId("duel-select-card-option");
    const spread = page.locator('[data-card-confirming="true"]');
    await expect(spread).toHaveCount(codes.length);
    await expect(cards).toHaveCount(0);
    await expect(options).toHaveCount(0);
    await expect(cards).toHaveCount(codes.length);
    for (const [index, code] of codes.entries()) {
      await expect(cards.nth(index)).toHaveAttribute(
        "data-card-code",
        String(code),
      );
      await expect(
        cards.nth(index).locator(`img[src*="/${code}."]`),
      ).toBeVisible();
    }
    await expect(page.locator('[data-card-confirming="true"]')).toHaveCount(0);
    await expect(options).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("kashtira.png") });
    await page.getByTestId("duel-confirm-cards-finish").click();
    await expect(options).toHaveCount(codes.length);
    await expect(page.getByTestId("duel-confirm-cards-modal")).toBeHidden();
    expect(await page.evaluate(() => window.__sent)).toEqual([]);
    await page
      .locator(
        `[data-testid="duel-select-card-option"][data-card-code="${codes[2]}"]`,
      )
      .click();
    await page.getByTestId("duel-select-card-submit").click();
    await expect(page.getByTestId("duel-select-cards-modal")).toBeHidden();
    expect(await page.evaluate(() => window.__sent)).toEqual([
      [3, 0, 1, 1, response],
    ]);
  });
}

test.describe("touch confirmations", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 744 },
  });

  for (const effect of kashtiraReveals) {
    test(`${effect.name} stays readable when rotating before Done`, async ({
      page,
    }) => {
      await setup(page);
      await startKashtira(page, effect);
      const cards = page.getByTestId("duel-confirm-card");
      const finish = page.getByTestId("duel-confirm-cards-finish");
      await expect(cards).toHaveCount(effect.codes.length);
      for (const [width, height, columns] of [
        [390, 744, Math.ceil(effect.codes.length / 2)],
        [844, 326, effect.codes.length],
        [568, 258, effect.codes.length],
      ]) {
        await page.setViewportSize({ width, height });
        await expect
          .poll(() =>
            cards.evaluateAll((buttons) => {
              const row = buttons[0].getBoundingClientRect().top;
              return buttons.filter(
                (b) => b.getBoundingClientRect().top === row,
              ).length;
            }),
          )
          .toBe(columns);
        for (const button of await cards.all()) {
          await expect(button).toBeInViewport({ ratio: 0.99 });
          expect((await button.boundingBox())!.width).toBeGreaterThanOrEqual(
            76,
          );
        }
        await cards.first().tap();
        const detail = page.getByTestId("duel-card-detail");
        await expect(detail).toHaveAttribute(
          "data-card-code",
          String(effect.codes[0]),
        );
        await page.locator(".duel-inspection-detail .neos-drawer-close").tap();
        await expect(detail).toBeHidden();
        await expect(finish).toBeInViewport({ ratio: 1 });
        expect((await finish.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await finish.tap();
      const options = page.getByTestId("duel-select-card-option");
      await expect(options).toHaveCount(effect.codes.length);
      expect(await page.evaluate(() => window.__sent)).toEqual([]);
      await options.last().tap();
      await page.getByTestId("duel-select-card-submit").tap();
      expect(await page.evaluate(() => window.__sent)).toEqual([
        [3, 0, 1, 1, effect.codes.length - 1],
      ]);
    });
  }
});

for (const enabled of [true, false]) {
  test(`four deck-top cards wait for one acknowledgement (animations ${
    enabled ? "on" : "off"
  })`, async ({ page }) => {
    await page.clock.install({ time: new Date("2026-10-23T00:00:00Z") });
    await setup(page);
    await page.clock.pauseAt(new Date("2026-10-23T00:01:00Z"));
    const top = card(page, "deck-3");
    const initial = await top.getAttribute("style");
    const spread = page.locator('[data-card-confirming="true"]');
    const cards = page.getByTestId("duel-confirm-card");
    await page.evaluate(async (enabled) => {
      const { settingStore } = await import(
        "/src/stores/settingStore/index.ts"
      );
      settingStore.saveAnimationConfig({ enabled });
      window.__startConfirm(4, true);
    }, enabled);
    if (enabled) {
      await expect(spread).toHaveCount(4);
      await expectCardFace(top, false);
      await page.clock.runFor(200);
      const angles = await spread
        .locator('[class*="img-wrap"]')
        .evaluateAll((elements) =>
          elements.map(
            (element) => new DOMMatrix(getComputedStyle(element).transform).m33,
          ),
        );
      expect(angles).toHaveLength(4);
      for (const angle of angles) expect(Math.abs(angle)).toBeLessThan(0.3);
      await page.clock.runFor(350);
      await expect(cards).toHaveCount(0);
      let right = 0;
      for (const index of [3, 2, 1, 0]) {
        const target = card(page, `deck-${index}`);
        await expectCardFace(target, true);
        const box = (await target.boundingBox())!;
        expect(box.x).toBeGreaterThan(right);
        right = box.x + box.width;
      }
      await page.clock.runFor(650);
    }
    await expect(cards).toHaveCount(4);
    await expect(spread).toHaveCount(0);
    await expect(top).toHaveAttribute("style", initial!);
    await expectCardFace(top, false);
    await expect(cards.locator("img")).toHaveCount(4);
    await page.clock.resume();
    expect(await done(page)).toBe(false);
    await page.getByTestId("duel-confirm-cards-finish").click();
    await expect.poll(() => done(page)).toBe(true);
    expect(await page.evaluate(() => window.__sent)).toEqual([]);
    await expect(card(page, "deck-3")).toHaveAttribute(
      "data-card-code",
      "1000001",
    );
    await expect(card(page, "deck-0")).toHaveAttribute(
      "data-card-code",
      "1000004",
    );
    expect(
      await page.evaluate(async () => {
        const { historyStore } = await import("/src/stores/index.ts");
        return historyStore.historys.map(
          (entry) => entry.currentLocation.sequence,
        );
      }),
    ).toEqual([3, 2, 1, 0]);
  });
}

async function prepareStack(page: Page, zone: string, count: number) {
  await page.clock.install({ time: new Date("2026-10-23T00:00:00Z") });
  await setup(page);
  await page.evaluate(
    async ({ zone, count }) => {
      const { cardStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      cardStore.inner = Array.from({ length: count }, (_, i) => {
        const c = window.__makeCard(`stack-${i}`, i, 1, ygopro.CardZone[zone]);
        c.location.position =
          zone === "GRAVE"
            ? ygopro.CardPosition.FACEUP_ATTACK
            : ygopro.CardPosition.FACEDOWN;
        return c;
      });
      window.__startStack = () => {
        const top = zone === "DECK" || zone === "EXTRA";
        const header = top
          ? [zone === "DECK" ? 30 : 42, 1, count]
          : [31, 0, 0, count];
        const message = new Uint8Array(header.length + 7 * count);
        message.set(header);
        const view = new DataView(message.buffer);
        for (let i = 0; i < count; i++) {
          const offset = header.length + 7 * i;
          view.setUint32(offset, 1000001 + i, true);
          // Wire locations are flags, not client zone indexes.
          message.set(
            [1, 1 << ygopro.CardZone[zone], count - i - 1],
            offset + 4,
          );
        }
        window.__confirmDone = false;
        void window.__sendGame(message).then(() => {
          window.__confirmDone = true;
        });
      };
    },
    { zone, count },
  );
  await expect(card(page, "stack-0")).toBeVisible();
  await page.clock.pauseAt(new Date("2026-10-23T00:01:00Z"));
  // Let every card finish its initial placement before the reveal.
  await page.clock.runFor(400);
}

for (const [zone, count] of [
  ["DECK", 12],
  ["EXTRA", 6],
  ["GRAVE", 8],
  ["REMOVED", 10],
] as const) {
  test(`${zone} turns ${count} cards in groups of five before one confirmation`, async ({
    page,
  }) => {
    await prepareStack(page, zone, count);
    const active = page.locator('[data-card-confirming="true"]');
    const dialog = page.getByTestId("duel-confirm-card");
    await page.evaluate(() => window.__startStack());
    for (let start = 0; start < count; start += 5) {
      const size = Math.min(5, count - start);
      await expect(active).toHaveCount(size);
      if (zone === "GRAVE" && start === 0) {
        await page.clock.runFor(200);
        const middle = await active
          .first()
          .locator('[class*="img-wrap"]')
          .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m33);
        expect(middle).toBeLessThan(-0.7);
        await page.clock.runFor(320);
      } else await page.clock.runFor(520);
      await expect(dialog).toHaveCount(0);
      const row = await active.evaluateAll((cards) =>
        cards
          .map((c) => {
            const face = c.querySelector('[class*="img-wrap"]')!;
            const { left, right } = face.getBoundingClientRect();
            return {
              code: Number(c.getAttribute("data-card-code")),
              left,
              right,
              angle: new DOMMatrix(getComputedStyle(face).transform).m33,
            };
          })
          .sort((a, b) => a.left - b.left),
      );
      expect(row).toHaveLength(size);
      for (const [index, item] of row.entries()) {
        expect(item.code).toBe(1000001 + start + index);
        expect(item.angle).toBeCloseTo(1);
        expect(item.left).toBeGreaterThan(row[index - 1]?.right ?? 0);
      }
      await page.clock.runFor(580);
    }
    await expect(active).toHaveCount(0);
    await expect(dialog).toHaveCount(count);
    expect(
      await dialog.evaluateAll((cards) =>
        cards.map((c) => Number(c.getAttribute("data-card-code"))),
      ),
    ).toEqual(Array.from({ length: count }, (_, i) => 1000001 + i));
    await page.clock.resume();
    await page.getByTestId("duel-confirm-cards-finish").click();
    await expect.poll(() => done(page)).toBe(true);
    expect(await page.evaluate(() => window.__sent)).toEqual([]);
  });
}

for (const mode of ["watch", "replay"]) {
  test(`${mode} turns a stack in groups and continues automatically`, async ({
    page,
  }) => {
    await prepareStack(page, "DECK", 8);
    await page.evaluate(async (mode) => {
      const { matStore, replayStore } = await import("/src/stores/index.ts");
      if (mode === "watch") matStore.selfType = 100;
      else replayStore.isReplay = true;
      window.__startStack();
    }, mode);
    const active = page.locator('[data-card-confirming="true"]');
    await expect(active).toHaveCount(5);
    await page.clock.runFor(1200);
    await expect(active).toHaveCount(3);
    await page.clock.runFor(1200);
    await expect.poll(() => done(page)).toBe(true);
    await expect(page.getByTestId("duel-confirm-cards-modal")).toBeHidden();
    expect(await page.evaluate(() => window.__sent)).toEqual([]);
  });
}

test("a reset during the board spread restores the stack without reopening a dialog", async ({
  page,
}) => {
  await prepareStack(page, "DECK", 12);
  const top = card(page, "stack-11");
  const initial = await top.getAttribute("style");
  await page.evaluate(() => window.__startStack());
  const spread = page.locator('[data-card-confirming="true"]');
  await expect(spread).toHaveCount(5);
  await page.clock.runFor(200);
  await page.evaluate(async () => {
    const { resetDuelDialogs } = await import("/src/stores/duelDialogs.ts");
    resetDuelDialogs();
  });
  await page.clock.runFor(1500);
  await expect.poll(() => done(page)).toBe(true);
  await expect(spread).toHaveCount(0);
  await expect(top).toHaveAttribute("style", initial!);
  await expect(page.getByTestId("duel-confirm-cards-modal")).toBeHidden();
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
});

test("consecutive two-card reveals stay separate and sequential", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-10-23T00:00:00Z") });
  await setup(page);
  await page.clock.pauseAt(new Date("2026-10-23T00:01:00Z"));
  await page.evaluate(() => {
    window.__startConfirm(2, true);
    window.__startConfirm(2);
  });
  for (const uuid of ["deck-3", "deck-2", "hand-0", "hand-1"]) {
    await expect(card(page, uuid)).toHaveAttribute(
      "data-card-confirming",
      "true",
    );
    await expect(page.locator('[data-card-confirming="true"]')).toHaveCount(1);
    await expect(page.getByTestId("duel-confirm-cards-modal")).toBeHidden();
    await page.clock.runFor(1050);
  }
  await expect(page.locator('[data-card-confirming="true"]')).toHaveCount(0);
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
});

for (const mode of ["watch", "replay"]) {
  test(`${mode} reveals four cards automatically instead of requiring confirmation`, async ({
    page,
  }) => {
    await setup(page);
    await page.evaluate(async (mode) => {
      const { matStore, replayStore } = await import("/src/stores/index.ts");
      if (mode === "watch") matStore.selfType = 100;
      else replayStore.isReplay = true;
      window.__startConfirm(4);
    }, mode);
    await expect(card(page, "hand-0")).toHaveAttribute(
      "data-card-confirming",
      "true",
    );
    await expect(
      page.getByTestId("duel-confirm-cards-modal"),
    ).not.toBeVisible();
    await expect.poll(() => done(page)).toBe(true);
    expect(await page.evaluate(() => window.__confirmElapsed)).toBeGreaterThan(
      3800,
    );
    expect(await page.evaluate(() => window.__confirmElapsed)).toBeLessThan(
      5500,
    );
    expect(await page.evaluate(() => window.__sent)).toEqual([]);
  });
}

test("disconnect cancels a reveal and a confirmation list without leaving pending waits", async ({
  page,
}) => {
  await setup(page);
  const first = card(page, "hand-0");
  const initial = (await first.getAttribute("style"))!;
  await page.evaluate(() => window.__startConfirm(2));
  await expect(first).toHaveAttribute("data-card-confirming", "true");
  await page.waitForTimeout(150);
  await page.evaluate(async () => {
    const { resetDuelDialogs } = await import("/src/stores/duelDialogs.ts");
    window.__closed = true;
    resetDuelDialogs(true);
  });
  await expect.poll(() => done(page)).toBe(true);
  await expect(first).toHaveAttribute("style", initial!);
  await expect(card(page, "hand-1")).toHaveAttribute(
    "data-card-confirming",
    "false",
  );
  await page.evaluate(() => {
    window.__closed = false;
    window.__startConfirm(4);
  });
  await expect(page.getByTestId("duel-confirm-cards-modal")).toBeVisible();
  await page.evaluate(async () => {
    const { resetDuelDialogs } = await import("/src/stores/duelDialogs.ts");
    window.__closed = true;
    resetDuelDialogs(true);
  });
  await expect.poll(() => done(page)).toBe(true);
  await expect(page.getByTestId("duel-confirm-cards-modal")).not.toBeVisible();
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
});

test("backgrounding during a reveal ends the presentation and restores the card", async ({
  page,
}) => {
  await setup(page);
  const first = card(page, "hand-0");
  const initial = (await first.getAttribute("style"))!;
  await page.evaluate(() => window.__startConfirm(2));
  await expect(first).toHaveAttribute("data-card-confirming", "true");
  await page.waitForTimeout(150);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => done(page)).toBe(true);
  await expect(first).toHaveAttribute("style", initial!);
  expect(await page.evaluate(() => window.__confirmElapsed)).toBeLessThan(1000);
});

test("disabled animations skip the three-card deck-top hold", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { settingStore } = await import("/src/stores/settingStore/index.ts");
    settingStore.saveAnimationConfig({ enabled: false });
  });
  await page.evaluate(() => window.__startConfirm(3, true));
  await expect.poll(() => done(page)).toBe(true);
  await expect(page.getByTestId("duel-confirm-cards-modal")).not.toBeVisible();
  expect(await page.evaluate(() => window.__confirmElapsed)).toBeLessThan(500);
});

test("disabling animations during a reveal completes the queue and restores the card", async ({
  page,
}) => {
  await setup(page);
  const first = card(page, "hand-0");
  const initial = (await first.getAttribute("style"))!;
  await page.evaluate(() => window.__startConfirm(2));
  await expect(first).toHaveAttribute("data-card-confirming", "true");
  await page.waitForTimeout(250);
  await page.evaluate(async () => {
    const { settingStore } = await import("/src/stores/settingStore/index.ts");
    settingStore.saveAnimationConfig({ enabled: false });
  });
  await expect.poll(() => done(page)).toBe(true);
  await expect(first).toHaveAttribute("style", initial!);
  expect(await page.evaluate(() => window.__confirmElapsed)).toBeLessThan(1000);
});

test("confirming a set monster preserves its position while showing its face", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const { callCardMove } = await import(
      "/src/ui/Duel/PlayMat/Card/index.tsx"
    );
    const target = cardStore.inner.find((card) => card.uuid === "hand-0");
    target.location.zone = ygopro.CardZone.MZONE;
    target.location.position = ygopro.CardPosition.FACEDOWN_DEFENSE;
    await callCardMove(target.uuid);
  });
  const target = card(page, "hand-0");
  const initial = await target.getAttribute("style");
  await page.evaluate(async () => {
    const { default: handle } = await import(
      "/src/service/duel/confirmCards.ts"
    );
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { ygopro } = await import("/src/api/index.ts");
    window.__confirmDone = false;
    void handle(getUIContainer(), {
      player: 1,
      cards: [
        {
          code: 1000001,
          controller: 1,
          location: ygopro.CardZone.MZONE,
          sequence: 0,
        },
      ],
    }).then(() => {
      window.__confirmDone = true;
    });
  });
  await expect(target).toHaveAttribute("data-card-confirming", "true");
  await expectCardFace(target, true);
  await expect(target).toHaveAttribute(
    "data-card-position",
    "FACEDOWN_DEFENSE",
  );
  await expect.poll(() => done(page)).toBe(true);
  await expect(target).toHaveAttribute("style", initial!);
});

test("56187077 confirms three deck cards one at a time with reading time", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-10-23T00:00:00Z") });
  await setup(page);
  await page.clock.pauseAt(new Date("2026-10-23T00:01:00Z"));
  // 灵摆②发送普通 CONFIRM_CARDS，候选来自同一个卡组。
  await page.evaluate(() => window.__startConfirm(3, false, true));
  // 从首张卡开始展示时推进动画时间，不把模块加载或消息分发算进入场时间。
  await expect(card(page, "deck-0")).toHaveAttribute(
    "data-card-confirming",
    "true",
  );
  await page.clock.runFor(300);
  await expectCardFace(card(page, "deck-0"), true);
  await expect(card(page, "deck-0")).toHaveAttribute(
    "data-card-confirming",
    "true",
  );
  await expect(card(page, "deck-1")).toHaveAttribute(
    "data-card-confirming",
    "false",
  );
  await expect(card(page, "deck-2")).toHaveAttribute(
    "data-card-confirming",
    "false",
  );
  await page.clock.runFor(500);
  await expect(card(page, "deck-0")).toHaveAttribute(
    "data-card-confirming",
    "true",
  );
  await page.clock.runFor(400);
  await expect(card(page, "deck-0")).toHaveAttribute(
    "data-card-confirming",
    "false",
  );
  await expect(card(page, "deck-1")).toHaveAttribute(
    "data-card-confirming",
    "true",
  );
  await expectCardFace(card(page, "deck-1"), true);
  await expect(card(page, "deck-2")).toHaveAttribute(
    "data-card-confirming",
    "false",
  );
  await page.clock.runFor(1000);
  await expect(card(page, "deck-1")).toHaveAttribute(
    "data-card-confirming",
    "false",
  );
  await expect(card(page, "deck-2")).toHaveAttribute(
    "data-card-confirming",
    "true",
  );
  await expectCardFace(card(page, "deck-2"), true);
  expect(await done(page)).toBe(false);
  await page.clock.runFor(1100);
  expect(await done(page)).toBe(true);
  const elapsed = await page.evaluate(() => window.__confirmElapsed);
  expect(elapsed).toBeGreaterThanOrEqual(3000);
  expect(elapsed).toBeLessThan(3300);
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
});

for (const { speed, replaySpeed, min, max } of [
  { speed: 1, replaySpeed: 1, min: 900, max: 1000 },
  { speed: 0, replaySpeed: 1, min: 1200, max: 1350 },
  { speed: 1, replaySpeed: 2, min: 450, max: 550 },
]) {
  test(`confirmation reading time at animation speed ${speed} and replay speed ${replaySpeed}`, async ({
    page,
  }) => {
    await page.clock.install({ time: new Date("2026-10-23T00:00:00Z") });
    await setup(page);
    await page.evaluate(
      async ({ speed, replaySpeed }) => {
        const { settingStore } = await import(
          "/src/stores/settingStore/index.ts"
        );
        const { replayPresentation } = await import(
          "/src/infra/replayPresentation.ts"
        );
        const { replayStore } = await import("/src/stores/index.ts");
        settingStore.saveAnimationConfig({ enabled: true, speed });
        replayPresentation.speed = replaySpeed;
        replayStore.isReplay = replaySpeed !== 1;
      },
      { speed, replaySpeed },
    );
    await page.clock.pauseAt(new Date("2026-10-23T00:01:00Z"));
    await page.evaluate(() => window.__startConfirm(1));
    await page.clock.runFor(1500);
    expect(await done(page)).toBe(true);
    const elapsed = await page.evaluate(() => window.__confirmElapsed);
    expect(elapsed).toBeGreaterThanOrEqual(min);
    expect(elapsed).toBeLessThan(max);
  });
}

test("replay seeking skips all sequential confirmations", async ({ page }) => {
  await setup(page);
  await page.evaluate(async () => {
    const { replayPresentation } = await import(
      "/src/infra/replayPresentation.ts"
    );
    replayPresentation.seeking = true;
    window.__startConfirm(3, false, true);
  });
  await expect.poll(() => done(page)).toBe(true);
  expect(await page.evaluate(() => window.__confirmElapsed)).toBeLessThan(500);
  await expect(page.locator('[data-card-confirming="true"]')).toHaveCount(0);
});

test("a local confirmation allows Agent acknowledgement without a network response", async ({
  page,
}) => {
  await setup(page, "practice");
  await page.evaluate(prepareMainPhase);
  const submission = await page.evaluate(async () => {
    const { onDuelAction } = await import("/src/stores/duelAction.ts");
    window.__actions = [];
    onDuelAction((event) => window.__actions.push(event));
    await window.__place("SZONE", 1);
    const api = window.neosDuelAgent.attach("play");
    window.__api = api;
    const { requestId, revision, actions } = api.observe();
    return api.act({ requestId, revision, actionId: actions[0].id });
  });
  expect(submission).toEqual("submitted");
  await page.evaluate(() => window.__startConfirm(4));
  await expect(page.getByTestId("duel-confirm-cards-modal")).toBeVisible();
  await expect(page.getByTestId("agent-stop")).toBeVisible();
  expect(await done(page)).toBe(false);
  expect(
    await page.evaluate(() => {
      const s = window.__api.observe();
      return [
        s.prompt,
        s.actions[0].description,
        window.__api.act({ ...s, actionId: s.actions[0].id }),
      ];
    }),
  ).toEqual(["confirm", "CONFIRM", "submitted"]);
  expect(await page.evaluate(() => window.__actions)).toEqual([
    { kind: "place", initiator: "agent", stage: "submit" },
    { kind: "confirm", initiator: "agent", stage: "submit" },
  ]);
  await expect.poll(() => done(page)).toBe(true);
  expect(await page.evaluate(() => window.__sent)).toHaveLength(1);
});

test("a local reveal can finish after the transport closes", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => window.__startConfirm(4));
  const finish = page.getByTestId("duel-confirm-cards-finish");
  await expect(finish).toBeVisible();
  await page.evaluate(() => {
    window.__closed = true;
  });
  await finish.click();
  await expect.poll(() => done(page)).toBe(true);
  await expect(finish).toBeHidden();
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
});
