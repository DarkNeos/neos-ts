import { writeFile } from "node:fs/promises";

import { expect, test, type Page } from "@playwright/test";
import {
  YGOProStocJoinGame,
  YGOProStocTeammateSurrender,
} from "ygopro-msg-encode";
import {
  CTOS_RESPONSE,
  CTOS_TIME_CONFIRM,
  MSG_SELECT_CHAIN,
  MSG_SELECT_IDLE_CMD,
  MSG_SELECT_PLACE,
  MSG_WAITING,
  STOC_GAME_MSG,
  STOC_JOIN_GAME,
  STOC_TIME_LIMIT,
} from "../../../src/api/ocgcore/ocgAdapter/protoDecl";
import { YgoProPacket } from "../../../src/api/ocgcore/ocgAdapter/packet";

import {
  chooseRockPaperScissors,
  chooseTurnPlayer,
  duelCard,
  expectMyTurn,
  installOnlyLiveDeck,
  LIVE_E2E_ENABLED,
  selectFieldChainCard,
  setChainSetting,
  setHandCardToSpellTrapZone,
} from "../helpers/live";

const seats = ["A1", "A2", "B1", "B2"];
const barrel = 27053506;
const trapHole = 4206964;
const normalMonsters = [
  2311603, 5053103, 5265750, 5388481, 11813953, 11987744, 13429800, 13723605,
  14531242, 16587243, 23771716, 24530661, 24611934, 30532390,
];
const extraCards = [86165817, 41209827, 29095552, 40854197];

function deckFor(seat: number) {
  const filler = Array.from(
    { length: 36 + seat },
    (_, i) => normalMonsters[(i + seat * 3) % normalMonsters.length],
  );
  return {
    deckName: "TAG " + seats[seat],
    main: [barrel, trapHole, ...filler, trapHole, barrel],
    extra: extraCards.slice(0, seat + 1),
    side: [],
  };
}

function life(page: Page, side: string) {
  return page.locator(
    `[data-testid="duel-player-life"][data-player="${side}"]`,
  );
}

async function endTurn(page: Page) {
  await page.getByTestId("duel-phase-select").click();
  await page.getByTestId("duel-phase-end").click();
}

interface Frame {
  seat: number;
  direction: "framesent" | "framereceived";
  kind: number;
  game?: number;
  value?: number;
}
function recordProtocol(
  page: Page,
  seat: number,
  trace: Frame[],
  roomRules: YGOProStocJoinGame["info"][],
) {
  page.on("websocket", (ws) => {
    for (const direction of ["framesent", "framereceived"] as const) {
      ws.on(direction, ({ payload }) => {
        if (!Buffer.isBuffer(payload)) return;
        for (const { proto: kind, exData: data } of YgoProPacket.deserialize(
          Uint8Array.from(payload).buffer,
        )) {
          const incoming = direction === "framereceived";
          if (incoming && kind === STOC_JOIN_GAME)
            roomRules[seat] = new YGOProStocJoinGame().fromPayload(data).info;
          trace.push({
            seat,
            direction,
            kind,
            game: incoming && kind === STOC_GAME_MSG ? data[0] : undefined,
            value:
              incoming && kind === STOC_TIME_LIMIT
                ? data[0]
                : incoming && kind === STOC_GAME_MSG
                ? data[1]
                : undefined,
          });
        }
      });
    }
  });
}

function checkResponses(trace: Frame[], lastActor: number) {
  const requests = [MSG_SELECT_CHAIN, MSG_SELECT_IDLE_CMD, MSG_SELECT_PLACE];
  for (const [seat, label] of seats.entries()) {
    const received = trace.filter(
      (frame) => frame.seat === seat && frame.direction === "framereceived",
    );
    const sent = trace.filter(
      (frame) => frame.seat === seat && frame.direction === "framesent",
    );
    const prompts = received.filter(
      (frame) => frame.kind === STOC_GAME_MSG && requests.includes(frame.game!),
    ).length;
    const waits = received.filter(
      (frame) => frame.kind === STOC_GAME_MSG && frame.game === MSG_WAITING,
    ).length;
    expect(
      received.filter((frame) => frame.kind === STOC_TIME_LIMIT),
      label,
    ).toHaveLength(prompts + waits);
    expect(
      sent.filter((frame) => frame.kind === CTOS_TIME_CONFIRM),
      label,
    ).toHaveLength(prompts);
    // The other team surrenders while the fourth turn's idle command is still open.
    expect(
      sent.filter((frame) => frame.kind === CTOS_RESPONSE),
      label,
    ).toHaveLength(prompts - Number(seat === lastActor));
  }
}

for (const firstTeam of [0, 1]) {
  test(`live tag duel with team ${firstTeam ? "B" : "A"} first`, async ({
    browser,
    baseURL,
  }, info) => {
    test.skip(
      !LIVE_E2E_ENABLED,
      "Requires four connections to the Koishi tag server",
    );
    test.setTimeout(300000);
    const run = Math.random().toString(36).slice(2, 8);
    const names = seats.map((seat) => `Neos-${seat}-${run}`);
    const contexts = await Promise.all(
      names.map(() => browser.newContext({ baseURL })),
    );
    const pages = await Promise.all(contexts.map((c) => c.newPage()));
    const trace: Frame[] = [];
    const observations: object[] = [];
    const roomRules: YGOProStocJoinGame["info"][] = [];
    try {
      await Promise.all(
        pages.map(async (page, seat) => {
          recordProtocol(page, seat, trace, roomRules);
          await installOnlyLiveDeck(page, deckFor(seat));
          await page.goto("/match", { waitUntil: "domcontentloaded" });
          await page.getByTestId("match-mode-custom-room").click();
          await page.getByTestId("match-modal-player").fill(names[seat]);
        }),
      );
      await pages[0].getByTestId("match-advanced-toggle").click();
      await pages[0].getByTestId("match-advanced-mode").click();
      await pages[0]
        .locator(".neos-select-item-option")
        .filter({ hasText: "双人组队（2v2）" })
        .click();
      const generated = await pages[0]
        .getByTestId("match-modal-password")
        .inputValue();
      expect(generated).toMatch(/^T#Neos-[a-z0-9]{4}$/);
      // Deterministic order while retaining the server's deck legality checks and clock.
      const password = generated.replace("T#", "T,NS#");
      for (const [seat, page] of pages.entries()) {
        await page.getByTestId("match-modal-password").fill(password);
        await page.getByTestId("match-modal-join").click();
        await expect(page).toHaveURL(/\/waitroom/, { timeout: 40000 });
        await expect(page.getByTestId("waitroom-player-me")).toContainText(
          names[seat],
        );
        await expect(
          page.getByRole("heading", { name: /双人组队/ }),
        ).toBeVisible();
        expect(roomRules[seat]).toMatchObject({
          mode: 2,
          no_check_deck: 0,
          no_shuffle_deck: 1,
        });
        expect(roomRules[seat].time_limit).toBeGreaterThan(0);
        console.log("Joined", seats[seat]);
      }
      for (const [seat, page] of pages.entries()) {
        for (const [index, name] of names.entries()) {
          const row = page.locator(`[data-player-name="${name}"]`);
          await expect(row).toContainText(
            `${index < 2 ? "A" : "B"} 队 ${(index % 2) + 1} 号`,
          );
          if (index === (seat ^ 1)) await expect(row).toContainText("队友");
        }
        await page.getByTestId("waitroom-ready-toggle").click();
        await expect(
          pages[0].locator(`[data-player-name="${names[seat]}"]`),
        ).toHaveAttribute("data-player-ready", "true");
        if (seat < 3)
          await expect(pages[0].getByTestId("waitroom-start")).toBeDisabled();
      }
      await pages[0].screenshot({ path: info.outputPath("roster.png") });
      await pages[0].getByTestId("waitroom-start").click();
      for (const seat of [1, 3])
        await expect(
          pages[seat].getByTestId("waitroom-mora-rock"),
        ).toBeHidden();
      await Promise.all([
        chooseRockPaperScissors(pages[0], "paper"),
        chooseRockPaperScissors(pages[2], "rock"),
      ]);
      await chooseTurnPlayer(pages[0], firstTeam === 0 ? "first" : "second");
      await Promise.all(pages.map((page) => expect(page).toHaveURL(/\/duel/)));
      const first = firstTeam * 2;
      const second = 2 - first;
      for (const [turn, active] of [
        first,
        second,
        first + 1,
        second + 1,
      ].entries()) {
        const current = pages[active];
        console.log("Turn", turn + 1, seats[active]);
        const pair = [
          turn < 2 ? first : first + 1,
          turn === 0 || turn === 3 ? second + 1 : second,
        ];
        if (turn === 1) {
          const responder = pages[first];
          const chain = responder.locator(
            '[data-testid="field-selection"][data-select-is-chain="true"]:visible',
          );
          await expect(chain).toBeVisible({ timeout: 15000 });
          await responder.screenshot({
            path: info.outputPath("off-turn-response.png"),
          });
          for (const page of pages.filter((p) => p !== responder))
            await expect(
              page.locator('[data-select-is-chain="true"]:visible'),
            ).toHaveCount(0);
          await selectFieldChainCard(responder, barrel);
        }
        await expectMyTurn(current, 30000);
        await expect(current.getByTestId("duel-phase-turn")).toHaveText(
          "TURN " + (turn + 1),
        );
        for (const [seat, page] of pages.entries()) {
          const mySide = (seat >> 1) ^ firstTeam;
          await expect(life(page, "me")).toContainText(names[pair[mySide]]);
          await expect(life(page, "op")).toContainText(names[pair[1 - mySide]]);
          await expect(page.getByTestId("duel-phase-turn")).toHaveText(
            "TURN " + (turn + 1),
          );
          const firstLife = life(page, mySide === 0 ? "me" : "op");
          const secondLife = life(page, mySide === 1 ? "me" : "op");
          await expect(firstLife).toHaveAttribute("data-life", "16000");
          await expect(secondLife).toHaveAttribute(
            "data-life",
            turn === 0 ? "16000" : "14800",
          );
          const firstLP = Number(await firstLife.getAttribute("data-life"));
          const secondLP = Number(await secondLife.getAttribute("data-life"));
          const waiting = page.getByTestId("duel-waiting");
          if (active === seat) {
            await expect(waiting).toBeHidden();
          } else {
            await expect(waiting).toBeVisible();
            await expect(page.getByTestId("duel-phase-select")).toBeDisabled();
          }
          for (const [side, member] of pair.entries()) {
            const hand = duelCard(page, { controller: side, zone: "HAND" });
            const extra = duelCard(page, { controller: side, zone: "EXTRA" });
            await expect(extra).toHaveCount(deckFor(member).extra.length);
            const codes = await extra.evaluateAll((cards) =>
              cards.map((c) => Number(c.getAttribute("data-card-code"))),
            );
            expect(codes.sort()).toEqual(
              (member === seat
                ? deckFor(member).extra
                : Array(codes.length).fill(0)
              ).sort(),
            );
            await expect.poll(() => hand.count()).toBeGreaterThan(0);
            const remainingDeck = await duelCard(page, {
              controller: side,
              zone: "DECK",
            }).count();
            const hasDrawn =
              member !== first && !(member === second + 1 && turn < 3);
            expect(remainingDeck).toBe(
              deckFor(member).main.length - 5 - Number(hasDrawn),
            );
            observations.push({
              turn: turn + 1,
              viewer: names[seat],
              active: names[member],
              side,
              main: remainingDeck,
              hand: await hand.count(),
              extra: codes,
              firstLP,
              secondLP,
            });
            if (seat === member) {
              await expect(
                hand.locator('xpath=self::*[@data-card-code="0"]'),
              ).toHaveCount(0);
            } else {
              await expect(
                hand.locator('xpath=self::*[@data-card-code!="0"]'),
              ).toHaveCount(0);
            }
          }
          if (turn > 0) {
            await expect(
              duelCard(page, { controller: 0, zone: "SZONE", sequence: 1 }),
            ).toHaveAttribute(
              "data-card-code",
              mySide === 0 ? String(trapHole) : "0",
            );
            await expect(
              duelCard(page, { controller: 0, zone: "GRAVE", code: barrel }),
            ).toHaveCount(1);
          }
        }
        if (turn === 2) {
          // Inspect the same shared set card on each connection after the handoff.
          for (const [seat, page] of pages.entries()) {
            await duelCard(page, {
              controller: 0,
              zone: "SZONE",
              sequence: 1,
            }).dispatchEvent("click");
            const detail = page.getByTestId("duel-card-detail");
            await expect(detail).toHaveAttribute(
              "data-card-code",
              seat >> 1 === firstTeam ? String(trapHole) : "0",
            );
            await detail
              .locator(
                'xpath=ancestor::*[contains(@class,"neos-drawer-content")][1]',
              )
              .locator(".neos-drawer-close")
              .click();
          }
        }
        if (turn === 0) {
          await setHandCardToSpellTrapZone(current, trapHole, { sequence: 1 });
          await setHandCardToSpellTrapZone(current, barrel, { sequence: 3 });
          await setChainSetting(current, "available");
        }
        await current.screenshot({
          path: info.outputPath(`turn-${turn + 1}.png`),
        });
        if (turn < 3) await endTurn(current);
      }
      for (const seat of [first, first + 1]) {
        await pages[seat].getByTestId("duel-surrender").click();
        await pages[seat].getByTestId("duel-surrender-confirm").last().click();
        if (seat === first)
          await expect
            .poll(() =>
              trace.some(
                (frame) =>
                  frame.seat === first + 1 &&
                  frame.direction === "framereceived" &&
                  frame.kind === YGOProStocTeammateSurrender.identifier,
              ),
            )
            .toBe(true);
      }
      for (const [seat, page] of pages.entries()) {
        await expect(page.getByTestId("duel-end-result")).toHaveText(
          seat >> 1 === firstTeam ? /Defeated/ : /Win/,
        );
      }
      checkResponses(trace, second + 1);
    } finally {
      await writeFile(
        info.outputPath("views.json"),
        JSON.stringify(observations, null, 2),
      );
      const file = info.outputPath("four-seat-protocol.json");
      await writeFile(file, JSON.stringify(trace));
      await info.attach("four-seat-protocol", {
        path: file,
        contentType: "application/json",
      });
      await Promise.all(contexts.map((c) => c.close()));
    }
  });
}
