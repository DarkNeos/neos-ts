import assert from "node:assert/strict";
import { replayMetrics } from "./stats.mjs";

export async function renderer(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="duel-pixi-canvas"]');
    const gl = canvas?.getContext("webgl2") ?? canvas?.getContext("webgl");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return {
      mode: document.querySelector(".duel-mat")?.dataset.renderer ?? "dom",
      images: document.querySelectorAll('[data-testid="duel-card"] img').length,
      canvas: canvas ? [canvas.width, canvas.height] : null,
      device: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
    };
  });
}

export async function replay(page, shot) {
  await page.getByTestId("match-mode-replay").click();
  await page
    .locator('input[type="file"]')
    .setInputFiles("tests/e2e/fixtures/replays/1/replay.yrp3d");
  await page.evaluate(() => {
    const frames = [],
      changes = [],
      tasks = [];
    const observer = new PerformanceObserver((list) => {
      for (const t of list.getEntries()) tasks.push([t.startTime, t.duration]);
    });
    observer.observe({ type: "longtask" });
    const all = (id) =>
      Array.from(document.querySelectorAll('[data-testid="' + id + '"]'));
    const state = { frames, changes, tasks };
    window.sample = state;
    let lastIndex = -2;
    function tick(time) {
      const toggle = all("replay-toggle")[0];
      if (!toggle && lastIndex >= 3) state.missingControl = true;
      if (toggle) {
        const index = Number(toggle.dataset.replayIndex);
        frames.push([time, index]);
        if (lastIndex !== index) {
          lastIndex = index;
          const cards = all("duel-card")
            .map((n) => n.dataset)
            .filter((d) =>
              ["HAND", "MZONE", "GRAVE", "SZONE"].includes(d.cardZone),
            )
            .map((d) =>
              [
                d.cardController,
                d.cardZone,
                d.cardSequence,
                d.cardCode,
                d.cardPosition,
              ].join("/"),
            )
            .sort();
          const life = all("duel-player-life")
            .map((n) => [n.dataset.player, n.dataset.life].join("/"))
            .sort();
          changes.push({
            index,
            time,
            cards,
            life,
            chain: all("duel-chain-marker")
              .filter(window.inView)
              .map((n) => n.dataset.chainIndex),
          });
        }
        // The second draw (record 4) awaits all card moves. Check the
        // first frame after that handler, before the next turn (11).
        if (index >= 5 && state.openingIndex === undefined) {
          state.openingIndex = index;
          const hand = all("duel-card").filter(
            (n) => n.dataset.cardZone === "HAND",
          );
          const rect = toggle.getBoundingClientRect();
          const canvas = all("duel-pixi-canvas")[0];
          if (
            index < 11 &&
            !toggle.disabled &&
            window.inView(toggle) &&
            toggle.contains(
              document.elementFromPoint(
                rect.x + rect.width / 2,
                rect.y + rect.height / 2,
              ),
            ) &&
            (!canvas || window.inView(canvas)) &&
            !all("route-veil").length &&
            hand.length === 10 &&
            hand.every(
              (n) => window.inView(n) && n.getBoundingClientRect().width > 10,
            )
          ) {
            state.opening = performance.now() - state.start;
          }
        }
        if (index >= 114) {
          setTimeout(() => {
            observer.disconnect();
            state.done = true;
          }, 100);
          return;
        }
      }
      requestAnimationFrame(tick);
    }
    window.addEventListener(
      "click",
      (e) => {
        state.start = e.timeStamp;
        requestAnimationFrame(tick);
      },
      { capture: true, once: true },
    );
  });
  await page.getByRole("button", { name: "开始回放", exact: true }).click();
  if (shot) {
    await page.waitForFunction(() => window.sample.openingIndex !== undefined);
    await shot("opening");
    await page.waitForFunction(() =>
      window.sample.changes.some((x) => x.chain.length),
    );
    await shot("chain");
  }
  await page.waitForFunction(() => window.sample.done, null, {
    timeout: 45000,
  });
  const data = await page.evaluate(() => window.sample);
  data.renderer = await renderer(page);
  if (shot) await shot("end");
  return data;
}

export function checkReplay(data, expected) {
  const { changes, opening } = data;
  assert.ok(opening > 0);
  assert.ok(!data.missingControl, "Missing replay control during playback");
  const firstAt = (index) => changes.find((c) => c.index >= index);
  assert.equal(firstAt(3).index, 3);
  assert.equal(data.openingIndex, firstAt(5).index);
  assert.ok(data.openingIndex < 11);
  replayMetrics(data);
  for (const [actual, i] of [
    [firstAt(5), 2],
    [changes.at(-1), 9],
  ]) {
    const ref = expected.checkpoints[i];
    assert.deepEqual(
      actual.cards,
      ref.cards
        .map((c) =>
          [c.controller, c.zone, c.sequence, c.code, c.position].join("/"),
        )
        .sort(),
    );
    assert.deepEqual(
      actual.life,
      ref.lifePoints.map((l) => l.player + "/" + l.life).sort(),
    );
    assert.deepEqual(actual.chain, []);
  }
  for (const [index, links] of [
    [47, ["1"]],
    [78, ["1"]],
    [86, ["1", "2"]],
  ]) {
    const record = firstAt(index);
    assert.equal(record.index, index);
    assert.deepEqual(record.chain.toSorted(), links);
  }
  assert.ok(changes.at(-1).index < 121);
}
