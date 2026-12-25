import {
  expect,
  type Locator,
  type Page,
  test,
  type WebSocketRoute,
} from "@playwright/test";
import {
  YGOProCtosChat,
  YGOProCtosJoinGame,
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

async function enterWaitroom(page: Page) {
  await mockLobbyResources(page);
  const chats: string[] = [];
  await page.routeWebSocket(
    /^wss:\/\/(koishi\.momobako\.com|bots\.example\.test)/,
    (socket: WebSocketRoute) => {
      socket.onMessage((data) => {
        const frame = Buffer.from(data);
        const body = frame.subarray(3);
        if (frame[2] === YGOProCtosJoinGame.identifier) {
          const { pass } = new YGOProCtosJoinGame().fromPayload(body);
          if (pass === "party") {
            socket.send(Buffer.concat([join(0), role(16), seat("Host", 0)]));
          }
        }
        if (frame[2] === YGOProCtosChat.identifier) {
          chats.push(new YGOProCtosChat().fromPayload(body).msg);
        }
      });
    },
  );
  await page.goto("/match");
  await page.getByTestId("match-mode-custom-room").click();
  await page.getByTestId("match-modal-player").fill("Host");
  await page.getByTestId("match-modal-password").fill("party");
  await page.getByTestId("match-modal-join").click();
  await expect(page.getByTestId("waitroom-player-me")).toHaveAttribute(
    "data-player-name",
    "Host",
  );
  return { chats };
}

async function composerMetrics(field: Locator) {
  return field.evaluate((element) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const row = element.parentElement!;
    const rowRect = row.getBoundingClientRect();
    const button = row.querySelector("button")!;
    const buttonRect = button.getBoundingClientRect();
    const iconRect = button.querySelector("svg")!.getBoundingClientRect();
    return {
      height: rect.height,
      right: rect.right,
      buttonLeft: buttonRect.left,
      center: rect.top + rect.height / 2,
      rowCenter: rowRect.top + rowRect.height / 2,
      iconCenter: iconRect.top + iconRect.height / 2,
      paddingTop: parseFloat(style.paddingTop),
      paddingBottom: parseFloat(style.paddingBottom),
      paddingLeft: parseFloat(style.paddingLeft),
      paddingRight: parseFloat(style.paddingRight),
      boxSizing: style.boxSizing,
      borderRadius: style.borderRadius,
      outlineWidth: style.outlineWidth,
      outlineColor: style.outlineColor,
      outlineOffset: style.outlineOffset,
      boxShadow: style.boxShadow,
      overflowY: style.overflowY,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
      placeholder: element.getAttribute("placeholder"),
    };
  });
}

function expectSingleLineLayout(
  metrics: Awaited<ReturnType<typeof composerMetrics>>,
) {
  expect(metrics.placeholder).toBe("请输入聊天内容");
  expect(metrics.boxSizing).toBe("border-box");
  expect(metrics.paddingLeft).toBeGreaterThanOrEqual(8);
  expect(metrics.paddingRight).toBeGreaterThanOrEqual(8);
  expect(metrics.paddingTop).toBeGreaterThanOrEqual(4);
  expect(metrics.paddingBottom).toBeGreaterThanOrEqual(4);
  expect(metrics.height).toBeGreaterThanOrEqual(32);
  expect(metrics.borderRadius).toBe("9px");
  expect(metrics.outlineWidth).toBe("2px");
  expect(metrics.outlineColor).toBe("rgb(115, 225, 255)");
  expect(metrics.outlineOffset).toBe("-1px");
  expect(metrics.boxShadow).not.toBe("none");
  expect(Math.abs(metrics.center - metrics.rowCenter)).toBeLessThan(1);
  expect(Math.abs(metrics.iconCenter - metrics.center)).toBeLessThan(2);
}

const wrappedMessage = "hello ".repeat(10);
const overflowingMessage = "hello ".repeat(60);

test.describe("waiting room chat composer", () => {
  test.use({ viewport: { width: 1280, height: 1000 } });

  test("grows for wrapped drafts and restores the single line after sending", async ({
    page,
  }) => {
    const { chats } = await enterWaitroom(page);
    const field = page.getByTestId("waitroom-chat-input");
    const send = page.getByTestId("waitroom-chat-send");
    await field.click();
    await field.fill("he");
    await expect(field).toBeFocused();

    const single = await composerMetrics(field);
    expectSingleLineLayout(single);
    await expect(field).toHaveValue("he");

    await field.fill(wrappedMessage);
    await expect
      .poll(async () => (await composerMetrics(field)).height)
      .toBeGreaterThan(single.height);
    const wrapped = await composerMetrics(field);
    expect(wrapped.scrollHeight).toBeLessThanOrEqual(wrapped.clientHeight + 1);
    expect(wrapped.right).toBeLessThanOrEqual(wrapped.buttonLeft - 1);
    expect(Math.abs(wrapped.iconCenter - wrapped.center)).toBeLessThan(2);
    expect(chats).toEqual([]);

    await field.fill(overflowingMessage);
    await expect
      .poll(async () => (await composerMetrics(field)).height)
      .toBeGreaterThan(wrapped.height);
    const overflowing = await composerMetrics(field);
    expect(overflowing.scrollHeight).toBeGreaterThan(overflowing.clientHeight);
    expect(overflowing.overflowY).toBe("auto");
    await field.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    expect(
      await field.evaluate((element) => element.scrollTop),
    ).toBeGreaterThan(0);

    await field.fill("");
    await expect
      .poll(async () => (await composerMetrics(field)).height)
      .toBe(single.height);

    await field.fill(wrappedMessage);
    await expect
      .poll(async () => (await composerMetrics(field)).height)
      .toBeGreaterThan(single.height);
    await field.press("Enter");
    await expect.poll(() => chats.at(-1)).toBe(wrappedMessage);
    await expect(field).toHaveValue("");
    await expect
      .poll(async () => (await composerMetrics(field)).height)
      .toBe(single.height);

    await field.fill("clicked send");
    await send.click();
    await expect.poll(() => chats.at(-1)).toBe("clicked send");
    await expect(field).toHaveValue("");
    await expect
      .poll(async () => (await composerMetrics(field)).height)
      .toBe(single.height);

    await field.fill("unsent draft");
    expect(chats).toEqual([wrappedMessage, "clicked send"]);
    await expect(field).toHaveValue("unsent draft");
  });

  test.describe("narrow viewport", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("keeps the composer centered without horizontal overflow", async ({
      page,
    }) => {
      const { chats } = await enterWaitroom(page);
      const field = page.getByTestId("waitroom-chat-input");
      await field.scrollIntoViewIfNeeded();
      await field.click();
      await field.fill("he");

      const single = await composerMetrics(field);
      expectSingleLineLayout(single);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(390);

      await field.fill(wrappedMessage);
      await expect
        .poll(async () => (await composerMetrics(field)).height)
        .toBeGreaterThan(single.height);
      const wrapped = await composerMetrics(field);
      expect(wrapped.scrollHeight).toBeLessThanOrEqual(
        wrapped.clientHeight + 1,
      );
      expect(wrapped.right).toBeLessThanOrEqual(wrapped.buttonLeft - 1);
      expect(Math.abs(wrapped.iconCenter - wrapped.center)).toBeLessThan(2);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(390);

      await field.press("Enter");
      await expect.poll(() => chats.at(-1)).toBe(wrappedMessage);
      await expect(field).toHaveValue("");
      await expect
        .poll(async () => (await composerMetrics(field)).height)
        .toBe(single.height);
    });
  });
});
