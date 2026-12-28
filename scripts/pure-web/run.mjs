import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { instrument } from "./actions.mjs";
import { choices } from "./choices.mjs";
import { replay, checkReplay } from "./replay.mjs";
import { servers } from "./server.mjs";

const [root, scenario, rounds = "6", offset = "0"] = process.argv.slice(2);
assert.ok(root && ["editor", "choices", "replay"].includes(scenario));
const from = Number(offset),
  through = Number(rounds);
assert.ok(
  Number.isSafeInteger(from) &&
    Number.isSafeInteger(through) &&
    from >= 0 &&
    through >= from,
);
const out = join(root, "raw");
mkdirSync(out, { recursive: true });
const save = (name, data) =>
  writeFileSync(join(out, name + ".json"), JSON.stringify(data), {
    flag: "wx",
  });
const expected = JSON.parse(
  readFileSync("tests/e2e/fixtures/replays/1/expected.json"),
);
const s = await servers(root);
const viewport = { width: 1440, height: 900 };
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", args: s.args });
  const { gpu } = await (
    await browser.newBrowserCDPSession()
  ).send("SystemInfo.getInfo");
  const details = {
    chrome: browser.version(),
    node: process.version,
    viewport,
    features: gpu.featureStatus,
    backend: gpu.auxAttributes.glRenderer,
  };
  for (const b of ["main", "parity"])
    details[b] = execFileSync(
      "git",
      ["-C", join(root, b), "rev-parse", "HEAD"],
      { encoding: "utf8" },
    ).trim();
  save(scenario + "-environment-" + offset, details);
  console.log(details);
  // Every new Chrome process gets an unmeasured pair. Keep a resumed
  // warmup separate so it cannot replace the original samples or screenshots.
  for (let pair = 0; pair <= through; pair++) {
    if (pair > 0 && pair < from) continue;
    const warmingUpAgain = pair === 0 && from > 0;
    for (const build of pair % 2 ? ["main", "parity"] : ["parity", "main"]) {
      const context = await browser.newContext({
        viewport,
        locale: "zh-CN",
        deviceScaleFactor: 1,
      });
      await context.addInitScript(instrument);
      try {
        for (const cache of ["cold", "warm"]) {
          const id = [
            scenario,
            warmingUpAgain ? "warmup-" + from : pair,
            build,
            cache,
          ].join("-");
          const page = await context.newPage();
          page.setDefaultTimeout(12000);
          const url = s.origins[build] + "/match";
          const errors = [];
          s.missing.clear();
          const responses = [];
          s.responses.current = responses;
          page.on("pageerror", (e) => errors.push(e.message));
          const shot =
            !pair && !warmingUpAgain && cache === "cold"
              ? (name) =>
                  page.screenshot({
                    path: join(root, build + "-" + name + ".png"),
                  })
              : undefined;
          const record = {
            scenario,
            pair,
            build,
            cache,
            at: new Date(),
            errors,
          };
          try {
            if (scenario === "replay") {
              await page.goto(url);
              await page
                .getByRole("button", { name: /MC竞技匹配/ })
                .and(page.locator(":enabled"))
                .waitFor();
              record.data = await replay(page, shot);
              checkReplay(record.data, expected);
            } else if (scenario === "choices") {
              record.data = await choices(page, shot, url);
              for (const n of [...record.data.field, ...record.data.popup])
                assert.ok(n > 0);
            } else {
              const { editor } = await import("./editor.mjs");
              record.data = await editor(page, shot, url, responses);
            }
            if (scenario !== "editor") {
              const { mode, device, images } = record.data.renderer;
              assert.equal(mode, build === "main" ? "dom" : "webgl");
              assert.ok(mode === "webgl" ? device : images > 0);
            }
            assert.deepEqual(errors, []);
            assert.deepEqual([...s.missing], []);
            save(id, record);
            console.log(
              id,
              "ok",
              record.data.opening ?? record.data.lobby?.ms ?? record.data.field,
            );
          } catch (e) {
            record.failure = e.message;
            record.missing = [...s.missing];
            save(id + "-failed", record);
            await page.screenshot({ path: join(root, id + "-failed.png") });
            throw e;
          } finally {
            await page.close();
          }
        }
      } finally {
        await context.close();
      }
    }
  }
} finally {
  s.close();
  await browser?.close();
}
