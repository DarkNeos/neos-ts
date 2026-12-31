import {
  expect,
  type Route,
  test,
  type WebSocketRoute,
} from "@playwright/test";
import * as wire from "ygopro-msg-encode";

import type { CaseEvent } from "../../src/infra/diagnostics/cases";
import { createCustomRoom } from "./helpers/live";
import { mockLobbyResources } from "./helpers/lobbyResources";

test.use({
  hasTouch: true,
  isMobile: true,
  viewport: { width: 390, height: 844 },
});

const game = (msg: wire.YGOProMsgBase) =>
  new wire.YGOProStocGameMsg().fromPartial({ msg }).toFullPayload();

for (const outcome of ["leave", "disconnect", "route_error", "render_error"]) {
  test(`live duel entry during a pending import: ${outcome}`, async ({
    page,
  }, info) => {
    await mockLobbyResources(page);
    // Collect only synthetic milestones in memory, with no external delivery.
    const events: CaseEvent[] = [];
    await page.exposeFunction("recordEvent", (event: CaseEvent) =>
      events.push(event),
    );
    await page.route("**/src/infra/collection.ts*", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: `export const canCollect = () => true;
          export async function postCollection(_, body) {
            for (const event of JSON.parse(body).events) await window.recordEvent(event);
            return new Response(null, {status: 204});
          }`,
      }),
    );
    const module = Promise.withResolvers<Route>();
    await page.route("**/Duel/Main.tsx*", (route) => module.resolve(route));
    let server: WebSocketRoute;
    await page.routeWebSocket(/koishi.*:7211/, (socket) => {
      server = socket;
      socket.onMessage((packet) => {
        if (Buffer.from(packet)[2] !== wire.YGOProCtosJoinGame.identifier)
          return;
        socket.send(
          Buffer.concat([
            new wire.YGOProStocJoinGame()
              .fromPartial({ info: { mode: 0 } })
              .toFullPayload(),
            new wire.YGOProStocTypeChange()
              .fromPartial({ type: 16 })
              .toFullPayload(),
            new wire.YGOProStocHsPlayerEnter()
              .fromPartial({ name: "Host", pos: 0 })
              .toFullPayload(),
          ]),
        );
      });
    });
    await createCustomRoom(page, {
      playerName: "Host",
      roomPassword: "NC#start",
    });
    server!.send(
      Buffer.concat([
        new wire.YGOProStocDuelStart().toFullPayload(),
        game(
          new wire.YGOProMsgStart().fromPartial({
            playerType: 0,
            duelRule: 5,
            startLp0: 8000,
            startLp1: 8000,
            player0: { deckCount: 40, extraCount: 0 },
            player1: { deckCount: 40, extraCount: 0 },
          }),
        ),
        game(new wire.YGOProMsgNewTurn().fromPartial({ player: 0 })),
        ...[1, 2, 4].map((phase) =>
          game(new wire.YGOProMsgNewPhase().fromPartial({ phase })),
        ),
      ]),
    );
    const route = await module.promise;
    const loading = page.getByTestId("duel-loading");
    await expect(loading).toContainText("TURN 1 · Main1");
    await expect
      .poll(() =>
        events
          .filter((e) => e.event === "phase_changed")
          .map((e) => [e.route, e.turn, e.phase]),
      )
      .toEqual([
        ["waiting_room", 1, "DRAW"],
        ["waiting_room", 1, "STANDBY"],
        ["waiting_room", 1, "MAIN1"],
      ]);
    const lobby = page.getByTestId("match-mode-custom-room");
    if (outcome === "disconnect" || outcome === "leave") {
      const notice = page.getByTestId("connection-status");
      if (outcome === "disconnect") {
        await server!.close();
        await expect(notice).toContainText("连接已断开");
        await expect(loading).toBeHidden();
        await page.screenshot({ path: info.outputPath("disconnect.png") });
      }
      await (outcome === "disconnect" ? notice : loading)
        .getByRole("button", { name: "返回大厅" })
        .click();
      await expect(lobby).toBeVisible();
      await route.continue();
      // Wait for the same late module to finish evaluating, including its imports.
      await page.evaluate(async () => {
        await import("/src/ui/Duel/Main.tsx");
      });
      await expect(page).toHaveURL(/\/match$/);
      await expect(lobby).toBeVisible();
      await expect(notice).toBeHidden();
      await expect(page.getByTestId("duel-phase-turn")).toBeHidden();
      return;
    }
    if (outcome === "route_error") await route.abort();
    else
      await route.fulfill({
        contentType: "application/javascript",
        // React development mode can retry the render. Keep a single fault identity.
        body: 'const fault = new TypeError("test"); export function Component() { throw fault; }',
      });
    const failure = page.getByRole("alert");
    await expect(failure).toContainText("决斗场加载失败");
    await expect
      .poll(() => events.filter((e) => e.error_kind))
      .toEqual([
        expect.objectContaining({
          event: outcome,
          error_kind: "TypeError",
          route: "duel",
          turn: 1,
          phase: "MAIN1",
        }),
      ]);
    await expect.poll(() => events.at(-1)?.event).toBe("left");
    // A live failure used to reload the home page after four seconds.
    await page.waitForTimeout(4200);
    const back = failure.getByRole("link", { name: "返回大厅" });
    await expect(back).toBeInViewport();
    expect((await back.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await back.tap();
    await expect(lobby).toBeVisible();
  });
}
