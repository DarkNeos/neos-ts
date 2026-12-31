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

function joinConfirmation() {
  return Buffer.from(
    new YGOProStocJoinGame().fromPartial({ info: { mode: 0 } }).toFullPayload(),
  );
}

async function openClassic(page: Page, name: keyof typeof addresses) {
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await chooseClassic(page, name);
}

async function chooseClassic(page: Page, name: keyof typeof addresses) {
  await page.getByRole("button", { name: "怀旧服", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "怀旧服" });
  await expect(picker.locator(".neos-modal-body button")).toHaveText([
    "408 环境不包含同调、超量、灵摆、链接召唤。",
    "1103 环境不包含灵摆、链接召唤。",
  ]);
  await picker
    .getByRole("button", { name: new RegExp(name + " 环境") })
    .click();
  await expect(picker).toBeHidden();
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

test("Classic servers is a separate lobby action next to Custom Room", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const start = page.getByRole("button", { name: "开始游戏" });
  await expect(start).toBeVisible();
  const classic = page.getByRole("button", { name: "怀旧服", exact: true });
  await expect(classic).toHaveCount(0);
  await start.click();
  await expect(page).toHaveURL(/\/match$/);
  const custom = page.getByRole("button", { name: "自定义房间", exact: true });
  await expect(custom).toBeVisible();
  await expect(classic).toBeVisible();
  await expect(
    page.locator(
      '[data-testid="match-mode-custom-room"] + [data-testid="match-mode-classic"]',
    ),
  ).toBeVisible();
  await classic.click();
  const picker = page.getByRole("dialog", { name: "怀旧服" });
  await expect(picker.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await expect(classic).toBeFocused();
  await expect(page.getByTestId("match-modal-join")).toBeHidden();
  await custom.click();
  await expect(page.getByTestId("match-modal-server")).toContainText(
    "Koishi服",
  );
});

test("a second click during picker dismissal cannot replace or reopen a room", async ({
  page,
}) => {
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  const entry = page.getByTestId("match-mode-classic");
  const picker = page.getByRole("dialog", { name: "怀旧服" });
  await entry.click();
  await picker.evaluate((dialog) => {
    dialog.querySelector<HTMLButtonElement>('[data-era="408"]')!.click();
    dialog.querySelector<HTMLButtonElement>('[data-era="1103"]')!.click();
    dialog.querySelector<HTMLButtonElement>(".neos-modal-close")!.click();
  });
  await expect(picker).toBeHidden();
  await expect(page.getByTestId("match-modal-server-address")).toHaveValue(
    addresses["408"],
  );
  await closeRoom(page);

  await entry.click();
  await picker.evaluate((dialog) => {
    dialog.querySelector<HTMLButtonElement>(".neos-modal-close")!.click();
    dialog.querySelector<HTMLButtonElement>('[data-era="408"]')!.click();
  });
  await expect(picker).toBeHidden();
  await expect(page.getByTestId("match-modal-join")).toBeHidden();
  await expect(entry).toBeFocused();
});

test("the classic cards stay usable on narrow and landscape screens and the room follows the preset", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await page.getByTestId("match-mode-classic").click();
  for (const size of [
    { width: 320, height: 568 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    for (const era of ["408", "1103"]) {
      const card = page.getByTestId("classic-" + era);
      await expect(card).toBeInViewport({ ratio: 1 });
      const artwork = card.locator("img");
      const sleeve = era === "408" ? "1070059" : "1070095";
      await expect(artwork).toHaveAttribute(
        "src",
        new RegExp(`/sleeves/${sleeve}\\.webp$`),
      );
      await artwork.evaluate((img: HTMLImageElement) => img.decode());
      await expect(card).toHaveAccessibleName(
        new RegExp(era + " 环境.*不包含"),
      );
      await expect
        .poll(() => card.evaluate((el) => el.scrollWidth <= el.clientWidth))
        .toBe(true);
    }
  }
  await page.getByTestId("classic-408").click();
  const room = page
    .getByRole("dialog")
    .filter({ has: page.getByTestId("match-modal-password") });
  await expect(room).toHaveAccessibleName("408 环境 · 房间设置");
  await page.getByTestId("match-modal-server").click();
  await page.getByRole("option", { name: "1103环境" }).click();
  await expect(room).toHaveAccessibleName("1103 环境 · 房间设置");
  await page.getByTestId("match-advanced-toggle").click();
  await page.getByTestId("match-advanced-time-limit").fill("10");
  await expect(page.getByTestId("match-modal-password")).toHaveValue(/^TM10#/);
  await page.getByTestId("match-modal-join").click({ trial: true });
  await page.getByTestId("match-modal-server").click();
  await page.getByRole("option", { name: "Koishi服" }).click();
  await expect(room).toHaveAccessibleName("请输入自定义房间信息");
  await expect(page.getByTestId("match-modal-password")).toHaveValue("");
});

test("keyboard focus follows the classic room and returns to its lobby button", async ({
  page,
}) => {
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  const entry = page.getByTestId("match-mode-classic");
  await expect(entry).toBeVisible();
  await expect(page.getByTestId("route-veil")).toBeHidden();
  await entry.press("Enter");
  const picker = page.getByRole("dialog", { name: "怀旧服" });
  await expect(picker.locator(":focus")).toHaveCount(1);
  await page.getByTestId("classic-408").press("Enter");
  const room = page.getByRole("dialog").filter({
    has: page.getByTestId("match-modal-player"),
  });
  await expect(room).toBeVisible();
  await expect(picker).toBeHidden();
  await expect(room.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(room).toBeHidden();
  await expect(entry).toBeFocused();
});

for (const name of ["408", "1103"] as const) {
  for (const advanced of [false, true]) {
    test(`${name} sends the ${
      advanced ? "advanced" : "plain"
    } password from the lobby`, async ({ page }) => {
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
              joinConfirmation(),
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
      socket.send(joinConfirmation());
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

test("cancelling a classic preset selected inside Custom Room clears rules but keeps the nickname", async ({
  page,
}) => {
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  const custom = page.getByTestId("match-mode-custom-room");
  const password = page.getByTestId("match-modal-password");
  const player = page.getByTestId("match-modal-player");
  await custom.click();
  await player.fill("my-player");
  for (const name of ["408", "1103"] as const) {
    await switchServer(page, name);
    await page.getByTestId("match-advanced-room-name").fill("discard");
    await page.getByTestId("match-advanced-time-limit").fill("10");
    await expect(password).toHaveValue("TM10#discard");
    await page.keyboard.press("Escape");
    await expect(password).toBeHidden();
    await custom.click();
    await expect(page.getByTestId("match-modal-server")).toContainText(
      "Koishi服",
    );
    await expect(player).toHaveValue("my-player");
    await expect(password).toHaveValue("");
    await expect(page.getByTestId("match-advanced-toggle")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  }
});

async function closeRoom(page: Page) {
  const room = page
    .getByRole("dialog")
    .filter({ has: page.getByTestId("match-modal-password") });
  await room.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(room).toBeHidden();
}

test("the closing classic dialog cannot submit either draft", async ({
  page,
}) => {
  const sockets: string[] = [];
  await page.routeWebSocket(/^wss:/, (socket) => {
    sockets.push(socket.url());
  });
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await page.getByTestId("match-mode-custom-room").click();
  const password = page.getByTestId("match-modal-password");
  await password.fill("ordinary");
  await closeRoom(page);
  await chooseClassic(page, "1103");
  await password.fill("temporary");
  // Fire the second click while rc-dialog still displays its closing content.
  const exiting = await password.evaluate(async (input: HTMLInputElement) => {
    const dialog = input.closest('[role="dialog"]')!;
    dialog.querySelector<HTMLButtonElement>(".neos-modal-close")!.click();
    await new Promise(requestAnimationFrame);
    dialog
      .querySelector<HTMLButtonElement>('[data-testid="match-modal-join"]')!
      .click();
    return input.value;
  });
  expect(exiting).toBe("temporary");
  await expect(password).toBeHidden();
  await page.getByTestId("match-mode-custom-room").click();
  await expect(password).toHaveValue("ordinary");
  expect(sockets).toEqual([]);
});

test("the classic shortcut leaves an ordinary custom draft intact", async ({
  page,
}) => {
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  const custom = page.getByTestId("match-mode-custom-room");
  const server = page.getByTestId("match-modal-server");
  const player = page.getByTestId("match-modal-player");
  const password = page.getByTestId("match-modal-password");
  const timer = page.getByTestId("match-advanced-time-limit");
  await custom.click();
  await server.click();
  await page
    .locator(".neos-select-item-option")
    .filter({ hasText: "超先行服" })
    .click();
  await player.fill("ordinary");
  await password.fill("saved");
  await page.getByTestId("match-advanced-toggle").click();
  await timer.fill("10");
  await expect(password).toHaveValue("TM10#saved");
  for (const name of ["408", "1103"] as const) {
    await closeRoom(page);
    await chooseClassic(page, name);
    await expect(player).not.toHaveValue("ordinary");
    await expect(page.getByTestId("match-advanced-toggle")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await player.fill("temporary");
    await password.fill("discard");
    await closeRoom(page);
    await custom.click();
    await expect(server).toContainText("超先行服");
    await expect(player).toHaveValue("ordinary");
    await expect(password).toHaveValue("TM10#saved");
    await expect(timer).toHaveValue("10");
  }
});

test("temporary address edits never redirect a saved custom password", async ({
  page,
}) => {
  const custom = page.getByTestId("match-mode-custom-room");
  const address = page.getByTestId("match-modal-server-address");
  const password = page.getByTestId("match-modal-password");
  const saved = "wss://room-a.example.test/socket";
  const joins: string[][] = [];
  await page.routeWebSocket(/^wss:\/\/room-[ab]\.example\.test\//, (socket) => {
    socket.onMessage((data) => {
      const frame = Buffer.from(data);
      if (frame[2] === YGOProCtosJoinGame.identifier)
        joins.push([
          socket.url(),
          new YGOProCtosJoinGame().fromPayload(frame.subarray(3)).pass,
        ]);
    });
  });
  const selectCustom = async () => {
    await page.getByTestId("match-modal-server").click();
    const option = page
      .locator(".neos-select-item-option")
      .filter({ hasText: "自定义服务器" });
    await option.click();
    await expect(option).toBeHidden();
    await expect(address).toBeEditable();
  };

  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await custom.click();
  await selectCustom();
  await address.click();
  await expect(page.getByText(/自动记住上次输入/)).toBeVisible();
  await address.fill(saved);
  await expect(address).toHaveValue(saved);
  await password.fill("only-for-a");
  await closeRoom(page);

  await chooseClassic(page, "408");
  await selectCustom();
  await expect(password).toHaveValue("");
  await address.click();
  await expect(page.getByText(/仅在本次房间设置中使用/)).toBeVisible();
  await address.fill("wss://room-b.example.test/socket");
  await expect(address).toHaveValue("wss://room-b.example.test/socket");
  await password.fill("only-for-b");
  await closeRoom(page);

  await custom.click();
  await expect(address).toHaveValue(saved);
  await expect(password).toHaveValue("only-for-a");
  await page.getByTestId("match-modal-join").click();
  await expect.poll(() => joins).toEqual([[saved, "only-for-a"]]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await custom.click();
  await selectCustom();
  await expect(address).toHaveValue(saved);
  await expect(password).toHaveValue("");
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
    confirmJoin = () => socket.send(joinConfirmation());
    socket.onClose(() => {
      closed = true;
    });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "开始游戏" }).click();
  await chooseClassic(page, "1103");
  await expect(page.getByTestId("route-veil")).toBeHidden();
  await page.getByTestId("match-modal-password").fill("pending");
  await page.getByTestId("match-modal-join").click();
  await expect.poll(() => joining).toBe(true);
  // A route transition can keep the outgoing lobby mounted after Back.
  await page.goBack();
  confirmJoin!();
  await expect(page.getByRole("button", { name: "开始游戏" })).toBeVisible();
  await expect.poll(() => closed).toBe(true);
  await page.getByRole("button", { name: "开始游戏" }).click();
  await expect(page.getByTestId("match-mode-custom-room")).toBeVisible();
  await expect(page.getByTestId("match-modal-join")).toBeHidden();
});

test("reload does not reopen a dismissed classic room", async ({ page }) => {
  await openClassic(page, "408");
  await expect(page.getByRole("dialog", { name: "怀旧服" })).toBeHidden();
  await expect(page.getByRole("dialog").locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("match-modal-join")).toBeHidden();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("match-mode-custom-room")).toBeVisible();
  await expect(page.getByTestId("match-modal-join")).toBeHidden();
});
