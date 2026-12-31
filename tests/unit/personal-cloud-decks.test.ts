import assert from "node:assert/strict";
import { test } from "node:test";

import type { MdproDeck, MdproResp } from "../../src/api/mdproDeck/schema.ts";
import {
  type CloudDeckRecord,
  type PersonalCloudDeckDependencies,
  PersonalCloudDecks,
} from "../../src/stores/personalCloudDecks.ts";

const account = { id: 1, token: "test-token", username: "tester" };
const ydk = "#custom metadata\n#main\n100\n#extra\n200\n!side\n300\n";
const record = (id = "one", owner = 1): MdproDeck => ({
  deckId: id,
  deckName: id,
  userId: owner,
  deckContributor: "tester",
  deckCase: 3,
  deckProtector: 5,
  deckCoverCard1: 100,
  deckCoverCard2: 200,
  deckCoverCard3: 300,
  deckType: "saved group",
  deckYdk: ydk,
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function setup() {
  const cache = new Map<number, CloudDeckRecord[]>();
  const dependencies: PersonalCloudDeckDependencies = {
    list: async (owner) => ({
      code: 0,
      message: "",
      data: [record("one", owner.id)],
    }),
    detail: async (_owner, id) => ({ code: 0, message: "", data: record(id) }),
    save: async () => ({ code: 0, message: "", data: "true" }),
    delete: async () => ({ code: 0, message: "", data: 1 }),
    cache: {
      read: async (id) => cache.get(id),
      update: async (id, change) => {
        cache.set(id, change(cache.get(id) ?? []));
      },
    },
  };
  return { cloud: new PersonalCloudDecks(dependencies), dependencies, cache };
}

test("both entrances share the account load and concurrent refresh", async () => {
  const { cloud, dependencies } = setup();
  const response = deferred<MdproResp<MdproDeck[]>>();
  let calls = 0;
  dependencies.list = () => {
    calls++;
    return response.promise;
  };
  const loading = cloud.setAccount(account);
  const secondEntrance = cloud.refresh(account);
  assert.equal(cloud.setAccount(account), loading);
  response.resolve({ code: 0, message: "", data: [record()] });
  await Promise.all([loading, secondEntrance]);
  assert.equal(calls, 1);
  assert.equal(cloud.state.decks.length, 1);
});

test("late account responses cannot replace another account's records", async () => {
  const { cloud, dependencies } = setup();
  const response = deferred<MdproResp<MdproDeck[]>>();
  dependencies.list = async (owner) =>
    owner.id === 1
      ? response.promise
      : { code: 0, message: "", data: [record("second", 2)] };
  const first = cloud.setAccount(account);
  await Promise.resolve();
  await Promise.resolve();
  await cloud.setAccount({ ...account, id: 2 });
  response.resolve({ code: 0, message: "", data: [record()] });
  await first;
  assert.equal(cloud.state.accountId, 2);
  assert.equal(cloud.state.decks[0].deckId, "second");
  assert.equal(cloud.state.loading, false);
  await assert.rejects(cloud.refresh(account), /账号已切换/);
});

test("cached content survives a refresh failure and is scoped to its account", async () => {
  const { cloud, dependencies, cache } = setup();
  cache.set(1, [
    {
      ...record(),
      content: { deckName: "one", main: [100], extra: [], side: [] },
      needsRefresh: false, // 上次登录时取得了完整内容。
    },
  ]);
  dependencies.list = async () => {
    throw new Error("offline");
  };
  let details = 0;
  dependencies.detail = async () => {
    details++;
    throw new Error("offline");
  };
  await assert.rejects(cloud.setAccount(account), /offline/);
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), false);
  assert.equal((await cloud.resolve("one")).main[0], 100);
  assert.equal(details, 0);
  assert.equal(cloud.state.loading, false);
  assert.equal(cloud.state.restoring, false);
  await assert.rejects(cloud.setAccount({ ...account, id: 2 }), /offline/);
  assert.equal(cloud.state.decks.length, 0);
});

test("a failed detail does not invalidate another deck or prevent confirmation on retry", async () => {
  const { cloud, dependencies } = setup();
  await cloud.setAccount(account);
  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [{ ...record(), deckYdk: undefined }, record("two")],
  });
  await cloud.refresh();
  const [first, second] = cloud.state.decks;
  const detail = dependencies.detail;
  dependencies.detail = async () => {
    throw new Error("offline");
  };
  await cloud.resolve("one");
  assert.match(cloud.state.error, /offline/);
  assert.equal(cloud.hasConfirmedContent(first), false);
  assert.equal(cloud.hasConfirmedContent(second), true);
  dependencies.detail = detail;
  await cloud.resolve("one");
  assert.equal(cloud.hasConfirmedContent(first), true);
});

test("an older or deleted detail cannot confirm cached cards for a cloud write", async () => {
  const { cloud, dependencies } = setup();
  await cloud.setAccount(account);
  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [
      { ...record(), deckName: "new", deckYdk: undefined, deckUpdateDate: 200 },
    ],
  });
  await cloud.refresh();
  dependencies.detail = async () => ({
    code: 0,
    message: "",
    data: { ...record(), deckUpdateDate: 100 },
  });
  assert.equal((await cloud.resolve("one")).deckName, "new");
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), false);
  dependencies.detail = async () => ({
    code: 0,
    message: "",
    data: { ...record(), deckUpdateDate: 300, isDelete: true },
  });
  await assert.rejects(cloud.resolve("one"), /不可用/);
  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [{ ...record(), deckUpdateDate: 100 }],
  });
  await cloud.refresh();
  assert.equal(cloud.state.decks.length, 0);
  assert.equal(cloud.isDeleted("one"), true);
  await assert.rejects(
    cloud.save("one", { deckName: "new", main: [101], extra: [], side: [] }),
    /不可用/,
  );
});

test("a newer detail remains the version floor when the list later sends old cards", async () => {
  const { cloud, dependencies } = setup();
  const old = { ...record(), deckUpdateDate: 100 };
  const latest = {
    ...old,
    deckUpdateDate: 200,
    deckName: "new",
    deckYdk: ydk.replace("100", "101"),
  };
  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [{ ...old, deckYdk: undefined }],
  });
  dependencies.detail = async () => ({ code: 0, message: "", data: latest });
  await cloud.setAccount(account);
  assert.equal((await cloud.resolve("one")).deckName, "new");
  // 一次空列表不应抹去已经读到的版本，否则卡组再出现时可被旧列表覆盖。
  dependencies.list = async () => ({ code: 0, message: "", data: [] });
  await cloud.refresh();
  assert.equal(cloud.state.decks.length, 0);
  dependencies.list = async () => ({ code: 0, message: "", data: [old] });
  await cloud.refresh();
  dependencies.detail = async () => ({ code: 0, message: "", data: old });
  assert.deepEqual((await cloud.resolve("one")).main, [101]);
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), false);
  dependencies.detail = async () => ({ code: 0, message: "", data: latest });
  await cloud.resolve("one");
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), true);
});

test("a name conflict needs an ordered version and details must match both identifiers", async () => {
  const { cloud, dependencies } = setup();
  const summary = {
    ...record(),
    deckName: "new",
    deckUpdateDate: 200,
    deckYdk: undefined,
  };
  dependencies.list = async () => ({ code: 0, message: "", data: [summary] });
  await cloud.setAccount(account);
  for (const detail of [record("other"), record("one", 2)]) {
    dependencies.detail = async () => ({
      code: 0,
      message: "",
      data: { ...detail, deckUpdateDate: 300 },
    });
    await assert.rejects(cloud.resolve("one"), /不可用/);
    assert.equal(cloud.state.decks[0].content, undefined);
  }
  for (const deckUpdateDate of [undefined, 200]) {
    dependencies.detail = async () => ({
      code: 0,
      message: "",
      data: { ...record(), deckUpdateDate },
    });
    assert.equal((await cloud.resolve("one")).deckName, "new");
    assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), false);
  }
});

test("an unconfirmed rename still advances the known detail version", async () => {
  const { cloud, dependencies } = setup();
  const known = { ...record(), deckUpdateDate: 200 };
  const newer = { ...record(), deckName: "remote", deckUpdateDate: 300 };
  dependencies.list = async () => ({ code: 0, message: "", data: [known] });
  await cloud.setAccount(account);
  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [{ ...record(), deckYdk: undefined }],
  });
  dependencies.detail = async () => ({ code: 0, message: "", data: newer });
  await cloud.refresh();
  await cloud.resolve("one");
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), false);
  const behind = { ...known, deckUpdateDate: 250 };
  dependencies.list = async () => ({ code: 0, message: "", data: [behind] });
  dependencies.detail = async () => ({ code: 0, message: "", data: behind });
  await cloud.refresh();
  await cloud.resolve("one");
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), false);
});

test("a same-version full list cannot clear a name conflict without reading the detail", async () => {
  const { cloud, dependencies } = setup();
  const list = { ...record(), deckUpdateDate: 200 };
  const detail = { ...list, deckName: "other device" };
  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [{ ...list, deckYdk: undefined }],
  });
  dependencies.detail = async () => ({ code: 0, message: "", data: detail });
  await cloud.setAccount(account);
  await cloud.resolve("one");
  dependencies.list = async () => ({ code: 0, message: "", data: [list] });
  await cloud.refresh();
  await cloud.resolve("one");
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), false);
  dependencies.list = async () => ({ code: 0, message: "", data: [detail] });
  await cloud.refresh();
  await cloud.resolve("one");
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), true);
  assert.equal(cloud.state.decks[0].deckName, detail.deckName);
});

test("repeated summaries retain the last confirmed full content at the same update time", async () => {
  const { cloud, dependencies } = setup();
  const latest = { ...record(), deckUpdateDate: 200 };
  const disagreement = { ...latest, deckYdk: ydk.replace("100", "101") };
  const summary = { ...latest, deckYdk: undefined };
  dependencies.list = async () => ({ code: 0, message: "", data: [summary] });
  dependencies.detail = async () => ({ code: 0, message: "", data: latest });
  await cloud.setAccount(account);
  assert.deepEqual((await cloud.resolve("one")).main, [100]);
  dependencies.detail = async () => ({
    code: 0,
    message: "",
    data: disagreement,
  });
  for (let i = 0; i < 2; ++i) {
    await cloud.refresh();
    assert.deepEqual((await cloud.resolve("one")).main, [101]);
    assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), false);
  }
  dependencies.detail = async () => ({
    code: 0,
    message: "",
    data: { ...disagreement, deckUpdateDate: 201 },
  });
  await cloud.resolve("one");
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), true);
});

test("conflicting complete records with equal dates need matching detail before confirmation", async () => {
  const { cloud, dependencies } = setup();
  const first = { ...record(), deckUpdateDate: 200 };
  const second = { ...first, deckYdk: ydk.replace("100", "101") };
  dependencies.list = async () => ({ code: 0, message: "", data: [first] });
  await cloud.setAccount(account);
  dependencies.list = async () => ({ code: 0, message: "", data: [second] });
  dependencies.detail = async () => ({ code: 0, message: "", data: first });
  for (let i = 0; i < 2; ++i) {
    await cloud.refresh();
    await cloud.resolve("one");
    assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), false);
  }
  dependencies.detail = async () => ({ code: 0, message: "", data: second });
  assert.deepEqual((await cloud.resolve("one")).main, [101]);
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), true);
});

test("a failed list refresh keeps earlier contents readable without confirming them for automatic writes", async () => {
  const { cloud, dependencies } = setup();
  await cloud.setAccount(account);
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), true);
  const list = dependencies.list;
  dependencies.list = async () => {
    throw new Error("offline");
  };
  let details = 0;
  dependencies.detail = async () => {
    details++;
    throw new Error("offline");
  };
  await assert.rejects(cloud.refresh(), /offline/);
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), false);
  assert.deepEqual((await cloud.resolve("one")).main, [100]);
  assert.equal(details, 0);
  dependencies.list = list;
  await cloud.refresh();
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), true);
});

test("a list refresh during or after a detail read cannot authorize an automatic write", async () => {
  const { cloud, dependencies } = setup();
  let writes = 0;
  dependencies.save = async () => {
    writes++;
    return { code: 0, message: "", data: "true" };
  };
  await cloud.setAccount(account);
  const delayed = deferred<MdproResp<MdproDeck>>();
  dependencies.detail = () => delayed.promise;
  const pending = cloud.confirmForWrite("one");
  await cloud.refresh();
  delayed.resolve({
    code: 0,
    message: "",
    data: { ...record(), deckName: "remote", deckUpdateDate: 300 },
  });
  await assert.rejects(pending, /列表已更新/);
  dependencies.detail = async () => ({ code: 0, message: "", data: record() });
  const checked = await cloud.confirmForWrite("one");
  assert.ok(checked);
  await cloud.refresh();
  await assert.rejects(checked.saveUpgrade(checked.deck), /已变化/);
  assert.equal(writes, 0);
});

test("an old cached group cannot supply a field omitted by both current responses", async () => {
  const { cloud, dependencies } = setup();
  await cloud.setAccount(account);
  const current = { ...record(), deckUpdateDate: 200, deckType: undefined };
  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [{ ...current, deckYdk: undefined }],
  });
  dependencies.detail = async () => ({ code: 0, message: "", data: current });
  await cloud.refresh();
  await assert.rejects(cloud.confirmForWrite("one"), /无法确认/);
});

test("a detail read started during a list refresh cannot overwrite its replacement record", async () => {
  const { cloud, dependencies } = setup();
  const whole = { ...record(), deckUpdateDate: 200 };
  const latest = { ...whole, deckYdk: ydk.replace("100", "100\n555") };
  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [{ ...whole, deckYdk: undefined }],
  });
  await cloud.setAccount(account);
  const list = deferred<MdproResp<MdproDeck[]>>();
  const detail = deferred<MdproResp<MdproDeck>>();
  dependencies.list = () => list.promise;
  dependencies.detail = () => detail.promise;
  const refreshing = cloud.refresh();
  const reading = cloud.resolve("one");
  list.resolve({ code: 0, message: "", data: [latest] });
  await refreshing;
  detail.resolve({ code: 0, message: "", data: whole });
  assert.deepEqual((await reading).main, [100, 555]);
  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [{ ...whole, deckYdk: undefined }],
  });
  await cloud.refresh();
  await assert.rejects(cloud.confirmForWrite("one"), /无法确认/);
});

test("a failed in-flight write confirmation only falls back for an ordinary viewer", async () => {
  const { cloud, dependencies } = setup();
  await cloud.setAccount(account);
  const result = deferred<MdproResp<MdproDeck>>();
  dependencies.detail = () => result.promise;
  const confirming = cloud.confirmForWrite("one");
  const reading = cloud.resolve("one");
  result.resolve({ code: 503, message: "offline" });
  await assert.rejects(confirming, /offline/);
  assert.deepEqual((await reading).main, [100]);
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), false);
});

test("ordinary and automatic detail reads share or queue in either arrival order", async () => {
  const { cloud, dependencies } = setup();
  const full = { ...record(), deckUpdateDate: 200 };
  dependencies.list = async () => ({ code: 0, message: "", data: [full] });
  await cloud.setAccount(account);
  let reads = 0;
  let next = deferred<MdproResp<MdproDeck>>();
  dependencies.detail = () => {
    reads++;
    return next.promise;
  };
  const first = cloud.confirmForWrite("one");
  const viewer = cloud.resolve("one");
  assert.equal(reads, 1);
  next.resolve({ code: 0, message: "", data: full });
  const approved = await first;
  assert.ok(approved);
  await viewer;

  next = deferred<MdproResp<MdproDeck>>();
  const recheck = cloud.confirmForWrite("one");
  await assert.rejects(approved.saveUpgrade(approved.deck), /已变化/);
  next.resolve({ code: 0, message: "", data: full });
  await recheck;

  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [{ ...full, deckYdk: undefined }],
  });
  await cloud.refresh();
  next = deferred<MdproResp<MdproDeck>>();
  const ordinary = cloud.resolve("one");
  const queued = cloud.confirmForWrite("one");
  assert.equal(reads, 3);
  next.resolve({ code: 0, message: "", data: full });
  next = deferred<MdproResp<MdproDeck>>();
  await ordinary;
  next.resolve({
    code: 0,
    message: "",
    data: {
      ...full,
      deckType: "different",
      deckYdk: ydk.replace("100", "101"),
    },
  });
  await assert.rejects(queued, /无法确认/);
  assert.equal(reads, 4);
  assert.equal(cloud.hasConfirmedContent(cloud.state.decks[0]), false);
});

test("detail loads coalesce and save preserves remote metadata and raw YDK", async () => {
  const { cloud, dependencies } = setup();
  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [{ ...record(), deckYdk: undefined }],
  });
  const detail = deferred<MdproResp<MdproDeck>>();
  let calls = 0;
  dependencies.detail = () => {
    calls++;
    return detail.promise;
  };
  await cloud.setAccount(account);
  const first = cloud.resolve("one");
  assert.equal(cloud.resolve("one"), first);
  detail.resolve({ code: 0, message: "", data: record() });
  await first;
  const saved: MdproDeck[] = [];
  dependencies.save = async (_owner, deck) => {
    saved.push(deck);
    return { code: 0, message: "", data: "true" };
  };
  await cloud.save("one", {
    deckName: "renamed",
    main: [101],
    extra: [201],
    side: [301],
  });
  assert.equal(calls, 1);
  for (const key of [
    "deckCase",
    "deckProtector",
    "deckCoverCard1",
    "deckCoverCard2",
    "deckCoverCard3",
    "deckType",
  ] as const)
    assert.equal(saved[0][key], record()[key]);
  assert.match(saved[0].deckYdk!, /#custom metadata/);
  assert.equal(saved[0].deckName, "renamed");
  assert.deepEqual((await cloud.resolve("one")).main, [101]);
});

test("the exact save acknowledgement is required and failure preserves the baseline", async () => {
  const { cloud, dependencies } = setup();
  await cloud.setAccount(account);
  dependencies.save = async () => ({ code: 0, message: "", data: "false" });
  await assert.rejects(
    cloud.save("one", { deckName: "new", main: [999], extra: [], side: [] }),
    /未确认保存/,
  );
  assert.equal(cloud.state.decks[0].deckName, "one");
  assert.deepEqual((await cloud.resolve("one")).main, [100]);
});

test("a list started before saving cannot overwrite the saved version", async () => {
  const { cloud, dependencies, cache } = setup();
  await cloud.setAccount(account);
  const response = deferred<MdproResp<MdproDeck[]>>();
  dependencies.list = () => response.promise;
  const reading = cloud.refresh();
  await cloud.save("one", {
    deckName: "new",
    main: [999],
    extra: [],
    side: [],
  });
  response.resolve({ code: 0, message: "", data: [record()] });
  await reading;
  assert.equal(cloud.state.decks[0].deckName, "new");
  assert.equal(cache.get(1)?.[0].deckName, "new");
  assert.equal(cloud.state.loading, false);
});

test("zero processed deletions and rejected requests preserve records and cache", async () => {
  const { cloud, dependencies, cache } = setup();
  await cloud.setAccount(account);
  dependencies.delete = async () => ({ code: 0, message: "", data: 0 });
  await assert.rejects(cloud.delete("one", 1), /未确认删除/);
  dependencies.delete = async () => {
    throw new Error("offline");
  };
  await assert.rejects(cloud.delete("one", 1), /offline/);
  assert.equal(cloud.isDeleted("one"), false);
  assert.equal(cloud.state.decks.length, 1);
  assert.equal(cache.get(1)?.length, 1);
});

test("confirmed deletion coalesces and cached or late lists cannot restore it", async () => {
  const { cloud, dependencies, cache } = setup();
  await cloud.setAccount(account);
  const response = deferred<MdproResp<MdproDeck[]>>();
  dependencies.list = () => response.promise;
  const reading = cloud.refresh();
  const deletion = deferred<MdproResp<number>>();
  let calls = 0;
  dependencies.delete = () => {
    calls++;
    return deletion.promise;
  };
  const first = cloud.delete("one", 1);
  assert.equal(cloud.delete("one", 1), first);
  deletion.resolve({ code: 0, message: "", data: 1 });
  await first;
  response.resolve({ code: 0, message: "", data: [record()] });
  await reading;
  await cloud.refresh();
  assert.equal(calls, 1);
  assert.equal(cloud.isDeleted("one"), true);
  assert.equal(cloud.state.decks.length, 0);
  assert.equal(cache.get(1)?.length, 0);
});

test("deletion completing after switching accounts cleans only the original account", async () => {
  const { cloud, dependencies, cache } = setup();
  await cloud.setAccount(account);
  const response = deferred<MdproResp<number>>();
  dependencies.delete = () => response.promise;
  const deleting = cloud.delete("one", 1);
  await cloud.setAccount({ ...account, id: 2 });
  response.resolve({ code: 0, message: "", data: 1 });
  await deleting;
  assert.equal(cloud.state.decks.length, 1);
  assert.equal(cache.get(1)?.length, 0);
  assert.equal(cache.get(2)?.length, 1);
  await assert.rejects(cloud.delete("one", 1), /账号已切换/);
  await cloud.setAccount(account);
  assert.equal(cloud.state.decks.length, 0);
});

test("different entrances cannot save and delete the same deck concurrently", async () => {
  const { cloud, dependencies } = setup();
  await cloud.setAccount(account);
  const response = deferred<MdproResp<"true" | "false">>();
  dependencies.save = () => response.promise;
  const value = { deckName: "saved", main: [101], extra: [], side: [] };
  const saving = cloud.save("one", value);
  await assert.rejects(cloud.delete("one", 1), /等待保存完成/);
  await assert.rejects(cloud.save("one", value), /等待保存完成/);
  response.resolve({ code: 0, message: "", data: "true" });
  await saving;
  const deletion = deferred<MdproResp<number>>();
  dependencies.delete = () => deletion.promise;
  const deleting = cloud.delete("one", 1);
  await assert.rejects(cloud.save("one", value), /正在删除卡组/);
  deletion.resolve({ code: 0, message: "", data: 1 });
  await deleting;
  assert.equal(cloud.state.decks.length, 0);
});

test("a queued cache write cannot restore a deck after deletion is confirmed", async () => {
  const { cloud, dependencies, cache } = setup();
  await cloud.setAccount(account);
  const release = deferred<void>();
  const started = deferred<void>();
  const update = dependencies.cache.update;
  let first = true;
  dependencies.cache.update = async (id, change) => {
    if (first) {
      first = false;
      started.resolve();
      await release.promise;
    }
    await update(id, change);
  };
  const refreshing = cloud.refresh();
  await started.promise;
  await cloud.delete("one", 1);
  assert.equal(cache.get(1)?.length, 0);
  release.resolve();
  await refreshing;
  assert.equal(cache.get(1)?.length, 0);
});

test("guest access skips the account cache and personal deck transport even after logout", async () => {
  const { cloud, dependencies } = setup();
  const calls: string[] = [];
  const read = dependencies.cache.read;
  const list = dependencies.list;
  dependencies.cache.read = async (id) => {
    calls.push("cache");
    return read(id);
  };
  dependencies.list = async (owner) => {
    calls.push("list");
    return list(owner);
  };
  dependencies.save = async () => {
    calls.push("save");
    return { code: 0, message: "", data: "true" };
  };

  await cloud.setAccount();
  await cloud.refresh();
  assert.deepEqual(calls, []);
  await cloud.setAccount(account);
  const deck = await cloud.resolve("one");
  assert.deepEqual(calls, ["cache", "list"]);
  await cloud.setAccount();
  await cloud.refresh();
  assert.deepEqual(cloud.state.decks, []);
  await assert.rejects(cloud.resolve("one"));
  await assert.rejects(cloud.save("one", deck), /登录/);
  assert.deepEqual(calls, ["cache", "list"]);
});

const fresh = { linkedIds: new Set<string>() };

test("fresh sync skips only an owned private copy with the same name and ordered zones", async () => {
  const { cloud, dependencies } = setup();
  dependencies.list = async () => ({ code: 0, data: [], message: "" });
  await cloud.setAccount(account);
  const deck = {
    deckName: "one",
    main: [100, 101, 101],
    extra: [200],
    side: [300],
  };
  const link = { deckId: "new", status: "reserved" } as const;
  const check = () => cloud.prepareLocalSync(deck, link, () => true, fresh);
  const match = {
    ...record(),
    deckYdk: ydk.replace("100\n", "100\n101\n101\n").replaceAll("\n", "\\r\\n"),
  };
  const data: MdproDeck[] = [
    { ...match, userId: 2 },
    { ...match, isPublic: true },
    { ...match, isDelete: true },
    { ...match, deckName: "other" },
    {
      ...match,
      deckYdk: match.deckYdk
        .replace("100", "101")
        .replace("101\\r\\n#extra", "100\\r\\n#extra"),
    },
    { ...match, deckYdk: match.deckYdk.replace("101\\r\\n", "") },
    { ...match, deckYdk: match.deckYdk.replace("200", "201") },
    { ...match, deckYdk: match.deckYdk.replace("300", "301") },
  ];
  dependencies.list = async () => ({
    code: 0,
    data: data.map((item, index) => ({ ...item, deckId: String(index) })),
    message: "",
  });
  assert.equal(typeof (await check()), "function");
  data.push({ ...match, deckId: "older", deckYdk: undefined }, match);
  dependencies.detail = async () => {
    throw Error("a full match already exists");
  };
  assert.equal(await check(), "matched");
});

test("two versions of one ID cannot hide a missing copy in either order", async () => {
  const { cloud, dependencies } = setup();
  let data: MdproDeck[] = [];
  dependencies.list = async () => ({ code: 0, message: "", data });
  await cloud.setAccount(account);
  const deck = { deckName: "one", main: [100], extra: [200], side: [300] };
  const link = { deckId: "new", status: "reserved" } as const;
  const check = () => cloud.prepareLocalSync(deck, link, () => true, fresh);
  const match = { ...record(), deckUpdateDate: 100 };
  const other = {
    ...match,
    deckUpdateDate: 200,
    deckYdk: ydk.replace("100", "101"),
  };
  for (data of [
    [match, other],
    [other, match],
    [match, { ...other, deckName: "renamed" }],
  ]) {
    await assert.rejects(check);
    const conflict = data;
    data = [match];
    await assert.rejects(check);
    data = [...conflict, { ...match, deckId: "independent" }];
    assert.equal(await check(), "matched");
  }
});

test("equivalent YDK summaries agree across line endings and partial ones require detail", async () => {
  const { cloud, dependencies } = setup();
  const item = { ...record(), deckUpdateDate: 100 };
  const second = { ...item, deckYdk: ydk.replaceAll("\n", "\\r\\n") };
  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [item, second],
  });
  await cloud.setAccount(account);
  const deck = { deckName: "one", main: [100], extra: [200], side: [300] };
  const link = { deckId: "new", status: "reserved" } as const;
  const check = () => cloud.prepareLocalSync(deck, link, () => true, fresh);
  let calls = 0;
  dependencies.detail = async () => {
    ++calls;
    return { code: 0, message: "", data: item };
  };
  assert.equal(await check(), "matched");
  assert.equal(calls, 0);
  second.deckYdk = "#main";
  assert.equal(await check(), "matched");
  assert.equal(calls, 1);
});

test("a clean refresh at the newest revision resolves a conflicting rename", async () => {
  const { cloud, dependencies } = setup();
  const old = { ...record(), deckUpdateDate: 100 };
  const renamed = { ...old, deckName: "renamed", deckUpdateDate: 200 };
  let data = [old];
  dependencies.list = async () => ({ code: 0, message: "", data });
  await cloud.setAccount(account);
  const deck = { deckName: "one", main: [100], extra: [200], side: [300] };
  const link = { deckId: "new", status: "reserved" } as const;
  const check = () => cloud.prepareLocalSync(deck, link, () => true, fresh);
  data = [old, renamed];
  await assert.rejects(check);
  data = [old];
  await assert.rejects(check);
  data = [renamed];
  await cloud.refresh();
  assert.equal(typeof (await check()), "function");
});

test("an unreadable newer detail sets the revision floor for the next preflight", async () => {
  const { cloud, dependencies } = setup();
  let data: MdproDeck[] = [];
  dependencies.list = async () => ({ code: 0, message: "", data });
  await cloud.setAccount(account);
  const deck = { deckName: "one", main: [100], extra: [200], side: [300] };
  const link = { deckId: "new", status: "reserved" } as const;
  const check = () => cloud.prepareLocalSync(deck, link, () => true, fresh);
  const old = { ...record(), deckUpdateDate: 100 };
  data = [{ ...old, deckYdk: undefined }];
  dependencies.detail = async () => ({
    code: 0,
    message: "",
    data: { ...old, deckYdk: "#main", deckUpdateDate: 200 },
  });
  await assert.rejects(check);
  data = [old];
  await assert.rejects(check);
  data = [{ ...old, deckYdk: ydk.replace("100", "101") }];
  await assert.rejects(check);
  data = [{ ...old, deckUpdateDate: 200 }];
  assert.equal(await check(), "matched");
});

test("a preflight protects other local rows when the next list omits their copies", async () => {
  const { cloud, dependencies } = setup();
  let data: MdproDeck[] = [];
  dependencies.list = async () => ({ code: 0, message: "", data });
  await cloud.setAccount(account);
  const check = (deckName: string) =>
    cloud.prepareLocalSync(
      { deckName, main: [100], extra: [200], side: [300] },
      { deckId: "new", status: "reserved" },
      () => true,
      fresh,
    );
  data = [record("Drytron"), record("Hero")];
  assert.equal(await check("Drytron"), "matched");
  data = [];
  assert.equal(await check("Hero"), "matched");
  await assert.rejects(() =>
    cloud.prepareLocalSync(
      { deckName: "Sky Striker Ace", main: [101], extra: [], side: [] },
      { deckId: "Hero", status: "reserved" },
      () => true,
      fresh,
    ),
  );
});

test("a stale deletion beside a live copy cannot authorize a duplicate", async () => {
  const { cloud, dependencies } = setup();
  const current = { ...record(), deckUpdateDate: 200 };
  let data: MdproDeck[] = [
    current,
    { ...record(), deckUpdateDate: 100, isDelete: true },
  ];
  dependencies.list = async () => ({ code: 0, message: "", data });
  await cloud.setAccount(account);
  const deck = { deckName: "one", main: [100], extra: [200], side: [300] };
  const link = { deckId: "new", status: "reserved" } as const;
  const check = () => cloud.prepareLocalSync(deck, link, () => true, fresh);
  await assert.rejects(check);
  data = [current];
  assert.equal(await check(), "matched");
});

test("equal-revision preflights cannot contradict a copy seen while syncing another row", async () => {
  for (const matches of [true, false]) {
    const { cloud, dependencies } = setup();
    let data: MdproDeck[] = [];
    dependencies.list = async () => ({ code: 0, message: "", data });
    await cloud.setAccount(account);
    const check = (deckName: string) =>
      cloud.prepareLocalSync(
        { deckName, main: [100], extra: [200], side: [300] },
        { deckId: "new", status: "reserved" },
        () => true,
        fresh,
      );
    const hero = { ...record("Hero"), deckUpdateDate: 200 };
    const other = { ...hero, deckYdk: ydk.replace("100", "101") };
    data = [record("Drytron"), matches ? hero : other];
    assert.equal(await check("Drytron"), "matched");
    data = [matches ? other : hero];
    await assert.rejects(() => check("Hero"));
    data = [matches ? hero : other];
    await assert.rejects(() => check("Hero"));
    data = [{ ...hero, deckYdk: undefined }];
    await cloud.refresh();
    data = [matches ? hero : other];
    await assert.rejects(() => check("Hero"));
    data = [matches ? other : hero];
    await cloud.refresh();
    assert.equal((await check("Hero")) === "matched", !matches);
  }
});

test("conflicting preflight rows stay unresolved until a clean refresh or newer revision", async () => {
  for (const reverse of [false, true]) {
    const { cloud, dependencies } = setup();
    let data: MdproDeck[] = [];
    dependencies.list = async () => ({ code: 0, message: "", data });
    await cloud.setAccount(account);
    const check = (deckName: string, deckId = "new") =>
      cloud.prepareLocalSync(
        { deckName, main: [100], extra: [200], side: [300] },
        { deckId, status: "reserved" },
        () => true,
        fresh,
      );
    const hero = { ...record("Hero"), deckUpdateDate: 200 };
    const other = { ...hero, deckYdk: ydk.replace("100", "101") };
    data = [record("Drytron"), hero, other];
    if (reverse) data.reverse();
    assert.equal(await check("Drytron"), "matched");
    data = [reverse ? other : hero];
    await assert.rejects(() => check("Hero"));
    if (reverse) data = [{ ...hero, deckUpdateDate: 300 }];
    else await cloud.refresh();
    assert.equal(await check("Hero"), "matched");
  }
});

test("a colliding proposed ID cannot discard the other copies from its list", async () => {
  const { cloud, dependencies } = setup();
  let data: MdproDeck[] = [];
  dependencies.list = async () => ({ code: 0, message: "", data });
  await cloud.setAccount(account);
  const check = (deckName: string, deckId: string) =>
    cloud.prepareLocalSync(
      { deckName, main: [100], extra: [200], side: [300] },
      { deckId, status: "reserved" },
      () => true,
      { linkedIds: new Set(["held"]) },
    );
  data = [record("taken"), record("Hero"), record("foreign", 2)];
  await assert.rejects(() => check("Drytron", "taken"));
  data = [];
  assert.equal(await check("Hero", "new"), "matched");
  await assert.rejects(() => check("Drytron", "held"));
  await assert.rejects(() => check("Drytron", "foreign"));
  await cloud.setAccount({ ...account, id: 3 });
  assert.equal(typeof (await check("Drytron", "foreign")), "function");
});

test("a refreshed public summary can resolve a visibility conflict without cards", async () => {
  const { cloud, dependencies } = setup();
  const saved = { ...record(), deckUpdateDate: 100 };
  let data: MdproDeck[] = [saved];
  dependencies.list = async () => ({ code: 0, message: "", data });
  await cloud.setAccount(account);
  const check = () =>
    cloud.prepareLocalSync(
      { deckName: "one", main: [100], extra: [200], side: [300] },
      { deckId: "new", status: "reserved" },
      () => true,
      fresh,
    );
  data = [{ ...saved, isPublic: true, deckYdk: undefined }];
  await assert.rejects(check);
  await cloud.refresh();
  assert.equal(typeof (await check()), "function");
});

test("an omitted ID superseded by a confirmed deletion needs no further detail", async () => {
  const { cloud, dependencies } = setup();
  let data: MdproDeck[] = [];
  dependencies.list = async () => ({ code: 0, message: "", data });
  await cloud.setAccount(account);
  const check = () =>
    cloud.prepareLocalSync(
      { deckName: "one", main: [100], extra: [200], side: [300] },
      { deckId: "new", status: "reserved" },
      () => true,
      fresh,
    );
  data = [{ ...record(), deckUpdateDate: 100 }];
  assert.equal(await check(), "matched");
  data = [{ ...record(), isDelete: true, deckUpdateDate: 200 }];
  assert.equal(typeof (await check()), "function");
  data = [];
  dependencies.detail = async () => {
    throw Error("deleted");
  };
  assert.equal(typeof (await check()), "function");
});

test("a strictly newer deletion wins over older live records in either order", async () => {
  for (const reverse of [false, true]) {
    const { cloud, dependencies } = setup();
    const live = { ...record(), deckUpdateDate: 100 };
    let data: MdproDeck[] = [
      live,
      { ...live, deckUpdateDate: 200, isDelete: true },
    ];
    if (reverse) data.reverse();
    dependencies.list = async () => ({ code: 0, message: "", data });
    await cloud.setAccount(account);
    assert.equal(cloud.isDeleted("one"), true);
    assert.equal(cloud.state.decks.length, 0);
    data = [live];
    await cloud.refresh();
    assert.equal(cloud.state.decks.length, 0);
  }
});

test("only newer public versions can rule out a previously private copy", async () => {
  const { cloud, dependencies } = setup();
  const saved = { ...record(), deckUpdateDate: 200 };
  let data: MdproDeck[] = [saved];
  dependencies.list = async () => ({ code: 0, message: "", data });
  await cloud.setAccount(account);
  const deck = { deckName: "one", main: [100], extra: [200], side: [300] };
  const link = { deckId: "new", status: "reserved" } as const;
  const check = () => cloud.prepareLocalSync(deck, link, () => true, fresh);
  data = [100, 150].map((deckUpdateDate) => ({
    ...saved,
    isPublic: true,
    deckUpdateDate,
  }));
  await assert.rejects(check);
  data = [300, 400].map((deckUpdateDate) => ({
    ...saved,
    isPublic: true,
    deckUpdateDate,
  }));
  assert.equal(typeof (await check()), "function");
  await cloud.refresh();
  assert.equal(typeof (await check()), "function");
  data.push(saved);
  assert.equal(typeof (await check()), "function");
  data.reverse();
  assert.equal(typeof (await check()), "function");
  data.push({
    ...saved,
    isPublic: true,
    deckUpdateDate: 400,
    deckYdk: ydk.replace("100", "101"),
  });
  assert.equal(typeof (await check()), "function");
  data.push({ ...saved, deckUpdateDate: 400 });
  await assert.rejects(check);
});

test("incomplete YDK needs a usable detail even for an empty local deck", async () => {
  const { cloud, dependencies } = setup();
  const deck = { deckName: "one", main: [], extra: [], side: [] };
  const link = { deckId: "new", status: "reserved" } as const;
  const check = () => cloud.prepareLocalSync(deck, link, () => true, fresh);
  const item = { ...record(), deckYdk: "#main" };
  dependencies.list = async () => ({ code: 0, message: "", data: [item] });
  await cloud.setAccount(account);
  dependencies.detail = async () => ({ code: 0, message: "", data: item });
  for (const invalid of [
    "#main",
    "#main\n#extra",
    "#main\n12x\n#extra\n!side",
    "#main\n!side\n#extra",
  ]) {
    item.deckYdk = invalid;
    await assert.rejects(check);
  }
  const complete = { ...record(), deckYdk: "#main\n#extra\n!side" };
  dependencies.detail = async () => ({ code: 0, message: "", data: complete });
  assert.equal(await check(), "matched");
});

test("a missing, older or conflicting list cannot authorize either a duplicate or a false match", async () => {
  const deck = { deckName: "one", main: [100], extra: [200], side: [300] };
  const link = { deckId: "new", status: "reserved" } as const;
  const other = ydk.replace("100", "101");
  for (const matches of [true, false]) {
    const { cloud, dependencies } = setup();
    const current = {
      ...record(),
      deckUpdateDate: 200,
      deckYdk: matches ? ydk : other,
    };
    const stale = { ...current, deckYdk: matches ? other : ydk };
    let data = [current];
    dependencies.list = async () => ({ code: 0, message: "", data });
    await cloud.setAccount(account);
    const check = () => cloud.prepareLocalSync(deck, link, () => true, fresh);
    for (data of [[], [{ ...stale, deckUpdateDate: 100 }], [stale]]) {
      await assert.rejects(check);
    }
    data = [current];
    await assert.rejects(check);
    await cloud.refresh();
    const result = await check();
    assert.equal(result === "matched", matches);
  }
});

test("retries verify an omitted copy even after refreshing the editor or only seeing a preflight summary", async () => {
  const deck = { deckName: "one", main: [100], extra: [200], side: [300] };
  const link = { deckId: "new", status: "reserved" } as const;
  for (const inEditor of [true, false]) {
    const { cloud, dependencies } = setup();
    const saved = { ...record(), deckUpdateDate: 200 };
    let data: MdproDeck[] = inEditor ? [saved] : [];
    dependencies.list = async () => ({ code: 0, message: "", data });
    await cloud.setAccount(account);
    const check = () => cloud.prepareLocalSync(deck, link, () => true, fresh);
    data = inEditor ? [] : [{ ...saved, deckYdk: undefined }];
    dependencies.detail = async () => {
      throw Error("offline");
    };
    await assert.rejects(check);
    data = [];
    await cloud.refresh();
    await assert.rejects(check);
    dependencies.detail = async () => ({ code: 0, message: "", data: saved });
    assert.equal(await check(), "matched");
    await cloud.setAccount({ ...account, id: 2 });
    assert.equal(typeof (await check()), "function");
  }
});

test("public and deleted versions cannot block a same-name private save", async () => {
  const { cloud, dependencies } = setup();
  let data: MdproDeck[] = [];
  dependencies.list = async () => ({ code: 0, message: "", data });
  await cloud.setAccount(account);
  const deck = { deckName: "one", main: [100], extra: [200], side: [300] };
  const link = { deckId: "new", status: "reserved" } as const;
  const check = () => cloud.prepareLocalSync(deck, link, () => true, fresh);
  data = [
    { ...record(), isPublic: true, deckUpdateDate: 100 },
    { ...record(), isPublic: true, deckUpdateDate: 200 },
    { ...record(), deckId: "gone", isDelete: true },
    { ...record(), deckId: "gone", isDelete: true, deckYdk: undefined },
  ];
  assert.equal(typeof (await check()), "function");
  data.push(record());
  await assert.rejects(check);
});

test("bare CR separators preserve the same cards in both validation and comparison", async () => {
  const { cloud, dependencies } = setup();
  const remote = { ...record(), deckYdk: ydk.replaceAll("\n", "\r") };
  dependencies.list = async () => ({ code: 0, message: "", data: [remote] });
  await cloud.setAccount(account);
  const deck = { deckName: "one", main: [100], extra: [200], side: [300] };
  const link = { deckId: "new", status: "reserved" } as const;
  assert.deepEqual(await cloud.resolve("one"), deck);
  assert.equal(
    await cloud.prepareLocalSync(deck, link, () => true, fresh),
    "matched",
  );
  const empty = { deckName: "one", main: [], extra: [], side: [] };
  assert.equal(
    typeof (await cloud.prepareLocalSync(empty, link, () => true, fresh)),
    "function",
  );
});

test("one verified historical copy suffices even if other details fail or contain no cards", async () => {
  const { cloud, dependencies } = setup();
  const deck = { deckName: "one", main: [100], extra: [200], side: [300] };
  const link = { deckId: "new", status: "reserved" } as const;
  const data = ["offline", "broken", "valid"].map((deckId) => ({
    ...record(),
    deckId,
    deckYdk: deckId === "offline" ? undefined : "unreadable",
  }));
  dependencies.list = async () => ({ code: 0, message: "", data });
  await cloud.setAccount(account);
  let active = true;
  const check = () => cloud.prepareLocalSync(deck, link, () => active, fresh);
  const calls: string[] = [];
  dependencies.detail = async (_owner, id) => {
    calls.push(id);
    if (id === "offline" || !data.some((item) => item.deckId === id))
      throw Error("offline");
    return {
      code: 0,
      message: "",
      data: {
        ...record(),
        deckId: id,
        deckYdk: id === "broken" ? "unreadable" : ydk,
      },
    };
  };
  assert.equal(await check(), "matched");
  assert.deepEqual(calls, ["offline", "broken", "valid"]);
  data.pop();
  await assert.rejects(check);
  dependencies.detail = async (_owner, id) => {
    calls.push(id);
    active = false;
    throw Error("session changed");
  };
  calls.length = 0;
  await assert.rejects(check);
  assert.deepEqual(calls, ["offline"]);
});

test("matching a summary needs a current detail and an unchanged session", async () => {
  const { cloud, dependencies } = setup();
  await cloud.setAccount(account);
  const deck = { deckName: "one", main: [100], extra: [200], side: [300] };
  const link = { deckId: "new", status: "reserved" } as const;
  let active = true;
  const check = () => cloud.prepareLocalSync(deck, link, () => active, fresh);
  const detail = { ...record(), deckUpdateDate: 100 };
  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [{ ...detail, deckYdk: undefined }],
  });
  for (const invalid of [
    { userId: 2 },
    { deckId: "other" },
    { deckUpdateDate: 99 },
    { deckYdk: undefined },
  ]) {
    dependencies.detail = async () => ({
      code: 0,
      message: "",
      data: { ...detail, ...invalid },
    });
    await assert.rejects(check);
  }
  dependencies.detail = async () => ({ code: 0, message: "", data: detail });
  assert.equal(await check(), "matched");
  dependencies.detail = async () => {
    active = false;
    return { code: 0, message: "", data: detail };
  };
  await assert.rejects(check);
});

test("local sync reserves a new private identity and only installs acknowledged cards", async () => {
  const { cloud, dependencies, cache } = setup();
  await cloud.setAccount(account);
  const deck = { deckName: "one", main: [101, 101], extra: [201], side: [301] };
  const link = { deckId: "new", status: "reserved" } as const;
  const saved: MdproDeck[] = [];
  dependencies.save = async (_owner, record) => {
    saved.push(record);
    return {
      code: 0,
      message: "",
      data: saved.length === 1 ? "false" : "true",
    };
  };
  const create = await cloud.prepareLocalSync(deck, link, () => true, fresh);
  assert.ok(create !== "matched");
  await assert.rejects(create());
  assert.equal(cloud.state.decks.length, 1);
  const retry = await cloud.prepareLocalSync(deck, link, () => true);
  assert.ok(retry !== "matched");
  await retry();
  assert.equal(saved[1].isPublic, false);
  assert.equal(saved[1].userId, account.id);
  assert.equal(saved[1].deckId, "new");
  assert.deepEqual(cache.get(1)?.[1].content, deck);
  assert.deepEqual((await cloud.resolve("one")).main, [100]);
  assert.deepEqual(await cloud.resolve("new"), deck);
});

test("local sync checks private ownership and rechecks the switch after loading detail", async () => {
  const { cloud, dependencies } = setup();
  const link = { deckId: "one", status: "changed" } as const;
  const deck = { deckName: "renamed", main: [101], extra: [201], side: [301] };
  const saved: MdproDeck[] = [];
  dependencies.save = async (_owner, record) => {
    saved.push(record);
    return { code: 0, message: "", data: "true" };
  };
  await cloud.setAccount(account);
  let enabled = true;
  const detail = dependencies.detail;
  dependencies.detail = (...args) => {
    enabled = false;
    return detail(...args);
  };
  await assert.rejects(cloud.prepareLocalSync(deck, link, () => enabled));
  dependencies.detail = detail;
  const save = await cloud.prepareLocalSync(deck, link, () => true);
  assert.ok(save !== "matched");
  await save();
  assert.equal(saved[0].deckType, "saved group");
  assert.match(saved[0].deckYdk!, /#custom metadata/);
  assert.equal(saved[0].deckName, "renamed");
  dependencies.detail = async () => ({
    code: 0,
    message: "",
    data: { ...saved[0], isPublic: true },
  });
  await assert.rejects(cloud.prepareLocalSync(deck, link, () => true));
  await assert.rejects(
    cloud.prepareLocalSync(deck, { ...link, deckId: "missing" }, () => true),
  );
  assert.equal(saved.length, 1);
});

test("a reserved ID with a lost acknowledgement needs a fresh list and must not reset a public deck", async () => {
  const { cloud, dependencies } = setup();
  await cloud.setAccount(account);
  const deck = { deckName: "local", main: [101], extra: [], side: [] };
  const link = { deckId: "reserved", status: "reserved" } as const;
  const saves: MdproDeck[] = [];
  dependencies.save = async (_owner, item) => {
    saves.push(item);
    return { code: 0, message: "", data: "true" };
  };
  dependencies.list = async () => {
    throw new Error("offline");
  };
  await assert.rejects(
    cloud.prepareLocalSync(deck, link, () => true),
    /offline/,
  );
  const remote = { ...record("reserved"), isPublic: true };
  dependencies.list = async () => ({ code: 0, message: "", data: [remote] });
  await assert.rejects(cloud.prepareLocalSync(deck, link, () => true));
  assert.equal(saves.length, 0);
  remote.isPublic = false;
  dependencies.detail = async () => ({ code: 0, message: "", data: remote });
  const retry = await cloud.prepareLocalSync(deck, link, () => true);
  assert.ok(retry !== "matched");
  await retry();
  assert.equal(saves.length, 1);
  assert.equal(saves[0].deckType, remote.deckType);
  assert.equal(saves[0].deckCase, remote.deckCase);
  assert.match(saves[0].deckYdk!, /#custom metadata/);
});

test("an existing ID discovered during initial loading never authorizes creation", async () => {
  const { cloud, dependencies } = setup();
  const list = deferred<MdproResp<MdproDeck[]>>();
  dependencies.list = () => list.promise;
  const loading = cloud.setAccount(account);
  const preparing = cloud.prepareLocalSync(
    { deckName: "local", main: [1], extra: [], side: [] },
    { deckId: "one", status: "reserved" },
    () => true,
    fresh,
  );
  list.resolve({ code: 0, message: "", data: [record()] });
  await loading;
  await assert.rejects(preparing);
});

test("a refresh during reservation rejects a colliding ID before creation starts", async () => {
  const { cloud, dependencies } = setup();
  await cloud.setAccount(account);
  const send = await cloud.prepareLocalSync(
    { deckName: "local", main: [1], extra: [], side: [] },
    { deckId: "collision", status: "reserved" },
    () => true,
    fresh,
  );
  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [record("collision")],
  });
  await cloud.refresh();
  let started = false;
  assert.ok(send !== "matched");
  await assert.rejects(
    send(() => {
      started = true;
    }),
  );
  assert.equal(started, false);
});

test("a new private deck created elsewhere after loading blocks a fresh ID", async () => {
  const { cloud, dependencies } = setup();
  await cloud.setAccount(account);
  const deck = { deckName: "local", main: [1], extra: [], side: [] };
  const link = { deckId: "elsewhere", status: "reserved" } as const;
  dependencies.list = async () => ({
    code: 0,
    message: "",
    data: [record("elsewhere")],
  });
  await assert.rejects(cloud.prepareLocalSync(deck, link, () => true, fresh));
  dependencies.list = async () => ({ code: 1, message: "offline", data: [] });
  await assert.rejects(cloud.prepareLocalSync(deck, link, () => true, fresh));
});
