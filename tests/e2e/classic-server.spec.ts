import { expect, type Page, test } from "@playwright/test";
import {
  YGOProCtosJoinGame,
  YGOProStocHsPlayerEnter,
  YGOProStocJoinGame,
  YGOProStocTypeChange,
} from "ygopro-msg-encode";

import { mockLobbyResources } from "./helpers/lobbyResources";

const addresses = {
  "408": "wss://koishi.momobako.com:1408/",
  "1103": "wss://ws.ocg1103nexus.com/neos",
};

async function openClassic(page: Page, name: keyof typeof addresses) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "怀旧服" }).click();
  const picker = page.getByRole("dialog", { name: "怀旧服" });
  await expect(picker.locator(".neos-modal-body button")).toHaveText([
    "408 环境不包含同调、超量、灵摆、链接召唤。",
    "1103 环境不包含灵摆、链接召唤。",
  ]);
  await picker
    .getByRole("button", { name: new RegExp(name + " 环境") })
    .click();
  await expect(page).toHaveURL(/\/match$/);
  await expect(page.getByTestId("match-modal-server")).toContainText(
    name + "环境",
  );
  await expect(page.getByTestId("match-modal-server-address")).toHaveValue(
    addresses[name],
  );
  await expect(page.getByTestId("match-modal-password")).toHaveValue("");
}

async function switchServer(page: Page, name: keyof typeof addresses) {
  await page.getByTestId("match-modal-server").click();
  await page
    .locator(".neos-select-item-option")
    .filter({ hasText: name + "环境" })
    .click();
  await expect(page.getByTestId("match-modal-server-address")).toHaveValue(
    addresses[name],
  );
  await expect(page.getByTestId("match-modal-password")).toHaveValue("");
  await expect(page.getByTestId("match-advanced-toggle")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await page.getByTestId("match-advanced-toggle").click();
  for (const field of ["room-name", "start-lp", "time-limit"]) {
    await expect(page.getByTestId("match-advanced-" + field)).toHaveValue("");
  }
  await expect(page.getByTestId("match-advanced-preview")).toHaveText("—");
}

test.beforeEach(async ({ page }) => {
  await mockLobbyResources(page);
});

for (const name of ["408", "1103"] as const) {
  for (const advanced of [false, true]) {
    test(`${name} sends the ${
      advanced ? "advanced" : "plain"
    } password from home`, async ({ page }) => {
      const joins: string[] = [];
      await page.routeWebSocket(addresses[name], (socket) => {
        socket.onMessage((data) => {
          const frame = Buffer.from(data);
          if (frame[2] !== YGOProCtosJoinGame.identifier) return;
          joins.push(
            new YGOProCtosJoinGame().fromPayload(frame.subarray(3)).pass,
          );
          socket.send(
            Buffer.concat([
              new YGOProStocJoinGame()
                .fromPartial({ info: { mode: 0 } })
                .toFullPayload(),
              new YGOProStocTypeChange()
                .fromPartial({ type: 16 })
                .toFullPayload(),
              new YGOProStocHsPlayerEnter()
                .fromPartial({ name: "Host", pos: 0 })
                .toFullPayload(),
            ]),
          );
        });
      });
      await openClassic(page, name);
      await page.getByTestId("match-modal-player").fill("Host");
      await page.getByTestId("match-modal-password").fill("classic");
      if (advanced) {
        await page.getByTestId("match-advanced-toggle").click();
        for (const field of ["card-pool", "banlist", "duel-rule"]) {
          await expect(page.getByTestId("match-advanced-" + field)).toHaveCount(
            0,
          );
        }
        await page.getByTestId("match-advanced-start-lp").fill("6000");
        await expect(page.getByTestId("match-advanced-preview")).toHaveText(
          "LP6000#classic",
        );
      }
      await page.getByTestId("match-modal-join").click();
      await expect(page).toHaveURL(/\/waitroom/);
      expect(joins).toEqual([advanced ? "LP6000#classic" : "classic"]);
    });
  }
}

test("a confirmed join hides the dialog while the waiting room loads", async ({
  page,
}) => {
  let closed = false;
  await page.routeWebSocket(addresses["1103"], (socket) => {
    socket.onClose(() => {
      closed = true;
    });
    socket.onMessage((data) => {
      if (Buffer.from(data)[2] !== YGOProCtosJoinGame.identifier) return;
      socket.send(
        new YGOProStocJoinGame()
          .fromPartial({ info: { mode: 0 } })
          .toFullPayload(),
      );
    });
  });
  await openClassic(page, "1103");
  // Hold the lazy route, independent of the production chunk name.
  const gate = Promise.withResolvers<void>();
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() === "script") await gate.promise;
    await route.fallback();
  });
  try {
    await page.getByTestId("match-modal-join").click();
    await expect(page.getByTestId("match-modal-join")).toBeHidden();
    await expect(page).toHaveURL(/\/match$/);
    await page.keyboard.press("Escape");
  } finally {
    gate.resolve();
  }
  await expect(page).toHaveURL(/\/waitroom/);
  expect(closed).toBe(false);
});

test("switching both ways and reopening from the lobby discards classic drafts", async ({
  page,
}) => {
  await openClassic(page, "408");
  await page.getByTestId("match-modal-password").fill("first");
  await page.getByTestId("match-advanced-toggle").click();
  await page.getByTestId("match-advanced-start-lp").fill("6000");
  await switchServer(page, "1103");
  await page.getByTestId("match-advanced-room-name").fill("second");
  await page.getByTestId("match-advanced-time-limit").fill("10");
  await switchServer(page, "408");
  await page.getByTestId("match-advanced-room-name").fill("third");
  await page.keyboard.press("Escape");
  await page.getByTestId("match-mode-custom-room").click();
  await expect(page.getByTestId("match-modal-server")).toContainText(
    "Koishi服",
  );
  await expect(page.getByTestId("match-modal-password")).toHaveValue("");
  await page.getByTestId("match-advanced-toggle").click();
  await expect(page.getByTestId("match-advanced-banlist")).toBeVisible();
});

test("returning home cancels a pending classic join without reopening it on ordinary entry", async ({
  page,
}) => {
  let confirmJoin: () => void;
  let joining = false;
  let closed = false;
  await page.routeWebSocket(addresses["1103"], (socket) => {
    socket.onMessage((data) => {
      if (Buffer.from(data)[2] === YGOProCtosJoinGame.identifier)
        joining = true;
    });
    confirmJoin = () =>
      socket.send(
        new YGOProStocJoinGame()
          .fromPartial({ info: { mode: 0 } })
          .toFullPayload(),
      );
    socket.onClose(() => {
      closed = true;
    });
  });
  await openClassic(page, "1103");
  await expect(page.getByTestId("route-veil")).toBeHidden();
  await page.getByTestId("match-modal-password").fill("pending");
  await page.getByTestId("match-modal-join").click();
  await expect.poll(() => joining).toBe(true);
  // A route transition can keep the outgoing lobby mounted after Back.
  await page.goBack();
  confirmJoin!();
  await expect(page.getByTestId("start-classic")).toBeVisible();
  await expect.poll(() => closed).toBe(true);
  await page.getByRole("button", { name: "开始游戏" }).click();
  await expect(page.getByTestId("match-mode-custom-room")).toBeVisible();
  await expect(page.getByTestId("match-modal-join")).toBeHidden();
});

test("reload does not replay a dismissed shortcut", async ({ page }) => {
  await openClassic(page, "408");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("match-modal-join")).toBeHidden();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("match-mode-custom-room")).toBeVisible();
  await expect(page.getByTestId("match-modal-join")).toBeHidden();
});
