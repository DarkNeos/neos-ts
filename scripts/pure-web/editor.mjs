import assert from "node:assert/strict";

const queries = [
  ["青眼白龙", [2129638, 9433350, 11443677], 69],
  ["黑魔术师", [111280, 342673, 2314238], 124],
  ["真红眼黑龙", [6172122, 6556909, 11901678], 31],
  ["强力恶龙", [19434243], 1],
  ["栗球兽卫", [97462632], 1],
  ["圣精灵", [15025844, 15025845, 15025846], 6],
  ["灰流丽", [14558127, 14558128, 14558129], 3],
];
export async function editor(page, shot, url, responses) {
  await page.goto(url, { waitUntil: "commit" });
  const sample = await page.waitForFunction(() => {
    const replay = document.querySelector('[data-testid="match-mode-replay"]');
    const link = document.querySelector('nav a[href="/build"]');
    const ready = [...document.querySelectorAll("button")].some(
      (n) => !n.disabled && n.textContent.includes("MC竞技匹配"),
    );
    function hittable(n) {
      if (!window.inView(n)) return false;
      const b = n.getBoundingClientRect();
      return n.contains(
        document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
      );
    }
    if (
      !(
        ready &&
        !document.querySelector('[data-testid="site-entrance"]') &&
        hittable(replay) &&
        hittable(link)
      )
    )
      return false;
    const ms = performance.now();
    const files = ["navigation", "resource"]
      .flatMap((type) => performance.getEntriesByType(type))
      .filter((e) => e.responseEnd <= ms && /^https?:/.test(e.name))
      .map((e) => [
        new URL(e.name).pathname,
        e.transferSize,
        e.encodedBodySize,
      ]);
    return {
      ms,
      deadline: performance.timeOrigin + ms,
      bytes: files.reduce((n, x) => n + x[1], 0),
      files,
    };
  });
  const lobby = await sample.jsonValue();
  await sample.dispose();
  lobby.responses = responses.filter((entry) => entry[3] <= lobby.deadline);
  lobby.bodyBytes = lobby.responses.reduce((n, x) => n + x[2], 0);
  if (shot) await shot("lobby");
  const result = '[data-testid="deck-card"][data-card-source="search"]';
  await page.evaluate((selector) => window.arm("click", selector), result);
  await page.locator('nav a[href="/build"]').first().click();
  const enter = await page.evaluate(() => window.latency);
  assert.ok(enter > 0);
  const input = page.getByTestId("deck-search-input");
  await page.getByTestId("route-veil").waitFor({ state: "hidden" });
  await input.click();
  const read = () =>
    page
      .locator(result)
      .evaluateAll((nodes) => nodes.map((n) => Number(n.dataset.cardCode)));
  const searches = [];
  for (const [query, top, count] of queries) {
    const selector = result + '[data-card-code="' + top[0] + '"]';
    await page.evaluate((s) => window.arm("input", s, true), selector);
    await input.fill(query);
    await input.press("Enter");
    const { ms, artPath } = await page.evaluate(async () => ({
      ms: await window.latency,
      artPath: window.artPath,
    }));
    const cards = await read();
    assert.ok(ms > 0, query);
    assert.deepEqual(cards.slice(0, 3), top);
    const total = await page.locator('[class*="search-count"]').textContent();
    assert.equal(total, "(" + count + ")");
    searches.push({ query, ms, cards, count, artPath });
    if (shot && searches.length === 1) await shot("editor");
  }
  // Consecutive requests without waiting for either intermediate result.
  for (const query of ["黑魔术师", "青眼白龙", "栗球兽卫"]) {
    await input.fill(query);
    await input.press("Enter");
  }
  await page.waitForFunction(
    (s) => document.querySelector(s)?.dataset.cardCode === "97462632",
    result,
  );
  await page.waitForTimeout(300);
  const last = await read();
  assert.equal(await input.inputValue(), "栗球兽卫");
  assert.deepEqual(last, [97462632]);
  return { lobby, enter, searches, last };
}
