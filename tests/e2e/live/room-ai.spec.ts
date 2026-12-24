import { expect, test } from "@playwright/test";
import {
  YGOProCtosChat,
  YGOProCtosJoinGame,
  YGOProCtosKick,
  YGOProStocHsPlayerEnter,
} from "ygopro-msg-encode";

import { YgoProPacket } from "../../../src/api/ocgcore/ocgAdapter/packet";
import { createCustomRoom, LIVE_E2E_ENABLED } from "../helpers/live";

test("Koishi lists public opponents and seats one AI per command", async ({
  page,
}, info) => {
  test.skip(!LIVE_E2E_ENABLED);
  info.setTimeout(Number(process.env.LIVE_E2E_TIMEOUT ?? 240000));
  const add = page.getByRole("button", { name: "添加 AI" });
  const chat = page.getByTestId("waitroom-chat-input");
  const opponent = page.getByTestId("waitroom-player-op");
  const commands: string[] = [];
  const titles: string[] = [];
  const pageTurns: number[] = [];
  let menuConnections = 0;
  page.on("websocket", (socket) => {
    let menu = false;
    socket.on("framesent", ({ payload }) => {
      if (!Buffer.isBuffer(payload)) return;
      if (payload[2] === YGOProCtosJoinGame.identifier) {
        menu =
          new YGOProCtosJoinGame().fromPayload(payload.subarray(3)).pass ===
          "B";
        if (menu) menuConnections++;
      }
      if (payload[2] === YGOProCtosKick.identifier)
        pageTurns.push(
          menu ? new YGOProCtosKick().fromPayload(payload.subarray(3)).pos : -1,
        );
      if (payload[2] === YGOProCtosChat.identifier)
        commands.push(
          new YGOProCtosChat().fromPayload(payload.subarray(3)).msg,
        );
    });
    socket.on("framereceived", ({ payload }) => {
      if (!menu || !Buffer.isBuffer(payload)) return;
      for (const packet of YgoProPacket.deserialize(
        Uint8Array.from(payload).buffer,
      )) {
        if (packet.proto === YGOProStocHsPlayerEnter.identifier) {
          const { name } = new YGOProStocHsPlayerEnter().fromPayload(
            packet.exData,
          );
          if (name.includes(" - ") || name.length === 20) titles.push(name);
        }
      }
    });
  });

  for (const action of ["named", "random", "manual-random", "manual-named"]) {
    const room = await createCustomRoom(page, {
      roomPassword: "neos-" + Date.now().toString(36),
    });
    await expect(add).toBeEnabled();
    const named = action.endsWith("named");
    const command = named ? "/ai 伊芙·墨菲" : "/ai";
    commands.length = 0;
    if (action.startsWith("manual")) {
      await chat.fill(command);
      await chat.press("Enter");
    } else {
      await chat.fill("保留草稿");
      const started = Date.now();
      await add.click();
      if (named) {
        const list = page.getByTestId("room-ai-list");
        await expect(list).toBeVisible({ timeout: 25000 });
        const coldMs = Date.now() - started;
        const observed = await list
          .getByRole("button")
          .evaluateAll((rows) =>
            rows.map((row) =>
              [
                row.querySelector("strong")!.textContent,
                row.querySelector("span")!.textContent,
              ]
                .join(" - ")
                .slice(0, 20),
            ),
          );
        expect(observed).toEqual([...new Set(titles)]);
        expect(pageTurns.every((slot) => slot === 3)).toBe(true);
        console.log(
          "Pages",
          pageTurns.length + 1,
          "public titles",
          titles.length,
          "distinct",
          observed.length,
          observed,
        );
        await page.screenshot({ path: info.outputPath("picker.png") });
        await page.keyboard.press("Escape");
        await expect(list).toBeHidden();
        await expect(chat).toHaveValue("保留草稿");
        await expect(page.getByTestId("waitroom-player-me")).toHaveAttribute(
          "data-player-name",
          room.playerName,
        );
        await expect(opponent).toHaveAttribute("data-player-name", "");
        expect(commands).toEqual([]);
        await page.screenshot({ path: info.outputPath("cancel.png") });
        const reopened = Date.now();
        await add.click();
        await expect(list).toBeVisible();
        console.log("Menu load (ms)", {
          cold: coldMs,
          cached: Date.now() - reopened,
        });
        await page
          .getByRole("button", { name: /伊芙·墨菲.*Toadally Awesome/ })
          .click();
      } else {
        await page.getByRole("button", { name: "随机 AI" }).click();
      }
      await expect(chat).toHaveValue("保留草稿");
    }
    await expect(opponent).toHaveAttribute(
      "data-player-name",
      named ? /伊芙·墨菲/ : /.+/,
      { timeout: 20000 },
    );
    await expect(add).toBeHidden();
    expect(commands).toEqual([command]);
    expect(pageTurns).not.toContain(-1);
    expect(menuConnections).toBe(1);
    console.log(
      action,
      commands,
      await opponent.getAttribute("data-player-name"),
    );
    await page.screenshot({ path: info.outputPath(action + ".png") });
    await page.getByRole("button", { name: "退出房间" }).click();
    await expect(page).toHaveURL(/\/match/);
  }
});
