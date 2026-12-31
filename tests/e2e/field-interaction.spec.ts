import { expect, type Page, test } from "@playwright/test";
import initSqlJs from "sql.js";
import { collectPrivateActions } from "../../agent/src/duel/actions";
import { observeDuel } from "../../agent/src/duel/observe";
import { executePrivateAction } from "../../agent/src/duel/executor";

import { expectReadableInspector } from "./helpers/card-geometry";
import { trackCardRenders } from "./helpers/card-renders";

let database: Buffer;
test.beforeAll(async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(
    "CREATE TABLE datas (id INTEGER, type INTEGER, alias INTEGER DEFAULT 0); CREATE TABLE texts (id INTEGER, name TEXT, desc TEXT);",
  );
  for (const [id, alias, name, desc] of [
    [1000001, 0, "原卡名", "原卡片效果文本"],
    [1000002, 0, "变更后卡名", "另一张卡的效果文本"],
    [1000003, 1000001, "原卡名", "异画卡片效果文本"],
  ] as const) {
    db.run("INSERT INTO datas VALUES (?, 1, ?)", [id, alias]);
    db.run("INSERT INTO texts VALUES (?, ?, ?)", [id, name, desc]);
  }
  database = Buffer.from(db.export());
  db.close();
});
async function setup(page: Page, { diagnostics = false } = {}) {
  page.on("pageerror", (error) => console.log("Browser error:", error.stack));
  await page.route("**/ygopro-super-pre/data/version.txt", (route) =>
    route.fulfill({ body: "1792173550" }),
  );
  await page.route(/\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({ body: database }),
  );
  await page.route("**/*.conf", (route) =>
    route.fulfill({
      body: "!system 1211 确认\n!system 1295 取消\n!system 1001 手牌\n!system 1002 怪兽区\n!system 1004 墓地\n!system 505 请选择要返回手卡的卡\n!system 569 请选择[%ls]的位置\n",
    }),
  );
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto("/match");
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  await page.evaluate(async (diagnostics) => {
    const { initializeApp } = await import("/src/ui/Layout/utils.ts");
    await initializeApp();
    const { initUIContainer, getUIContainer } = await import(
      "/src/container/compat.ts"
    );
    const { matStore, cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    window.__sent = [];
    initUIContainer({
      isClosed: () => false,
      close: () => {},
      ws: {
        readyState: WebSocket.OPEN,
        send: (data) => window.__sent.push([...data]),
      },
    });
    matStore.selfType = 1;
    matStore.currentPlayer = 0;
    const make = (
      uuid,
      sequence,
      controller = 0,
      zone = ygopro.CardZone.MZONE,
    ) => ({
      uuid,
      code: 46986414,
      meta: {
        id: 46986414,
        data: {
          type: 1,
          level: 4,
          atk: 1800,
          def: 1000,
          attribute: 1,
          race: 1,
        },
        text: { name: uuid },
      },
      originalData: {
        type: 1,
        level: 4,
        atk: 1800,
        def: 1000,
        attribute: 1,
        race: 1,
      },
      location: new ygopro.CardLocation({
        controller,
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
    });
    window.__make = make;
    cardStore.inner = [
      make("a", 0),
      make("b", 1),
      make("c", 2),
      make("d", 3),
      make("e", 4),
      make("op", 2, 1),
    ];
    window.__choose = async (kind, options) => {
      const { resetDuelDialogs } = await import("/src/stores/duelDialogs.ts");
      resetDuelDialogs();
      window.__sent = [];
      const infos = (ids) =>
        ids.map((id, index) => {
          const card = cardStore.inner.find((c) => c.uuid === id);
          return {
            code: card.code,
            location: card.location,
            response: index,
            ...(options.values?.[index] ?? {}),
          };
        });
      const cards = infos(options.ids);
      const base = { min: 1, max: 1, cancelable: true, ...options };
      if (kind === "card") {
        const { default: handler } = await import(
          "/src/service/duel/selectCard.ts"
        );
        void handler(getUIContainer(), { ...base, cards });
      } else if (kind === "tribute") {
        const { default: handler } = await import(
          "/src/service/duel/selectTribute.ts"
        );
        void handler(getUIContainer(), { ...base, selectable_cards: cards });
      } else if (kind === "sum") {
        const { default: handler } = await import(
          "/src/service/duel/selectSum.ts"
        );
        const must = (options.must ?? []).map((id, response) => ({
          code: cardStore.inner.find((c) => c.uuid === id).code,
          location: cardStore.inner.find((c) => c.uuid === id).location,
          level1: 1,
          level2: 1,
          response,
        }));
        void handler(getUIContainer(), {
          ...base,
          overflow: 0,
          ...options,
          selectable_cards: cards,
          must_select_cards: must,
        });
      } else if (kind === "unselect") {
        const { default: handler } = await import(
          "/src/service/duel/selectUnselectCard.ts"
        );
        const selected = infos(options.selected ?? []).map((info, index) => ({
          ...info,
          response: cards.length + index,
        }));
        void handler(getUIContainer(), {
          finishable: false,
          ...base,
          selectable_cards: cards,
          selected_cards: selected,
        });
      }
    };
    window.__wire = async (bytes) => {
      const { default: handle } = await import(
        "/src/service/onSocketMessage.ts"
      );
      const wire = new Uint8Array(bytes.length + 3);
      new DataView(wire.buffer).setUint16(0, bytes.length + 1, true);
      wire[2] = 1;
      wire.set(bytes, 3);
      await handle(
        getUIContainer(),
        new MessageEvent("message", { data: wire.buffer }),
      );
    };
    window.__query = async (controller, zone, sequence, flags, values) => {
      const query = new Uint8Array(8 + values.length * 4);
      const view = new DataView(query.buffer);
      view.setUint32(0, query.length, true);
      view.setUint32(4, flags, true);
      values.forEach((value, i) => view.setInt32(8 + i * 4, value, true));
      await window.__wire([7, controller, zone, sequence, ...query]);
    };
    if (diagnostics) {
      const { beginLive } = await import("/src/infra/diagnostics/index.ts");
      beginLive();
    }
    history.pushState({}, "", "/duel");
    dispatchEvent(new PopStateEvent("popstate"));
  }, diagnostics);
  await expect(page.getByTestId("duel-toolbar")).toBeVisible();
  await page.waitForTimeout(1100);
}
const card = (page: Page, uuid: string) =>
  page.locator(`[data-testid="duel-card"][data-card-uuid="${uuid}"]`);
const sent = (page: Page) => page.evaluate(() => window.__sent);
const choose = (page: Page, kind: string, options: object) =>
  page.evaluate(({ kind, options }) => window.__choose(kind, options), {
    kind,
    options,
  });
const modal = (page: Page) =>
  page.locator('[data-testid="duel-select-cards-modal"]:visible');

test("long pendulum text stays above the monster effect in a short duel drawer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 540 });
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { TYPE_MONSTER, TYPE_EFFECT, TYPE_PENDULUM } = await import(
      "/src/common.ts"
    );
    const { meta } = cardStore.inner[0];
    meta.data.type = TYPE_MONSTER | TYPE_EFFECT | TYPE_PENDULUM;
    meta.text.desc = `【灵摆效果】①：${"自己场上有怪兽存在的场合才能发动。".repeat(
      8,
    )}②：抽一张卡。\n【怪兽效果】①：回复生命值。`;
  });
  await card(page, "a").click();
  const detail = page.getByTestId("duel-card-detail");
  const lastPendulumLine = detail.getByText("抽一张卡。", { exact: true });
  const monsterHeading = detail.getByText("怪兽效果", { exact: true });
  const lastLine = await lastPendulumLine.boundingBox();
  const heading = await monsterHeading.boundingBox();
  expect(lastLine!.y + lastLine!.height).toBeLessThanOrEqual(heading!.y);

  const lastMonsterLine = detail.getByText("回复生命值。", { exact: true });
  await lastMonsterLine.scrollIntoViewIfNeeded();
  await expect(lastMonsterLine).toBeInViewport({ ratio: 1 });
});

/** 双方同密码卡与异画卡分别验证实时改名不会混淆卡片身份。 */
async function setupNamedCards(page: Page) {
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { fetchCard } = await import("/src/api/index.ts");
    const { genCard } = await import("/src/service/utils/genCard.ts");
    cardStore.inner = [
      ["name-me", 0, 0, 1000001],
      ["name-opponent", 2, 1, 1000001],
      ["name-alternate", 1, 0, 1000003],
    ].map(([uuid, sequence, controller, code]) => {
      const meta = fetchCard(code);
      return genCard({
        ...window.__make(uuid, sequence, controller),
        code,
        meta,
        originalData: { ...meta.data },
      });
    });
  });
}

// 覆盖实时查询、已经打开的详情及原始卡名提示，而非只检查静态卡库名称。
test("card-name queries update both players and the open detail while preserving printed identity", async ({
  page,
}) => {
  await setupNamedCards(page);
  await card(page, "name-me").click();
  const name = page.getByTestId("duel-card-name");
  const detail = page.getByTestId("duel-card-detail");
  await expect(name).toContainText("原卡名");
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    cardStore.inner[0].effectTargets = ["name-opponent"];
    await window.__query(0, 4, 0, 0x4, [1000002]);
  });
  await expect(name).toContainText("变更后卡名");
  await expect(name).toHaveAttribute("data-renamed", "true");
  await expect(name).toHaveCSS("color", "rgb(255, 240, 0)");
  await expect(name).toHaveAttribute("title", "原卡名：原卡名");
  await expect(detail).toHaveAttribute("data-card-code", "1000001");
  await expect(detail).toHaveAttribute("data-card-alias", "1000002");
  await expect(detail).toContainText("原卡片效果文本");
  await expect(detail.locator("img").first()).toHaveAttribute("src", /1000001/);
  await expect(card(page, "name-me")).toHaveAttribute(
    "data-card-code",
    "1000001",
  );
  const relation = card(page, "name-me").getByTestId(
    "field-card-target-relation",
  );
  await expect(relation).toHaveAttribute(
    "title",
    "效果来源 · 1：变更后卡名 → 原卡名",
  );
  await page.evaluate(async () => {
    // 不含 alias 的增量查询以及未公开卡号的查询都保留当前卡名。
    await window.__query(0, 4, 0, 0x40, [2]);
    await window.__query(0, 4, 0, 0x1 | 0x4, [0, 1000002]);
    // MSG_UPDATE_DATA 的第三个槽位对应对方怪兽，前两槽为空。
    const query = new Uint8Array(20);
    const view = new DataView(query.buffer);
    view.setUint32(0, 4, true);
    view.setUint32(4, 4, true);
    view.setUint32(8, 12, true);
    view.setUint32(12, 0x4, true);
    view.setInt32(16, 1000002, true);
    await window.__wire([6, 1, 4, ...query]);
  });
  await expect(name).toContainText("变更后卡名");
  await expect(relation).toHaveAttribute(
    "title",
    "效果来源 · 1：变更后卡名 → 变更后卡名",
  );
  await card(page, "name-opponent").click();
  await expect(name).toContainText("变更后卡名");
  await expect(name).toHaveAttribute("data-renamed", "true");
  await expect(detail).toHaveAttribute("data-card-code", "1000001");
  await page.evaluate(() => window.__query(1, 4, 2, 0x4, [0]));
  await expect(name).toContainText("原卡名");
  await expect(name).toHaveAttribute("data-renamed", "false");
  await expect(detail).toHaveAttribute("data-card-alias", "0");
  await expect(relation).toHaveAttribute(
    "title",
    "效果来源 · 1：变更后卡名 → 原卡名",
  );
});

test("printed aliases and unknown renamed cards fall back correctly and identity updates refresh the open detail", async ({
  page,
}) => {
  await setupNamedCards(page);
  await card(page, "name-alternate").click();
  const name = page.getByTestId("duel-card-name");
  const detail = page.getByTestId("duel-card-detail");
  await expect(name).toContainText("原卡名");
  await expect(name).toHaveAttribute("data-renamed", "false");
  await page.evaluate(() => window.__query(0, 4, 1, 0x4, [1000002]));
  await expect(name).toContainText("变更后卡名");
  await expect(name).toHaveAttribute("data-renamed", "true");
  await expect(detail).toContainText("异画卡片效果文本");
  for (const alias of [1000001, 1000003, 0, 987654321]) {
    await page.evaluate(
      (alias) => window.__query(0, 4, 1, 0x4, [alias]),
      alias,
    );
    await expect(name).toContainText("原卡名");
    await expect(name).toHaveAttribute("data-renamed", "false");
    await expect(detail).toHaveAttribute("data-card-alias", String(alias));
  }
  // 卡片身份与 alias 在同一包更新时，改名比较使用新身份的原始数据。
  await page.evaluate(() =>
    window.__query(0, 4, 1, 0x1 | 0x4, [1000002, 1000001]),
  );
  await expect(name).toContainText("原卡名");
  await expect(name).toHaveAttribute("data-renamed", "true");
  await expect(detail).toHaveAttribute("data-card-code", "1000002");
  await expect(detail).toContainText("另一张卡的效果文本");
  await page.evaluate(() => window.__query(0, 4, 1, 0x4, [0]));
  await expect(name).toContainText("变更后卡名");
  await expect(name).toHaveAttribute("data-renamed", "false");
});

test("renamed cards retain names through control changes and clear names on leaving, setting and becoming material", async ({
  page,
}) => {
  await setupNamedCards(page);
  await card(page, "name-me").click();
  const name = page.getByTestId("duel-card-name");
  for (const transition of [
    "control",
    "GRAVE",
    "set-position",
    "set-query",
    "overlay",
  ]) {
    const alias = await page.evaluate(async (transition) => {
      const { cardStore } = await import("/src/stores/index.ts");
      const { fetchCard, ygopro } = await import("/src/api/index.ts");
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { default: move } = await import("/src/service/duel/move.ts");
      const { default: posChange } = await import(
        "/src/service/duel/posChange.ts"
      );
      const source = cardStore.inner.find((card) => card.uuid === "name-me");
      const meta = fetchCard(1000001);
      Object.assign(source, {
        ...window.__make("name-me", 0),
        code: meta.id,
        meta,
        originalData: { ...meta.data },
      });
      await window.__query(0, 4, 0, 0x4, [1000002]);
      if (transition === "set-position") {
        await posChange(getUIContainer(), {
          card_info: {
            controller: 0,
            location: ygopro.CardZone.MZONE,
            sequence: 0,
          },
          cur_position: ygopro.CardPosition.FACEDOWN_DEFENSE,
        });
      } else if (transition === "set-query") {
        await window.__query(0, 4, 0, 0x2, [0x08000400]);
      } else {
        await move(getUIContainer(), {
          code: source.code,
          from: source.location,
          to: new ygopro.CardLocation({
            controller: transition === "control" ? 1 : 0,
            zone:
              transition === "GRAVE"
                ? ygopro.CardZone.GRAVE
                : ygopro.CardZone.MZONE,
            sequence: transition === "overlay" ? 1 : 0,
            position: ygopro.CardPosition.FACEUP_ATTACK,
            is_overlay: transition === "overlay",
          }),
          reason: 0,
        });
      }
      return source.meta.data.alias;
    }, transition);
    expect(alias, transition).toBe(transition === "control" ? 1000002 : 0);
    await expect(name).toContainText(
      transition === "control" ? "变更后卡名" : "原卡名",
    );
    await expect(name).toHaveAttribute(
      "data-renamed",
      String(transition === "control"),
    );
  }
});

test("field state resets on zone changes, overlay attachment and setting, but survives control changes", async ({
  page,
}) => {
  await setup(page);
  for (const transition of [
    "control",
    "GRAVE",
    "HAND",
    "DECK",
    "EXTRA",
    "REMOVED",
    "SZONE",
    "overlay",
    "set-move",
    "set-position",
    "set-query",
  ]) {
    const state = await page.evaluate(async (transition) => {
      const { cardStore } = await import("/src/stores/index.ts");
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { default: move } = await import("/src/service/duel/move.ts");
      const { default: posChange } = await import(
        "/src/service/duel/posChange.ts"
      );
      const { ygopro } = await import("/src/api/index.ts");
      const { STATUS_DISABLED, STATUS_FORBIDDEN } = await import(
        "/src/common.ts"
      );
      const [source, related] = cardStore.inner;
      Object.assign(source, window.__make("a", 0));
      Object.assign(related, window.__make("b", 1));
      source.status = STATUS_DISABLED | STATUS_FORBIDDEN | 8;
      source.counters = { 1: 3 };
      source.targeted = true;
      source.meta.data.atk = 3000;
      source.meta.data.attribute = 2;
      source.equipTarget = related.uuid;
      source.effectTargets = [related.uuid];
      related.equipTarget = source.uuid;
      related.effectTargets = [source.uuid];
      const container = getUIContainer();
      if (transition === "set-position") {
        await posChange(container, {
          card_info: {
            controller: 0,
            location: ygopro.CardZone.MZONE,
            sequence: 0,
          },
          cur_position: ygopro.CardPosition.FACEDOWN_DEFENSE,
        });
      } else if (transition === "set-query") {
        // QUERY_POSITION only: omitted status/counter fields must not retain old state.
        await window.__query(0, 4, 0, 2, [0x08000400]);
      } else {
        const to = new ygopro.CardLocation({
          controller: transition === "control" ? 1 : 0,
          zone: ygopro.CardZone[transition] ?? ygopro.CardZone.MZONE,
          sequence: transition === "overlay" ? 1 : 0,
          position:
            transition === "set-move"
              ? ygopro.CardPosition.FACEDOWN_DEFENSE
              : ygopro.CardPosition.FACEUP_ATTACK,
          is_overlay: transition === "overlay",
        });
        await move(container, {
          code: source.code,
          from: source.location,
          to,
          reason: 0,
        });
      }
      return {
        status: source.status,
        counters: { ...source.counters },
        targeted: source.targeted,
        atk: source.meta.data.atk,
        attribute: source.meta.data.attribute,
        outgoing: [
          source.equipTarget ?? null,
          [...(source.effectTargets ?? [])],
        ],
        incoming: [
          related.equipTarget ?? null,
          [...(related.effectTargets ?? [])],
        ],
      };
    }, transition);
    if (transition === "control") {
      expect(state).toEqual({
        status: 0x4000009,
        counters: { 1: 3 },
        targeted: true,
        atk: 3000,
        attribute: 2,
        outgoing: ["b", ["b"]],
        incoming: ["a", ["a"]],
      });
      await expect(card(page, "a")).toHaveAttribute(
        "data-card-disabled",
        "true",
      );
    } else {
      expect(state, transition).toEqual({
        status: 8,
        counters: {},
        targeted: false,
        atk: 1800,
        attribute: 1,
        outgoing: [null, []],
        incoming: [null, []],
      });
      await expect(card(page, "a")).toHaveAttribute(
        "data-card-disabled",
        "false",
      );
    }
  }
  // Flipping face up again must not restore stale negation or counters.
  await page.evaluate(async () => {
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: posChange } = await import(
      "/src/service/duel/posChange.ts"
    );
    const { ygopro } = await import("/src/api/index.ts");
    await posChange(getUIContainer(), {
      card_info: {
        controller: 0,
        location: ygopro.CardZone.MZONE,
        sequence: 0,
      },
      cur_position: ygopro.CardPosition.FACEUP_ATTACK,
    });
  });
  await expect(card(page, "a")).toHaveAttribute("data-card-disabled", "false");
  await expect(card(page, "a").getByTestId("field-card-counter")).toHaveCount(
    0,
  );
});

test("negation is displayed only on face-up field cards even when query status is present elsewhere", async ({
  page,
}) => {
  await setup(page);
  const states = await page.evaluate(async () => {
    const { cardStore, isCardDisabled } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const source = cardStore.inner[0];
    return [1, 0x4000000].flatMap((status) =>
      [
        ygopro.CardZone.MZONE,
        ygopro.CardZone.SZONE,
        ygopro.CardZone.GRAVE,
        ygopro.CardZone.REMOVED,
        ygopro.CardZone.HAND,
        ygopro.CardZone.DECK,
        ygopro.CardZone.EXTRA,
      ].flatMap((zone) =>
        [
          ygopro.CardPosition.FACEUP_ATTACK,
          ygopro.CardPosition.FACEDOWN_DEFENSE,
        ].flatMap((position) =>
          [false, true].map((is_overlay) => {
            source.status = status;
            Object.assign(source.location, { zone, position, is_overlay });
            return {
              actual: isCardDisabled(source),
              expected:
                [ygopro.CardZone.MZONE, ygopro.CardZone.SZONE].includes(zone) &&
                position === ygopro.CardPosition.FACEUP_ATTACK &&
                !is_overlay,
            };
          }),
        ),
      ),
    );
  });
  for (const state of states) expect(state.actual).toBe(state.expected);
  await expect(card(page, "a")).toHaveAttribute("data-card-disabled", "false");
});

test("incomplete summon hints appear only before detail text and update with query status", async ({
  page,
}, info) => {
  await setup(page);
  const results = await page.evaluate(async () => {
    const { cardStore, hasIncompleteSummon } = await import(
      "/src/stores/index.ts"
    );
    const { ygopro } = await import("/src/api/index.ts");
    const results = [];
    for (const type of [
      0x41, 0x81, 0x2001, 0x800001, 0x4000001, 0x2000001, 1, 0x82,
    ]) {
      for (const zone of [
        ygopro.CardZone.GRAVE,
        ygopro.CardZone.REMOVED,
        ygopro.CardZone.MZONE,
        ygopro.CardZone.HAND,
        ygopro.CardZone.EXTRA,
      ]) {
        for (const status of [0, 8]) {
          const source = window.__make("hint", 0, 0, zone);
          source.meta.data.type = source.originalData.type = type;
          source.status = status;
          results.push({
            actual: hasIncompleteSummon(source),
            expected:
              ![1, 0x82].includes(type) &&
              [ygopro.CardZone.GRAVE, ygopro.CardZone.REMOVED].includes(zone) &&
              status === 0,
          });
          source.location.position = ygopro.CardPosition.FACEDOWN_DEFENSE;
          results.push({
            actual: hasIncompleteSummon(source),
            expected: false,
          });
          source.location.position = ygopro.CardPosition.FACEUP_ATTACK;
          source.location.is_overlay = true;
          results.push({
            actual: hasIncompleteSummon(source),
            expected: false,
          });
        }
      }
    }
    const source = window.__make("hint", 0, 0, ygopro.CardZone.GRAVE);
    source.meta.data.type = source.originalData.type = 0x41;
    source.meta.text.desc = "卡片效果文本";
    cardStore.inner = [source];
    const { displayCardListModal } = await import(
      "/src/ui/Duel/Message/CardListModal/index.tsx"
    );
    displayCardListModal({
      isZone: true,
      zone: ygopro.CardZone.GRAVE,
      controller: 0,
    });
    return results;
  });
  for (const result of results) expect(result.actual).toBe(result.expected);
  const list = page.getByTestId("duel-card-list-drawer");
  await expect(page.getByTestId("card-summon-incomplete")).toHaveCount(0);
  const entry = list.getByTestId("duel-card-list-entry").first();
  await page.keyboard.press("Tab");
  await entry.focus();
  await expect(entry).toHaveCSS("outline-color", "rgb(115, 225, 255)");
  await expect(entry).toBeInViewport({ ratio: 1 });
  await entry.hover(); // Wait for the drawer to settle and the card to receive pointer events.
  await expect(entry).toBeFocused();
  await page.screenshot({ path: info.outputPath("zone-focus.png") });
  await entry.press("Enter");
  const detail = page.getByTestId("duel-card-detail");
  const hint = detail.getByTestId("card-summon-incomplete");
  await expect(hint).toHaveText("未正规登场");
  await expect(hint).toHaveCSS("color", "rgb(255, 218, 130)");
  expect(
    await hint.evaluate((node) => node.nextElementSibling?.textContent),
  ).toContain("卡片效果文本");
  await expect(page.getByTestId("card-summon-incomplete")).toHaveCount(1);
  await page.screenshot({
    path: "/tmp/neos-incomplete-summon.png",
    animations: "disabled",
  });
  // A fresh QUERY_STATUS updates the open detail without reopening it.
  await page.evaluate(() => window.__query(0, 16, 0, 0x80000, [8]));
  await expect(list.getByTestId("card-summon-incomplete")).toHaveCount(0);
  await expect(detail.getByTestId("card-summon-incomplete")).toHaveCount(0);
  await page.evaluate(() => window.__query(0, 16, 0, 0x80000, [0]));
  await expect(list.getByTestId("card-summon-incomplete")).toHaveCount(0);
  await expect(detail.getByTestId("card-summon-incomplete")).toBeVisible();
  await choose(page, "card", { ids: ["hint"] });
  await expect(modal(page).getByTestId("card-summon-incomplete")).toHaveCount(
    0,
  );
  await modal(page).getByTestId("duel-select-card-option").click();
  await expect(detail.getByTestId("card-summon-incomplete")).toBeVisible();
});

for (const width of [1280, 390, 320]) {
  test(`field targeting previews a known set card instead of retaining the activating card at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
    await setup(page);
    await page.evaluate(async () => {
      const { cardStore } = await import("/src/stores/index.ts");
      const { fetchCard, ygopro } = await import("/src/api/index.ts");
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { showCardModal } = await import(
        "/src/ui/Duel/Message/CardModal/index.tsx"
      );
      const { default: selectCard } = await import(
        "/src/service/duel/selectCard.ts"
      );
      const source = cardStore.inner[2];
      source.code = 22377092;
      source.meta = {
        id: 22377092,
        data: { type: 4 },
        text: { name: "沉迷陷溺", desc: "以自己场上1张魔法·陷阱卡为对象" },
      };
      const targets = cardStore.inner.slice(0, 2);
      targets.forEach((target, index) => {
        target.code = 1000001 + index;
        target.meta = fetchCard(target.code);
        target.location.zone = ygopro.CardZone.SZONE;
        target.location.position = ygopro.CardPosition.FACEDOWN_DEFENSE;
      });
      showCardModal(source);
      void selectCard(getUIContainer(), {
        cancelable: true,
        min: 1,
        max: 1,
        cards: targets.map((target, response) => ({
          code: target.code,
          location: target.location,
          response,
        })),
      });
    });
    const detail = page.getByTestId("duel-card-detail");
    await expect(page.getByTestId("field-selection")).toBeVisible();
    await expect(detail).toHaveAttribute("data-card-code", "22377092");
    await card(page, "a").click();
    await expect(card(page, "a")).toHaveAttribute("data-card-selected", "true");
    await expect(detail).toHaveAttribute("data-card-code", "1000001", {
      timeout: 2000,
    });
    await expect(detail).toContainText("原卡片效果文本");
    await card(page, "b").click();
    await expect(detail).toHaveAttribute("data-card-code", "1000002");
    await page.getByTestId("field-selection-submit").click();
    expect((await sent(page)).at(-1).slice(2)).toEqual([1, 1, 1]);
  });
}

test("tribute, sum and incremental field selection preview mandatory and selected cards without changing response rules", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { fetchCard } = await import("/src/api/index.ts");
    cardStore.inner.slice(0, 3).forEach((target, index) => {
      target.code = 1000001 + index;
      target.meta = fetchCard(target.code);
    });
  });
  const detail = page.getByTestId("duel-card-detail");
  await choose(page, "tribute", {
    ids: ["a", "b"],
    values: [{ level: 1 }, { level: 1 }],
  });
  await card(page, "b").click();
  await expect(detail).toHaveAttribute("data-card-code", "1000002");
  await page.getByTestId("field-selection-submit").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 1, 1]);

  await choose(page, "sum", {
    ids: ["a", "b"],
    must: ["c"],
    level_sum: 2,
    values: [
      { level1: 1, level2: 1 },
      { level1: 1, level2: 1 },
    ],
  });
  await card(page, "c").click();
  await expect(detail).toHaveAttribute("data-card-code", "1000003");
  await expect(card(page, "c")).toHaveAttribute("data-card-selected", "true");
  expect(await sent(page)).toEqual([]);
  await card(page, "b").click();
  await expect(detail).toHaveAttribute("data-card-code", "1000002");
  await page.getByTestId("field-selection-submit").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 2, 0, 1]);

  await choose(page, "unselect", { ids: ["a"], selected: ["b"] });
  await card(page, "b").click();
  await expect(detail).toHaveAttribute("data-card-code", "1000002");
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 1, 1]);

  await choose(page, "card", { ids: ["a", "b", "c"], min: 2, max: 2 });
  await card(page, "a").click();
  await card(page, "b").click();
  await expect(card(page, "c")).toHaveAttribute(
    "data-card-selectable",
    "false",
  );
  await card(page, "c").click();
  await expect(detail).toHaveAttribute("data-card-code", "1000003");
  await expect(card(page, "c")).toHaveAttribute("data-card-selected", "false");
  await page.getByTestId("field-selection-submit").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 2, 0, 1]);
});

test("field previews use the message identity without revealing unknown cards or retaining stale details", async ({
  page,
}) => {
  await setup(page);
  const detail = page.getByTestId("duel-card-detail");
  for (const [liveCode, messageCode] of [
    [0, 1000001],
    [0, 0],
    [1000001, 1000002],
  ]) {
    await page.evaluate(
      async ({ liveCode, messageCode }) => {
        const { cardStore } = await import("/src/stores/index.ts");
        const { fetchCard, ygopro } = await import("/src/api/index.ts");
        const { getUIContainer } = await import("/src/container/compat.ts");
        const { showCardModal } = await import(
          "/src/ui/Duel/Message/CardModal/index.tsx"
        );
        const { default: selectCard } = await import(
          "/src/service/duel/selectCard.ts"
        );
        const target = cardStore.inner[0];
        target.code = liveCode;
        target.meta = fetchCard(liveCode);
        target.location.zone = ygopro.CardZone.SZONE;
        target.location.position = ygopro.CardPosition.FACEDOWN_ATTACK;
        showCardModal(cardStore.inner[1]);
        window.__sent = [];
        void selectCard(getUIContainer(), {
          cancelable: true,
          min: 1,
          max: 1,
          cards: [
            { code: messageCode, location: target.location, response: 7 },
          ],
        });
      },
      { liveCode, messageCode },
    );
    await expect(page.getByTestId("field-selection")).toBeVisible();
    await card(page, "a").click();
    await expect(detail).toHaveAttribute("data-card-code", String(messageCode));
    await expect(card(page, "a")).toHaveAttribute(
      "data-card-code",
      String(liveCode),
    );
    if (liveCode === 0)
      await expect(
        card(page, "a").getByTestId("duel-set-card-preview"),
      ).toHaveCount(0);
    await page.getByTestId("field-selection-submit").click();
    expect((await sent(page)).at(-1).slice(2)).toEqual([1, 1, 7]);
  }
});

test("known set backrow cards follow the Neos animation setting regardless of system motion", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { fetchCard, ygopro } = await import("/src/api/index.ts");
    const { genCard } = await import("/src/service/utils/genCard.ts");
    const { SZONE, MZONE, EXTRA } = ygopro.CardZone;
    const { FACEDOWN_ATTACK, FACEUP_ATTACK, FACEDOWN_DEFENSE } =
      ygopro.CardPosition;
    cardStore.inner = [
      ["set-me", 0, SZONE, 1, 1000001, FACEDOWN_ATTACK],
      ["set-op", 1, SZONE, 1, 1000002, FACEDOWN_ATTACK],
      ["unknown-op", 1, SZONE, 2, 0, FACEDOWN_ATTACK],
      ["faceup", 0, SZONE, 3, 1000001, FACEUP_ATTACK],
      ["monster", 0, MZONE, 0, 1000001, FACEDOWN_DEFENSE],
      ["extra", 0, EXTRA, 0, 1000001, FACEDOWN_DEFENSE],
    ].map(([uuid, controller, zone, sequence, code, position]) =>
      genCard({
        ...window.__make(uuid, sequence, controller, zone),
        code,
        meta: fetchCard(code),
        location: new ygopro.CardLocation({
          controller,
          zone,
          sequence,
          position,
        }),
      }),
    );
  });
  const previews = page.getByTestId("duel-set-card-preview");
  const preview = card(page, "set-me").getByTestId("duel-set-card-preview");
  await expect(previews).toHaveCount(2);
  const sampleFade = () =>
    preview.evaluate((node) => {
      const animation = node.getAnimations()[0];
      animation.pause();
      return [0, 1570, 3140].map((time) => {
        animation.currentTime = time;
        const { opacity, filter } = getComputedStyle(node);
        return { opacity: Number(opacity), filter };
      });
    });
  const fadeFrames = [
    { opacity: 0.5, filter: "brightness(0.5)" },
    { opacity: 0.9, filter: "brightness(0.9)" },
    { opacity: 0.5, filter: "brightness(0.5)" },
  ];
  expect(await sampleFade()).toEqual(fadeFrames);
  await expect(preview).toHaveCSS("pointer-events", "none");
  await page.evaluate(async () => {
    const { settingStore } = await import("/src/stores/settingStore/index.ts");
    settingStore.animation.enabled = false;
  });
  await expect(preview).toHaveCSS("animation-name", "none");
  await expect(preview).toHaveCSS("opacity", "0.7");
  await expect(preview).toHaveCSS("filter", "brightness(0.7)");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(preview).toHaveCSS("animation-name", "none");
  await page.evaluate(async () => {
    const { settingStore } = await import("/src/stores/settingStore/index.ts");
    settingStore.animation.enabled = true;
  });
  await expect(page.locator("html")).toHaveAttribute(
    "data-neos-animation",
    "enabled",
  );
  await expect(preview).not.toHaveCSS("animation-name", "none", {
    timeout: 1500,
  });
  expect(await sampleFade()).toEqual(fadeFrames);
  await page.evaluate(async () => {
    const { settingStore } = await import("/src/stores/settingStore/index.ts");
    settingStore.saveAnimationConfig({ enabled: false });
  });
  await expect(preview).toHaveCSS("animation-name", "none");
  await expect(preview).toHaveCSS("opacity", "0.7");
  await expect(preview).toHaveCSS("filter", "brightness(0.7)");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(preview).toHaveCSS("animation-name", "none");
  await page.evaluate(async () => {
    const { settingStore } = await import("/src/stores/settingStore/index.ts");
    settingStore.saveAnimationConfig({ enabled: true });
  });
  await expect(preview).not.toHaveCSS("animation-name", "none");
  await page.evaluate(async () => {
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: posChange } = await import(
      "/src/service/duel/posChange.ts"
    );
    const { ygopro } = await import("/src/api/index.ts");
    const { cardStore } = await import("/src/stores/index.ts");
    await posChange(getUIContainer(), {
      card_info: {
        controller: 0,
        location: ygopro.CardZone.SZONE,
        sequence: 1,
      },
      prev_position: ygopro.CardPosition.FACEDOWN_ATTACK,
      cur_position: ygopro.CardPosition.FACEUP_ATTACK,
      code: 1000001,
    });
    cardStore.inner.find((c) => c.uuid === "set-op").code = 0;
  });
  await expect(previews).toHaveCount(0);
});

test("opening and answering a field prompt skips covered deck cards", async ({
  page,
}) => {
  await trackCardRenders(page);
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    for (let i = 0; i < 35; i++) {
      cardStore.inner.push(
        window.__make(`pile-${i}`, i, 0, ygopro.CardZone.DECK),
      );
    }
  });
  await expect(page.getByTestId("duel-stack-surface")).toHaveCount(32);
  await page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    window.__cardRenders = {};
  });
  await choose(page, "card", { ids: ["a", "b"] });
  await card(page, "b").click();
  await expect(card(page, "b")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("field-selection-submit").click();
  await expect(page.getByTestId("field-selection")).toHaveCount(0);
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 1, 1]);
  const renders = await page.evaluate(() => window.__cardRenders);
  expect(renders.b).toBeGreaterThan(0);
  for (let i = 0; i < 32; i++) expect(renders[`pile-${i}`] ?? 0).toBe(0);

  // The same card must subscribe to the next prompt when it enters the hand.
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const drawn = cardStore.inner.find((item) => item.uuid === "pile-31")!;
    drawn.location.zone = ygopro.CardZone.HAND;
    drawn.location.sequence = 0;
  });
  await choose(page, "card", { ids: ["pile-31", "a"] });
  const drawn = card(page, "pile-31");
  await expect(drawn).toHaveAttribute("role", "button");
  await drawn.press("Enter");
  await expect(drawn).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("field-selection-submit").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 1, 0]);
});

test("field card selection replaces a single choice, collects multiple choices and offers other zones alongside the board", async ({
  page,
}, info) => {
  await setup(page);
  await choose(page, "card", { ids: ["a", "b"] });
  await expect(page.getByTestId("field-selection")).toBeVisible();
  await expect(modal(page)).toHaveCount(0);
  await card(page, "a").click();
  await card(page, "b").click();
  await expect(card(page, "a")).toHaveAttribute("data-card-selected", "false");
  await expect(card(page, "b")).toHaveAttribute("data-card-selected", "true");
  await card(page, "c").click();
  expect(await sent(page)).toEqual([]);
  await page.getByTestId("field-selection-submit").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 1, 1]);
  await expect(card(page, "b")).toHaveAttribute("data-card-selected", "false");
  await choose(page, "card", { ids: ["a", "b", "c"], min: 2, max: 2 });
  await card(page, "a").click();
  await expect(page.getByTestId("field-selection-submit")).toBeDisabled();
  await card(page, "b").click();
  await expect(card(page, "c")).toHaveAttribute(
    "data-card-selectable",
    "false",
  );
  await expect(page.getByTestId("field-selection-submit")).toBeEnabled();
  await page.screenshot({ path: info.outputPath("field-selection.png") });
  await page.getByTestId("field-selection-submit").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 2, 0, 1]);
  await choose(page, "card", { ids: ["a", "b"] });
  await page.getByTestId("field-selection-cancel").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 255, 255, 255, 255]);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    cardStore.inner[1].location.zone = ygopro.CardZone.HAND;
  });
  await choose(page, "card", { ids: ["a", "b"] });
  const field = page.getByTestId("field-selection");
  await expect(field).toBeVisible();
  const handChoice = card(page, "b");
  await expect(field.getByTestId("field-selection-choices")).toHaveCount(0);
  await expect(modal(page)).toHaveCount(0);
  await expect(handChoice).toHaveAttribute("data-card-selectable", "true");
  await handChoice.click();
  await expect(handChoice).toHaveAttribute("aria-pressed", "true");
  await card(page, "a").click();
  await expect(handChoice).toHaveAttribute("aria-pressed", "false");
  await handChoice.focus();
  await page.keyboard.press("Enter");
  await expect(handChoice).toHaveAttribute("aria-pressed", "true");
  await expect(field.getByTestId("field-selection-progress")).toHaveText(
    "1 / 1",
  );
  await page.screenshot({ path: info.outputPath("mixed-hand-selection.png") });
  await expect(card(page, "a")).toHaveAttribute("data-card-selectable", "true");
  await field.getByTestId("field-selection-submit").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 1, 1]);
});

for (const touch of [false, true]) {
  test.describe(
    touch ? "phone direct choices" : "desktop direct choices",
    () => {
      test.use({ hasTouch: touch, isMobile: touch });
      test("hands alone or with monsters and spells stay directly selectable", async ({
        page,
      }, info) => {
        await page.setViewportSize(
          touch ? { width: 390, height: 762 } : { width: 1440, height: 900 },
        );
        await setup(page);
        await page.evaluate(async () => {
          const { cardStore } = await import("/src/stores/index.ts");
          const { ygopro } = await import("/src/api/index.ts");
          const { HAND, SZONE } = ygopro.CardZone;
          cardStore.inner.push(
            window.__make("h0", 0, 0, HAND),
            window.__make("h1", 1, 0, HAND),
            window.__make("spell", 1, 0, SZONE),
          );
        });
        const panel = page.getByTestId("field-selection");
        const pick = async (id: string) =>
          touch ? card(page, id).tap() : card(page, id).click();
        for (const ids of [
          ["h0", "h1"],
          ["h0", "c", "spell", "h1"],
        ]) {
          await choose(page, "card", { ids });
          await expect(panel).toBeVisible();
          await expect(modal(page)).toHaveCount(0);
          await expect(
            panel.getByTestId("field-selection-choices"),
          ).toHaveCount(0);
          for (const id of ids) {
            await expect(card(page, id)).toHaveAttribute(
              "data-card-selectable",
              "true",
            );
            await pick(id);
            await expect(card(page, id)).toHaveAttribute(
              "aria-pressed",
              "true",
            );
            await expect(
              panel.getByTestId("field-selection-progress"),
            ).toHaveText("1 / 1");
          }
          await expect(card(page, "h0")).toHaveAttribute(
            "data-card-selected",
            "false",
          );
          await page.screenshot({
            path: info.outputPath("direct-" + ids.length + ".png"),
          });
          await panel.getByTestId("field-selection-submit").click();
          expect((await sent(page))[0].slice(3)).toEqual([1, ids.length - 1]);
          await expect(card(page, "h1")).toHaveAttribute(
            "data-card-selected",
            "false",
          );
        }
      });
    },
  );
}

test("a narrow desktop keeps the middle hand card clickable with a direct or collapsed prompt", async ({
  page,
}) => {
  await page.setViewportSize({ width: 720, height: 480 });
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore, matStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    matStore.chainCards = [{ code: 1000001, controller: 0, solved: false }];
    for (let i = 0; i < 5; i++)
      cardStore.inner.push(window.__make("h" + i, i, 0, ygopro.CardZone.HAND));
    cardStore.inner.push(window.__make("grave", 0, 0, ygopro.CardZone.GRAVE));
  });
  const field = page.getByTestId("field-selection");
  for (const mixed of [false, true]) {
    await choose(page, "card", {
      ids: mixed ? ["c", "h2", "grave"] : ["c", "h2"],
      cancelable: false,
    });
    if (mixed) await field.getByTestId("field-selection-toggle").click();
    await expect(field.getByTestId("field-selection-choices")).toHaveCount(0);
    await card(page, "h2").click();
    await expect(card(page, "h2")).toHaveAttribute("aria-pressed", "true");
    await field.getByTestId("field-selection-submit").click();
    expect((await sent(page))[0].slice(3)).toEqual([1, 1]);
  }
});

for (const touch of [false, true]) {
  test.describe(touch ? "touch with mouse" : "desktop mouse", () => {
    test.use({ hasTouch: touch, isMobile: touch });
    test("a double click on a partial pile card submits that card once", async ({
      page,
    }) => {
      await page.setViewportSize(
        touch ? { width: 844, height: 390 } : { width: 1440, height: 900 },
      );
      const index = touch ? 3 : 5;
      await setup(page);
      const ids = await page.evaluate(async () => {
        const { cardStore } = await import("/src/stores/index.ts");
        const { ygopro } = await import("/src/api/index.ts");
        const cards = Array.from({ length: 13 }, (_, i) =>
          window.__make("pile" + i, i, 0, ygopro.CardZone.GRAVE),
        );
        cardStore.inner.push(...cards);
        return cards.map((c) => c.uuid);
      });
      await choose(page, "card", { ids });
      const partial = page.getByTestId("duel-select-card-option").nth(index);
      await expect(partial).toBeInViewport();
      await expect(partial).not.toBeInViewport({ ratio: 1 });
      const box = (await partial.boundingBox())!;
      // Use a fixed screen coordinate. Locator clicks can scroll the button first.
      await page.mouse.dblclick(box.x + 8, box.y + 24, { delay: 80 });
      await expect.poll(() => sent(page)).toHaveLength(1);
      expect((await sent(page))[0].slice(3)).toEqual([1, index]);
    });
  });
}

test("a targeted mandatory pile card retains both its target and lock", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const required = window.__make("must", 0, 0, ygopro.CardZone.GRAVE);
    required.targeted = true;
    cardStore.inner.push(
      required,
      window.__make("other", 1, 0, ygopro.CardZone.GRAVE),
    );
  });
  await choose(page, "sum", {
    ids: ["other"],
    must: ["must"],
    values: [{ level1: 1 }],
    level_sum: 2,
  });
  const required = page.getByTestId("duel-select-card-mandatory-option");
  await expect(required.locator('[data-icon="lock"]')).toBeVisible();
  await expect(required.locator('img[src$="targeted.png"]')).toBeVisible();
});

test("non-chain same-slot options without descriptions stay numbered", async ({
  page,
}) => {
  await setup(page);
  await choose(page, "card", { ids: ["a", "a"] });
  await card(page, "a").click();
  const choices = page.getByTestId("duel-select-card-option");
  await expect(choices).toHaveText(["效果 1", "效果 2"]);
  await choices.last().click();
  await page.getByTestId("field-selection-submit").click();
  expect((await sent(page))[0].slice(3)).toEqual([1, 1]);
});

test("desktop mixed gallery shows images and locations and scrolls to the last response", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1920, height: 992 });
  await setup(page);
  const ids = await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const hand = window.__make("h", 0, 0, ygopro.CardZone.HAND);
    const grave = Array.from({ length: 11 }, (_, i) =>
      window.__make("g" + i, i, 0, ygopro.CardZone.GRAVE),
    );
    cardStore.inner.push(hand, ...grave);
    return ["c", hand.uuid, ...grave.map((c) => c.uuid)];
  });
  await choose(page, "card", { ids });
  const panel = page.getByTestId("field-selection");
  const row = panel.getByTestId("field-selection-choices");
  const buttons = row.getByRole("button");
  await expect(buttons).toHaveCount(13);
  await expect(buttons.locator("img")).toHaveCount(13);
  await expect(buttons.nth(1)).toHaveText("我方手牌 1");
  await expect(buttons.last()).toHaveText("我方墓地 11");
  await expect(panel.getByTestId("field-selection-scroll-track")).toBeVisible();
  await expect(buttons.nth(5)).toBeInViewport();
  await expect(buttons.nth(5)).not.toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath("desktop-mixed.png") });
  await row.hover();
  await page.mouse.wheel(0, 1200);
  await expect(buttons.last()).toBeInViewport({ ratio: 1 });
  await expect(panel.getByTestId("field-selection-progress")).toHaveText(
    "0 / 1",
  );
  await buttons.last().click();
  await expect(
    buttons.last().getByTestId("duel-select-card-mark"),
  ).toBeVisible();
  await panel.getByTestId("field-selection-submit").click();
  expect((await sent(page))[0].slice(3)).toEqual([1, 12]);
});

test("mixed targets keep both same-name field copies and the grave candidate at their wire indices", async ({
  page,
}, info) => {
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore, matStore } = await import("/src/stores/index.ts");
    matStore.selfType = 2;
    const { ygopro } = await import("/src/api/index.ts");
    cardStore.inner.push(window.__make("grave", 0, 0, ygopro.CardZone.GRAVE));
  });
  const field = page.getByTestId("field-selection");
  for (const [i, id] of ["op", "grave", "c"].entries()) {
    await choose(page, "card", {
      ids: ["op", "grave", "c"],
      values: [{ response: 7 }, { response: 0 }, { response: 3 }],
    });
    await expect(field.getByTestId("duel-select-card-option")).toHaveCount(1);
    if (i === 0) {
      const actions = await collectPrivateActions(
        page,
        await observeDuel(page),
      );
      for (const [uuid, side] of [
        ["op", "我方"],
        ["c", "对方"],
      ]) {
        const choice = actions.find(
          (action) => action.selector?.includes(`data-card-uuid="${uuid}"`),
        );
        expect(choice?.llmDescription).toContain(side);
      }
    }
    await expect(field.locator("img")).toHaveCount(3);
    if (id === "grave") {
      await field.getByTestId("duel-select-card-option").click();
    } else {
      await field.getByTestId("field-selection-toggle").click();
      await card(page, id).click();
      await expect(field.getByTestId("field-selection-choices")).toBeVisible();
    }
    if (i === 0)
      await page.screenshot({ path: info.outputPath("mixed-targets.png") });
    await field.getByTestId("field-selection-submit").click();
    expect((await sent(page))[0].slice(3)).toEqual([1, [7, 0, 3][i]]);
  }
  await choose(page, "card", {
    ids: ["op", "grave", "c"],
    values: [{ response: 7 }, { response: 0 }, { response: 3 }],
  });
  await expect(field.getByTestId("field-selection-choices")).toBeVisible();
  const actions = await collectPrivateActions(page, await observeDuel(page));
  const physical = actions.find(
    (action) => action.selector?.includes('data-card-uuid="op"'),
  );
  await executePrivateAction(page, physical!, {
    dryRun: false,
    actionTimeoutMs: 3000,
  } as Parameters<typeof executePrivateAction>[2]);
  expect((await sent(page))[0].slice(3)).toEqual([1, 7]);
  await choose(page, "unselect", {
    ids: ["c"],
    selected: ["grave"],
    finishable: true,
  });
  await field.getByRole("button", { name: /可撤销/ }).click();
  expect((await sent(page))[0].slice(3)).toEqual([1, 1]);
});

async function offerSameSlotEffects(
  page: Page,
  ids: string[],
  responses: number[] = [],
  description?: number,
) {
  await page.evaluate(
    async ({ ids, responses, description }) => {
      const { ygopro } = await import("/src/api/index.ts");
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { cardStore, matStore, ChainSetting } = await import(
        "/src/stores/index.ts"
      );
      const { default: chain } = await import(
        "/src/service/duel/selectChain.ts"
      );
      matStore.chainSetting = ChainSetting.CHAIN_AVAILABLE;
      if (ids.includes("grave"))
        cardStore.inner.push(
          window.__make("grave", 0, 0, ygopro.CardZone.GRAVE),
        );
      if (ids.includes("grave2"))
        cardStore.inner.push(
          window.__make("grave2", 0, 1, ygopro.CardZone.GRAVE),
        );
      const candidates = ids.map((id, i) => {
        const card = cardStore.inner.find((c) => c.uuid === id);
        return {
          code: card.code,
          location: card.location,
          response: responses[i] ?? i,
          forced: true,
          effect_description: description,
        };
      });
      void chain(getUIContainer(), { chains: candidates, special_count: 0 });
    },
    { ids, responses, description },
  );
}

test("same-slot hand effects with identical descriptions keep distinct accessible names", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    cardStore.inner.push(window.__make("hand", 0, 0, ygopro.CardZone.HAND));
  });
  await offerSameSlotEffects(page, ["hand", "hand"], [5, 8], 505);
  await card(page, "hand").click();
  const effects = page.getByTestId("duel-select-card-option");
  await expect(effects).toHaveCount(2);
  const actions = await collectPrivateActions(page, await observeDuel(page));
  for (const [i, response] of [5, 8].entries()) {
    const label = `效果 ${i + 1} · 请选择要返回手卡的卡`;
    await expect(effects.nth(i)).toHaveAccessibleName(label);
    const action = actions.find((entry) =>
      entry.selector?.includes(`data-card-response="${response}"`),
    );
    expect(action?.llmDescription).toContain(label);
  }
  await effects.last().click();
  await page.getByTestId("field-selection-submit").click();
  expect((await sent(page))[0].slice(3)).toEqual([8, 0, 0, 0]);
});

test("same-slot chain effects keep their individual response when switching between field copies", async ({
  page,
}) => {
  await setup(page);
  await offerSameSlotEffects(page, ["b", "a", "b"], [5, 2, 8]);
  const field = page.getByTestId("field-selection");
  const submit = field.getByTestId("field-selection-submit");
  await expect(field.getByTestId("field-selection-cancel")).toHaveCount(0);
  await card(page, "a").click();
  await expect(submit).toBeEnabled();
  await card(page, "b").click();
  await expect(submit).toBeDisabled();
  const observation = await observeDuel(page);
  const actions = await collectPrivateActions(page, observation);
  const effect = actions.find(
    (action) =>
      action.kind === "select_card" &&
      action.selector?.includes('data-card-response="8"'),
  );
  expect(effect).toBeDefined();
  await executePrivateAction(page, effect!, {
    dryRun: false,
    actionTimeoutMs: 3000,
  } as Parameters<typeof executePrivateAction>[2]);
  expect((await sent(page))[0].slice(3)).toEqual([8, 0, 0, 0]);
});

test("same-slot effects in a pile retain their numbers and responses in both pickers", async ({
  page,
}) => {
  await setup(page);
  for (const [i, other] of ["grave2", "a"].entries()) {
    await offerSameSlotEffects(page, ["grave", other, "grave"], [5, 2, 8]);
    const row = page.getByTestId("field-selection-choices");
    const first = row.locator('[data-card-response="5"]');
    const second = row.locator('[data-card-response="8"]');
    await expect(first).toContainText("效果 1");
    await expect(second).toContainText("效果 2");
    await expect(second).toHaveAccessibleName(/效果 2.*我方墓地 1/);
    await second.click();
    await page
      .getByTestId(i ? "field-selection-submit" : "duel-select-card-submit")
      .click();
    expect((await sent(page))[i].slice(3)).toEqual([8, 0, 0, 0]);
  }
});

test("the Agent selects the intended card in a densely overlapping hand", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    for (let i = 0; i < 21; i++)
      cardStore.inner.push(window.__make("h" + i, i, 0, ygopro.CardZone.HAND));
  });
  await choose(page, "card", { ids: ["h10", "h11"] });
  await expect(card(page, "h10")).toHaveAttribute("role", "button");
  const actions = await collectPrivateActions(page, await observeDuel(page));
  const target = actions.find((action) =>
    action.selector?.includes('data-card-uuid="h10"'),
  );
  expect(target).toBeDefined();
  await executePrivateAction(page, target!, {
    dryRun: false,
    actionTimeoutMs: 3000,
  } as Parameters<typeof executePrivateAction>[2]);
  expect((await sent(page))[0].slice(3)).toEqual([1, 0]);
});

test("one incremental Agent click cannot confirm the next prompt", async ({
  page,
}) => {
  await setup(page);
  await choose(page, "unselect", { ids: ["a", "b"] });
  await expect(page.getByTestId("field-selection")).toBeVisible();
  await page.evaluate(async () => {
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { displaySelectActionsModal } = await import(
      "/src/ui/Duel/Message/SelectActionsModal/index.tsx"
    );
    const ws = getUIContainer().conn.ws;
    const send = ws.send.bind(ws);
    ws.send = (data) => {
      send(data);
      ws.send = send;
      queueMicrotask(() => {
        void displaySelectActionsModal({
          min: 1,
          max: 1,
          selectables: [
            {
              meta: { id: 1000001, data: {}, text: { name: "下次选择" } },
              response: 5,
            },
          ],
        });
      });
    };
  });
  const actions = await collectPrivateActions(page, await observeDuel(page));
  const candidate = actions.find(
    (action) => action.selector?.includes('data-card-uuid="b"'),
  )!;
  await executePrivateAction(page, candidate, {
    dryRun: false,
    actionTimeoutMs: 3000,
  } as Parameters<typeof executePrivateAction>[2]);
  await expect(page.getByTestId("duel-select-card-submit")).toBeEnabled();
  expect((await sent(page)).map((bytes) => bytes.slice(3))).toEqual([[1, 1]]);
});

test("counter payment removes only the clicked copy and keeps server order", async ({
  page,
}, info) => {
  await setup(page);
  await page.evaluate(async () => {
    for (const seq of [0, 1]) await window.__wire([101, 1, 0, 0, 4, seq, 1, 0]);
    // The right copy is the server's first candidate.
    void window.__wire([
      22,
      0,
      1,
      0,
      1,
      0,
      2,
      ...[1, 0].flatMap((seq) => [0, 0, 0, 0, 0, 4, seq, 1, 0]),
    ]);
  });
  const field = page.getByTestId("field-counter");
  const submit = field.getByRole("button", { name: /确\s*认/ });
  await expect(submit).toBeDisabled();
  await card(page, "a").click();
  await card(page, "b").click();
  const quantity = field.getByRole("spinbutton");
  await quantity.fill("0");
  await quantity.press("Tab");
  await expect(submit).toBeDisabled();
  await quantity.fill("1");
  await quantity.press("Tab");
  await expect(card(page, "a")).toHaveAttribute("data-card-selected", "false");
  await page.screenshot({ path: info.outputPath("counter-payment.png") });
  await submit.click();
  const counts = (await sent(page))[0].slice(3);
  expect(counts).toEqual([1, 0, 0, 0]);
  await page.evaluate(async (counts) => {
    for (const [i, seq] of [1, 0].entries()) {
      if (counts[i * 2])
        await window.__wire([102, 1, 0, 0, 4, seq, counts[i * 2], 0]);
    }
  }, counts);
  await expect(card(page, "b").getByTestId("field-card-counter")).toHaveCount(
    0,
  );
  await expect(card(page, "a").getByTestId("field-card-counter")).toHaveText(
    "1",
  );
});

test("incremental material selection cancels and finishes from the bottom tips", async ({
  page,
}, info) => {
  await setup(page);
  await expect(
    page
      .getByTestId("duel-toolbar")
      .getByRole("button", { name: "取消选择", exact: true }),
  ).toHaveCount(0);
  await page.evaluate(async () => {
    const { matStore } = await import("/src/stores/index.ts");
    matStore.hint.esSelectHint = "请选择融合素材";
  });
  await choose(page, "unselect", { ids: ["a", "b", "c"], min: 3, max: 3 });
  await expect(page.getByTestId("field-selection")).toContainText(
    "请选择融合素材",
  );
  await expect(page.getByTestId("field-selection-cancel")).toBeEnabled();
  await expect(page.getByTestId("field-selection-submit")).toHaveCount(0);
  await card(page, "a").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 1, 0]);
  await expect(page.getByTestId("field-selection")).not.toBeVisible();

  await choose(page, "unselect", {
    ids: ["b", "c"],
    selected: ["a"],
    min: 3,
    max: 3,
  });
  await expect(card(page, "a")).toHaveAttribute("data-card-selected", "true");
  await expect(page.getByTestId("field-selection-progress")).toHaveText("1 张");
  await page.screenshot({
    path: info.outputPath("incremental-selection-tips.png"),
  });
  await page.getByTestId("field-selection-cancel").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 255, 255, 255, 255]);
  await expect(card(page, "a")).toHaveAttribute("data-card-selected", "false");
  await expect(card(page, "b")).toHaveAttribute(
    "data-card-selectable",
    "false",
  );
  await expect(page.getByTestId("field-selection")).not.toBeVisible();

  await choose(page, "unselect", { ids: ["a", "b"], cancelable: false });
  await expect(page.getByTestId("field-selection")).toBeVisible();
  await expect(page.getByTestId("field-selection-cancel")).toHaveCount(0);
  await expect(page.getByTestId("field-selection-submit")).toHaveCount(0);
  expect(await sent(page)).toEqual([]);

  await choose(page, "unselect", {
    ids: ["b", "c"],
    selected: ["a"],
    finishable: true,
    cancelable: true,
    min: 1,
    max: 3,
  });
  await expect(page.getByTestId("field-selection-cancel")).toHaveCount(0);
  await expect(page.getByTestId("field-selection-submit")).toHaveText(
    "完成选择",
  );
  await page.getByTestId("field-selection-submit").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 255, 255, 255, 255]);
  await expect(page.getByTestId("field-selection")).not.toBeVisible();

  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    cardStore.inner[0].location.zone = ygopro.CardZone.GRAVE;
  });
  await choose(page, "unselect", { ids: ["a"] });
  await expect(modal(page)).toBeVisible();
  await expect(page.getByTestId("field-selection")).not.toBeVisible();
  await page.locator('[data-testid="duel-select-card-cancel"]:visible').click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 255, 255, 255, 255]);
});

test("Zoroa field-first targeting preserves cancellation and then offers graveyard targets", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    cardStore.inner.push(
      window.__make("grave-target", 0, 0, ygopro.CardZone.GRAVE),
    );
    window.__selectTarget = async (cancelable, ids) => {
      const cards = ids.map((id) => cardStore.inner.find((c) => c.uuid === id));
      const bytes = [15, 0, Number(cancelable), 1, 1, cards.length];
      for (const card of cards) {
        const code = new Uint8Array(4);
        new DataView(code.buffer).setUint32(0, card.code, true);
        bytes.push(
          ...code,
          card.location.controller,
          card.location.zone === ygopro.CardZone.GRAVE ? 0x10 : 0x04,
          card.location.sequence,
          1,
        );
      }
      await window.__wire(bytes);
    };
  });

  // 37260677 的①效果先发可取消的场上选择，取消后才发完整候选。
  await page.evaluate(() => window.__selectTarget(true, ["op"]));
  await expect(page.getByTestId("field-selection-cancel")).toBeVisible({
    timeout: 3000,
  });
  expect(await sent(page)).toEqual([]);
  await page.getByTestId("field-selection-cancel").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 255, 255, 255, 255]);
  await page.evaluate(() =>
    window.__selectTarget(false, ["op", "grave-target"]),
  );
  const field = page.getByTestId("field-selection");
  await expect(field).toBeVisible();
  await field
    .locator('[data-testid="duel-select-card-option"][data-card-zone="GRAVE"]')
    .click();
  await field.getByTestId("field-selection-submit").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 1, 1]);

  // 普通的不可取消单候选仍然可以自动提交。
  await page.evaluate(async () => {
    window.__sent = [];
    await window.__selectTarget(false, ["op"]);
  });
  await expect.poll(() => sent(page)).toEqual([[3, 0, 1, 1, 0]]);
  await expect(page.getByTestId("field-selection")).not.toBeVisible();
});

test("tribute contributions, mixed sum values, mandatory cards and minimal overflow use protocol rules", async ({
  page,
}) => {
  await setup(page);
  await choose(page, "tribute", {
    ids: ["a", "b", "c"],
    min: 2,
    max: 2,
    values: [{ level: 2 }, { level: 1 }, { level: 1 }],
  });
  await card(page, "b").click();
  await expect(page.getByTestId("field-selection-submit")).toBeDisabled();
  await card(page, "b").click();
  await card(page, "a").click();
  await expect(page.getByTestId("field-selection-submit")).toBeEnabled();
  await page.getByTestId("field-selection-submit").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 1, 0]);
  await choose(page, "tribute", {
    ids: ["a", "b"],
    min: 2,
    max: 2,
    values: [{ level: 2 }, { level: 1 }],
  });
  await page.getByTestId("field-selection-cancel").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 255, 255, 255, 255]);
  await choose(page, "sum", {
    ids: ["a", "b", "d"],
    must: ["c"],
    min: 2,
    max: 2,
    level_sum: 8,
    values: [
      { level1: 2, level2: 4 },
      { level1: 3, level2: 5 },
      { level1: 9, level2: 9 },
    ],
  });
  await expect(card(page, "c")).toHaveAttribute("data-card-selected", "true");
  await expect(card(page, "d")).toHaveAttribute(
    "data-card-selectable",
    "false",
  );
  await card(page, "c").click();
  await expect(card(page, "c")).toHaveAttribute("data-card-selected", "true");
  await card(page, "a").click();
  await card(page, "b").click();
  await expect(page.getByTestId("field-selection-submit")).toBeEnabled();
  await page.getByTestId("field-selection-submit").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 3, 0, 0, 1]);
  await choose(page, "sum", {
    ids: ["a", "b", "c"],
    min: 0,
    max: 0,
    overflow: 1,
    level_sum: 8,
    values: [{ level1: 5 }, { level1: 4 }, { level1: 1 }],
  });
  await card(page, "a").click();
  await card(page, "b").click();
  await expect(page.getByTestId("field-selection-submit")).toBeEnabled();
  await expect(card(page, "c")).toHaveAttribute(
    "data-card-selectable",
    "false",
  );
  await card(page, "c").click();
  await page.getByTestId("field-selection-submit").click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 2, 0, 1]);
  // The modal must accept the same mixed-level combination.
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    for (const c of cardStore.inner) c.location.zone = ygopro.CardZone.GRAVE;
  });
  await choose(page, "sum", {
    ids: ["a", "b"],
    min: 2,
    max: 2,
    level_sum: 7,
    values: [
      { level1: 2, level2: 4 },
      { level1: 3, level2: 5 },
    ],
  });
  await expect(modal(page)).toBeVisible();
  await modal(page).getByTestId("duel-select-card-option").nth(0).click();
  await modal(page).getByTestId("duel-select-card-option").nth(1).click();
  await page.locator('[data-testid="duel-select-card-submit"]:visible').click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 2, 0, 1]);
});

test("overlay candidates keep their identity and can be unselected without binding the host", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const { default: handler } = await import(
      "/src/service/duel/selectUnselectCard.ts"
    );
    const { getUIContainer } = await import("/src/container/compat.ts");
    const material = window.__make("material", 0);
    material.code = 89631139;
    material.meta.id = 89631139;
    material.location = new ygopro.CardLocation({
      controller: 0,
      zone: ygopro.CardZone.MZONE,
      sequence: 0,
      is_overlay: true,
      overlay_sequence: 0,
    });
    cardStore.inner.push(material);
    window.__found = cardStore.find(material.location)?.uuid;
    void handler(getUIContainer(), {
      finishable: true,
      cancelable: true,
      min: 1,
      max: 2,
      selectable_cards: [],
      selected_cards: [{ code: 0, location: material.location, response: 4 }],
    });
  });
  expect(await page.evaluate(() => window.__found)).toBe("material");
  await expect(card(page, "a")).toHaveAttribute("data-card-selected", "false");
  const option = modal(page).getByTestId("duel-select-card-option");
  await expect(option).toHaveAttribute("data-card-code", "89631139");
  await expect(option.locator(".neos-choice")).toHaveCSS(
    "border-top-color",
    "rgb(115, 225, 255)",
  );
  await option.click();
  await page.locator('[data-testid="duel-select-card-submit"]:visible').click();
  expect((await sent(page)).at(-1).slice(2)).toEqual([1, 1, 4]);
});

test("field markers use live queries and Link highlights respect both players and shared extra zones", async ({
  page,
}, info) => {
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const { TYPE_LINK, TYPE_PENDULUM, TYPE_SPELL } = await import(
      "/src/common.ts"
    );
    const link = cardStore.inner.find((c) => c.uuid === "c");
    link.meta.data.type = 1 | TYPE_LINK;
    link.meta.data.linkMarkers = 64 | 256 | 8 | 32;
    link.meta.data.link = 4;
    const opponent = window.__make("op-link", 5, 1);
    opponent.meta.data.type = 1 | TYPE_LINK;
    opponent.meta.data.linkMarkers = 1 | 2 | 4;
    const left = window.__make("scale-left", 0, 0, ygopro.CardZone.SZONE);
    left.meta.data = { type: TYPE_SPELL | TYPE_PENDULUM, lscale: 2, rscale: 8 };
    left.originalData = { ...left.meta.data };
    const right = window.__make("scale-right", 4, 0, ygopro.CardZone.SZONE);
    right.meta.data = {
      type: TYPE_SPELL | TYPE_PENDULUM,
      lscale: 2,
      rscale: 8,
    };
    right.originalData = { ...right.meta.data };
    const spell = window.__make("spell", 1, 0, ygopro.CardZone.SZONE);
    spell.meta.data.type = TYPE_SPELL;
    cardStore.inner.push(left, right, spell, opponent);
    await window.__query(0, 8, 0, 0x200000, [0]);
    await window.__query(0, 8, 4, 0x400000, [10]);
    await window.__query(0, 4, 0, 0x8 | 0x40 | 0x80, [1 | 0x1000, 16, 2]);
    await window.__query(0, 4, 2, 0x800000, [4, 64 | 256 | 8 | 32]);
  });
  await expect(
    card(page, "scale-left").getByTestId("field-card-scale"),
  ).toHaveText("0");
  await expect(
    card(page, "scale-left").getByTestId("field-card-scale"),
  ).toHaveAttribute("data-change", "down");
  await expect(
    card(page, "scale-right").getByTestId("field-card-scale"),
  ).toHaveText("10");
  await expect(
    card(page, "scale-right").getByTestId("field-card-scale"),
  ).toHaveAttribute("data-change", "up");
  await expect(card(page, "a").getByTestId("field-card-tuner")).toHaveAttribute(
    "data-changed",
    "true",
  );
  await expect(
    card(page, "a").getByTestId("field-card-attribute"),
  ).toHaveAttribute("data-changed", "true");
  await expect(card(page, "a").getByTestId("field-card-race")).toHaveAttribute(
    "data-race",
    "2",
  );
  await expect(
    card(page, "c").getByTestId("field-card-link-arrows").locator("path"),
  ).toHaveCount(4);
  await card(page, "c").hover();
  for (const seq of [1, 3, 5, 6])
    await expect(
      page.locator(
        `[data-testid="duel-zone"][data-zone="MZONE"][data-controller="0"][data-sequence="${seq}"]`,
      ),
    ).toHaveAttribute("data-linked", "true");
  await card(page, "op-link").hover();
  for (const seq of [0, 1, 2])
    await expect(
      page.locator(
        `[data-testid="duel-zone"][data-zone="MZONE"][data-controller="1"][data-sequence="${seq}"]`,
      ),
    ).toHaveAttribute("data-linked", "true");
  await page.evaluate(() =>
    window.__query(1, 4, 5, 0x800000, [3, 64 | 128 | 256]),
  );
  for (const seq of [2, 3, 4])
    await expect(
      page.locator(
        `[data-testid="duel-zone"][data-zone="MZONE"][data-controller="0"][data-sequence="${seq}"]`,
      ),
    ).toHaveAttribute("data-linked", "true");
  for (const [type, kind] of [
    [2, "spell"],
    [4, "trap"],
    [2 | 0x10000, "quickplay"],
    [2 | 0x20000, "continuous"],
    [2 | 0x40000, "equip"],
    [2 | 0x80000, "field"],
    [4 | 0x100000, "counter-trap"],
    [2 | 0x80, "ritual"],
  ]) {
    await page.evaluate((type) => window.__query(0, 8, 1, 8, [type]), type);
    await expect(
      card(page, "spell").getByTestId("field-card-spell-type"),
    ).toHaveAttribute("data-kind", kind);
  }
  await page.screenshot({ path: info.outputPath("field-markers.png") });
  await page.emulateMedia({ forcedColors: "active" });
  const attribute = card(page, "a").getByTestId("field-card-attribute");
  const changedColor = await attribute.evaluate(
    (element) => getComputedStyle(element).color,
  );
  await page.evaluate(() =>
    window.__query(0, 4, 0, 0x8 | 0x40 | 0x80, [1, 1, 1]),
  );
  await expect(card(page, "a").getByTestId("field-card-race")).toHaveCount(0);
  await expect(card(page, "a").getByTestId("field-card-tuner")).toHaveCount(0);
  await expect(attribute).toHaveAttribute("data-changed", "false");
  await expect(attribute).not.toHaveCSS("color", changedColor);
});

for (const layout of ["horizontal", "reverse", "opponent", "vertical"]) {
  test(`adjacent chain relation avoids card faces (${layout})`, async ({
    page,
  }, info) => {
    await setup(page);
    await page.evaluate(async (layout) => {
      const { cardStore, matStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      const controller = layout === "opponent" ? 1 : 0;
      const target = window.__make(
        "relation-target",
        layout === "vertical" ? 2 : 1,
        controller,
      );
      const source = window.__make(
        "relation-source",
        2,
        controller,
        layout === "vertical" ? ygopro.CardZone.SZONE : ygopro.CardZone.MZONE,
      );
      if (layout === "horizontal" || layout === "opponent")
        source.location.position = ygopro.CardPosition.FACEUP_DEFENSE;
      if (layout === "reverse")
        target.location.position = ygopro.CardPosition.FACEUP_DEFENSE;
      matStore.selfType = ygopro.StocTypeChange.SelfType.PLAYER1;
      cardStore.inner = [target, source];
      matStore.chainCards = [
        {
          code: source.code,
          controller,
          cardUuid: source.uuid,
          targets: [target.uuid],
          solved: false,
        },
      ];
    }, layout);
    await card(page, "relation-source")
      .getByTestId("field-card-chain-relation")
      .click();
    await page.mouse.move(0, 0);
    const relation = page.getByTestId("field-relation");
    await expect(relation).toHaveAttribute("data-source", "relation-source");
    await expect(relation).toHaveAttribute("data-target", "relation-target");
    const result = await relation.evaluate((node) => {
      const element = node as SVGPathElement;
      const transform = element.getScreenCTM()!;
      const cards = ["relation-source", "relation-target"].map((uuid) => ({
        uuid,
        bounds: document
          .querySelector(`[data-card-uuid="${uuid}"] [class*="img-wrap"]`)!
          .getBoundingClientRect(),
      }));
      const crossed = new Set<string>();
      const length = element.getTotalLength();
      for (let i = 0; i <= 100; ++i) {
        const point = element
          .getPointAtLength((length * i) / 100)
          .matrixTransform(transform);
        for (const { uuid, bounds } of cards) {
          if (
            point.x > bounds.left + 2 &&
            point.x < bounds.right - 2 &&
            point.y > bounds.top + 2 &&
            point.y < bounds.bottom - 2
          )
            crossed.add(uuid);
        }
      }
      return { path: element.getAttribute("d"), crossed: [...crossed] };
    });
    await page.screenshot({
      path: info.outputPath("adjacent-chain-relation.png"),
    });
    expect(result.crossed, `Relation path: ${result.path}`).toEqual([]);
  });
}

test("equipment and persistent target events draw distinct relations and clear on cancel or leaving the field", async ({
  page,
}, info) => {
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const equip = window.__make("equip", 1, 0, ygopro.CardZone.SZONE);
    equip.meta.data.type = 2 | 0x40000;
    cardStore.inner.push(equip);
    await window.__wire([93, 0, 8, 1, 1, 0, 4, 0, 1]);
    await window.__wire([96, 0, 4, 0, 1, 1, 4, 2, 1]);
  });
  // Relationship badges remain visible without inspecting either endpoint.
  const equipSource = card(page, "equip").getByTestId(
    "field-card-equip-relation",
  );
  const equipTarget = card(page, "a").getByTestId("field-card-equip-relation");
  await expect(equipSource).toBeVisible();
  await expect(equipTarget).toBeVisible();
  await expect(equipSource).toHaveAttribute("data-role", "source");
  await expect(equipTarget).toHaveAttribute("data-role", "target");
  await expect(equipSource).toHaveAttribute("data-relation-number", "1");
  await expect(equipTarget).toHaveAttribute("data-relation-number", "1");
  await expect(equipSource).toHaveAccessibleName(/装备卡.*equip → a/);
  await expect(equipTarget).toHaveAccessibleName(/被装备卡.*equip → a/);
  await expect(
    card(page, "a").getByTestId("field-card-target-relation"),
  ).toHaveAttribute("data-role", "source");
  await expect(
    card(page, "op").getByTestId("field-card-target-relation"),
  ).toHaveAttribute("data-role", "target");
  await equipTarget.click();
  await page.mouse.move(0, 0);
  await expect(page.getByTestId("field-relation")).toHaveCount(2);
  expect(await sent(page)).toEqual([]);
  // The badge pins only the relation view, without opening the card detail drawer.
  await expect(equipTarget).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.locator('[data-testid="field-relation"][data-kind="equip"]'),
  ).toHaveAttribute("data-source", "equip");
  await expect(
    page.locator('[data-testid="field-relation"][data-kind="target"]'),
  ).toHaveAttribute("data-target", "op");
  await expect(
    card(page, "a").getByTestId("field-card-equip-relation"),
  ).toBeVisible();
  await page.screenshot({ path: "/tmp/neos-field-relations.png" });
  await page.screenshot({ path: info.outputPath("field-relations.png") });
  await page.evaluate(() => window.__wire([97, 0, 4, 0, 1, 1, 4, 2, 1]));
  await expect(page.getByTestId("field-relation")).toHaveCount(1);
  await page.evaluate(() => window.__wire([95, 0, 8, 1, 1]));
  await expect(page.getByTestId("field-relation")).toHaveCount(0);
  await page.evaluate(async () => {
    // Query updates must preserve then clear relationship data as well.
    await window.__query(0, 8, 1, 0x4000, [0x01000400]);
    // A status-only packet must leave the equip relationship intact.
    await window.__query(0, 8, 1, 0x80000, [0]);
    await window.__query(0, 4, 0, 0x8000, [1, 0x01020401]);
  });
  await expect(page.getByTestId("field-relation")).toHaveCount(2);
  await page.evaluate(() => window.__query(0, 4, 0, 0x8000, [0]));
  await expect(page.getByTestId("field-relation")).toHaveCount(1);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: move } = await import("/src/service/duel/move.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const source = cardStore.inner.find((c) => c.uuid === "a");
    await move(getUIContainer(), {
      code: source.code,
      from: source.location,
      to: new ygopro.CardLocation({
        controller: 1,
        zone: ygopro.CardZone.MZONE,
        sequence: 1,
        position: ygopro.CardPosition.FACEUP_ATTACK,
      }),
      reason: 0,
    });
    cardStore.inner.push(window.__make("replacement", 0));
  });
  await card(page, "equip").hover();
  await expect(page.getByTestId("field-relation")).toHaveAttribute(
    "data-target",
    "a",
  );
  await expect(
    card(page, "replacement").getByTestId("field-card-equip-relation"),
  ).toHaveCount(0);
  await page.evaluate(async () => {
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: posChange } = await import(
      "/src/service/duel/posChange.ts"
    );
    const { ygopro } = await import("/src/api/index.ts");
    const base = {
      card_info: {
        controller: 1,
        location: ygopro.CardZone.MZONE,
        sequence: 1,
      },
    };
    await posChange(getUIContainer(), {
      ...base,
      cur_position: ygopro.CardPosition.FACEDOWN_DEFENSE,
    });
    await posChange(getUIContainer(), {
      ...base,
      cur_position: ygopro.CardPosition.FACEUP_ATTACK,
    });
  });
  await expect(page.getByTestId("field-relation")).toHaveCount(0);
  await page.evaluate(() => window.__wire([93, 0, 8, 1, 1, 1, 4, 1, 1]));
  await expect(page.getByTestId("field-relation")).toHaveCount(1);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: move } = await import("/src/service/duel/move.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const source = cardStore.inner.find((c) => c.uuid === "a");
    await move(getUIContainer(), {
      code: source.code,
      from: source.location,
      to: new ygopro.CardLocation({
        controller: 0,
        zone: ygopro.CardZone.GRAVE,
        sequence: 0,
        position: ygopro.CardPosition.FACEUP_ATTACK,
      }),
      reason: 0,
    });
  });
  await expect(
    card(page, "equip").getByTestId("field-card-equip-relation"),
  ).toHaveCount(0);
  await expect(page.getByTestId("field-relation")).toHaveCount(0);
});

test("disconnect clears field selection without submitting and phase banners no longer duplicate top messages", async ({
  page,
}) => {
  await setup(page);
  await choose(page, "card", { ids: ["a", "b"] });
  await card(page, "a").click();
  await page.evaluate(async () => {
    const { resetDuelDialogs } = await import("/src/stores/duelDialogs.ts");
    resetDuelDialogs(true);
  });
  await expect(page.getByTestId("field-selection")).not.toBeVisible();
  await expect(card(page, "a")).toHaveAttribute("data-card-selected", "false");
  expect(await sent(page)).toEqual([]);
  await page.evaluate(async () => {
    const { default: handle } = await import("/src/service/duel/newPhase.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { ygopro } = await import("/src/api/index.ts");
    void handle(getUIContainer(), {
      phase_type: ygopro.StocGameMessage.MsgNewPhase.PhaseType.DRAW,
    });
  });
  await expect(page.getByTestId("duel-phase-banner")).toHaveAttribute(
    "data-phase",
    "DP",
  );
  await expect(page.locator(".neos-message-notice")).toHaveCount(0);
});

test("xyz materials stay attached to their own host without temporary field flights", async ({
  page,
}) => {
  await page.route("**/*.webp", (route) =>
    route.fulfill({
      path: "neos-assets/card_back.webp",
      contentType: "image/webp",
    }),
  );
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const { eventbus, Task } = await import("/src/infra/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: move } = await import("/src/service/duel/move.ts");
    const { REASON_MATERIAL } = await import("/src/common.ts");
    cardStore.inner.push(window.__make("xyz", 8, 0, ygopro.CardZone.EXTRA));
    cardStore.inner.push(
      window.__make("other-xyz", 9, 0, ygopro.CardZone.EXTRA),
    );
    window.__moves = [];
    eventbus.on(Task.Move, ({ args }) => window.__moves.push(args[0]));
    window.__move = async (
      id,
      zone,
      sequence,
      overlayIndex = null,
      controller = 0,
    ) => {
      const target = cardStore.inner.find((c) => c.uuid === id);
      const message = {
        code: target.code,
        from: new ygopro.CardLocation({
          zone: target.location.zone,
          controller: target.location.controller,
          sequence: target.location.sequence,
          position: target.location.position,
          is_overlay: target.location.is_overlay,
          overlay_sequence: target.location.overlay_sequence,
        }),
        to: new ygopro.CardLocation({
          zone: ygopro.CardZone[zone],
          controller,
          sequence,
          is_overlay: overlayIndex !== null,
          overlay_sequence: overlayIndex ?? 0,
          position: ygopro.CardPosition.FACEUP_ATTACK,
        }),
        reason: overlayIndex === null ? 0 : REASON_MATERIAL | 0x200000,
      };
      await move(getUIContainer(), message);
      return {
        zone: ygopro.CardZone[message.to.zone],
        sequence: message.to.sequence,
      };
    };
  });
  await expect(card(page, "xyz")).toBeVisible();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__move("a", "EXTRA", 8, 0))).toEqual({
    zone: "EXTRA",
    sequence: 8,
  });
  await expect(card(page, "a")).toBeHidden();
  await page.evaluate(() => window.__move("b", "EXTRA", 8, 1));
  await page.evaluate(() => window.__move("c", "EXTRA", 9, 0));
  // An unrelated monster moving first must not consume pending materials.
  await page.evaluate(() => window.__move("d", "MZONE", 5));
  await expect(card(page, "a")).toHaveAttribute("data-card-zone", "EXTRA");
  await expect(card(page, "c")).toHaveAttribute("data-card-sequence", "9");
  await page.evaluate(async () => {
    const { settingStore } = await import("/src/stores/settingStore/index.ts");
    settingStore.animation.speed = 0;
    window.__moves = [];
    window.__summon = window.__move("xyz", "MZONE", 2);
  });
  await expect(card(page, "a")).toHaveAttribute(
    "data-card-overlay-animation",
    "summon",
  );
  await expect(card(page, "a")).toBeVisible();
  await expect(card(page, "b")).toHaveAttribute(
    "data-card-overlay-animation",
    "summon",
  );
  await expect(card(page, "a")).toHaveCSS("pointer-events", "none");
  await page.screenshot({ path: "/tmp/neos-xyz-insert.png" });
  await page.evaluate(() => window.__summon);
  expect(await page.evaluate(() => window.__moves.slice().sort())).toEqual([
    "a",
    "b",
    "xyz",
  ]);
  for (const id of ["a", "b"]) {
    await expect(card(page, id)).toHaveAttribute("data-card-zone", "MZONE");
    await expect(card(page, id)).toHaveAttribute("data-card-sequence", "2");
    await expect(card(page, id)).toBeHidden();
  }
  // Removing a host from Extra also reindexes the other host and its materials.
  await expect(card(page, "other-xyz")).toHaveAttribute(
    "data-card-sequence",
    "8",
  );
  await expect(card(page, "c")).toHaveAttribute("data-card-zone", "EXTRA");
  await expect(card(page, "c")).toHaveAttribute("data-card-sequence", "8");
  await page.evaluate(() => window.__move("other-xyz", "MZONE", 3));
  await expect(card(page, "c")).toHaveAttribute("data-card-sequence", "3");
  const materialTransform = await card(page, "b").evaluate(
    (el) => el.style.transform,
  );
  await page.waitForTimeout(350);
  expect(await card(page, "b").evaluate((el) => el.style.transform)).toBe(
    materialTransform,
  );
  // Detaching restores the card face, removes only that material and closes the index gap.
  await page.evaluate(() => window.__move("a", "GRAVE", 0));
  await expect(card(page, "a")).toBeVisible();
  await expect(card(page, "a")).toHaveAttribute(
    "data-card-is-overlay",
    "false",
  );
  await expect(card(page, "b")).toHaveAttribute(
    "data-card-overlay-sequence",
    "0",
  );
  await page.evaluate(async () => {
    window.__moves = [];
    const { eventbus, Task } = await import("/src/infra/index.ts");
    window.__overlayAnimations = [];
    eventbus.on(Task.Move, ({ args }) => {
      if (args[1]?.overlayAnimation)
        window.__overlayAnimations.push(args[1].overlayAnimation);
    });
    await window.__move("xyz", "MZONE", 4, null, 1);
  });
  expect(await page.evaluate(() => window.__overlayAnimations)).toEqual([]);
  await expect(card(page, "b")).toHaveAttribute("data-card-controller", "1");
  await expect(card(page, "b")).toHaveAttribute("data-card-sequence", "4");
  await expect(card(page, "c")).toHaveAttribute("data-card-controller", "0");
  await page.evaluate(() => window.__move("xyz", "GRAVE", 1));
  await expect(card(page, "b")).toBeHidden();
  await page.evaluate(() => window.__move("b", "GRAVE", 2));
  await expect(card(page, "b")).toBeVisible();
  // Adding material to a monster already on the field travels directly to that host.
  await page.evaluate(() => {
    window.__attach = window.__move("a", "MZONE", 3, 1);
  });
  await expect(card(page, "a")).toHaveAttribute(
    "data-card-overlay-animation",
    "attach",
  );
  await expect(card(page, "a")).toBeVisible();
  await page.evaluate(() => window.__attach);
  await expect(card(page, "a")).toBeHidden();
  // 关闭动画仍完成区域变更，不阻塞消息队列。
  await page.evaluate(async () => {
    const { settingStore } = await import("/src/stores/settingStore/index.ts");
    settingStore.saveAnimationConfig({ enabled: false });
  });
  await page.evaluate(() => window.__move("b", "MZONE", 3, 2));
  await expect(card(page, "b")).toHaveAttribute(
    "data-card-overlay-animation",
    "none",
  );
  await expect(card(page, "b")).toBeHidden();
});

test("overlay transfer during an xyz upgrade preserves source addresses until each move", async ({
  page,
}) => {
  await setup(page);
  const result = await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: move } = await import("/src/service/duel/move.ts");
    const { REASON_MATERIAL } = await import("/src/common.ts");
    const { MZONE, EXTRA } = ygopro.CardZone;
    const loc = (zone, sequence, overlayIndex = null) =>
      new ygopro.CardLocation({
        controller: 0,
        zone,
        sequence,
        position: ygopro.CardPosition.FACEUP_ATTACK,
        is_overlay: overlayIndex !== null,
        overlay_sequence: overlayIndex ?? 0,
      });
    const a = cardStore.inner.find((c) => c.uuid === "a");
    const b = cardStore.inner.find((c) => c.uuid === "b");
    b.location = loc(MZONE, 0, 0);
    const send = (from, to) =>
      move(getUIContainer(), {
        code: a.code,
        from,
        to,
        reason: REASON_MATERIAL | 0x200000,
      });
    await send(loc(MZONE, 0), loc(EXTRA, 8, 0));
    const oldMaterialLocation = {
      zone: b.location.zone,
      sequence: b.location.sequence,
    };
    // The server still addresses the old material by the previous host's field location.
    await send(loc(MZONE, 0, 0), loc(EXTRA, 8, 1));
    return {
      oldZone: oldMaterialLocation.zone,
      expectedOldZone: MZONE,
      oldSequence: oldMaterialLocation.sequence,
      host: {
        zone: a.location.zone,
        overlay_sequence: a.location.overlay_sequence,
      },
      material: {
        zone: b.location.zone,
        sequence: b.location.sequence,
        overlay_sequence: b.location.overlay_sequence,
      },
      expectedZone: EXTRA,
    };
  });
  expect(result.oldZone).toBe(result.expectedOldZone);
  expect(result.oldSequence).toBe(0);
  expect(result.host.zone).toBe(result.expectedZone);
  expect(result.material.zone).toBe(result.expectedZone);
  expect(result.material.sequence).toBe(8);
  expect(result.host.overlay_sequence).toBe(0);
  expect(result.material.overlay_sequence).toBe(1);
  await expect(card(page, "a")).toBeHidden();
  await expect(card(page, "b")).toBeHidden();
});

test("generic FACEUP equipment and continuous targets stay visible across wire queries and position changes", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const equip = window.__make("faceup-equip", 0, 0, ygopro.CardZone.GRAVE);
    equip.meta.data.type = equip.originalData.type = 2 | 0x40000;
    const continuous = window.__make(
      "faceup-continuous",
      2,
      0,
      ygopro.CardZone.SZONE,
    );
    continuous.meta.data.type = continuous.originalData.type = 2 | 0x20000;
    continuous.location.position = ygopro.CardPosition.FACEUP;
    cardStore.inner.push(equip, continuous);
  });
  await expect(card(page, "faceup-equip")).toBeVisible();
  await page.waitForTimeout(400);
  await page.evaluate(async () => {
    // Real equipment messages use POS_FACEUP (0x05), not only POS_FACEUP_ATTACK (0x01).
    const code = new Uint8Array(4);
    new DataView(code.buffer).setUint32(0, 46986414, true);
    await window.__wire([50, ...code, 0, 16, 0, 1, 0, 8, 1, 5, 0, 0, 0, 0]);
    await window.__wire([93, 0, 8, 1, 5, 0, 4, 0, 1]);
    await window.__wire([96, 0, 8, 2, 5, 0, 8, 1, 5]);
  });
  const equip = card(page, "faceup-equip");
  await expect(equip).toHaveAttribute("data-card-position", "FACEUP");
  await expect(equip.getByTestId("field-card-spell-type")).toHaveAttribute(
    "data-kind",
    "equip",
  );
  await expect(equip.getByTestId("field-card-equip-relation")).toBeVisible();
  await expect(
    card(page, "a").getByTestId("field-card-equip-relation"),
  ).toBeVisible();
  await expect(equip.getByTestId("field-card-target-relation")).toHaveAttribute(
    "data-role",
    "target",
  );
  await expect(
    card(page, "faceup-continuous").getByTestId("field-card-target-relation"),
  ).toHaveAttribute("data-role", "source");
  await equip.getByTestId("field-card-equip-relation").click();
  await expect(page.getByTestId("field-relation")).toHaveCount(2);
  // Query position updates must not treat the generic face-up state as a face-down reset.
  await page.evaluate(async () => {
    await window.__query(0, 8, 1, 2, [0x01010800]);
    await window.__query(0, 8, 1, 2, [0x05010800]);
  });
  await expect(equip.getByTestId("field-card-equip-relation")).toBeVisible();
  await expect(equip.getByTestId("field-card-target-relation")).toBeVisible();
  await page.evaluate(async () => {
    const { default: posChange } = await import(
      "/src/service/duel/posChange.ts"
    );
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const card_info = {
      controller: 0,
      location: ygopro.CardZone.SZONE,
      sequence: 1,
    };
    await posChange(getUIContainer(), {
      card_info,
      cur_position: ygopro.CardPosition.FACEUP_ATTACK,
    });
    await posChange(getUIContainer(), {
      card_info,
      cur_position: ygopro.CardPosition.FACEUP,
    });
  });
  await expect(page.getByTestId("field-relation")).toHaveCount(2);
  await page.evaluate(() => window.__query(0, 8, 1, 2, [0x08010800]));
  await expect(equip.getByTestId("field-card-info")).toHaveCount(0);
  await expect(
    card(page, "a").getByTestId("field-card-equip-relation"),
  ).toHaveCount(0);
  await expect(
    card(page, "faceup-continuous").getByTestId("field-card-target-relation"),
  ).toHaveCount(0);
  await expect(page.getByTestId("field-relation")).toHaveCount(0);
});

for (const { label, hasTouch, isMobile, width, height } of [
  {
    label: "desktop mouse",
    hasTouch: false,
    isMobile: false,
    width: 1440,
    height: 900,
  },
  {
    label: "desktop touch",
    hasTouch: true,
    isMobile: false,
    width: 1440,
    height: 900,
  },
  {
    label: "landscape phone",
    hasTouch: true,
    isMobile: true,
    width: 844,
    height: 330,
  },
]) {
  test.describe(label, () => {
    test.use({ hasTouch, isMobile, viewport: { width, height } });

    test("positions and submits zone and return-to-hand prompts", async ({
      page,
    }, info) => {
      await setup(page);
      const interact = hasTouch ? "tap" : "click";
      // HINT_SELECTMSG with a card code supplies the zone hint before SELECT_PLACE.
      await page.evaluate(async () => {
        const code = [65, 66, 15, 0]; // 1000001, 原卡名 in the fixture database.
        await window.__wire([2, 3, 0, ...code]);
        await window.__wire([18, 0, 1, 255, 252, 255, 255]); // Two empty spell/trap zones.
      });
      const position = page.getByText("请选择『原卡名』的位置");
      await expect(position).toBeInViewport({ ratio: 1 });
      const zoneHint = (await position.boundingBox())!;
      if (!isMobile) {
        expect(
          Math.abs(zoneHint.x + zoneHint.width / 2 - width / 2),
        ).toBeLessThan(20);
        expect(zoneHint.y).toBeLessThan(height / 4);
      }
      await page.screenshot({ path: info.outputPath("zone.png") });
      await page
        .locator(
          '[data-testid="duel-zone"][data-zone="SZONE"][data-sequence="0"][data-place-selectable="true"]',
        )
        [interact]();
      expect((await sent(page)).at(-1).slice(2)).toEqual([1, 0, 8, 0]);

      await page.evaluate(() => window.__wire([2, 3, 0, 249, 1, 0, 0])); // HINTMSG_RTOHAND (505)
      await choose(page, "card", { ids: ["b", "c"], cancelable: false });
      const selection = page.getByTestId("field-selection");
      const count = selection.getByTestId("field-selection-progress");
      const submit = selection.getByTestId("field-selection-submit");
      await expect(selection.getByText("请选择要返回手卡的卡")).toBeInViewport({
        ratio: 1,
      });
      await expect(count).toHaveText("0 / 1");
      await expect(submit).toBeDisabled();
      const bar = (await selection.boundingBox())!;
      if (!isMobile) {
        expect(Math.abs(bar.x + bar.width / 2 - width / 2)).toBeLessThan(2);
        expect(bar.y).toBeGreaterThan(height / 2);
      }
      await page.screenshot({ path: info.outputPath("selection.png") });
      await card(page, "c")[interact]();
      await expect(count).toHaveText("1 / 1");
      await expect(submit).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: info.outputPath("selected.png") });
      if (hasTouch && !isMobile) {
        // Move the open selection through the breakpoint and back without losing its target.
        for (const h of [600, 601, height]) {
          await page.setViewportSize({ width, height: h });
          await expect
            .poll(() =>
              page
                .locator("html")
                .evaluate((el) => el.hasAttribute("data-duel-landscape")),
            )
            .toBe(h === 600);
          await expect(count).toHaveText("1 / 1");
        }
      }
      await submit[interact]();
      await expect(selection).toBeHidden();
      expect((await sent(page)).at(-1).slice(2)).toEqual([1, 1, 1]);
    });
  });
}

test.describe("landscape touch board", () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [width, height, rotate] of [
    [844, 330, false],
    [1024, 680, true],
    [932, 385, true],
  ] as const) {
    test(`taps hand, field targets and phase at ${width}×${height}`, async ({
      page,
    }, info) => {
      await page.setViewportSize(
        rotate ? { width: height, height: width } : { width, height },
      );
      await setup(page);
      await page.evaluate(async (width) => {
        const { cardStore, matStore } = await import("/src/stores/index.ts");
        const { ygopro } = await import("/src/api/index.ts");
        matStore.turnCount = 1;
        matStore.phase.currentPhase =
          ygopro.StocGameMessage.MsgNewPhase.PhaseType.MAIN1;
        matStore.initInfo.me.life = 8000;
        matStore.initInfo.op.life = 8000;
        for (let i = 0; i < (width === 932 ? 12 : 5); i++) {
          cardStore.inner.push(
            window.__make("hand" + i, i, 0, ygopro.CardZone.HAND),
            window.__make("back" + i, i, 1, ygopro.CardZone.HAND),
          );
        }
      }, width);
      if (rotate) await page.setViewportSize({ width, height });
      const compact = height <= 600;
      await expect
        .poll(() =>
          page
            .locator("html")
            .evaluate((el) => el.hasAttribute("data-duel-landscape")),
        )
        .toBe(compact);
      await page.evaluate(async () => {
        const { chatStore } = await import("/src/stores/index.ts");
        chatStore.sender = 8;
        chatStore.message = "对局提示";
      });
      const notice = page
        .locator(".neos-notification-notice")
        .filter({ hasText: "对局提示" });
      await expect(notice).toBeVisible();
      if (compact) {
        const rail = await page.locator(".duel-right-rail").boundingBox();
        const noticeBox = await notice.boundingBox();
        expect(noticeBox!.x).toBeGreaterThanOrEqual(rail!.x - 1);
        expect(noticeBox!.width).toBeLessThanOrEqual(rail!.width + 1);
      } else {
        await expect(notice).toBeInViewport({ ratio: 1 });
      }
      for (const left of [true, false]) {
        // Exercise both asymmetric safe rectangles even on a rectangular host screen.
        await page.evaluate((left) => {
          const style = document.documentElement.style;
          style.setProperty("--duel-safe-left", left ? "47px" : "6px");
          style.setProperty("--duel-safe-right", left ? "6px" : "47px");
          style.setProperty("--duel-safe-bottom", "21px");
        }, left);
        await page.setViewportSize({
          width,
          height: left ? height : height + 40,
        });
        await expect
          .poll(() =>
            page.evaluate(() => {
              const safe = document.body.getBoundingClientRect();
              return Array.from(
                document.querySelectorAll(
                  '[data-testid="duel-card"],[data-testid="duel-player-life"],[data-testid="duel-phase-select"],[data-testid="duel-toolbar"]',
                ),
              ).every((node) => {
                const r = node.getBoundingClientRect();
                return (
                  r.left >= safe.left - 1 &&
                  r.right <= safe.right + 1 &&
                  r.top >= safe.top - 1 &&
                  r.bottom <= safe.bottom + 1
                );
              });
            }),
          )
          .toBe(true);
        await choose(page, "card", { ids: ["a", "e", "op"], min: 2, max: 2 });
        await card(page, "a").tap();
        await card(page, "op").tap();
        await page.getByTestId("field-selection-submit").tap();
        expect((await sent(page)).at(-1).slice(2)).toEqual([1, 2, 0, 2]);
        await choose(page, "card", { ids: ["a", "e"] });
        await page.getByTestId("field-selection-cancel").tap();
        expect((await sent(page)).at(-1).slice(2)).toEqual([
          1, 255, 255, 255, 255,
        ]);
      }
      await page.evaluate(async () => {
        const bytes = new Uint8Array(4);
        new DataView(bytes.buffer).setUint32(0, 46986414, true);
        await window.__wire([
          11,
          0,
          1,
          ...bytes,
          0,
          2,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          1,
          0,
        ]);
      });
      await card(page, "hand0").tap();
      await page.getByTestId("duel-action-summon").tap();
      expect((await sent(page)).at(-1).slice(3)).toEqual([0, 0, 0, 0]);
      await page.evaluate(() =>
        window.__wire([11, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0]),
      );
      await page.screenshot({ path: info.outputPath("touch-board.png") });
      if (compact) {
        await page.getByRole("button", { name: "操作历史" }).tap();
        await expect(
          page.locator(".duel-history .neos-drawer-close"),
        ).toBeVisible();
      }
      await page.getByTestId("duel-phase-select").tap();
      await page.getByTestId("duel-phase-end").tap();
      expect((await sent(page)).at(-1).slice(3)).toEqual([7, 0, 0, 0]);
      expect(
        await page.evaluate(() => [window.scrollX, window.scrollY]),
      ).toEqual([0, 0]);
    });
  }
});

test.describe("small touch duels", () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const [width, height] of [
    [390, 797],
    [320, 480],
  ]) {
    test(`portrait field stays still during inspection and decisions at ${width}×${height}`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height });
      await setup(page);
      await page.evaluate(async () => {
        const { cardStore } = await import("/src/stores/index.ts");
        cardStore.inner[0].meta.text = { name: "短卡", desc: "抽一张卡。" };
        cardStore.inner[1].meta.text = {
          name: "长名称的效果怪兽".repeat(5),
          desc:
            "①：" +
            "自己场上有怪兽存在的场合才能发动。".repeat(15) +
            "②：回复生命值。",
        };
      });

      const zone = page.locator(
        '[data-testid="duel-zone"][data-zone="SZONE"][data-controller="0"][data-sequence="0"]',
      );
      // Observe every frame, including the two frames between a portal resize
      // and a possible viewport update. A final bounding box misses rebounds.
      const original = (await zone.boundingBox())!;
      const stop = await zone.evaluateHandle((slot) => {
        const bounds = (selector: string) =>
          document.querySelector(selector)!.getBoundingClientRect();
        const frames: number[][] = [];
        const sample = () => {
          const field = bounds(".duel-mat-plane");
          const rect = slot.getBoundingClientRect();
          frames.push([
            field.top,
            field.bottom,
            rect.y + rect.height / 2,
            bounds('[data-testid="duel-phase-select"]').y,
            bounds('[data-testid="duel-toolbar"]').y,
            bounds('[data-testid="duel-player-life"]').y,
          ]);
          frame = requestAnimationFrame(sample);
        };
        let frame: number;
        sample();
        return () => {
          cancelAnimationFrame(frame);
          return frames;
        };
      });
      const name = page.getByTestId("duel-card-name");
      const detail = page.getByTestId("duel-card-detail");
      await card(page, "a").tap();
      await expect(name).toContainText("短卡");
      const art = detail.locator("img").first();
      await expect(art).toBeInViewport({ ratio: 1 });
      const effect = (await detail.getByText("抽一张卡。").boundingBox())!;
      const image = (await art.boundingBox())!;
      expect(effect.x + effect.width).toBeLessThan(image.x);
      expect(effect.y).toBeLessThan(image.y + image.height);
      await card(page, "b").tap();
      await expect(name).toContainText("长名称");
      const lastLine = detail.getByText("回复生命值。", { exact: true });
      await lastLine.scrollIntoViewIfNeeded();
      await expect(lastLine).toBeInViewport({ ratio: 1 });
      await expect(art).toBeInViewport({ ratio: 1 });
      await card(page, "a").tap();
      await expect(detail).toContainText("抽一张卡。");

      await page.evaluate(async () => {
        const { matStore } = await import("/src/stores/index.ts");
        matStore.hint.esSelectHint = "请选择要返回手卡的卡。".repeat(16);
      });
      await choose(page, "card", { ids: ["a", "b", "c"], min: 2, max: 2 });
      const progress = page.getByTestId("field-selection-progress");
      await expect(progress).toHaveText("0 / 2");
      const hint = page
        .getByTestId("field-selection")
        .getByText(/请选择要返回/);
      const scrollToEnd = (node: HTMLElement) => {
        node.scrollTop = node.scrollHeight;
        return node.scrollTop;
      };
      expect(await hint.evaluate(scrollToEnd)).toBeGreaterThan(0);
      const submit = page.getByTestId("field-selection-submit");
      await expect(submit).toBeInViewport({ ratio: 1 });
      const button = await submit.boundingBox();
      await card(page, "a").tap();
      await expect(progress).toHaveText("1 / 2");
      await card(page, "c").tap();
      await expect(progress).toHaveText("2 / 2");
      expect(await submit.boundingBox()).toEqual(button);
      await submit.tap();
      await expect(progress).toBeHidden();
      expect((await sent(page)).at(-1).slice(3)).toEqual([2, 0, 2]);

      await page.evaluate(async () => {
        const { displayYesNoModal } = await import(
          "/src/ui/Duel/Message/index.ts"
        );
        void displayYesNoModal(
          "是否发动这张卡的效果？".repeat(16),
          false,
          1000001,
        );
      });
      const prompt = page.getByTestId("duel-selection-prompt");
      await expect(prompt).toBeVisible();
      expect(await prompt.evaluate(scrollToEnd)).toBeGreaterThan(0);
      await page.getByTestId("duel-yesno-yes").tap();
      await expect(prompt).toBeHidden();
      expect((await sent(page)).at(-1).slice(3)).toEqual([1, 0, 0, 0]);

      await page.evaluate(() => window.__wire([18, 0, 1, 255, 252, 255, 255]));
      await expect(zone).toHaveAttribute("data-place-selectable", "true");
      await page.touchscreen.tap(
        original.x + original.width / 2,
        original.y + original.height / 2,
      );
      expect((await sent(page)).at(-1).slice(3)).toEqual([0, 8, 0]);
      const samples = await stop.evaluate((finish) => finish());
      await info.attach("field-coordinates.json", {
        body: JSON.stringify(samples),
        contentType: "application/json",
      });
      for (const column of samples[0].keys()) {
        const values = samples.map((sample) => sample[column]);
        expect(Math.max(...values) - Math.min(...values)).toBeLessThan(0.1);
      }
    });
  }

  test("a notification during a choice leaves both hands, the field and links tappable", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 480 });
    await setup(page);
    await page.evaluate(async () => {
      const { matStore, cardStore, chatStore } = await import(
        "/src/stores/index.ts"
      );
      const { ygopro } = await import("/src/api/index.ts");
      const { displaySelectActionsModal } = await import(
        "/src/ui/Duel/Message/index.ts"
      );
      const { HAND, EXTRA } = ygopro.CardZone;
      const hands = [
        window.__make("mine", 0, 0, HAND),
        window.__make("theirs", 0, 1, HAND),
      ];
      cardStore.inner.push(...hands, window.__make("extra", 0, 0, EXTRA));
      matStore.chainCards = [{ code: 1000001, controller: 1, solved: false }];
      void displaySelectActionsModal({
        min: 1,
        max: 1,
        selectables: hands.map((card, response) => ({ ...card, response })),
      });
      chatStore.sender = 8;
      chatStore.message = "正在确认发动条件，请稍候。";
    });
    const notice = page.locator(".neos-notification-notice");
    await expect(
      notice.locator(".neos-notification-notice-description"),
    ).toBeInViewport({ ratio: 0.95 });
    const close = notice.locator(".neos-notification-notice-close");
    await expect(close).toBeInViewport({ ratio: 0.95 });
    for (const id of ["a", "b", "c", "d", "e", "mine", "theirs"]) {
      const target = card(page, id);
      await expect
        .poll(async () => (await target.boundingBox())?.height)
        .toBeGreaterThan(20);
      await target.tap({ trial: true });
    }
    await close.tap();
    await expect(notice).toBeHidden();
    await page.getByTestId("duel-chain-card").tap();
    await expect(page.getByTestId("duel-card-detail")).toBeVisible();
    await page.getByTestId("duel-select-card-option").last().tap();
    await page.setViewportSize({ width: 568, height: 240 });
    await expect(page.locator("html")).toHaveAttribute(
      "data-duel-landscape",
      "",
    );
    await card(page, "extra").tap();
    await page.getByTestId("duel-card-list-entry").last().tap();
    await page.locator(".duel-inspection-list .neos-drawer-close").tap();
    await page.getByTestId("duel-select-card-submit").tap();
    expect((await sent(page))[0].slice(3)).toEqual([1, 1]);
  });

  test("portrait player hints leave deck choices and confirmation in place", async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 320, height: 480 });
    await setup(page);
    await page.evaluate(async () => {
      const { ygopro } = await import("/src/api/index.ts");
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { default: selectCard } = await import(
        "/src/service/duel/selectCard.ts"
      );
      void selectCard(getUIContainer(), {
        cancelable: true,
        min: 1,
        max: 1,
        cards: [0, 1].map((response) => ({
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
    const submit = page.getByTestId("duel-select-card-submit");
    const first = page.getByTestId("duel-select-card-option").first();
    await expect(first).toBeVisible();
    const original = (await submit.boundingBox())!;
    await page.evaluate(async () => {
      const { matStore } = await import("/src/stores/index.ts");
      matStore.playerHints[1] = { 1211: 1, 1295: 1 };
    });
    await expect(page.getByTestId("duel-player-hint")).toHaveCount(2);
    await first.tap();
    await expect(page.getByTestId("duel-select-card-cancel")).toBeInViewport({
      ratio: 1,
    });
    await expect(page.getByTestId("duel-select-card-progress")).toBeInViewport({
      ratio: 1,
    });
    await expect(page.getByTestId("duel-select-card-mark")).toBeInViewport({
      ratio: 0.95,
    });
    await expect(submit).toBeInViewport({ ratio: 1 });
    expect(await submit.boundingBox()).toEqual(original);
    await page.screenshot({ path: info.outputPath("player-hints.png") });
    await page.touchscreen.tap(
      original.x + original.width / 2,
      original.y + original.height / 2,
    );
    expect((await sent(page))[0].slice(3)).toEqual([1, 0]);
  });

  test("live toolbar fits beside a chain throughout a field choice", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await setup(page, { diagnostics: true });
    await page.evaluate(async () => {
      const { cardStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      cardStore.inner.push(window.__make("hand", 0, 0, ygopro.CardZone.HAND));
    });
    await choose(page, "card", { ids: ["c", "hand"], cancelable: false });
    await page.evaluate(async () => {
      const { matStore } = await import("/src/stores/index.ts");
      matStore.chainCards = [{ code: 1000001, controller: 0, solved: false }];
    });
    await expect(card(page, "c")).toHaveAttribute(
      "data-card-selectable",
      "true",
    );
    await card(page, "c").tap();
    await expect(card(page, "c")).toHaveAttribute("data-card-selected", "true");
    const toolbar = page.getByTestId("duel-toolbar");
    const link = page.getByTestId("duel-chain-card");
    const submit = page.getByTestId("field-selection-submit");
    const progress = page.getByTestId("field-selection-progress");
    const checkTools = async () => {
      // tap() scrolls clipped controls into view. Check the whole row first.
      await expect(toolbar).toContainText("诊断编号");
      const buttons = toolbar.getByRole("button");
      await expect(buttons).toHaveCount(4);
      for (const button of await buttons.all())
        await expect(button).toBeInViewport({ ratio: 1 });
      expect(
        await toolbar.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBe(0);
    };
    const sizes = new Map<number, number>();
    for (const [width, height] of [
      [375, 667],
      [320, 568],
      [390, 664],
      [390, 844],
      [844, 390],
      [375, 667],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(page.locator("html")).toHaveAttribute(
        width > height ? "data-duel-landscape" : "data-duel-portrait",
        "",
      );
      await checkTools();
      if (width < height) {
        const chain = (await page
          .getByTestId("duel-chain-cards")
          .boundingBox())!;
        const tools = (await toolbar.boundingBox())!;
        const chat = (await toolbar
          .getByRole("button", { name: "聊天室" })
          .boundingBox())!;
        const confirm = (await submit.boundingBox())!;
        expect(chain.y).toBeCloseTo(tools.y, 1);
        expect(chain.height).toBeCloseTo(tools.height, 1);
        expect(chain.x + chain.width).toBeLessThanOrEqual(tools.x);
        expect(chat.height).toBeGreaterThanOrEqual(36);
        expect(chat.width).toBeCloseTo(chat.height, 1);
        expect(confirm.height).toBeCloseTo(chat.height, 1);
        if (sizes.has(width)) expect(chat.height).toBe(sizes.get(width));
        sizes.set(width, chat.height);
      }
      await expect(link).toBeInViewport();
      await expect(progress).toHaveText("1 / 1");
      await expect(submit).toBeInViewport({ ratio: 1 });
    }
    expect(sizes.get(390)! / sizes.get(375)!).toBeCloseTo(390 / 375, 2);
    for (const [button, drawer] of [
      [toolbar.getByRole("button", { name: "操作历史" }), ".duel-history"],
      [toolbar.getByRole("button", { name: "聊天室" }), ".duel-chat"],
      [link, ".duel-inspection-detail"],
    ] as const) {
      await button.tap();
      const close = page.locator(`${drawer} .neos-drawer-close`);
      if (button === link)
        await expect(page.getByTestId("duel-card-detail")).toHaveAttribute(
          "data-card-code",
          "1000001",
        );
      await close.tap();
      await expect(close).toBeHidden();
      await expect(card(page, "c")).toHaveAttribute(
        "data-card-selected",
        "true",
      );
      await expect(progress).toHaveText("1 / 1");
      expect(await sent(page)).toEqual([]);
    }
    await submit.tap();
    await expect(submit).toBeHidden();
    expect((await sent(page)).map((packet) => packet.slice(3))).toEqual([
      [1, 0],
    ]);
    await page.evaluate(() => window.__wire([74]));
    await expect(link).toBeHidden();
    await checkTools();
  });

  test("a long diagnostic label fits the shared portrait toolbar", async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("language", "br"));
    await page.setViewportSize({ width: 375, height: 667 });
    await setup(page, { diagnostics: true });
    await page.evaluate(async () => {
      const { matStore } = await import("/src/stores/index.ts");
      matStore.chainCards = [{ code: 1000001, controller: 0, solved: false }];
    });
    await expect(page.getByTestId("duel-chain-card")).toBeInViewport();
    const toolbar = page.getByTestId("duel-toolbar");
    await expect(toolbar).toContainText("ID de diagnóstico");
    for (const button of await toolbar.getByRole("button").all())
      await expect(button).toBeInViewport({ ratio: 1 });
  });

  test("same-slot effects stay in the rail for field-only prompts and keep their numbers in a mixed picker", async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 390, height: 762 });
    await setup(page);
    const target = card(page, "b");
    const original = await target.boundingBox();
    const choices = page.getByTestId("field-selection-choices");
    const submit = page.getByTestId("field-selection-submit");
    const first = choices.locator('[data-card-response="5"]');
    const second = choices.locator('[data-card-response="8"]');
    await offerSameSlotEffects(page, ["b", "a", "b"], [5, 2, 8]);
    await target.tap();
    await expect(first).toHaveText("效果 1");
    await expect(second).toHaveText("效果 2");
    await expect(choices.locator("img")).toHaveCount(0);
    expect(await target.boundingBox()).toEqual(original);
    await first.tap();
    await submit.tap();
    expect((await sent(page))[0].slice(3)).toEqual([5, 0, 0, 0]);
    await offerSameSlotEffects(page, ["b", "grave", "b"], [5, 2, 8]);
    await expect(choices.locator("img")).toHaveCount(3);
    await expect(first).toContainText("效果 1");
    await expect(second).toContainText("效果 2");
    const labels = await choices.getByRole("button").allTextContents();
    await target.tap();
    await expect(choices.getByTestId("duel-select-card-option")).toHaveCount(3);
    expect(await choices.getByRole("button").allTextContents()).toEqual(labels);
    await second.locator("img").tap();
    await expect(second.getByTestId("duel-select-card-mark")).toBeInViewport({
      ratio: 1,
    });
    await page.screenshot({ path: info.outputPath("same-slot.png") });
    await submit.tap();
    expect((await sent(page))[1].slice(3)).toEqual([8, 0, 0, 0]);
  });

  test("a mixed field tap reveals both effects across the visible edge", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 762 });
    await setup(page);
    await offerSameSlotEffects(page, ["grave", "a", "b", "b", "d"]);
    const choices = page.getByTestId("field-selection-choices");
    const first = choices.locator('[data-card-response="2"] img');
    const second = choices.locator('[data-card-response="3"] img');
    await expect(first).toBeInViewport({ ratio: 1 });
    await expect(second).not.toBeInViewport({ ratio: 1 });
    await card(page, "b").tap();
    await expect(first).toBeInViewport({ ratio: 1 });
    await expect(second).toBeInViewport({ ratio: 1 });
    await second.tap();
    await page.getByTestId("field-selection-submit").tap();
    expect((await sent(page))[0].slice(3)).toEqual([3, 0, 0, 0]);
  });

  test("repeated same-slot taps reveal effects after scrolling or collapsing a mixed picker", async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 390, height: 762 });
    await setup(page);
    const hands = await page.evaluate(async () => {
      const { cardStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      const { SZONE, HAND } = ygopro.CardZone;
      const cards = Array.from({ length: 12 }, (_, i) =>
        window.__make("hand-" + i, i, 0, HAND),
      );
      cardStore.inner.push(
        window.__make("own", 2, 0, SZONE),
        window.__make("opposing", 2, 1, SZONE),
        ...cards,
      );
      return cards.map((c) => c.uuid);
    });
    // Both effects belong to the same card even with 12 other responses
    // in between. The second effect must still send response 13.
    await offerSameSlotEffects(page, [
      "own",
      ...hands,
      "own",
      "opposing",
      "grave",
    ]);
    const choices = page.getByTestId("field-selection-choices");
    const toggle = page.getByTestId("field-selection-toggle");
    const target = card(page, "own");
    const first = choices.locator('[data-card-response="0"]');
    const second = choices.locator('[data-card-response="13"]');
    await expect(choices.getByRole("button").nth(1)).toHaveAttribute(
      "data-card-response",
      "13",
    );
    const art = second.locator("img");
    for (let i = 0; i < 2; i++) {
      await choices.evaluate((el) => (el.scrollLeft = el.scrollWidth));
      await expect(art).not.toBeInViewport();
      await target.tap();
      await expect(first.locator("img")).toBeInViewport({ ratio: 1 });
      await expect(art).toBeInViewport({ ratio: 1 });
    }
    await page.screenshot({ path: info.outputPath("grouped-effects.png") });
    await art.tap();
    await page.setViewportSize({ width: 320, height: 480 });
    for (let i = 0; i < 2; i++) {
      await toggle.tap();
      await expect(choices).toBeHidden();
      await target.tap();
      await expect(second.getByTestId("duel-select-card-mark")).toBeInViewport({
        ratio: 1,
      });
    }
    await page.getByTestId("field-selection-submit").tap();
    expect((await sent(page))[0].slice(3)).toEqual([13, 0, 0, 0]);
  });

  test("a centered mixed picker scrolls through same-name hand cards and submits the last tap", async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 320, height: 480 });
    await setup(page);
    const hands = await page.evaluate(async () => {
      const { cardStore, matStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      const cards = Array.from({ length: 12 }, (_, i) =>
        window.__make("hand-" + i, i, 0, ygopro.CardZone.HAND),
      );
      cardStore.inner.push(
        ...cards,
        window.__make("grave", 0, 0, ygopro.CardZone.GRAVE),
      );
      matStore.hint.esSelectHint = "请选择要解放的卡";
      return cards.map((c) => c.uuid);
    });
    const target = card(page, "c");
    const original = await target.boundingBox();
    await choose(page, "card", {
      ids: [hands[0], "c", ...hands.slice(1), "grave"],
    });
    await page.evaluate(async () => {
      const { matStore } = await import("/src/stores/index.ts");
      matStore.chainCards = [{ code: 1000001, controller: 0, solved: false }];
    });
    const panel = page.getByTestId("field-selection");
    const choices = page.getByTestId("field-selection-choices");
    const submit = page.getByTestId("field-selection-submit");
    const progress = page.getByTestId("field-selection-progress");
    const hand = choices.locator('[data-card-zone="HAND"]');
    const field = choices.locator('[data-card-zone="MZONE"]');
    const centered = async () => {
      const box = (await panel.boundingBox())!;
      const { width, height } = page.viewportSize()!;
      expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(1);
      expect(Math.abs(box.y + box.height / 2 - height / 2)).toBeLessThan(1);
      expect(
        await choices.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeGreaterThan(width / 2);
      expect(
        await choices.evaluate(
          (el) =>
            new Set(
              Array.from(
                el.children,
                (item) => item.getBoundingClientRect().top,
              ),
            ).size,
        ),
      ).toBe(1);
    };
    await expect(progress).toHaveText("0 / 1");
    await expect(hand).toHaveCount(12);
    await expect(field.locator("img")).toHaveAttribute("src", /46986414/);
    await expect(submit).toBeDisabled();
    await centered();
    const button = await submit.boundingBox();
    const track = page.getByTestId("field-selection-scroll-track");
    const position = () =>
      track.evaluate((el) => {
        const thumb = el.firstElementChild!.getBoundingClientRect();
        const bar = el.getBoundingClientRect();
        return (thumb.left - bar.left) / (bar.width - thumb.width);
      });
    // The slot number must fit above the track even on a short phone.
    await expect(field).toBeInViewport({ ratio: 1 });
    await expect(track).toBeInViewport({ ratio: 1 });
    await expect.poll(position).toBeCloseTo(0);
    const next = choices.getByRole("button").nth(3).locator("img");
    await expect(next).toBeInViewport({ ratio: 0.2 });
    await expect(next).not.toBeInViewport({ ratio: 0.8 });
    await choices.evaluate(
      (el) => (el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2),
    );
    await expect.poll(position).toBeCloseTo(0.5);
    await expect(progress).toHaveText("0 / 1");
    await choices.evaluate((el) => (el.scrollLeft = 0));
    await expect.poll(position).toBeCloseTo(0);
    const art = hand.first().locator("img");
    await expect(art).toBeInViewport({ ratio: 1 });
    const rect = (await art.boundingBox())!;
    expect(rect.width).toBeGreaterThanOrEqual(60);
    await page.touchscreen.tap(
      rect.x + rect.width / 2,
      rect.y + rect.height / 2,
    );
    await expect(progress).toHaveText("1 / 1");
    await expect(
      hand.first().getByTestId("duel-select-card-mark"),
    ).toBeVisible();
    await expect(page.getByTestId("duel-card-detail")).toBeVisible();
    await expect(page.getByTestId("duel-chain-card")).toBeInViewport();
    await target.tap();
    await expect(field).toHaveAttribute("aria-pressed", "true");
    await expect(hand.first()).toHaveAttribute("aria-pressed", "false");
    await expect(progress).toHaveText("1 / 1");
    await choices.evaluate((el) => (el.scrollLeft = el.scrollWidth));
    await expect.poll(position).toBeCloseTo(1);
    await expect(hand.last().locator("img")).toBeInViewport({ ratio: 1 });
    await hand.last().tap();
    const lastMark = hand.last().getByTestId("duel-select-card-mark");
    await expect(lastMark).toBeInViewport({ ratio: 1 });
    await target.tap();
    await expect(field.getByTestId("duel-select-card-mark")).toBeInViewport({
      ratio: 1,
    });
    await expect(field.locator("img")).toBeInViewport({ ratio: 1 });
    await expect(progress).toHaveText("1 / 1");
    await choices.evaluate((el) => (el.scrollLeft = el.scrollWidth));
    await hand.last().tap();
    await expect(target).toHaveAttribute("data-card-selected", "false");
    await expect(field).toHaveAttribute("aria-pressed", "false");
    await expect(progress).toHaveText("1 / 1");
    expect(await submit.boundingBox()).toEqual(button);
    await page.screenshot({ path: info.outputPath("late-hand.png") });
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator("html")).toHaveAttribute(
      "data-duel-landscape",
      "",
    );
    await centered();
    await expect(hand.last()).toHaveAttribute("aria-pressed", "true");
    await expect(lastMark).toBeInViewport({ ratio: 1 });
    await expect(hand.last().locator("img")).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath("rotated.png") });
    await field.tap();
    await expect(target).toHaveAttribute("data-card-selected", "true");
    await target.tap();
    await expect(progress).toHaveText("0 / 1");
    await hand.last().tap();
    await page.setViewportSize({ width: 320, height: 480 });
    await expect(page.locator("html")).toHaveAttribute(
      "data-duel-portrait",
      "",
    );
    await centered();
    await expect(lastMark).toBeInViewport({ ratio: 1 });
    await expect(hand.last().locator("img")).toBeInViewport({ ratio: 1 });
    expect(await sent(page)).toEqual([]);
    await submit.tap();
    expect((await sent(page))[0].slice(3)).toEqual([1, 12]);
    await expect.poll(() => target.boundingBox()).toEqual(original);
  });

  test("portrait mixed choices keep submit in place as a check mark appears", async ({
    page,
  }) => {
    await setup(page);
    const submit = page.getByTestId("field-selection-submit");
    const toolbar = page.getByTestId("duel-toolbar");
    const link = page.getByTestId("duel-chain-cards");
    await page.evaluate(async () => {
      const { cardStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      const grave = window.__make("grave", 0, 0, ygopro.CardZone.GRAVE);
      grave.code = 1000001;
      cardStore.inner.push(grave);
    });
    for (const [width, height] of [
      [360, 560],
      [320, 480],
      [320, 780],
      [460, 780],
      [390, 797],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(page.locator("html")).toHaveAttribute(
        "data-duel-portrait",
        "",
      );
      await expect
        .poll(async () => {
          const box = (await toolbar.boundingBox())!;
          return box.y + box.height;
        })
        .toBeCloseTo(height - 8, 1);
      const originalY = (await toolbar.boundingBox())!.y;
      await choose(page, "card", { ids: ["a", "grave", "op"] });
      // choose() resets the previous chain. Check both with and without a chain.
      if (width !== 360) {
        await page.evaluate(async () => {
          const { matStore } = await import("/src/stores/index.ts");
          matStore.chainCards = [
            { code: 1000001, controller: 1, solved: false },
          ];
        });
        await expect(link).toBeInViewport({ ratio: 1 });
        const chain = (await link.boundingBox())!;
        const tools = (await toolbar.boundingBox())!;
        expect(chain.x + chain.width).toBeLessThanOrEqual(tools.x);
        expect(chain.y).toBeCloseTo(tools.y, 1);
      }
      await expect(submit).toBeInViewport({ ratio: 1 });
      const button = (await submit.boundingBox())!;
      const option = page.getByTestId("duel-select-card-option");
      await expect(
        page.getByTestId("field-selection-scroll-track"),
      ).toBeHidden();
      await expect(option).toHaveText("我方墓地 1");
      await expect(option).toHaveAccessibleName(/我方墓地 1.*原卡名/);
      const panel = page.getByTestId("field-selection");
      expect((await panel.boundingBox())!.width).toBeLessThanOrEqual(320);
      expect(
        (await option.locator("img").boundingBox())!.width,
      ).toBeLessThanOrEqual(84);
      expect(
        await panel.evaluate((el) => {
          const style = getComputedStyle(el);
          return style.borderLeft === style.borderRight;
        }),
      ).toBe(true);
      await option.tap();
      await expect(option).toHaveAttribute("aria-pressed", "true");
      await expect(submit).toBeInViewport({ ratio: 1 });
      expect(await submit.boundingBox()).toEqual(button);
      expect((await toolbar.boundingBox())!.y).toBe(originalY);
      await page.touchscreen.tap(
        button.x + button.width / 2,
        button.y + button.height / 2,
      );
      await expect(submit).toBeHidden();
      expect((await sent(page))[0].slice(3)).toEqual([1, 1]);
    }
  });

  test("mixed field choices keep a target tappable on a short portrait screen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 480 });
    await setup(page);
    await page.evaluate(async () => {
      const { cardStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      cardStore.inner.push(window.__make("grave", 0, 0, ygopro.CardZone.GRAVE));
    });
    await choose(page, "card", { ids: ["a", "grave", "op"] });
    const candidate = card(page, "a");
    await expect(page.getByTestId("field-selection")).toBeVisible();
    const toolbar = page.getByTestId("duel-toolbar");
    await expect(toolbar).toBeInViewport({ ratio: 1 });
    const originalToolbar = await toolbar.boundingBox();
    await page.evaluate(async () => {
      const { chatStore } = await import("/src/stores/index.ts");
      chatStore.sender = 8;
      chatStore.message = "正在确认发动条件，请稍候。".repeat(6);
    });
    const close = page.locator(".neos-notification-notice-close");
    await expect(close).toBeInViewport({ ratio: 1 });
    expect(await toolbar.boundingBox()).toEqual(originalToolbar);
    await close.tap();
    await expect
      .poll(async () => (await candidate.boundingBox())?.height)
      .toBeGreaterThan(22);
    await candidate.tap();
    const opponent = card(page, "op");
    await expect(page.getByTestId("duel-card-detail")).toBeVisible();
    await expect
      .poll(async () => {
        const detail = (await page
          .locator(".duel-inspection-detail .neos-drawer-content")
          .boundingBox())!;
        return detail.y + detail.height <= (await opponent.boundingBox())!.y;
      })
      .toBe(true);
    await expectReadableInspector(page.locator(".duel-inspection-detail"), 23);
    await opponent.tap();
    await page.getByTestId("field-selection-submit").tap();
    expect((await sent(page))[0].slice(3)).toEqual([1, 2]);
  });

  test("a portrait picker fits between both back rows without hiding either hand", async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 390, height: 762 });
    await setup(page);
    await page.evaluate(async () => {
      const { cardStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      const { SZONE, HAND, GRAVE } = ygopro.CardZone;
      cardStore.inner.push(
        window.__make("own", 2, 0, SZONE),
        window.__make("opposing", 2, 1, SZONE),
        window.__make("hand", 0, 0, HAND),
        window.__make("op-hand", 0, 1, HAND),
        window.__make("grave", 0, 0, GRAVE),
      );
    });
    const own = card(page, "own");
    const opposing = card(page, "opposing");
    const panel = page.getByTestId("field-selection");
    const row = page.getByTestId("field-selection-choices");
    const toggle = page.getByTestId("field-selection-toggle");
    await own.tap({ trial: true });
    const original = (await own.boundingBox())!;
    await choose(page, "card", {
      ids: ["own", "grave", "opposing"],
      cancelable: false,
    });
    await expect(row).toBeVisible();
    await page.screenshot({ path: info.outputPath("back-rows.png") });
    const box = (await panel.boundingBox())!;
    const upper = (await opposing.boundingBox())!;
    const lower = (await own.boundingBox())!;
    expect(lower.height).toBeCloseTo(original.height, 1);
    expect(upper.y + upper.height).toBeLessThan(box.y);
    expect(lower.y).toBeGreaterThan(box.y + box.height);
    expect(box.y + box.height / 2).toBeCloseTo(381, 0);
    const tools = (await page.getByTestId("duel-toolbar").boundingBox())!;
    const hand = (await card(page, "hand").boundingBox())!;
    expect(hand.y + hand.height).toBeLessThan(tools.y);
    expect((await card(page, "op-hand").boundingBox())!.y).toBeLessThan(
      upper.y,
    );
    const tiles = row.getByRole("button");
    await expect(tiles).toHaveText([
      "我方魔陷区 3",
      "我方墓地 1",
      "对方魔陷区 3",
    ]);
    const heights = await tiles.evaluateAll((buttons) =>
      buttons.map((button) => button.getBoundingClientRect().height),
    );
    expect(new Set(heights).size).toBe(1);
    await expect(toggle).toBeVisible();
    await own.tap();
    await expect(tiles.first()).toHaveAttribute("aria-pressed", "true");
    await opposing.tap();
    await expect(tiles.last()).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("field-selection-submit").tap();
    expect((await sent(page))[0].slice(3)).toEqual([1, 2]);
    await expect.poll(() => own.boundingBox()).toEqual(original);
  });

  test("a mixed picker can expose distant field rows at their normal size", async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 320, height: 480 });
    await setup(page);
    await page.evaluate(async () => {
      const { cardStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      const { SZONE, HAND } = ygopro.CardZone;
      cardStore.inner.push(
        window.__make("own", 2, 0, SZONE),
        window.__make("opposing", 2, 1, SZONE),
        window.__make("hand", 0, 0, HAND),
        window.__make("grave", 0, 0, ygopro.CardZone.GRAVE),
      );
    });
    const own = card(page, "own");
    const opposing = card(page, "opposing");
    await opposing.tap({ trial: true });
    const fullSize = await opposing.boundingBox();
    const toggle = page.getByTestId("field-selection-toggle");
    const choices = page.getByTestId("field-selection-choices");
    await choose(page, "card", { ids: ["own", "hand", "opposing", "grave"] });
    await expect(choices).toBeInViewport({ ratio: 1 });
    await expect(toggle).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath("crowded.png") });
    await toggle.tap();
    await expect(choices).toBeHidden();
    await expect.poll(() => opposing.boundingBox()).toEqual(fullSize);
    await page.screenshot({ path: info.outputPath("full-field.png") });
    await own.tap();
    await expect(choices).toBeVisible();
    await expect(page.getByTestId("field-selection-progress")).toHaveText(
      "1 / 1",
    );
    await toggle.tap();
    await opposing.tap();
    await expect(
      choices
        .getByTestId("field-selection-target")
        .last()
        .getByTestId("duel-select-card-mark"),
    ).toBeInViewport({ ratio: 1 });
    await page.getByTestId("field-selection-submit").tap();
    expect((await sent(page))[0].slice(3)).toEqual([1, 2]);
  });

  test("scrolls a long off-field effect and counter payment without losing the toolbar", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 568, height: 240 });
    await setup(page);
    await page.evaluate(async () => {
      const { matStore, cardStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { selectCards } = await import(
        "/src/service/duel/cardSelection.ts"
      );
      matStore.chainCards = [{ code: 1000001, controller: 0, solved: false }];
      const grave = window.__make("grave", 0, 0, ygopro.CardZone.GRAVE);
      cardStore.inner.push(grave);
      void selectCards(getUIContainer(), {
        selectionKind: "count",
        min: 1,
        max: 1,
        cancelable: true,
        single: false,
        totalLevels: 0,
        overflow: false,
        mustSelects: [],
        selectables: [cardStore.inner[0], grave].map(
          ({ meta, location }, response) => ({
            meta,
            location,
            response,
            effectDesc: "从场上或墓地选一张卡。".repeat(30),
          }),
        ),
      });
    });
    const choices = page.getByTestId("field-selection-choices");
    const submit = page.getByTestId("field-selection-submit");
    const original = await submit.boundingBox();
    await expect
      .poll(() => choices.evaluate((el) => el.scrollHeight - el.clientHeight))
      .toBeGreaterThan(100);
    await choices.evaluate((el) => (el.scrollTop = el.scrollHeight));
    expect(await submit.boundingBox()).toEqual(original);
    await choices.evaluate((el) => (el.scrollTop = 0));
    const art = page
      .getByTestId("duel-select-card-option")
      .locator("img")
      .first();
    await expect(art).toBeInViewport({ ratio: 1 });
    const rect = (await art.boundingBox())!;
    await page.touchscreen.tap(
      rect.x + rect.width / 2,
      rect.y + rect.height / 2,
    );
    await page.getByTestId("field-selection-submit").tap();
    expect((await sent(page))[0].slice(3)).toEqual([1, 1]);
    await page.evaluate(async () => {
      const { cardStore } = await import("/src/stores/index.ts");
      const { displayCheckCounterModal } = await import(
        "/src/ui/Duel/Message/index.ts"
      );
      void displayCheckCounterModal({
        min: 2,
        counterType: 1,
        options: [cardStore.inner[0], cardStore.inner.at(-1)].map(
          ({ code, location }) => ({ code, location, max: 2 }),
        ),
      });
    });
    const counter = page.getByTestId("field-counter");
    await page.setViewportSize({ width: 568, height: 168 });
    await page.evaluate(async () => {
      const { matStore } = await import("/src/stores/index.ts");
      matStore.waitingForPlayer = true;
    });
    await expect(page.getByTestId("duel-waiting")).toBeVisible();
    await expect
      .poll(() => counter.evaluate((el) => el.clientHeight))
      .toBeGreaterThanOrEqual(48);
    await counter.getByRole("button").first().tap();
    const input = counter.getByRole("spinbutton");
    await input.fill("2");
    await input.blur();
    await counter.getByRole("button", { name: /确\s*认/ }).tap();
    expect((await sent(page))[1].slice(3)).toEqual([0, 0, 2, 0]);
    await expect(page.getByTestId("duel-toolbar")).toBeInViewport({ ratio: 1 });
    await page.getByTestId("duel-chain-card").tap();
  });
});

for (const prompt of ["toggle", "counter"]) {
  test(`field clicks stay with the rendered ${prompt} request`, async ({ page }) => {
    await setup(page);
    await page.evaluate(async (prompt) => {
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { onDuelAction } = await import("/src/stores/duelAction.ts");
      const { selectCards } = await import("/src/service/duel/cardSelection.ts");
      const { displayCheckCounterModal } = await import(
        "/src/service/duel/counters.ts"
      );
      const owner = getUIContainer();
      const { code, location, meta } = owner.context.cardStore.inner[0];
      window.__actions = [];
      onDuelAction((event) => window.__actions.push(event));
      window.__openField = (response) => {
        if (prompt === "counter") {
          void displayCheckCounterModal({
            min: 1,
            counterType: 1,
            options: [{ code, location, max: 1 }],
          });
        } else {
          void selectCards(owner, {
            min: 1,
            max: 1,
            single: true,
            cancelable: false,
            totalLevels: 0,
            overflow: false,
            mustSelects: [],
            selectables: [{ location, meta, response }],
          });
        }
      };
      window.__openField(0);
    }, prompt);
    const target = card(page, "a");
    await expect(target).toHaveAttribute("data-card-selectable", "true");
    const stale = await target.evaluate((old) => {
      window.__openField(1);
      old.click();
      return [window.__sent, window.__actions];
    });
    expect(stale).toEqual([[], []]);
    await target.click();
    if (prompt === "counter") {
      await expect(page.getByTestId("field-counter")).toContainText("1 / 1");
      await page
        .getByTestId("field-counter")
        .getByRole("button", { name: /确\s*认/ })
        .click();
    }
    expect(await sent(page)).toEqual([
      prompt === "counter" ? [3, 0, 1, 1, 0] : [3, 0, 1, 1, 1],
    ]);
    expect(await page.evaluate(() => window.__actions)).toEqual(
      (prompt === "counter" ? ["edit", "submit"] : ["submit"]).map((stage) => ({
        kind: prompt,
        stage,
        initiator: "human",
      })),
    );
  });
}

test("4K field choices leave the hand, chain and toolbar accessible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 3840, height: 2160 });
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    cardStore.inner.push(window.__make("hand", 0, 0, ygopro.CardZone.HAND));
  });
  await choose(page, "card", { ids: ["a", "e"] });
  await page.evaluate(async () => {
    const { matStore } = await import("/src/stores/index.ts");
    matStore.chainCards = Array.from({ length: 6 }, () => ({
      code: 1000001,
      controller: 0,
      solved: false,
    }));
  });
  const bar = page.getByTestId("field-selection");
  await expect(bar).toBeInViewport({ ratio: 1 });
  const hand = card(page, "hand");
  await hand.click({ trial: true });
  const box = (await bar.boundingBox())!;
  const chain = (await page.getByTestId("duel-chain-cards").boundingBox())!;
  const tools = (await page.getByTestId("duel-toolbar").boundingBox())!;
  const target = (await hand.boundingBox())!;
  expect(box.x).toBeGreaterThan(target.x + target.width);
  expect(box.y).toBeGreaterThan(chain.y + chain.height);
  expect(box.y + box.height).toBeLessThan(tools.y);
  await card(page, "e").click();
  await page.getByTestId("field-selection-submit").click();
  await expect(bar).toBeHidden();
});
