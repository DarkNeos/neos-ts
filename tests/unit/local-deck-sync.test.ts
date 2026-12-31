import assert from "node:assert/strict";
import { test } from "node:test";

import {
  type CloudLink,
  LocalDeckSync,
  type LocalSyncDependencies,
} from "../../src/stores/localDeckSync.ts";

const account = { id: 1, token: "fixture", username: "player" };
const first = { deckName: "one", main: [1, 1], extra: [2], side: [3] };
const second = { ...first, deckName: "two" };

function setup() {
  const links = new Map<string, CloudLink>();
  const matches = new Set<string>();
  const writes: string[] = [];
  let generated = 0;
  const deps: LocalSyncDependencies = {
    account: () => account,
    notifyPeers() {},
    exclusive: (run) => run(),
    pending: async (id) =>
      [first, second].flatMap((deck) => {
        const link = links.get(id + deck.deckName);
        return link?.status === "synced" || matches.has(id + deck.deckName)
          ? []
          : [{ deck, link, linkedIds: new Set<string>() }];
      }),
    changeLink: async (deck, id, expected, next) => {
      const key = id + deck.deckName;
      if (links.get(key) !== expected) return false;
      if (next === "matched") matches.add(key);
      else links.set(key, next);
      return true;
    },
    finish: async (deck, id, deckId, outcome) => {
      const key = id + deck.deckName;
      if (outcome === "unsent") links.delete(key);
      if (outcome === "synced") links.set(key, { deckId, status: "synced" });
      return true;
    },
    generate: async () => String(++generated),
    prepare: async (_deck, link) => async (onCreate) => {
      onCreate();
      writes.push(link.deckId);
    },
  };
  return { sync: new LocalDeckSync(deps), links, matches, deps, writes };
}

test("an exact match completes only this account's save without reserving a writable ID", async () => {
  const { sync, deps, links, matches, writes } = setup();
  const prepare = deps.prepare;
  deps.prepare = async (...args) =>
    args[0] === first ? "matched" : prepare(...args);
  await sync.request();
  await sync.request();
  assert.deepEqual([...matches], ["1one"]);
  assert.equal(links.has("1one"), false);
  assert.deepEqual(writes, ["2"]);
  assert.equal(sync.state.failed, false);
  deps.account = () => ({ ...account, id: 2 });
  deps.prepare = prepare;
  await sync.reset();
  assert.deepEqual(writes, ["2", "3", "4"]);
});

test("a guest opt-out prevents backfill on login and enabling drains each row once", async () => {
  const { deps, sync, writes } = setup();
  deps.account = () => undefined;
  await sync.request();
  await sync.reset(false);
  deps.account = () => account;
  await sync.reset();
  assert.deepEqual(writes, []);
  await Promise.all([sync.reset(true), sync.request(), sync.request()]);
  await sync.request();
  assert.deepEqual(writes, ["1", "2"]);
});

test("a lost response leaves a durable ID, continues the batch and retries only the failed deck", async () => {
  const { deps, sync, writes, links } = setup();
  const prepare = deps.prepare;
  deps.prepare =
    async (...args) =>
    async (onCreate) => {
      const send = await prepare(...args);
      assert.ok(send !== "matched");
      await send(onCreate);
      if (args[0] === first) throw Error("offline");
    };
  await sync.request();
  assert.equal(sync.state.failed, true);
  assert.deepEqual(links.get("1one"), { deckId: "1", status: "reserved" });
  deps.prepare = prepare;
  await new LocalDeckSync(deps).request();
  assert.deepEqual(writes, ["1", "2", "1"]);
  assert.equal(links.get("1one")?.status, "synced");
});

test("a switch while generating a deck ID never writes a stale account's work", async () => {
  const { deps, sync, links, writes } = setup();
  const started = Promise.withResolvers<void>();
  const wait = Promise.withResolvers<string>();
  const generate = deps.generate;
  deps.generate = () => {
    started.resolve();
    return wait.promise;
  };
  const running = sync.request();
  await started.promise;
  deps.account = () => ({ ...account, id: 2 });
  deps.generate = generate;
  void sync.reset();
  wait.resolve("stale");
  await running;
  assert.deepEqual([...links.keys()], ["2one", "2two"]);
  assert.deepEqual(writes, ["1", "2"]);
});

test("disabling during an upload remembers success and never replays it over later cloud edits", async () => {
  const { deps, sync, writes } = setup();
  const prepare = deps.prepare;
  deps.prepare =
    async (...args) =>
    async (onCreate) => {
      const send = await prepare(...args);
      assert.ok(send !== "matched");
      await send(onCreate);
      void sync.reset(false);
    };
  await sync.request();
  assert.deepEqual(writes, ["1"]);
  deps.prepare = prepare;
  await sync.reset(true);
  assert.deepEqual(writes, ["1", "2"]);
});

test("a new local commit during upload remains pending for a follow-up pass", async () => {
  const { deps, sync, writes, links } = setup();
  const acknowledge = deps.finish;
  deps.finish = async (...args) => {
    if (args[0] === first && writes.length === 1) {
      links.set("1one", { deckId: "1", status: "changed" });
      return false;
    }
    return acknowledge(...args);
  };
  await sync.request();
  assert.deepEqual(writes, ["1", "2", "1"]);
  assert.equal(links.get("1one")?.status, "synced");
});

test("a collision during list loading leaves no reservation for the next pass", async () => {
  const { deps, sync, writes, links } = setup();
  const prepare = deps.prepare;
  deps.prepare = async (...args) => {
    if (args[0] === first) throw new Error("ID already in the cloud list");
    return prepare(...args);
  };
  await sync.request();
  assert.equal(links.has("1one"), false);
  deps.prepare = prepare;
  await sync.request();
  assert.deepEqual(writes, ["2", "3"]);
});

test("a row deleted during cloud preparation cannot authorize a stale update", async () => {
  const { deps, sync, writes, links } = setup();
  links.set("1one", { deckId: "existing", status: "changed" });
  const prepare = deps.prepare;
  deps.prepare = async (...args) => {
    if (args[0] === first) links.delete("1one");
    return prepare(...args);
  };
  await sync.request();
  assert.deepEqual(writes, ["1"]);
});

test("a reservation invalidated before creation is released and a retry uses a new ID", async () => {
  const { deps, sync, writes, links } = setup();
  const prepare = deps.prepare;
  deps.prepare = async (...args) => {
    if (args[0] === first)
      return async () => {
        throw Error("list refreshed");
      };
    return prepare(...args);
  };
  await sync.request();
  assert.equal(links.has("1one"), false);
  deps.prepare = prepare;
  await sync.request();
  assert.deepEqual(writes, ["2", "3"]);
});

test("an ambiguous stale write schedules a repair and wakes other signed-in tabs", async () => {
  const { deps, sync, writes } = setup();
  let notices = 0;
  deps.notifyPeers = () => {
    ++notices;
  };
  const finish = deps.finish;
  const prepare = deps.prepare;
  deps.prepare = async (...args) => {
    const send = await prepare(...args);
    assert.ok(send !== "matched");
    return async (onCreate) => {
      await send(onCreate);
      if (writes.length === 1) throw Error("lost response");
    };
  };
  deps.finish = async (...args) =>
    args[3] === "uncertain" ? false : finish(...args);
  await sync.request();
  assert.equal(notices, 1);
  assert.deepEqual(writes, ["1", "2", "1"]);
});

test("a new session rescans after the previous session releases an unsent ID", async () => {
  const { sync, deps, links, writes } = setup();
  links.set("1one", { deckId: "old", status: "reserved" });
  const prepare = deps.prepare;
  deps.prepare = async (...args) => {
    const send = await prepare(...args);
    if (args[1].deckId === "old") links.delete("1one");
    return send;
  };
  await sync.request();
  assert.deepEqual(writes, ["1", "2"]);
  assert.deepEqual(links.get("1one"), { deckId: "2", status: "synced" });
});
