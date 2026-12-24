import { expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import {
  YGOProCtosChat,
  YGOProCtosJoinGame,
  YGOProCtosKick,
  YGOProStocHsPlayerEnter,
  YGOProStocJoinGame,
  YGOProStocTypeChange,
} from "ygopro-msg-encode";

import { mockLobbyResources } from "./helpers/lobbyResources";

const join = (mode: number) =>
  new YGOProStocJoinGame().fromPartial({ info: { mode } }).toFullPayload();
const role = (type: number) =>
  new YGOProStocTypeChange().fromPartial({ type }).toFullPayload();
const seat = (name: string, pos: number) =>
  new YGOProStocHsPlayerEnter().fromPartial({ name, pos }).toFullPayload();
const add = (page: Page) => page.getByRole("button", { name: "添加 AI" });

async function rooms(
  page: Page,
  onMenu: (socket: WebSocketRoute) => void,
  mode = 0,
) {
  await mockLobbyResources(page);
  const rooms: WebSocketRoute[] = [];
  const chats: string[] = [];
  const kicks: string[] = [];
  await page.routeWebSocket(
    /^wss:\/\/(koishi\.momobako\.com|bots\.example\.test)/,
    (socket) => {
      socket.onMessage((data) => {
        const frame = Buffer.from(data);
        const body = frame.subarray(3);
        if (frame[2] === YGOProCtosJoinGame.identifier) {
          const { pass } = new YGOProCtosJoinGame().fromPayload(body);
          if (pass === "B") return onMenu(socket);
          rooms.push(socket);
          socket.send(Buffer.concat([join(mode), role(16), seat("Host", 0)]));
        }
        if (frame[2] === YGOProCtosChat.identifier)
          chats.push(new YGOProCtosChat().fromPayload(body).msg);
        if (frame[2] === YGOProCtosKick.identifier) kicks.push(socket.url());
      });
    },
  );
  await page.goto("/match");
  return { rooms, chats, kicks };
}

async function enter(page: Page, pass = "party", server?: string) {
  await page.getByTestId("match-mode-custom-room").click();
  if (server) {
    await page.getByTestId("match-modal-server").click();
    await page
      .locator(".neos-select-item-option")
      .filter({ hasText: server })
      .click();
    if (server === "自定义服务器")
      await page
        .getByTestId("match-modal-server-address")
        .fill("wss://bots.example.test/game");
  }
  await page.getByTestId("match-modal-player").fill("Host");
  await page.getByTestId("match-modal-password").fill(pass);
  await page.getByTestId("match-modal-join").click();
  await expect(page.getByTestId("waitroom-player-me")).toHaveAttribute(
    "data-player-name",
    "Host",
  );
}

test("the picker follows host and tag capacity changes, even while open", async ({
  page,
}) => {
  const { rooms: active, chats } = await rooms(page, () => {}, 2);
  await enter(page, "TAG#party");
  const room = active[0];
  await add(page).click();
  const random = page.getByRole("button", { name: "随机 AI" });
  await expect(random).toBeVisible();
  room.send(Buffer.from(role(0)));
  await expect(random).toBeHidden();
  await expect(add(page)).toBeHidden();
  room.send(Buffer.concat([role(16), seat("B", 1), seat("C", 2)]));
  await add(page).click();
  await expect(random).toBeVisible();
  room.send(Buffer.from(seat("D", 3)));
  await expect(random).toBeHidden();
  await expect(add(page)).toBeHidden();
  expect(chats).toEqual([]);
});

test("a real player response cannot be paged and failed lookup preserves both chat and random", async ({
  page,
}, info) => {
  const { chats, kicks } = await rooms(page, (socket) => {
    socket.send(
      Buffer.concat([
        join(2),
        role(16),
        ...["A - a", "B - b", "C - c", "下一页"].map(seat),
      ]),
    );
  });
  await enter(page);
  const chat = page.getByTestId("waitroom-chat-input");
  await chat.fill("draft");
  await add(page).click();
  await expect(page.getByText(/无法获取这个服务器/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("failure.png") });
  await page
    .getByRole("button", { name: "随机 AI" })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
  await expect.poll(() => chats).toEqual(["/ai"]);
  await expect(chat).toHaveValue("draft");
  await chat.press("Enter");
  await expect.poll(() => chats).toEqual(["/ai", "draft"]);
  expect(kicks).toEqual([]);
});

test("a new server loads only its own menu and disambiguates identical character names", async ({
  page,
}) => {
  const menus: WebSocketRoute[] = [];
  const { chats } = await rooms(page, (socket) => {
    menus.push(socket);
    if (menus.length === 2) return;
    const names =
      menus.length === 1 ? ["Old - Red", ""] : ["Twin - One", "Twin - Two"];
    socket.send(Buffer.concat([join(0), role(23), ...names.map(seat)]));
  });
  await enter(page);
  await add(page).click();
  await expect(page.getByText("Old")).toBeVisible();
  await page.getByRole("button", { name: "关闭" }).click();
  await add(page).click();
  await expect.poll(() => menus.length).toBe(2);
  await page.getByRole("button", { name: "关闭" }).click();
  await page.getByRole("button", { name: "退出房间" }).click();
  await enter(page, "different", "自定义服务器");
  await add(page).click();
  await expect(page.getByText("Twin")).toHaveCount(2);
  expect(menus[2].url()).toBe("wss://bots.example.test/game");
  menus[1].send(
    Buffer.concat([join(0), role(23), seat("Late - Blue", 0), seat("", 1)]),
  );
  await expect(
    page.getByTestId("room-ai-list").getByRole("button"),
  ).toHaveCount(2);
  await expect(page.getByText(/^(Old|Late)$/)).toHaveCount(0);
  await page.getByPlaceholder("搜索角色名或卡组").fill("two");
  await expect(page.getByText("Twin")).toHaveCount(1);
  await page.getByText("Twin").click();
  await expect.poll(() => chats).toEqual(["/ai Two"]);
});

test("reserved random codes have no action and 408 skips B", async ({
  page,
}) => {
  const menus: string[] = [];
  const { chats } = await rooms(page, (socket) => {
    menus.push(socket.url());
  });
  await enter(page, "M");
  await expect(add(page)).toHaveCount(0);
  await page.getByRole("button", { name: "退出房间" }).click();
  await enter(page, "party", "408环境");
  await add(page).click();
  await expect(page.getByText(/无法获取这个服务器/)).toBeVisible();
  await page.getByRole("button", { name: "随机 AI" }).click();
  await expect.poll(() => chats).toContain("/ai");
  expect(menus).toEqual([]);
});

test("opponents keep their deck labels nearby and wrap on narrow screens", async ({
  page,
}) => {
  await rooms(page, (socket) =>
    socket.send(
      Buffer.concat([
        join(0),
        role(23),
        seat("First - Red", 0),
        seat("Second - Blue", 1),
      ]),
    ),
  );
  await enter(page);
  await add(page).click();
  const list = page.getByTestId("room-ai-list");
  const items = list.getByRole("button");
  await expect(items).toHaveCount(2);
  const layout = () =>
    list.evaluate((el) => {
      const [first, second] = [...el.querySelectorAll("button")];
      const name = first.querySelector("strong")!.getBoundingClientRect();
      const deck = first.querySelector("span")!.getBoundingClientRect();
      return {
        sameRow: first.offsetTop === second.offsetTop,
        adjacent: deck.left >= name.right && deck.left - name.right < 20,
        fits: el.scrollWidth === el.clientWidth,
      };
    });
  await expect
    .poll(layout)
    .toEqual({ sameRow: true, adjacent: true, fits: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(layout)
    .toEqual({ sameRow: false, adjacent: true, fits: true });
});
