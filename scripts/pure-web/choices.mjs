import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import * as wire from "ygopro-msg-encode";
import { renderer } from "./replay.mjs";

const packet = (Type, data = {}) =>
  Buffer.from(new Type().fromPartial(data).toFullPayload());
const game = (Type, data) =>
  packet(wire.YGOProStocGameMsg, { msg: new Type().fromPartial(data) });
const fieldCodes = [46986414, 89631139],
  deckCodes = [15025844, 5318639, 44095762];
const card = '[data-testid="duel-card"][data-card-zone="MZONE"]';
const option =
  '[data-testid="duel-select-cards-modal"] [data-testid="duel-select-card-option"]';
function request(codes, location) {
  return game(wire.YGOProMsgSelectCard, {
    player: 0,
    cancelable: 1,
    min: 1,
    max: 1,
    count: codes.length,
    cards: codes.map((code, i) => ({
      code,
      controller: 0,
      location,
      sequence: location === 4 ? 1 + i * 2 : i,
      subsequence: 0,
    })),
  });
}
export async function choices(page, shot, url) {
  const sent = [],
    field = [],
    popup = [];
  let socket;
  await page.routeWebSocket(/bench\.test/, (ws) => {
    socket = ws;
    ws.onMessage((raw) => {
      const bytes = Buffer.from(raw);
      if (bytes[2] === 1) sent.push([...bytes]);
      if (bytes[2] === 18)
        ws.send(
          Buffer.concat([
            packet(wire.YGOProStocJoinGame, { info: { mode: 0 } }),
            packet(wire.YGOProStocTypeChange, { type: 16 }),
            packet(wire.YGOProStocHsPlayerEnter, { name: "Bench", pos: 0 }),
            packet(wire.YGOProStocHsPlayerEnter, { name: "Opponent", pos: 1 }),
            packet(wire.YGOProStocDuelStart),
          ]),
        );
    });
  });
  await page.goto(url);
  const test = (id) => page.getByTestId(id);
  await test("match-mode-custom-room").click();
  await test("match-modal-server").click();
  await page
    .locator(".neos-select-item-option")
    .filter({ hasText: "自定义服务器" })
    .click();
  await test("match-modal-server-address").fill("bench.test:7911");
  await test("match-modal-player").fill("Bench");
  await test("match-modal-join").click();
  await page.waitForURL(/\/waitroom/);
  socket.send(
    game(wire.YGOProMsgStart, {
      playerType: 0,
      duelRule: 5,
      startLp0: 8000,
      startLp1: 8000,
      player0: { deckCount: 20, extraCount: 5 },
      player1: { deckCount: 20, extraCount: 5 },
    }),
  );
  await test("duel-toolbar").waitFor();
  await page
    .locator('[data-testid="duel-card"][data-card-zone="DECK"]')
    .first()
    .waitFor({ state: "attached" });
  socket.send(
    Buffer.concat(
      fieldCodes.map((code, i) =>
        game(wire.YGOProMsgMove, {
          code,
          previous: {
            controller: 0,
            location: 1,
            sequence: 19 - i,
            position: 8,
          },
          current: {
            controller: 0,
            location: 4,
            sequence: 1 + 2 * i,
            position: 1,
          },
          reason: 0,
        }),
      ),
    ),
  );
  const codes = (selector) =>
    page
      .locator(selector)
      .evaluateAll((nodes) => nodes.map((n) => Number(n.dataset.cardCode)));
  async function submit(button, index) {
    const count = sent.length;
    await test(button).click();
    await expect.poll(() => sent.length).toBe(count + 1);
    assert.deepEqual(sent.at(-1), [3, 0, 1, 1, index]);
    await test(button).waitFor({ state: "hidden" });
  }
  for (let i = 0; i < 6; i++) {
    socket.send(request(fieldCodes, 4));
    const selectable = card + '[data-card-selectable="true"]';
    await page.locator(selectable).first().waitFor();
    assert.deepEqual((await codes(selectable)).sort(), fieldCodes);
    const index = i % 2;
    const target = card + '[data-card-code="' + fieldCodes[index] + '"]';
    await page.evaluate(
      (selector) => window.arm("click", selector),
      target + '[data-card-selected="true"]',
    );
    await page
      .locator(target)
      .locator('[class*="hitSurface"], [class*="img-wrap"]')
      .first()
      .click();
    field.push(await page.evaluate(() => window.latency));
    assert.deepEqual(await codes(card + '[data-card-selected="true"]'), [
      fieldCodes[index],
    ]);
    if (shot && !i) await shot("field");
    await submit("field-selection-submit", index);
    socket.send(request(deckCodes, 1));
    await test("duel-select-cards-modal").waitFor();
    assert.deepEqual(await codes(option), deckCodes);
    const collapse = page.locator(".duel-card-choice .neos-modal-close");
    await collapse.click();
    await test("duel-select-cards-modal").waitFor({ state: "hidden" });
    await page.evaluate((selector) => window.arm("click", selector), option);
    await collapse.click();
    popup.push(await page.evaluate(() => window.latency));
    assert.deepEqual(await codes(option), deckCodes);
    if (shot && !i) await shot("dialog");
    await page
      .locator(option)
      .nth(i % 3)
      .click();
    assert.deepEqual(await codes(option + '[aria-pressed="true"]'), [
      deckCodes[i % 3],
    ]);
    await submit("duel-select-card-submit", i % 3);
  }
  assert.equal(sent.length, 12);
  return {
    field,
    popup,
    fieldCodes,
    deckCodes,
    sent,
    renderer: await renderer(page),
  };
}
