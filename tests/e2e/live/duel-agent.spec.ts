import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { chromium, expect, test, type TestInfo } from "@playwright/test";
import { fixtureDecision } from "../../../agent/src/duel/attach.ts";
import {
  clickCardAction,
  duelCard,
  expectMyTurn,
  LIVE_E2E_ENABLED,
  readYdkDeck,
  surrenderAndClosePage,
} from "../helpers/live";

test.skip(!LIVE_E2E_ENABLED, "Requires a controlled Koishi AI room.");
for (const tp of ["first", "second"] as const) {
  test(`CDP opening and play going ${tp}`, ({ baseURL }, info) =>
    play(tp, baseURL!, info));
}

async function play(tp: "first" | "second", baseURL: string, info: TestInfo) {
  info.setTimeout(180000);
  const dir = await mkdtemp(path.join(os.tmpdir(), "neos-agent-"));
  const context = await chromium.launchPersistentContext(dir, {
    channel: "chrome",
    baseURL,
    viewport: { width: 1440, height: 900 },
    args: ["--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0"],
  });
  const page = context.pages()[0];
  const screenshot = async (name: string) => {
    if (process.env.AGENT_EVIDENCE)
      await page.screenshot({
        path: path.join(process.env.AGENT_EVIDENCE, `${tp}-${name}.png`),
      });
  };
  let sockets = 0,
    closes = 0,
    loads = 0;
  page.on("websocket", (ws) => {
    if (!ws.url().includes("koishi.")) return;
    sockets++;
    ws.on("close", () => closes++);
  });
  page.on("load", () => loads++);
  let scenario: "pot" | "invalid" | "delay" = "pot";
  let received: (release: () => void) => void;
  let requests = 0;
  const harness = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const { request } = JSON.parse(raw);
    requests++;
    if (scenario === "invalid") {
      res.end(JSON.stringify({ error: "untrusted body" }));
      return;
    }
    if (scenario === "delay")
      await new Promise<void>((resolve) => {
        received(resolve);
      });
    const action = request.legalActions.find(({ description }) =>
      scenario === "delay"
        ? description === "PHASE end"
        : description.startsWith("ACTIVATE ") ||
          description === "PLACE self SZONE[0]",
    );
    res.end(
      JSON.stringify({
        version: 1,
        stepId: request.stepId,
        actionId: action?.id,
        reason: "script",
      }),
    );
  });
  try {
    const other = await context.newPage();
    const port = (
      await readFile(path.join(dir, "DevToolsActivePort"), "utf8")
    ).split("\n")[0];
    const run = (mode: string, ...args: string[]) =>
      promisify(execFile)(
        process.execPath,
        [
          "agent/src/cli.ts",
          `attach-${mode}`,
          "--base-url",
          baseURL,
          "--cdp-port",
          port,
          ...args,
        ],
        { timeout: 70000 },
      ).then(
        ({ stdout }) =>
          stdout
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line)),
        (err) => {
          throw new Error(err.stdout + " " + err.stderr);
        },
      );
    // Use separate CDP evaluations without a saved handle.
    const cdp = await context.newCDPSession(page);
    async function evaluate(expression: string) {
      const reply = await cdp.send("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      expect(reply.exceptionDetails).toBeUndefined();
      return reply.result.value;
    }
    const lobby = (method: string, ...args: unknown[]) =>
      evaluate(`window.neosAgent.${method}(...${JSON.stringify(args)})`);
    const deck = await readYdkDeck(
      "tests/e2e/fixtures/live/decks/select-idle-cmd-basic.ydk",
      "Agent fixture",
    );
    await page.goto("/for-agent");
    await expect(page.getByRole("main")).toContainText("Neos CDP API reference");
    const origin = await page.evaluate(() => {
      window.__agentClicks = 0;
      document.addEventListener("click", () => window.__agentClicks++, true);
      return performance.timeOrigin;
    });
    const before = loads;
    expect(await lobby("navigate", "/build")).toBe("/build");
    await expect(page.getByTestId("deck-start-training")).toBeVisible();
    expect(await evaluate("window.neosAgent.status().canEdit")).toBe(true);
    expect(await lobby("searchCards", "15025844")).toMatchObject([{ code: 15025844 }]);
    expect(await lobby("buildDeck", deck)).toEqual(deck);
    await expect(page.getByPlaceholder("请输入卡组名字")).toHaveValue(
      deck.deckName,
    );
    await screenshot("deck");
    const id = await lobby("joinRoom", { mode: "practice", deckName: deck.deckName });
    expect(typeof id).toBe("string");
    const steps: string[] = [];
    const params = {
      ready: [],
      start: [],
      chooseHand: ["rock"],
      chooseTurn: [tp],
    };
    for (let i = 0; i < 5; i++) {
      const step = await lobby("waitForAction", id);
      expect(step).toBeTruthy();
      steps.push(step.action);
      if (step.action === "duel") break;
      const choice = step.action as keyof typeof params;
      expect(Object.keys(params)).toContain(choice);
      if (choice === "ready") {
        await expect(page.getByTestId("waitroom-ready-toggle")).toBeVisible();
        await screenshot("room");
      }
      expect(await lobby(choice, step.requestId, ...params[choice])).toBe("submitted");
    }
    expect(steps.filter((s) => s !== "start")).toEqual([
      "ready",
      "chooseHand",
      "chooseTurn",
      "duel",
    ]);
    console.log("setup", JSON.stringify({ tp, steps, size: deck.main.length }));
    if (tp === "second") await cdp.detach();
    await expectMyTurn(page, 60000);
    const controller = tp === "first" ? 0 : 1;
    const stopButton = page.getByTestId("agent-stop");
    const handCard = (code: number, sequence?: number) =>
      duelCard(page, { controller, zone: "HAND", code, sequence });
    const elf = handCard(15025844).first();
    await expect(elf).toBeVisible();
    // Connecting to one page must leave other tabs alone.
    await other.emulateMedia({
      colorScheme: "dark",
      reducedMotion: "reduce",
      media: "print",
    });
    const settings = () =>
      other.evaluate(() => ({
        print: matchMedia("print").matches,
        dark: matchMedia("(prefers-color-scheme: dark)").matches,
        reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
        focus: document.hasFocus(),
      }));
    const unchanged = await settings();
    expect(unchanged).toMatchObject({
      print: true,
      dark: true,
      reduced: true,
    });
    await expect(page.getByTestId("agent-grant")).toHaveCount(0);
    await expect(stopButton).toHaveCount(0);
    if (tp === "second") {
      // An unrelated page must stay untouched even if its URL becomes ambiguous.
      await other.route("**/duel", (route) =>
        route.fulfill({ contentType: "text/html", body: "unrelated" }),
      );
      await other.goto("/duel");
      await expect(run("observe")).rejects.toThrow(/Agent stopped/);
      await expect(other.locator("body")).toHaveText("unrelated");
      await other.goto("about:blank");
    }
    await screenshot("ready");
    const state =
      tp === "first"
        ? await evaluate("window.neosDuelAgent.observe()")
        : (await run("observe"))[0];
    expect(await settings()).toEqual(unchanged);
    expect(state).toMatchObject({
      perspective: tp,
      actor: "self",
      phase: "MAIN1",
      prompt: "idle",
    });
    const hand = state.cards.filter(
      (c) => c.side === "self" && c.zone === "HAND",
    );
    expect(hand).toHaveLength(tp === "first" ? 5 : 6);
    expect(new Set(hand.map((c) => c.id)).size).toEqual(hand.length);
    for (const card of hand) {
      const ui = handCard(card.code, card.sequence);
      await expect(ui).toBeVisible();
      const offered = (await ui.getAttribute("data-card-idle-actions"))!
        .split(" ")
        .filter(Boolean)
        .sort();
      expect(
        state.actions
          .filter((a) => a.description.split(" ")[1] === card.id)
          .map((a) => a.description.split(" ")[0])
          .sort(),
      ).toEqual(offered);
    }
    expect(
      state.cards.some((c) => c.side === "opponent" && c.zone === "HAND"),
    ).toBe(false);
    console.log(
      tp,
      JSON.stringify({
        turn: state.turn,
        phase: state.phase,
        hand: hand.map((c) => [c.id, c.sequence, c.code]),
        counts: state.counts,
        life: state.life,
      }),
    );
    const pet = page.getByTestId("agent-mascot");
    await expect(pet).toHaveCount(0);
    let log;
    let provider: string[] = [];
    if (tp === "first") {
      await expect(stopButton).toBeVisible();
      await screenshot("playing");
      log = [];
      let decision = state;
      for (let i = 0; i < 5; i++) {
        const { requestId, revision, actions } = decision;
        const start = performance.now();
        const { actionId } = fixtureDecision(decision);
        const ms = Math.round(performance.now() - start);
        const [model, appearance] = [
          ["GPT", "GPT"],
          ["Claude", "Claude"],
          ["DeepSeek", "DeepSeek"],
          ["unknown", "Robot"],
          [undefined, "Robot"],
        ][i];
        const answer = JSON.stringify({ requestId, revision, actionId, model });
        const result = await evaluate(
          "window.neosDuelAgent.act(" + answer + ")",
        );
        expect(result).toBe("submitted");
        await expect(pet).toHaveAttribute("data-model", appearance);
        await screenshot("step-" + i);
        log.push({
          requestId,
          revision,
          provider: "direct-cdp-script",
          candidates: actions,
          actionId,
          ms,
          result,
        });
        if (i === 4) {
          await expect(page.getByTestId("duel-phase-select")).not.toHaveAttribute("data-current-phase","main1");
          await expect(stopButton).toBeVisible();
          await evaluate("window.neosDuelAgent.stop()");
        } else {
          decision = await evaluate("window.neosDuelAgent.waitForDecision(" + requestId + ")");
          expect(decision.requestId).not.toBe(requestId);
          log.push({
            feedback: decision.prompt,
            requestId: decision.requestId,
            hand: decision.counts.self.hand,
          });
        }
      }
      await cdp.detach();
      for (const [zone, code, sequence] of [
        ["MZONE", 15025844, 2],
        ["SZONE", 83968380, 0],
      ] as const) {
        await expect(duelCard(page, { controller, zone, code, sequence })).toBeVisible();
      }
      await expect(page.getByTestId("duel-phase-select")).not.toHaveAttribute(
        "data-current-phase",
        "main1",
      );
      log.push({ stopped: "explicit-after-phase" });
    } else {
      await new Promise<void>((resolve) =>
        harness.listen(0, "127.0.0.1", resolve),
      );
      const addr = harness.address();
      if (!addr || typeof addr === "string") throw new Error("No test harness");
      provider = [
        "--llm-provider",
        "codex",
        "--codex-harness-url",
        `http://127.0.0.1:${addr.port}`,
      ];
      log = await run("play", ...provider, "--max-steps", "2");
      expect(requests).toBe(2);
      await expect(duelCard(page, { controller, zone: "HAND" })).toHaveCount(
        hand.length + 1,
      );
      await expectMyTurn(page);
    }
    console.log(tp, JSON.stringify(log));
    const submissions = log.filter((entry) => entry.result === "submitted");
    expect(submissions).toHaveLength(tp === "first" ? 5 : 2);
    expect(new Set(submissions.map((item) => item.requestId)).size).toEqual(
      submissions.length,
    );
    await screenshot("result");
    expect(await settings()).toEqual(unchanged);
    expect(
      await page.evaluate(() => [performance.timeOrigin, window.__agentClicks]),
    ).toEqual([origin, 0]);
    expect([loads - before, sockets, closes, other.url()]).toEqual([
      0,
      1,
      0,
      "about:blank",
    ]);
    await expect(stopButton).toHaveCount(0);
    await expect(pet).toHaveCount(0);
    if (tp === "second") {
      scenario = "invalid";
      await expect(run("play", ...provider)).rejects.toThrow(/Agent stopped/);
      await expectMyTurn(page);
      scenario = "delay";
      for (const event of ["timeout", "stop", "manual"]) {
        const pending = new Promise<() => void>((resolve) => {
          received = resolve;
        });
        const result = expect(
          run(
            "play",
            ...provider,
            "--action-timeout-ms",
            event === "timeout" ? "750" : "15000",
          ),
        ).rejects.toThrow(/Agent stopped/);
        const release = await pending;
        expect(await settings()).toEqual(unchanged);
        await expect(stopButton).toBeVisible();
        await screenshot("playing");
        if (event === "stop") await stopButton.click();
        if (event === "manual")
          await clickCardAction(page, elf, "summon");
        await result;
        release();
        await expect(stopButton).toHaveCount(0);
        if (event !== "manual") await expectMyTurn(page);
      }
      expect(requests).toBe(6);
      await expect(
        page.locator('[data-place-selectable="true"]').first(),
      ).toBeVisible();
    }
    await surrenderAndClosePage(page);
  } finally {
    harness.close();
    await context.close();
    await rm(dir, { recursive: true, force: true });
  }
}
