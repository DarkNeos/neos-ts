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

test("private sync links survive a rename, stay account scoped and never follow a reused name", async ({
  page,
}) => {
  await page.route("**/local-deck-test", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/local-deck-test");
  const result = await page.evaluate(async () => {
    const {
      deckStore,
      pendingLocalDecks,
      changeCloudLink,
      finishLocalDeckSync,
    } = await import("/src/stores/deckStore.ts");
    const initial = { deckName: "first", main: [1], extra: [2], side: [3] };
    const renamed = { ...initial, deckName: "renamed", side: [3, 4] };
    await deckStore.add(initial);
    const a = { deckId: "account-a", status: "reserved" } as const;
    const b = { deckId: "account-b", status: "synced" } as const;
    await changeCloudLink(initial, 1, undefined, a);
    const secondReservation = await changeCloudLink(initial, 1, undefined, b);
    await changeCloudLink(initial, 2, undefined, b);
    const other = { ...initial, deckName: "other" };
    await deckStore.add(other);
    const duplicate = await changeCloudLink(other, 1, undefined, a).catch(
      () => "blocked",
    );
    await deckStore.delete(other.deckName);
    await deckStore.update(initial.deckName, renamed, initial);
    // In browsers without Web Locks the new version can finish first.
    await finishLocalDeckSync(renamed, 1, a.deckId, "synced");
    const lateAck = await finishLocalDeckSync(initial, 1, a.deckId, "synced");
    await finishLocalDeckSync(renamed, 1, a.deckId, "synced");
    const lostAck = await finishLocalDeckSync(
      initial,
      1,
      a.deckId,
      "uncertain",
    );
    await changeCloudLink(renamed, 3, undefined, a);
    await finishLocalDeckSync(renamed, 3, a.deckId, "unsent");
    const unclaimed = (await pendingLocalDecks(3))[0].link;
    // A retry that claimed the reservation must keep its ID even if the first tab cancels.
    await changeCloudLink(renamed, 4, undefined, a);
    const adopted = await changeCloudLink(renamed, 4, a, a);
    await finishLocalDeckSync(renamed, 4, a.deckId, "unsent");
    const inFlight = (await pendingLocalDecks(4))[0].link?.deckId;
    await finishLocalDeckSync(renamed, 4, a.deckId, "synced");
    const afterRetry = await pendingLocalDecks(4);
    await deckStore.initialize();
    const links = [await pendingLocalDecks(1), await pendingLocalDecks(2)];
    const keys = Object.keys(deckStore.get(renamed.deckName)!);
    await deckStore.delete(renamed.deckName);
    await deckStore.add(renamed);
    return {
      secondReservation,
      duplicate,
      lateAck,
      lostAck,
      unclaimed,
      adopted,
      inFlight,
      afterRetry,
      links,
      keys,
      reused: (await pendingLocalDecks(1))[0].link,
    };
  });
  expect(result.secondReservation).toBe(false);
  expect(result.duplicate).toBe("blocked");
  expect(result.lateAck).toBe(false);
  expect(result.lostAck).toBe(false);
  expect(result.unclaimed).toBeUndefined();
  expect(result.adopted).toBe(true);
  expect(result.inFlight).toBe("account-a");
  expect(result.afterRetry).toEqual([]);
  expect(result.links.map(([row]) => row.link)).toEqual([
    { deckId: "account-a", status: "changed" },
    { deckId: "account-b", status: "changed" },
  ]);
  expect(result.keys.sort()).toEqual(["deckName", "extra", "main", "side"]);
  expect(result.reused).toBeUndefined();
});
