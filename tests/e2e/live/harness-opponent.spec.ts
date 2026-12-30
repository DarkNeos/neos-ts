import { expect, test } from "@playwright/test";
import {
  chooseRockPaperScissors,
  expectDuelStarted,
  LIVE_E2E_ENABLED,
} from "../helpers/live";
import { readFile } from "node:fs/promises";
import { readYrp3dPackets } from "ygopro-yrp3d-encode";
import { uploadReplay } from "../helpers/replay";
import { openOpponent } from "../helpers/opponent";

test("one tab pairs two Koishi seats and records the host result", async ({
  page,
}) => {
  test.skip(!LIVE_E2E_ENABLED);
  test.setTimeout(120_000);
  const evidence = async (name: string) => {
    if (process.env.AGENT_EVIDENCE)
      await page.screenshot({
        path: process.env.AGENT_EVIDENCE + "/" + name + ".png",
      });
  };
  const sends: number[][][] = [];
  page.on("websocket", (ws) => {
    if (!ws.url().includes("koishi.")) return;
    const sent: number[][] = [];
    sends.push(sent);
    ws.on("framesent", ({ payload }) => sent.push([...Buffer.from(payload)]));
  });
  const harness = await openOpponent(page);
  await evidence("invite");
  const call = await harness.invite();
  const ready = await call("waitForAction");
  expect(ready?.action, JSON.stringify(await call("status"))).toBe("ready");
  expect(sends).toHaveLength(2);
  expect(sends.map((p) => p.map((q) => q[2]))).toEqual([
    [16, 18],
    [16, 18],
  ]);
  expect(await call("ready", ready.requestId)).toBe("submitted");
  expect(await call("ready", ready.requestId)).toBe("rejected");
  await page.getByTestId("waitroom-ready-toggle").click();
  const start = page.getByTestId("waitroom-start");
  await expect(start).toBeEnabled();
  await evidence("waiting");
  await start.click();
  const hand = await call("waitForAction");
  expect(hand.action).toBe("chooseHand");
  expect(await call("chooseHand", hand.requestId, "rock")).toBe("submitted");
  await chooseRockPaperScissors(page, "scissors");
  const turn = await call("waitForAction");
  expect(turn.action).toBe("chooseTurn");
  expect(await call("chooseTurn", turn.requestId, "first")).toBe("submitted");
  expect(await call("waitForAction")).toEqual({ action: "duel" });
  await expectDuelStarted(page);
  const first = await call("waitForDecision");
  expect(first.perspective).toBe("first");
  expect(
    first.cards.some((c) => c.side === "opponent" && c.zone === "HAND"),
  ).toBeFalsy();
  expect(await harness.evaluate("!!window.neosDuelAgent")).toBe(false);
  await evidence("duel");
  expect(await call("heartbeat")).toBe(true);
  let d = first;
  for (let i = 0; i < 12; i++) {
    const action = d.actions.find(
      (a) => a.description === "PASS chain" || a.description === "PHASE end",
    );
    expect(action).toBeTruthy();
    const answer = {
      requestId: d.requestId,
      revision: d.revision,
      actionId: action.id,
    };
    expect(await call("act", answer)).toBe("submitted");
    expect(await call("act", answer)).toBe("rejected");
    if (action.description === "PHASE end") break;
    d = await call("waitForDecision", d.requestId);
  }
  await page.getByTestId("duel-surrender").click({ force: true });
  await page.getByTestId("duel-surrender-confirm").last().click();
  await expect(page.getByTestId("duel-end-modal")).toBeVisible();
  await expect.poll(async () => (await call("status"))?.result).toBe("win");
  await evidence("result");
  expect(await call("deck")).toBeNull();
  expect(await call("observe")).toBeNull();
  expect(sends.map((list) => list.filter((p) => p[2] === 2).length)).toEqual([
    1, 1,
  ]);
  expect(sends[0].find((p) => p[2] === 2)).not.toEqual(
    sends[1].find((p) => p[2] === 2),
  );
  const pending = page.waitForEvent("download");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "保存录像", exact: true })
    .click();
  const download = await pending;
  const path = test.info().outputPath("human.neos.yrp3d");
  await download.saveAs(path);
  if (process.env.AGENT_EVIDENCE)
    await download.saveAs(process.env.AGENT_EVIDENCE + "/human.neos.yrp3d");
  const records = readYrp3dPackets(await readFile(path));
  const starts = records.filter((r) => r.type === 4);
  expect(starts).toHaveLength(1);
  expect(starts[0].payload[0]).toBe(1);
  expect(records.filter((r) => r.type === 5)).toHaveLength(1);
  await uploadReplay(page, path);
  await expect(page.getByTestId("replay-toggle")).toBeVisible();
  expect(await call("pending")).toBeNull();
  expect(await call("observe")).toBeNull();
  await evidence("replay");
});
