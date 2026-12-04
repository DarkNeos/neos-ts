import { expect, test } from "@playwright/test";

test("a local deck update cannot overwrite another tab's edit or restore its deletion", async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await context.route("**/local-deck-test", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await Promise.all([
    page.goto("/local-deck-test"),
    other.goto("/local-deck-test"),
  ]);

  const original = {
    deckName: "本地卡组",
    main: [1, 1],
    extra: [2],
    side: [3, 4],
  };
  await page.evaluate(async (deck) => {
    const { deckStore } = await import("/src/stores/deckStore.ts");
    await deckStore.add(deck);
  }, original);
  const changed = { ...original, side: [4, 3] };
  await other.evaluate(async (deck) => {
    const { deckStore } = await import("/src/stores/deckStore.ts");
    await deckStore.initialize();
    return deckStore.update(deck.deckName, deck, deckStore.get(deck.deckName));
  }, changed);

  const staleSave = () =>
    page.evaluate(async (name) => {
      const { deckStore } = await import("/src/stores/deckStore.ts");
      const opened = deckStore.get(name)!;
      return deckStore.update(name, { ...opened, main: [9, 9] }, opened);
    }, original.deckName);
  const conflict = "本地卡组已在其他页面修改或删除，请刷新后再保存";
  await expect(staleSave()).rejects.toThrow(conflict);
  expect(
    await other.evaluate(async (name) => {
      const { deckStore } = await import("/src/stores/deckStore.ts");
      await deckStore.initialize();
      const saved = deckStore.get(name);
      await deckStore.delete(name);
      return saved;
    }, original.deckName),
  ).toEqual(changed);
  await expect(staleSave()).rejects.toThrow(conflict);
  expect(
    await other.evaluate(async (name) => {
      const { deckStore } = await import("/src/stores/deckStore.ts");
      await deckStore.initialize();
      return deckStore.get(name);
    }, original.deckName),
  ).toBeUndefined();
});
