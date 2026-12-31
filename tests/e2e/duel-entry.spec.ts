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
  Buffer.from(
    new wire.YGOProStocGameMsg().fromPartial({ msg }).toFullPayload(),
  );

for (const outcome of [
  "leave",
  "disconnect",
  "late failure",
  "route_error",
  "render_error",
]) {
  test(`live duel entry during a pending import: ${outcome}`, async ({
    page,
  }, info) => {
    if (outcome === "leave")
      await page.emulateMedia({ reducedMotion: "reduce" });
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
    let sockets = 0;
    await page.routeWebSocket(/koishi.*:7211/, (socket) => {
      sockets++;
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
    const opening = Buffer.concat([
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
    ]);
    server!.send(opening);
    const route = await module.promise;
    const loading = page.getByTestId("duel-loading");
    await expect(loading).toBeVisible();
    await expect(loading).toHaveText("正在加载决斗资源");
    await expect(loading.locator("img")).toBeVisible();
    await expect(loading.getByRole("button")).toHaveCount(0);
    if (outcome === "disconnect") {
      await page.setViewportSize({ width: 844, height: 390 });
      const label = loading.getByText("正在加载决斗资源", { exact: true });
      await expect(label).toBeInViewport();
      // The scaled waiting room would shrink this 16px line below 16px high.
      expect((await label.boundingBox())?.height).toBeGreaterThanOrEqual(24);
      await page.setViewportSize({ width: 390, height: 844 });
    }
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
    const queues = ["competitive", "casual"].map((name) =>
      page.getByTestId("match-mode-" + name),
    );
    if (outcome === "late failure" || outcome === "leave") {
      await page.goBack();
      await expect(lobby).toBeVisible();
      const notice = page.getByTestId("connection-status");
      await expect(notice).toContainText("正在加载决斗资源");
      for (const queue of queues) await expect(queue).toBeDisabled();
      if (outcome === "leave") {
        // A replay rejected before playback must not change the next live session.
        await page.getByTestId("match-mode-replay").click();
        const dialog = page.getByRole("dialog", { name: "选择回放" });
        await dialog
          .locator('input[type="file"]')
          .setInputFiles(
            "tests/e2e/fixtures/replays/minimal-duel/replay.yrp3d",
          );
        await dialog.getByRole("button", { name: "开始回放" }).click();
        await expect(page.locator(".neos-message-error")).toHaveText(
          "正在加载决斗资源",
        );
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await route.continue();
      } else {
        await route.abort();
        await expect(notice).toContainText("决斗场加载失败");
        for (const queue of queues) await expect(queue).toBeDisabled();
        await page.screenshot({ path: info.outputPath("late-failure.png") });
        // Even an immediate retry must not open another socket in a broken document.
        await lobby.click();
        await page.getByTestId("match-modal-password").fill("NC#retry");
        await page.getByTestId("match-modal-join").click();
        await expect(page.getByTestId("match-modal-join")).toBeEnabled();
        expect(sockets).toBe(1);
        await page.unroute("**/Duel/Main.tsx*");
        await notice.getByRole("button", { name: "重新加载" }).click();
      }
      await expect(notice).toBeHidden();
      await expect(lobby).toBeVisible();
      await expect(page).toHaveURL(/\/match$/);
      for (const queue of queues) await expect(queue).toBeEnabled();
      await lobby.click();
      await page.getByTestId("match-modal-player").fill("Host");
      await page.getByTestId("match-modal-password").fill("NC#retry");
      await page.getByTestId("match-modal-join").click();
      await expect(page.getByTestId("waitroom-start")).toBeVisible();
      expect(sockets).toBe(2);
      server!.send(opening);
      server!.send(
        game(
          new wire.YGOProMsgSelectIdleCmd().fromPartial({
            player: 0,
            summonableCount: 0,
            spSummonableCount: 0,
            reposableCount: 0,
            msetableCount: 0,
            ssetableCount: 0,
            activatableCount: 0,
            canBp: 0,
            canEp: 1,
            canShuffle: 0,
          }),
        ),
      );
      await expect(page.getByTestId("duel-surrender")).toBeVisible();
      await expect(page.getByTestId("duel-phase-select")).toBeEnabled();
      await expect(page.getByTestId("duel-phase-select")).toHaveAttribute(
        "data-current-phase",
        "main1",
      );
      return;
    }
    if (outcome === "disconnect") {
      const notice = page.getByTestId("connection-status");
      await server!.close();
      await expect(notice).toContainText("连接已断开");
      await expect(loading).toBeHidden();
      await page.screenshot({ path: info.outputPath("disconnect.png") });
      await notice.getByRole("button", { name: "返回大厅" }).click();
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
