import { expect, type Page, test } from "@playwright/test";
import {
  YGOProCtosJoinGame,
  YGOProStocHsPlayerEnter,
  YGOProStocJoinGame,
  YGOProStocTypeChange,
} from "ygopro-msg-encode";

import { returningDeckEditor } from "./helpers/deckTour";
import { mockLobbyResources } from "./helpers/lobbyResources";

test.beforeEach(returningDeckEditor);

const joinIdentifier = YGOProCtosJoinGame.identifier;
const joinReply = (mode = 1, name = "Host") =>
  Buffer.concat([
    new YGOProStocJoinGame().fromPartial({ info: { mode } }).toFullPayload(),
    new YGOProStocTypeChange().fromPartial({ type: 16 }).toFullPayload(),
    new YGOProStocHsPlayerEnter().fromPartial({ name, pos: 0 }).toFullPayload(),
  ]);

function readJoinPass(data: string | Buffer) {
  const frame = Buffer.from(data);
  if (frame[2] !== joinIdentifier) return undefined;
  return new YGOProCtosJoinGame().fromPayload(frame.subarray(3)).pass;
}

/** Route the two SRVPro2 entries and record the room password that is sent. */
async function recordKoishiJoins(page: Page) {
  const passwords: string[] = [];
  await page.routeWebSocket(/koishi\.momobako\.com:(7211|889)/, (socket) => {
    socket.onMessage((data) => {
      const pass = readJoinPass(data);
      if (pass === undefined) return;
      passwords.push(pass);
      socket.send(joinReply());
    });
  });
  return passwords;
}

async function pick(page: Page, testId: string, label: string) {
  await page.getByTestId(testId).click();
  await page
    .locator(".neos-select-item-option")
    .filter({ hasText: label })
    .click();
}

async function openCustomRoom(page: Page) {
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("match-mode-custom-room")).toBeVisible();
  await page.getByTestId("match-mode-custom-room").click();
  await expect(page.getByTestId("match-modal-join")).toBeVisible();
}

test("Koishi advanced options fill the password with the selected room-name codes", async ({
  page,
}) => {
  await mockLobbyResources(page);
  const passwords = await recordKoishiJoins(page);
  await openCustomRoom(page);

  const toggle = page.getByTestId("match-advanced-toggle");
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("match-advanced-panel")).toHaveCount(0);

  await page.getByTestId("match-modal-player").fill("Host");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("match-advanced-panel")).toBeVisible();

  await pick(page, "match-advanced-mode", "比赛模式");
  await page.getByTestId("match-advanced-time-limit").fill("10");
  await page.getByTestId("match-advanced-room-name").fill("房间名");
  await expect(page.getByTestId("match-advanced-preview")).toHaveText(
    "M,TM10#房间名",
  );
  await expect(page.getByTestId("match-modal-password")).toHaveValue(
    "M,TM10#房间名",
  );
  await page.getByTestId("match-modal-join").click();
  await expect.poll(() => passwords).toEqual(["M,TM10#房间名"]);
  await expect(page).toHaveURL(/\/waitroom/);
  const room = page.getByRole("heading", { name: /比赛模式/ });
  const chat = page.getByTestId("waitroom-chat").getByRole("heading");
  for (const heading of [room, chat]) {
    await expect(heading).toBeVisible();
    await expect(heading).toHaveCSS("border-left-width", "0px");
  }
  await expect(chat).toHaveCSS(
    "padding-left",
    await room.evaluate((el) => getComputedStyle(el).paddingLeft),
  );
});

test("an empty room name shrinks its generated name to fit the limit", async ({
  page,
}) => {
  await mockLobbyResources(page);
  const passwords = await recordKoishiJoins(page);
  await openCustomRoom(page);
  await page.getByTestId("match-advanced-toggle").click();
  await page.getByTestId("match-advanced-time-limit").fill("10");
  await page.getByTestId("match-advanced-start-hand").fill("6");
  await page.getByTestId("match-advanced-draw-count").fill("2");
  await pick(page, "match-advanced-duel-rule", "大师规则3");
  await expect(page.getByTestId("match-advanced-preview")).toHaveText(
    "TM10,ST6,DR2,MR3#Neo",
  );
  await expect(page.getByTestId("match-advanced-issues")).toHaveCount(0);
  await page.getByTestId("match-modal-join").click();
  await expect.poll(() => passwords).toEqual(["TM10,ST6,DR2,MR3#Neo"]);
  await expect(page).toHaveURL(/\/waitroom/);
});

test("tag mode is chosen from the advanced duel-mode selector", async ({
  page,
}) => {
  await mockLobbyResources(page);
  const passwords = await recordKoishiJoins(page);
  await openCustomRoom(page);
  await expect(
    page.getByRole("button", { name: "生成双人组队房密码" }),
  ).toHaveCount(0);
  await page.getByTestId("match-advanced-toggle").click();
  await pick(page, "match-advanced-mode", "双人组队（2v2）");
  await page.getByTestId("match-advanced-room-name").fill("tag room");
  await expect(page.getByTestId("match-advanced-preview")).toHaveText(
    "T#tag room",
  );
  await page.getByTestId("match-modal-join").click();
  await expect.poll(() => passwords).toEqual(["T#tag room"]);
  await expect(page).toHaveURL(/\/waitroom/);
});

test("advanced values outside the server ranges are reported and block submission", async ({
  page,
}) => {
  await mockLobbyResources(page);
  const passwords = await recordKoishiJoins(page);
  await openCustomRoom(page);
  await page.getByTestId("match-advanced-toggle").click();
  const join = page.getByTestId("match-modal-join");

  const lp = page.getByTestId("match-advanced-start-lp");
  await lp.fill("100000");
  await expect(page.getByTestId("match-advanced-issues")).toContainText(
    "1–99999",
  );
  await expect(lp).toHaveAttribute("aria-invalid", "true");
  await join.click();
  expect(passwords).toEqual([]);

  await lp.fill("99999");
  await page.getByTestId("match-advanced-start-hand").fill("41");
  await expect(page.getByTestId("match-advanced-issues")).toContainText("1–40");
  await join.click();
  expect(passwords).toEqual([]);
  await page.getByTestId("match-advanced-start-hand").fill("40");
  await page.getByTestId("match-advanced-draw-count").fill("35");

  await pick(page, "match-advanced-time-unit", "秒");
  await page.getByTestId("match-advanced-time-limit").fill("1000");
  await expect(page.getByTestId("match-advanced-issues")).toContainText(
    "60–999",
  );
  await page.getByTestId("match-advanced-time-limit").fill("999");

  await page.getByTestId("match-advanced-room-name").fill("a".repeat(18));
  await expect(page.getByTestId("match-advanced-issues")).toContainText(
    "超过 20 字上限",
  );
  await expect(page.getByTestId("match-modal-password")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await join.click();
  expect(passwords).toEqual([]);

  // Clearing the numeric fields leaves room for the separator: M# plus an
  // 18-character name is exactly the 20-unit limit.
  await page.getByTestId("match-advanced-start-lp").fill("");
  await page.getByTestId("match-advanced-start-hand").fill("");
  await page.getByTestId("match-advanced-draw-count").fill("");
  await page.getByTestId("match-advanced-time-limit").fill("");
  await page.getByTestId("match-advanced-room-name").fill("b".repeat(18));
  await pick(page, "match-advanced-mode", "比赛模式");
  await expect(page.getByTestId("match-advanced-issues")).toHaveCount(0);
  await expect(page.getByTestId("match-advanced-preview")).toHaveText(
    "M#" + "b".repeat(18),
  );

  await join.click();
  await expect.poll(() => passwords).toEqual(["M#" + "b".repeat(18)]);
});

test("switching servers clears the advanced draft and its generated password", async ({
  page,
}) => {
  await mockLobbyResources(page);
  const passwords = await recordKoishiJoins(page);
  await openCustomRoom(page);
  await page.getByTestId("match-advanced-toggle").click();
  await pick(page, "match-advanced-mode", "比赛模式");
  await page.getByTestId("match-advanced-time-limit").fill("10");
  await page.getByTestId("match-advanced-room-name").fill("房间名");
  await expect(page.getByTestId("match-modal-password")).toHaveValue(
    "M,TM10#房间名",
  );

  await pick(page, "match-modal-server", "超先行服");
  await expect(page.getByTestId("match-advanced-toggle")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(page.getByTestId("match-advanced-panel")).toHaveCount(0);
  await expect(page.getByTestId("match-modal-password")).toHaveValue("");
  await page.getByTestId("match-advanced-toggle").click();
  await expect(page.getByTestId("match-advanced-mode")).toContainText(
    "单局模式",
  );
  await expect(page.getByTestId("match-advanced-preview")).toHaveText("—");

  await pick(page, "match-modal-server", "408环境");
  await expect(page.getByTestId("match-advanced-toggle")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(page.getByTestId("match-modal-password")).toHaveValue("");
  await pick(page, "match-modal-server", "自定义服务器");
  await expect(page.getByTestId("match-advanced-toggle")).toHaveCount(0);

  await pick(page, "match-modal-server", "Koishi服");
  await page.getByTestId("match-advanced-toggle").click();
  await expect(page.getByTestId("match-advanced-mode")).toContainText(
    "单局模式",
  );
  await expect(page.getByTestId("match-advanced-time-limit")).toHaveValue("");
  await expect(page.getByTestId("match-advanced-room-name")).toHaveValue("");

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByTestId("match-mode-custom-room").click();
  await expect(page.getByTestId("match-advanced-toggle")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(page.getByTestId("match-modal-password")).toHaveValue("");
  expect(passwords).toEqual([]);
});

test("a manually edited room password is submitted unchanged", async ({
  page,
}) => {
  await mockLobbyResources(page);
  const passwords = await recordKoishiJoins(page);
  await openCustomRoom(page);
  await page.getByTestId("match-modal-password").fill("party");
  await page.getByTestId("match-modal-join").click();
  await expect.poll(() => passwords).toEqual(["party"]);

  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await page.getByTestId("match-mode-custom-room").click();
  await page.getByTestId("match-advanced-toggle").click();
  await pick(page, "match-advanced-mode", "比赛模式");
  await page.getByTestId("match-advanced-room-name").fill("custom name");
  await expect(page.getByTestId("match-modal-password")).toHaveValue(
    "M#custom name",
  );
  await page.getByTestId("match-modal-password").fill("manually edited");
  await page.getByTestId("match-modal-join").click();
  await expect.poll(() => passwords).toEqual(["party", "manually edited"]);
});

function decodeRoomOptions(pass: string, secret: number) {
  const buffer = Buffer.from(pass.slice(0, 8), "base64");
  const key = (secret % 65535) + 1;
  for (let offset = 0; offset < 6; offset += 2)
    buffer.writeUInt16LE(buffer.readUInt16LE(offset) ^ key, offset);
  const sum = [1, 2, 3, 4, 5].reduce(
    (total, offset) => total + buffer[offset],
    0,
  );
  return {
    action: buffer[1] >> 4,
    duelRule: (buffer[1] >> 1) & 7,
    autoDeath: !!(buffer[1] & 1),
    rule: buffer[2] >> 5,
    mode: (buffer[2] >> 3) & 3,
    noCheckDeck: !!(buffer[2] & 2),
    noShuffleDeck: !!(buffer[2] & 1),
    startLp: buffer.readUInt16LE(3),
    startHand: buffer[5] >> 4,
    drawCount: buffer[5] & 15,
    validChecksum: buffer[0] === (-sum & 0xff),
  };
}

async function loginForMc(page: Page) {
  await page.route(/sapi\.moecube\.com:444\/accounts\/authUser/, (route) =>
    route.fulfill({ json: { u16Secret: 12345 } }),
  );
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("match-mode-mc-custom-room")).toBeVisible();
  await page.evaluate(async () => {
    const { initializeApp } = await import("/src/ui/Layout/utils.ts");
    await initializeApp();
    const { accountStore } = await import("/src/stores/index.ts");
    accountStore.login({
      id: 12345,
      username: "mc-room-test",
      name: "MC room test",
      email: "mc@example.test",
      token: "fixture",
      external_id: 12345,
      avatar_url: "",
    });
  });
  await page.getByTestId("match-mode-mc-custom-room").click();
  await expect(page.getByTestId("mc-room-advanced-toggle")).toBeVisible();
}

test("MyCard advanced controls are packed into the existing private-room request", async ({
  page,
}) => {
  await mockLobbyResources(page);
  const passwords: string[] = [];
  await page.routeWebSocket(/tiramisu\.moenext\.com:7912/, (socket) => {
    socket.onMessage((data) => {
      const pass = readJoinPass(data);
      if (pass === undefined) return;
      passwords.push(pass);
      socket.send(joinReply(0));
    });
  });
  await loginForMc(page);
  await expect(
    page.getByRole("dialog").locator("form > div:has(output)"),
  ).toHaveCSS("border-left-width", "0px");

  const toggle = page.getByTestId("mc-room-advanced-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("mc-room-advanced-panel")).toHaveCount(0);
  await expect(page.getByTestId("mc-room-start_lp")).toHaveCount(0);

  await toggle.click();
  await expect(page.getByTestId("mc-room-advanced-panel")).toBeVisible();
  await expect(page.getByTestId("mc-room-start_lp")).toHaveValue("8000");
  await page.getByTestId("mc-room-start_lp").fill("12000");
  await page.getByTestId("mc-room-start_hand").fill("7");
  await page.getByTestId("mc-room-draw_count").fill("2");
  await pick(page, "mc-room-mode", "单局模式");
  await pick(page, "mc-room-rule", "TCG");
  await pick(page, "mc-room-duel_rule", "大师规则3");
  await page.getByTestId("mc-room-no_check_deck").check();
  await page.getByTestId("mc-room-no_shuffle_deck").check();
  await page.getByTestId("mc-room-auto_death").check();
  await page.getByTestId("mc-room-create").click();

  await expect.poll(() => passwords.length).toBe(1);
  expect(decodeRoomOptions(passwords[0], 12345)).toEqual({
    action: 2,
    duelRule: 3,
    autoDeath: true,
    rule: 1,
    mode: 0,
    noCheckDeck: true,
    noShuffleDeck: true,
    startLp: 12000,
    startHand: 7,
    drawCount: 2,
    validChecksum: true,
  });
  await expect(page).toHaveURL(/\/waitroom/);
});

test("the collapsed MyCard form keeps creating a private room with the defaults", async ({
  page,
}) => {
  await mockLobbyResources(page);
  const passwords: string[] = [];
  await page.routeWebSocket(/tiramisu\.moenext\.com:7912/, (socket) => {
    socket.onMessage((data) => {
      const pass = readJoinPass(data);
      if (pass === undefined) return;
      passwords.push(pass);
      socket.send(joinReply(1));
    });
  });
  await loginForMc(page);
  await page.getByTestId("mc-room-create").click();
  await expect.poll(() => passwords.length).toBe(1);
  expect(decodeRoomOptions(passwords[0], 12345)).toEqual({
    action: 2,
    duelRule: 5,
    autoDeath: false,
    rule: 0,
    mode: 1,
    noCheckDeck: false,
    noShuffleDeck: false,
    startLp: 8000,
    startHand: 5,
    drawCount: 1,
    validChecksum: true,
  });
  await expect(page).toHaveURL(/\/waitroom/);
});

test("MyCard numeric fields are bounded by the packed field widths", async ({
  page,
}) => {
  await mockLobbyResources(page);
  const passwords: string[] = [];
  await page.routeWebSocket(/tiramisu\.moenext\.com:7912/, (socket) => {
    socket.onMessage((data) => {
      const pass = readJoinPass(data);
      if (pass === undefined) return;
      passwords.push(pass);
      socket.send(joinReply(1));
    });
  });
  await loginForMc(page);
  await page.getByTestId("mc-room-advanced-toggle").click();
  const create = page.getByTestId("mc-room-create");

  await page.getByTestId("mc-room-start_lp").fill("65536");
  await expect(page.getByText("1 到 65535")).toBeVisible();
  await expect(page.getByTestId("mc-room-start_lp")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await create.click();
  expect(passwords).toEqual([]);

  await page.getByTestId("mc-room-start_lp").fill("65535");
  await page.getByTestId("mc-room-start_hand").fill("16");
  await create.click();
  expect(passwords).toEqual([]);
  await expect(page.getByTestId("mc-room-start_hand")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await page.getByTestId("mc-room-start_hand").fill("15");
  await page.getByTestId("mc-room-draw_count").fill("16");
  await create.click();
  expect(passwords).toEqual([]);
  await page.getByTestId("mc-room-draw_count").fill("15");

  await pick(page, "mc-room-mode", "双人组队（2v2）");
  await expect(page.getByTestId("mc-room-start_lp_tag")).toHaveValue("16000");
  await page.getByTestId("mc-room-start_lp_tag").fill("65536");
  await create.click();
  expect(passwords).toEqual([]);
  await page.getByTestId("mc-room-start_lp_tag").fill("65535");
  await create.click();
  await expect.poll(() => passwords.length).toBe(1);
  expect(decodeRoomOptions(passwords[0], 12345)).toMatchObject({
    mode: 2,
    startLp: 65535,
    startHand: 15,
    drawCount: 15,
    validChecksum: true,
  });
});
