import { expect, type Locator, type Page, test } from "@playwright/test";
import initSqlJs from "sql.js";

import { CTOS_HS_NOT_READY } from "../../src/api/ocgcore/ocgAdapter/protoDecl";
import { returningDeckEditor } from "./helpers/deckTour";

test.beforeEach(returningDeckEditor);

const user = {
  id: 12345,
  token: "cloud-library-test-token",
  username: "cloud-library-user",
  name: "测试用户",
  email: "test@example.test",
  external_id: 12345,
  avatar_url: "",
};
const ydk = "#main\n1000001\n1000002\n#extra\n1000003\n!side\n1000002\n";
const localDeck = {
  deckName: "同名卡组",
  main: [1000002],
  extra: [] as number[],
  side: [] as number[],
};
// 对照表保留已从超先行卡库移除的旧号；正式库里只有新号。
const legacyTrap = 101307079;
const releasedTrap = 78716089;
const legacyFusion = 101306036;
const releasedFusion = 17242022;
const cloud = (id: string, name: string) => ({
  deckId: id,
  deckName: name,
  deckType: "",
  deckContributor: user.username,
  userId: user.id,
  deckCase: 1082012,
  deckProtector: 0,
  deckYdk: ydk,
  isPublic: false,
  deckUpdateDate: 100,
});
const entry = (page: Page, id: string) =>
  page.locator(`[data-entry-id="${id}"]`);
const nameInput = (page: Page) => page.getByPlaceholder("请输入卡组名字");
let database: Buffer;

test.beforeAll(async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(
    "CREATE TABLE datas (id INTEGER, type INTEGER, attribute INTEGER DEFAULT 0, alias INTEGER DEFAULT 0, setcode INTEGER DEFAULT 0); CREATE TABLE texts (id INTEGER, name TEXT, desc TEXT);",
  );
  for (const [id, type] of [
    [1000001, 1],
    [1000002, 1],
    [1000003, 0x41],
    [releasedTrap, 4],
    [releasedFusion, 0x41],
  ]) {
    db.run("INSERT INTO datas (id, type) VALUES (?, ?)", [id, type]);
    db.run("INSERT INTO texts VALUES (?, ?, '')", [id, `测试卡 ${id}`]);
  }
  db.run("UPDATE datas SET attribute = 1 WHERE id = 1000001");
  database = Buffer.from(db.export());
  db.close();
});

async function mockLibrary(page: Page, alphaYdk = ydk) {
  const state = {
    decks: [
      { ...cloud("alpha", "同名卡组"), deckYdk: alphaYdk },
      cloud("beta", "云端备用卡组"),
    ],
    offline: false,
    saveFails: false,
    saveData: "true",
    writes: [] as { path: string; body: any }[],
  };
  await page.route("**/ygopro-super-pre/data/version.txt", (route) =>
    route.fulfill({ body: "1792173550" }),
  );
  await page.route(/\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({ body: database }),
  );
  await page.route("**/*.conf", (route) =>
    route.fulfill({ body: "!system 1010 地" }),
  );
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route(
    "https://ygocdb-mirror.moecube.com/api/v0/idChangelog.jsonp",
    (route) =>
      route.fulfill({
        json: { [legacyTrap]: releasedTrap, [legacyFusion]: releasedFusion },
      }),
  );
  // 个人数据与所有写请求均使用隔离的模拟接口，不修改真实账号。
  await page.route("**/api/mdpro3/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "POST") {
      state.writes.push({ path, body: request.postDataJSON() });
      if (path.endsWith("/sync/single")) {
        if (state.saveFails)
          return route.fulfill({ json: { code: 1, message: "模拟保存失败" } });
        const update = request.postDataJSON().deck;
        if (state.saveData === "true")
          state.decks = state.decks.map((deck) =>
            deck.deckId === update.deckId ? { ...deck, ...update } : deck,
          );
        return route.fulfill({
          json: { code: 0, message: "", data: state.saveData },
        });
      }
      return route.fulfill({
        status: 400,
        json: { code: 1, message: "未授权的测试写请求" },
      });
    }
    if (path.endsWith(`/sync/${user.id}/nodel`)) {
      if (state.offline) return route.abort("failed");
      return route.fulfill({ json: { code: 0, data: state.decks } });
    }
    if (path.endsWith("/sync/54321/nodel"))
      return route.fulfill({
        json: {
          code: 0,
          data: [{ ...cloud("other", "另一账号卡组"), userId: 54321 }],
        },
      });
    if (path.endsWith("/deck/list"))
      return route.fulfill({
        json: { code: 0, data: { records: [], total: 0 } },
      });
    const found = state.decks.find((deck) =>
      path.endsWith(`/deck/${deck.deckId}`),
    );
    return route.fulfill({
      json: { code: 0, data: found },
    });
  });
  return state;
}

async function openLibrary(
  page: Page,
  decks: (typeof localDeck)[],
  signedIn = true,
) {
  await page.goto("/match");
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  await page.evaluate(
    async ({ user, decks, signedIn }) => {
      const { initializeApp } = await import("/src/ui/Layout/utils.ts");
      await initializeApp();
      const { accountStore, deckStore } = await import("/src/stores/index.ts");
      const { setCookie, CookieKeys } = await import("/src/api/index.ts");
      await deckStore.reset();
      for (const deck of decks) await deckStore.add(deck);
      if (signedIn) {
        setCookie(CookieKeys.USER, JSON.stringify(user));
        accountStore.login(user);
      }
      history.pushState({}, "", "/build");
      dispatchEvent(new PopStateEvent("popstate"));
    },
    { user, decks, signedIn },
  );
  await expect(page.getByTestId("deck-save-status")).toBeVisible();
}

async function mockUploads(
  page: Page,
  state: Awaited<ReturnType<typeof mockLibrary>>,
  generate: () => string,
) {
  await page.route("**/deck/deckId", (route) =>
    route.fulfill({ json: { code: 0, data: generate() } }),
  );
  await page.route("**/sync/single", (route) => {
    const body = route.request().postDataJSON();
    const update = body.deck;
    state.writes.push({ path: "/sync/single", body });
    if (state.saveFails)
      return route.fulfill({ json: { code: 1, message: "offline" } });
    const existing = state.decks.find((item) => item.deckId === update.deckId);
    const row = {
      ...cloud(update.deckId, update.deckName),
      ...update,
      deckUpdateDate: update.timestamp,
      userId: body.userId,
    };
    if (existing) Object.assign(existing, row);
    else state.decks.push(row);
    return route.fulfill({ json: { code: 0, data: "true" } });
  });
}

async function drainLocalSync(page: Page) {
  const failed = await page.evaluate(async () => {
    const { localDeckSync } = await import("/src/stores/localDeckSyncStore.ts");
    await localDeckSync.request();
    return localDeckSync.state.failed;
  });
  expect(failed).toBe(false);
}

test("auto-sync leaves historical copies alone and syncs a changed local version independently", async ({
  page,
}) => {
  const state = await mockLibrary(page);
  state.decks.push(cloud("duplicate", localDeck.deckName));
  const original = structuredClone(state.decks);
  let generated = 0;
  await mockUploads(page, state, () => "private-" + ++generated);
  await openLibrary(page, [
    {
      ...localDeck,
      main: [1000001, 1000002],
      extra: [1000003],
      side: [1000002],
    },
  ]);
  await expect(entry(page, "cloud:12345:duplicate")).toBeVisible();
  await drainLocalSync(page);
  expect(state.writes).toEqual([]);
  expect(state.decks).toEqual(original);
  await page
    .locator('[data-card-source="main"]')
    .first()
    .click({ button: "right" });
  await page.getByTestId("deck-save").click();
  await expect.poll(() => state.writes.length).toBe(1);
  await drainLocalSync(page);
  expect(state.decks.slice(0, 3)).toEqual(original);
  expect(state.decks[3].deckName).toBe(localDeck.deckName);
  expect(state.decks[3].deckYdk).toContain("#main\n1000002\n#extra");
});

test("auto-sync keeps a reused local name separate from a pending rename", async ({
  page,
}) => {
  const state = await mockLibrary(page);
  state.decks = [];
  let generated = 0;
  await mockUploads(page, state, () => "private-" + ++generated);
  const original = { ...localDeck, deckName: "A" };
  await openLibrary(page, [original]);
  await expect(entry(page, "cloud:12345:private-1")).toBeVisible();
  await drainLocalSync(page);
  const toggle = page.getByRole("checkbox", { name: "自动同步本地卡组到云端" });
  await toggle.uncheck();
  await nameInput(page).fill("Z");
  await page.getByTestId("deck-save").click();
  await expect(entry(page, "local:Z")).toBeVisible();
  // IndexedDB will scan the replacement A before sending the rename to Z.
  await page.evaluate(async (deck) => {
    const { deckStore } = await import("/src/stores/index.ts");
    await deckStore.add(deck);
  }, original);
  await toggle.check();
  await drainLocalSync(page);
  await expect(entry(page, "cloud:12345:private-1")).toContainText("Z");
  await expect(entry(page, "cloud:12345:private-2")).toContainText("A");
});

test("auto-sync does not recreate starter decks on a fresh browser or take over a matching ID", async ({
  page,
  browser,
}) => {
  const remote: ReturnType<typeof cloud>[] = [];
  let generated = 0;
  const signIn = async (tab: Page) => {
    const state = await mockLibrary(tab);
    state.decks = remote;
    await mockUploads(tab, state, () => "private-" + ++generated);
    await tab.goto("/build");
    await expect(
      tab.getByTestId("deck-library-local").getByTestId("deck-library-entry"),
    ).toHaveCount(3);
    await tab.evaluate(async (user) => {
      const { accountStore } = await import("/src/stores/index.ts");
      const { setCookie, CookieKeys } = await import("/src/api/index.ts");
      setCookie(CookieKeys.USER, JSON.stringify(user));
      accountStore.login(user);
    }, user);
    await expect(
      tab.getByTestId("deck-library-cloud").getByTestId("deck-library-entry"),
    ).toHaveCount(3);
    await drainLocalSync(tab);
    return state;
  };
  const first = await signIn(page);
  expect(first.writes).toHaveLength(3);
  expect(remote.map((deck) => deck.deckName).sort()).toEqual([
    "Drytron",
    "Hero",
    "Sky Striker Ace",
  ]);
  const originals = structuredClone(remote);
  const other = await browser.newPage();
  try {
    await returningDeckEditor({ page: other });
    const second = await signIn(other);
    const afterLogin = generated;
    await other.reload();
    const toggle = other.getByRole("checkbox", {
      name: "自动同步本地卡组到云端",
    });
    await toggle.uncheck();
    await toggle.check();
    await other
      .getByRole("button", { name: "刷新云卡组", exact: true })
      .click();
    await drainLocalSync(other);
    expect(generated).toBe(afterLogin);
    expect(second.writes).toEqual([]);
    expect(remote).toEqual(originals);

    await entry(other, "local:Hero")
      .getByRole("button", { name: "Hero", exact: true })
      .click();
    await expect(nameInput(other)).toHaveValue("Hero");
    await nameInput(other).fill("My Hero");
    await other.getByTestId("deck-save").click();
    await expect.poll(() => remote.length).toBe(4);
    expect(remote.slice(0, 3)).toEqual(originals);
    expect(remote[3].deckName).toBe("My Hero");
    expect(second.writes).toHaveLength(1);
  } finally {
    await other.close();
  }
});

test("auto-sync uploads saved decks privately, follows renames and catches up after opt-out", async ({
  page,
}) => {
  // Same name, distinct cards. An exact copy is covered separately above.
  const state = await mockLibrary(page, ydk.replace("1000001", "1000002"));
  const original = { ...state.decks[0] };
  let generated = 0;
  await mockUploads(page, state, () => "private-" + ++generated);
  const toggle = page.getByRole("checkbox", { name: "自动同步本地卡组到云端" });
  const refresh = page.getByRole("button", { name: "刷新云卡组", exact: true });
  const cloudRows = page
    .getByTestId("deck-library-cloud")
    .getByTestId("deck-library-entry");
  const synced = () =>
    state.decks.filter((item) => item.deckId.startsWith("private-"));
  const upload = async (...names: string[]) => {
    await page.getByTestId("deck-library-add").click();
    await page.getByRole("menuitem", { name: /从本地文件导入/ }).click();
    const dialog = page.locator(".neos-modal");
    await dialog.locator("input[type=file]").setInputFiles(
      names.map((name) => ({
        name: name + ".ydk",
        mimeType: "text/plain",
        buffer: Buffer.from(ydk),
      })),
    );
    await dialog.getByRole("button", { name: "上传", exact: true }).click();
    for (const name of names)
      await expect(entry(page, "local:" + name)).toBeVisible();
  };
  const select = async (name: string) => {
    await entry(page, "local:" + name)
      .getByRole("button", { name, exact: true })
      .click();
    await expect(nameInput(page)).toHaveValue(name);
  };
  const rename = async (name: string) => {
    await nameInput(page).fill(name);
    await page.getByTestId("deck-save").click();
    await expect(entry(page, "local:" + name)).toHaveAttribute(
      "data-selected",
      "true",
    );
  };

  await openLibrary(page, [], false);
  await expect(toggle).toBeChecked();
  await upload("同名卡组", "游客保存");
  expect(generated).toBe(0);
  await page.evaluate(async (user) => {
    const { handleSSOLogin } = await import("/src/ui/Layout/utils.ts");
    const sso = btoa(
      new URLSearchParams({
        id: String(user.id),
        username: user.username,
        token: user.token,
      }).toString(),
    );
    await handleSSOLogin("?" + new URLSearchParams({ sso }));
  }, user);
  await expect(cloudRows).toHaveCount(4);
  await refresh.click();
  await expect
    .poll(() =>
      synced()
        .map((item) => item.deckName)
        .sort(),
    )
    .toEqual(["同名卡组", "游客保存"]);
  for (const row of synced()) {
    expect(row.deckYdk).toContain(ydk.trim());
    expect(row.isPublic).toBe(false);
    expect(row.userId).toBe(user.id);
  }
  await page.getByTestId("deck-library-add").click();
  await page.getByRole("menuitem", { name: /新建卡组/ }).click();
  const created = page
    .getByTestId("deck-library-local")
    .getByTestId("deck-library-entry")
    .last();
  await expect(created).toHaveAttribute("data-selected", "true");
  await expect(nameInput(page)).toHaveValue(
    (await created
      .locator("button[title]")
      .first()
      .getAttribute("title")) as string,
  );
  await rename("新建保存");
  await expect
    .poll(() => synced().some((item) => item.deckName === "新建保存"))
    .toBe(true);
  await upload("导入保存");
  await expect(cloudRows).toHaveCount(6);
  await select("导入保存");
  const imported = synced().find((item) => item.deckName === "导入保存")!;
  const id = imported.deckId;
  await page
    .locator('[data-card-source="main"]')
    .first()
    .click({ button: "right" });
  await expect(page.locator('[data-card-source="main"]')).toHaveCount(1);
  await nameInput(page).fill("草稿");
  await refresh.click();
  await expect(refresh).toBeEnabled();
  expect(imported.deckYdk).toContain(ydk.trim());
  expect(imported.deckName).toBe("导入保存");
  await page.getByTestId("deck-save").click();
  await expect.poll(() => imported.deckName).toBe("草稿");
  expect(imported.deckYdk).toContain(
    "#main\n1000002\n#extra\n1000003\n!side\n1000002",
  );
  await page.reload();
  await expect(entry(page, "cloud:12345:" + id)).toContainText("草稿");
  await expect(cloudRows).toHaveCount(6);
  expect(state.decks[0]).toEqual(original);
  expect(generated).toBe(4);

  await toggle.uncheck();
  await page.reload();
  await expect(toggle).not.toBeChecked();
  const before = state.writes.length;
  await upload("暂停新增");
  await select("草稿");
  await rename("暂停修改");
  await page.reload();
  await expect(entry(page, "local:暂停新增")).toBeVisible();
  await expect(entry(page, "local:暂停修改")).toBeVisible();
  await expect(cloudRows).toHaveCount(6);
  expect(state.writes).toHaveLength(before);
  expect(imported.deckName).toBe("草稿");
  await toggle.check();
  await expect(cloudRows).toHaveCount(7);
  await expect(entry(page, "cloud:12345:" + id)).toContainText("暂停修改");
  expect(state.writes).toHaveLength(before + 2);
  expect(synced().some((item) => item.deckName === "暂停新增")).toBe(true);

  state.saveFails = true;
  await select("暂停修改");
  await rename("仅本地保存");
  await expect(page.getByText(/部分本地卡组未同步/)).toBeVisible();
  await page.reload();
  await select("仅本地保存");
  await expect(page.locator('[data-card-source="main"]')).toHaveCount(1);
  await expect(page.getByText(/部分本地卡组未同步/)).toBeVisible();
  expect(imported.deckName).toBe("暂停修改");
  state.saveFails = false;
  await refresh.click();
  await expect(entry(page, "cloud:12345:" + id)).toContainText("仅本地保存");
  expect(generated).toBe(5);
  expect(state.decks[0]).toEqual(original);
  for (const write of state.writes) {
    expect(write.path).toBe("/sync/single");
    expect(write.body).toMatchObject({
      userId: user.id,
      deck: { isDelete: false },
    });
    expect(write.body.deck.isPublic).not.toBe(true);
  }
});

test("auto-sync pauses on unreadable preferences until a player explicitly enables it", async ({
  page,
}) => {
  const state = await mockLibrary(page);
  await page.addInitScript(() => {
    const key = "neos.auto-sync-local-decks";
    localStorage.setItem(key, "false");
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (name) {
      if (name === key) throw new DOMException("blocked", "SecurityError");
      return read.call(this, name);
    };
  });
  await page.route("**/deck/deckId", (route) =>
    route.fulfill({ json: { code: 0, data: "manual" } }),
  );
  await openLibrary(page, [localDeck]);
  const toggle = page.getByRole("checkbox", { name: "自动同步本地卡组到云端" });
  await expect(toggle).not.toBeChecked();
  await expect(entry(page, "cloud:12345:alpha")).toBeVisible();
  expect(state.writes).toEqual([]);
  await toggle.check();
  await expect(entry(page, "cloud:12345:manual")).toBeVisible();
  expect(state.writes).toHaveLength(1);
});

test("a transient preference read failure pauses an active tab through later refreshes", async ({
  page,
}) => {
  const state = await mockLibrary(page);
  await page.route("**/deck/deckId", (route) =>
    route.fulfill({ json: { code: 0, data: "resumed" } }),
  );
  await openLibrary(page, []);
  await expect(entry(page, "cloud:12345:alpha")).toBeVisible();
  const toggle = page.getByRole("checkbox", { name: "自动同步本地卡组到云端" });
  await expect(toggle).toBeChecked();
  await page.evaluate(async (deck) => {
    const { localDeckSync } = await import("/src/stores/localDeckSyncStore.ts");
    const { deckStore } = await import("/src/stores/deckStore.ts");
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      if (key === "neos.auto-sync-local-decks") {
        Storage.prototype.getItem = read;
        throw new DOMException("blocked", "SecurityError");
      }
      return read.call(this, key);
    };
    await localDeckSync.request();
    await deckStore.add(deck);
    await localDeckSync.request();
  }, localDeck);
  await expect(toggle).not.toBeChecked();
  expect(state.writes).toEqual([]);
  await toggle.check();
  await expect(entry(page, "cloud:12345:resumed")).toBeVisible();
  expect(state.writes).toHaveLength(1);
});

test("a temporary opt-in honors a saved opt-out as soon as reads recover", async ({
  page,
}) => {
  const state = await mockLibrary(page);
  await page.addInitScript(() =>
    localStorage.setItem("neos.auto-sync-local-decks", "false"),
  );
  await openLibrary(page, [localDeck]);
  await expect(entry(page, "cloud:12345:alpha")).toBeVisible();
  await page.route("**/deck/deckId", async (route) => {
    await page.evaluate(() => {
      localStorage.setItem("neos.auto-sync-local-decks", "false");
    });
    await route.fulfill({ json: { code: 0, data: "paused" } });
  });
  await page.evaluate(async () => {
    const { localDeckSync, setLocalDeckSync } = await import(
      "/src/stores/localDeckSyncStore.ts"
    );
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      if (key === "neos.auto-sync-local-decks") {
        if (read.call(this, key) === "true")
          throw new DOMException("blocked", "SecurityError");
        Storage.prototype.getItem = read;
      }
      return read.call(this, key);
    };
    setLocalDeckSync(true);
    await localDeckSync.request();
  });
  expect(state.writes).toEqual([]);
  await expect(
    page.getByRole("checkbox", { name: "自动同步本地卡组到云端" }),
  ).not.toBeChecked();
});

test("auto-sync respects a persisted opt-out even before the storage event arrives", async ({
  page,
}) => {
  const state = await mockLibrary(page);
  await page.route("**/deck/deckId", async (route) => {
    // Same-tab setItem reproduces the interval before another tab receives the event.
    await page.evaluate(() =>
      localStorage.setItem("neos.auto-sync-local-decks", "false"),
    );
    await route.fulfill({ json: { code: 0, data: "blocked-id" } });
  });
  await openLibrary(page, [localDeck]);
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem("neos.auto-sync-local-decks")),
    )
    .toBe("false");
  await page.evaluate(async () => {
    const { localDeckSync } = await import("/src/stores/localDeckSyncStore.ts");
    await localDeckSync.request();
  });
  expect(state.writes).toEqual([]);
});

test("re-enabling sync after signing in elsewhere never uploads through the previous tab's account", async ({
  page,
  context,
}) => {
  const toggle = (tab: Page) =>
    tab.getByRole("checkbox", { name: "自动同步本地卡组到云端" });
  const writes: number[] = [];
  let generated = 0;
  const other = await context.newPage();
  await returningDeckEditor({ page: other });
  for (const tab of [page, other]) {
    await mockLibrary(tab);
    await tab.route("**/deck/deckId", (route) =>
      route.fulfill({
        json: { code: 0, data: tab === page ? "old" : "new" + ++generated },
      }),
    );
    await tab.route("**/sync/single", (route) => {
      writes.push(route.request().postDataJSON().userId);
      return route.fulfill({ json: { code: 0, data: "true" } });
    });
  }
  await page.addInitScript(() =>
    localStorage.setItem("neos.auto-sync-local-decks", "false"),
  );
  await openLibrary(page, [localDeck]);
  await expect(entry(page, "cloud:12345:alpha")).toBeVisible();
  await other.goto("/build");
  await expect(toggle(other)).not.toBeChecked();
  await other.evaluate(
    async (next) => {
      const { accountStore } = await import("/src/stores/index.ts");
      const { setCookie, CookieKeys } = await import("/src/api/index.ts");
      setCookie(CookieKeys.USER, JSON.stringify(next));
      accountStore.login(next);
    },
    { ...user, id: 54321, token: "second-fixture" },
  );
  await expect(entry(other, "cloud:54321:other")).toBeVisible();
  await expect(nameInput(other)).toHaveValue(localDeck.deckName);
  await nameInput(other).fill("新账号保存");
  await other.getByTestId("deck-save").click();
  await expect(entry(other, "local:新账号保存")).toBeVisible();
  expect(writes).toEqual([]);
  await toggle(other).check();
  await expect(toggle(page)).toBeChecked();
  await expect(entry(other, "cloud:54321:new1")).toContainText("新账号保存");
  // Wait for the old tab's scheduled pass, even when it was queued behind the new tab.
  await page.evaluate(async () => {
    const { localDeckSync } = await import("/src/stores/localDeckSyncStore.ts");
    await localDeckSync.request();
  });
  expect(writes).toEqual([54321]);
  // A commit in the stale tab must wake the currently signed-in tab, without a refresh.
  await page.evaluate(async () => {
    const { deckStore } = await import("/src/stores/index.ts");
    await deckStore.add({
      deckName: "旧页保存",
      main: [1000001],
      extra: [],
      side: [],
    });
  });
  await expect(entry(other, "cloud:54321:new2")).toContainText("旧页保存");
  expect(writes).toEqual([54321, 54321]);
});

test("personal deck load and refresh use the HTTPS MDPro endpoint", async ({
  page,
}) => {
  const endpoint = `https://rarnu.xyz:38443/api/mdpro3/sync/${user.id}/nodel`;
  const initial = page.waitForResponse(endpoint);
  const state = await setup(page);
  expect((await initial).ok()).toBe(true);

  state.decks.push(cloud("new", "刷新后新增卡组"));
  const refresh = page.waitForResponse(endpoint);
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  expect((await refresh).ok()).toBe(true);
  await expect(entry(page, "cloud:12345:new")).toContainText("刷新后新增卡组");
  await expect(entry(page, "cloud:12345:alpha")).toBeVisible();
});

async function setup(page: Page, local = localDeck, alphaYdk = ydk) {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const state = await mockLibrary(page, alphaYdk);
  await openLibrary(page, [local]);
  await expect(entry(page, "cloud:12345:alpha")).toBeVisible();
  return state;
}

test.describe("touch deck library", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 320, height: 417 },
  ]) {
    test(`local decks remain readable after a cloud timeout at ${viewport.width}x${viewport.height}`, async ({
      page,
      browserName,
    }) => {
      // Compare list geometry independently of the route shutter and entrance animation.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize(viewport);
      await mockLibrary(page);
      await page.route("**/sync/12345/nodel", (route) =>
        route.fulfill({
          json: { code: -1, message: "云卡组请求超时，请稍后重试" },
        }),
      );
      const names = ["Drytron", "Hero", "Sky Striker Ace"];
      await openLibrary(
        page,
        names.map((deckName) => ({ ...localDeck, deckName })),
      );
      const cloudGroup = page.getByTestId("deck-library-cloud");
      const localGroup = page.getByTestId("deck-library-local");
      const toggle = localGroup.getByRole("button", { name: /本地卡组/ });
      const rows = localGroup.getByTestId("deck-library-entry");
      const search = page.getByRole("textbox", { name: "搜索我的卡组" });
      await expect(search).toHaveValue("");
      await expect(cloudGroup).toContainText(
        "云卡组请求超时，请稍后重试。请点击上方刷新按钮重试。",
      );
      await expect(cloudGroup).toContainText("还没有个人云卡组");
      await expect(rows).toHaveCount(3);
      // On very short screens the first row needs the explicit expansion to reveal it.
      if (viewport.height !== 417)
        await expect(rows.first()).toBeInViewport({ ratio: 1 });
      await toggle.tap();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      const searchTop = await search.evaluate(
        (el) => el.getBoundingClientRect().top,
      );
      await toggle.tap();
      // Check clipping before Playwright can scroll a row into view for a tap.
      await expect(rows.first()).toBeInViewport({ ratio: 1 });
      expect(
        await search.evaluate((el) => el.getBoundingClientRect().top),
      ).toBe(searchTop);
      await expect(rows.last()).not.toBeInViewport({ ratio: 1 });
      if (browserName === "chromium") {
        // Start in the middle of the scrollable list, away from the phone's bottom edge.
        const list = page
          .getByTestId("deck-library-sidebar")
          .locator("[data-overlayscrollbars-viewport]");
        const box = (await list.boundingBox())!;
        const touch = await page.context().newCDPSession(page);
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y }],
        });
        for (let step = 1; step <= 8; step++) {
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x, y: y - step * 16 }],
          });
        }
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
        await touch.detach();
      } else {
        await rows.last().scrollIntoViewIfNeeded();
      }
      await expect(rows.nth(1)).toBeInViewport({ ratio: 1 });
      await expect(rows.last()).toBeInViewport({ ratio: 1 });
      const last = rows.last().getByRole("button", { name: names[2] });
      await last.tap();
      await expect(last).toHaveAttribute("aria-pressed", "true");
      await expect(nameInput(page)).toHaveValue(names[2]);
      await expect(
        cloudGroup.getByRole("button", { name: /我的云卡组/ }),
      ).toHaveAttribute("aria-expanded", "true");
    });
  }

  test("opening Local Decks below a long cloud list reveals the first row", async ({
    page,
  }) => {
    const state = await mockLibrary(page);
    state.decks = Array.from({ length: 8 }, (_, i) =>
      cloud(String(i), `云卡组 ${i}`),
    );
    await openLibrary(page, [localDeck]);
    await expect(
      page.getByTestId("deck-library-cloud").getByTestId("deck-library-entry"),
    ).toHaveCount(8);
    const toggle = page.getByRole("button", { name: /本地卡组/ });
    await toggle.tap();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.tap();
    await expect(entry(page, "local:同名卡组")).toBeInViewport({ ratio: 1 });
  });

  test("replaces marked Pinyin text when searching the deck library", async ({
    page,
  }) => {
    await setup(page);
    const search = page.getByRole("textbox", { name: "搜索我的卡组" });
    await expect(search).toHaveCSS("font-size", "16px");
    await search.tap();
    const keyboard = await page.context().newCDPSession(page);
    for (const text of ["y", "yu", "yun"]) {
      await keyboard.send("Input.imeSetComposition", {
        text,
        selectionStart: text.length,
        selectionEnd: text.length,
      });
      await expect(search).toHaveValue(text);
    }
    await keyboard.send("Input.insertText", { text: "云" });
    await expect(search).toHaveValue("云");
    await expect(entry(page, "cloud:12345:beta")).toBeVisible();
    await expect(entry(page, "local:同名卡组")).toHaveCount(0);
    await search.fill("");
    await expect(entry(page, "local:同名卡组")).toBeVisible();
  });
});

test("localizes deck library and save controls in Brazilian Portuguese", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("language", "br"));
  await setup(page);
  const sidebar = page.getByTestId("deck-library-sidebar");
  await expect(sidebar.getByText("Meus decks", { exact: true })).toBeVisible();
  await expect(
    sidebar.getByRole("textbox", { name: "Buscar meus decks" }),
  ).toBeVisible();
  await expect(
    sidebar.getByRole("button", { name: /Decks locais/i }),
  ).toBeVisible();
  await expect(
    sidebar.getByRole("button", { name: /Meus decks na nuvem/ }),
  ).toBeVisible();
  await expect(page.getByTestId("deck-save-status")).toHaveText("Deck local");
  await expect(
    page.getByRole("button", { name: "Salvar localmente", exact: true }),
  ).toBeVisible();
  const cloudDeck = entry(page, "cloud:12345:alpha");
  await cloudDeck.getByRole("button", { name: "Ações do deck" }).click();
  await expect(
    page.getByRole("menuitem", { name: "Exportar YDK" }),
  ).toBeVisible();
  await page.getByRole("menuitem", { name: "Excluir deck da nuvem" }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("button", { name: "Excluir deck da nuvem" }),
  ).toBeVisible();
  await expect(dialog).toContainText("será excluído da nuvem");
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await cloudDeck
    .getByRole("button", { name: localDeck.deckName, exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Salvar alterações", exact: true }),
  ).toBeVisible();
  await page.getByTestId("deck-start-training").click();
  const training = page.getByRole("dialog", {
    name: "Configurações de treino",
  });
  await expect(
    training.getByRole("button", { name: "Cancelar", exact: true }),
  ).toBeVisible();
});

for (const source of ["local", "cloud"]) {
  test(`opening a ${source} deck replaces released cards and keeps their order after reload`, async ({
    page,
  }) => {
    const cards = (trap: number, fusion: number) => ({
      main: [trap, 1000001, trap, 101399999], // 无对照的旧号保持原位。
      extra: [1000003, fusion],
      side: [fusion, releasedTrap, trap],
    });
    const original = cards(legacyTrap, legacyFusion);
    const expected = cards(releasedTrap, releasedFusion);
    const asYdk = ({ main, extra, side }: typeof original) =>
      ["#main", ...main, "#extra", ...extra, "!side", ...side].join("\n") +
      "\n#field\n#1090009\n##alpha\n###12345";
    await page.route(/\/\d+\.(webp|jpg)$/, (route) =>
      route.fulfill({ path: "neos-assets/card_back.webp" }),
    );
    const local =
      source === "local" ? { ...localDeck, ...original } : localDeck;
    const state = await setup(
      page,
      local,
      source === "cloud" ? asYdk(original) : ydk,
    );
    const selected =
      source === "local" ? "local:同名卡组" : "cloud:12345:alpha";
    if (source === "cloud")
      await entry(page, selected)
        .getByRole("button", { name: "同名卡组", exact: true })
        .click();

    const visibleCards = () =>
      page
        .getByTestId("deck-zone")
        .evaluateAll((zones) =>
          Object.fromEntries(
            zones.map((zone) => [
              zone.dataset.deckZone,
              Array.from(
                zone.querySelectorAll<HTMLElement>('[data-testid="deck-card"]'),
                (card) => Number(card.dataset.cardCode),
              ),
            ]),
          ),
        );
    await expect.poll(visibleCards).toEqual(expected);
    const image = page.locator('[data-card-source="main"] img').first();
    await expect(image).toHaveAttribute(
      "src",
      new RegExp(`/${releasedTrap}\\.webp$`),
    );
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    if (source === "cloud") {
      await expect.poll(() => state.decks[0].deckYdk).toBe(asYdk(expected));
      expect(state.writes[0]).toMatchObject({
        body: {
          userId: user.id,
          deck: { deckId: "alpha", deckName: localDeck.deckName },
        },
      });
    }
    // 直接读取 IndexedDB，避免重新打开时又临时换号掩盖未写入的旧记录。
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            new Promise((resolve, reject) => {
              const open = indexedDB.open("decks");
              open.onerror = () => reject(open.error);
              open.onsuccess = () => {
                const db = open.result;
                const read = db
                  .transaction("decks")
                  .objectStore("decks")
                  .getAll();
                read.onsuccess = () => resolve(read.result);
                read.onerror = () => reject(read.error);
                db.close();
              };
            }),
        ),
      )
      .toEqual([
        source === "local" ? { ...localDeck, ...expected } : localDeck,
      ]);

    await page.reload();
    await expect.poll(visibleCards).toEqual(expected);
    await expect(page.getByTestId("deck-save-status")).toHaveText(
      source === "cloud" ? "云端卡组 · 已保存" : "本地卡组",
    );
    expect(state.writes).toHaveLength(source === "cloud" ? 1 : 0);
  });
}

test("a restored cloud deck waits for the latest server contents before saving released codes", async ({
  page,
}) => {
  const cachedYdk = `#main\n${legacyTrap}\n#extra\n!side\n`;
  const state = await setup(page, localDeck, cachedYdk);
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (await import("/src/stores/deckLibraryStore.ts")).deckLibraryStore
            .loading,
      ),
    )
    .toBe(false);
  await page.evaluate(() => {
    const key = "neos.deck-library.12345";
    localStorage.setItem(
      key,
      JSON.stringify({
        ...JSON.parse(localStorage.getItem(key) ?? "{}"),
        selectedId: "cloud:12345:alpha",
      }),
    );
  });
  const updatedYdk = (trap: number, fusion: number) =>
    `#main\n1000002\n${trap}\n#extra\n${fusion}\n!side\n1000001\n`;
  const latest = {
    ...state.decks[0],
    deckName: "其他设备改过的名称",
    deckYdk: updatedYdk(legacyTrap, legacyFusion),
    deckUpdateDate: 200,
  };
  state.decks[0] = latest;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/sync/12345/nodel", async (route) => {
    await gate;
    return route.fulfill({ json: { code: 0, data: [latest] } });
  });
  const requested = page.waitForRequest("**/sync/12345/nodel");
  try {
    await page.reload();
    await requested;
    await expect(entry(page, "cloud:12345:alpha")).toContainText("同名卡组");
    await page.evaluate(async () =>
      (await import("/src/ui/Layout/utils.ts")).initializeApp(),
    );
    expect(state.writes).toEqual([]);
  } finally {
    release();
  }
  await expect(nameInput(page)).toHaveValue(latest.deckName);
  await expect
    .poll(() => state.decks[0].deckYdk)
    .toBe(updatedYdk(releasedTrap, releasedFusion));
  await expect(page.getByTestId("deck-save-status")).toHaveText(
    "云端卡组 · 已保存",
  );
  expect(state.writes.map(({ body }) => body.deck.deckYdk)).toEqual([
    updatedYdk(releasedTrap, releasedFusion),
  ]);
});

test("selecting a deck from an old cloud list rechecks it before replacing released cards", async ({
  page,
}) => {
  const state = await setup(
    page,
    localDeck,
    `#main\n${legacyTrap}\n#extra\n!side\n`,
  );
  const authenticatedReads: boolean[] = [];
  await page.route(
    /\/api\/mdpro3\/(?:sync\/12345\/nodel|deck\/(?:alpha|beta))$/,
    (route) => {
      authenticatedReads.push(route.request().headers().token === user.token);
      return route.fallback();
    },
  );
  // 不含待替换卡的记录仍然直接打开。
  await entry(page, "cloud:12345:beta")
    .getByRole("button", { name: "云端备用卡组", exact: true })
    .click();
  await expect(nameInput(page)).toHaveValue("云端备用卡组");
  expect(authenticatedReads).toEqual([]);

  // 列表加载完以后，另一台设备又改了名称、主卡组和额外卡组；页面仍显示旧名称。
  const deckName = "刚在另一台设备修改";
  const latest = (trap: number, fusion: number) =>
    `#main\n1000002\n${trap}\n1000002\n#extra\n${fusion}\n!side\n1000001\n`;
  Object.assign(state.decks[0], {
    deckName,
    deckYdk: latest(legacyTrap, legacyFusion),
    deckUpdateDate: 200,
  });
  await entry(page, "cloud:12345:alpha")
    .getByRole("button", { name: "同名卡组", exact: true })
    .click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0].body.deck).toMatchObject({
    deckId: "alpha",
    deckName,
    deckYdk: latest(releasedTrap, releasedFusion),
  });
  await expect(nameInput(page)).toHaveValue(deckName);
  // 自动整副写回要核对个人列表和独立详情，两次请求都应绑定当前账号。
  expect(authenticatedReads).toEqual([true, true]);
});

test("retrying a failed card lookup preserves cloud edits made on another device", async ({
  page,
}) => {
  const original = `#main\n${legacyTrap}\n#extra\n!side\n`;
  const state = await setup(page, localDeck, original);
  const alpha = entry(page, "cloud:12345:alpha").getByRole("button", {
    name: localDeck.deckName,
    exact: true,
  });
  const remoteName = "另一台设备的改名";
  const latest = (trap: number) =>
    `#main\n1000002\n${trap}\n${trap}\n#extra\n1000003\n!side\n1000001\n`;
  Object.assign(state.decks[0], {
    deckName: remoteName,
    deckYdk: latest(legacyTrap),
    deckUpdateDate: 200,
  });
  await page.route(
    "**/idChangelog.jsonp",
    (route) => route.fulfill({ status: 503 }),
    {
      times: 1,
    },
  );
  await alpha.click();
  await expect(nameInput(page)).toHaveValue(localDeck.deckName);
  await expect(
    page.locator(`[data-card-source="main"][data-card-code="${legacyTrap}"]`),
  ).toHaveCount(1);
  expect(state.writes).toEqual([]);

  await entry(page, "cloud:12345:beta")
    .getByRole("button", { name: "云端备用卡组", exact: true })
    .click();
  await expect(nameInput(page)).toHaveValue("云端备用卡组");
  await alpha.click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0].body.deck).toMatchObject({
    deckName: remoteName,
    deckYdk: latest(releasedTrap),
  });
  await expect(nameInput(page)).toHaveValue(remoteName);
});

test("automatic card replacement takes the name and cards from the same cloud detail", async ({
  page,
}) => {
  const state = await setup(page);
  const summary = cloud("summary", "摘要里的旧名称");
  const detail = {
    ...summary,
    deckName: "详情里的新名称",
    deckYdk: `#main\n${legacyTrap}\n1000002\n#extra\n!side\n`,
    deckUpdateDate: 200,
  };
  delete (summary as Partial<typeof summary>).deckYdk;
  delete (summary as Partial<typeof summary>).deckType;
  delete (detail as Partial<typeof detail>).deckType;
  state.decks.push(summary);
  await page.route("**/deck/summary", (route) =>
    route.fulfill({ json: { code: 0, data: detail } }),
  );
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  await entry(page, "cloud:12345:summary")
    .getByRole("button", { name: summary.deckName, exact: true })
    .click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0].body.deck).toMatchObject({
    deckName: detail.deckName,
    deckYdk: detail.deckYdk.replace(String(legacyTrap), String(releasedTrap)),
  });
  expect(state.writes[0].body.deck).not.toHaveProperty("deckType");
  await expect(nameInput(page)).toHaveValue(detail.deckName);
});

test("a stale complete list cannot replace a newer detail during automatic saving", async ({
  page,
}) => {
  const state = await setup(page);
  const old = {
    ...cloud("rollback", "旧名"),
    deckYdk: `#main\n${legacyTrap}\n#extra\n!side\n`,
  };
  const detail = {
    ...old,
    deckName: "新版",
    deckUpdateDate: 200,
    deckYdk: `#main\n1000002\n${legacyTrap}\n1000002\n#extra\n!side\n`,
  };
  const summary = { ...old };
  delete (summary as Partial<typeof summary>).deckYdk;
  state.decks.push(summary);
  await page.route("**/deck/rollback", (route) => {
    // 第一次详情已是新版，确认用的列表却重新返回完整旧版。
    state.decks = state.decks.map((item) =>
      item.deckId === old.deckId ? old : item,
    );
    return route.fulfill({ json: { code: 0, data: detail } });
  });
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  await entry(page, "cloud:12345:rollback")
    .getByRole("button", { name: old.deckName, exact: true })
    .click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0].body.deck).toMatchObject({
    deckName: detail.deckName,
    deckYdk: detail.deckYdk.replace(String(legacyTrap), String(releasedTrap)),
  });
  await expect(nameInput(page)).toHaveValue(detail.deckName);
});

test("conflicting names without a detail timestamp keep the deck readable without an automatic write", async ({
  page,
}) => {
  const state = await setup(page);
  const summary = cloud("undated", "列表里的新名称");
  delete (summary as Partial<typeof summary>).deckYdk;
  state.decks.push(summary);
  const detail = {
    ...summary,
    deckName: "旧详情名称",
    deckYdk: `#main\n${legacyTrap}\n#extra\n!side\n`,
  };
  delete (detail as Partial<typeof detail>).deckUpdateDate;
  await page.route("**/deck/undated", (route) =>
    route.fulfill({ json: { code: 0, data: detail } }),
  );
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  await entry(page, "cloud:12345:undated")
    .getByRole("button", { name: summary.deckName, exact: true })
    .click();
  await expect(nameInput(page)).toHaveValue(summary.deckName);
  await expect(
    page.locator(`[data-card-source="main"][data-card-code="${legacyTrap}"]`),
  ).toHaveCount(1);
  expect(state.writes).toEqual([]);
});

test("automatic card changes cannot revert a cloud group, case, sleeves or covers", async ({
  page,
}) => {
  const state = await setup(page);
  const current = {
    ...cloud("appearance", "外观冲突"),
    deckYdk: `#main\n${legacyTrap}\n#extra\n!side\n`,
    deckType: "新版分组",
    deckCase: 10,
    deckProtector: 20,
    deckCoverCard1: 30,
    deckCoverCard2: 40,
    deckCoverCard3: 50,
  };
  state.decks.push(current);
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  const pick = entry(page, "cloud:12345:appearance").getByRole("button", {
    name: current.deckName,
    exact: true,
  });
  await expect(pick).toBeVisible();
  const behind = {
    ...current,
    deckType: "旧分组",
    deckCase: 1,
    deckProtector: 2,
    deckCoverCard1: 3,
    deckCoverCard2: 4,
    deckCoverCard3: 5,
  };
  state.decks = state.decks.map((deck) =>
    deck.deckId === current.deckId ? behind : deck,
  );
  let detailReads = 0;
  await page.route("**/deck/appearance", (route) => {
    ++detailReads;
    return route.fulfill({ json: { code: 0, data: current } });
  });
  await pick.click();
  await expect(nameInput(page)).toHaveValue(current.deckName);
  await expect(
    page.locator(`[data-card-source="main"][data-card-code="${legacyTrap}"]`),
  ).toHaveCount(1);
  expect(detailReads).toBeGreaterThan(0);
  expect(state.writes).toEqual([]);
  state.decks = state.decks.map((deck) =>
    deck.deckId === current.deckId ? current : deck,
  );
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0].body.deck).toMatchObject({
    deckType: current.deckType,
    deckCase: current.deckCase,
    deckProtector: current.deckProtector,
    deckCoverCard1: 30,
    deckCoverCard2: 40,
    deckCoverCard3: 50,
    deckYdk: current.deckYdk.replace(String(legacyTrap), String(releasedTrap)),
  });
});

for (const outcome of ["deleted", "different cards"] as const) {
  test(`a conflicting ${outcome} detail does not authorize an automatic write`, async ({
    page,
  }) => {
    const state = await setup(page);
    const first = {
      ...cloud("conflict", "待核对卡组"),
      deckUpdateDate: 200,
      deckYdk: `#main\n${legacyTrap}\n1000002\n#extra\n!side\n`,
    };
    const summary = { ...first };
    delete (summary as Partial<typeof summary>).deckYdk;
    state.decks.push(summary);
    let reads = 0;
    await page.route("**/deck/conflict", (route) => {
      const next =
        ++reads === 1
          ? first
          : outcome === "deleted"
          ? { ...first, isDelete: true, deckUpdateDate: 300 }
          : { ...first, deckYdk: `#main\n${legacyTrap}\n#extra\n!side\n` };
      return route.fulfill({ json: { code: 0, data: next } });
    });
    await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
    const row = entry(page, "cloud:12345:conflict");
    await row
      .getByRole("button", { name: first.deckName, exact: true })
      .click();
    await expect.poll(() => reads).toBeGreaterThanOrEqual(2);
    if (outcome === "deleted") {
      await expect(row).toHaveCount(0);
      state.decks = state.decks.map((item) =>
        item.deckId === first.deckId ? first : item,
      );
    } else {
      await expect(nameInput(page)).toHaveValue(first.deckName);
      await expect(
        page.locator(
          `[data-card-source="main"][data-card-code="${legacyTrap}"]`,
        ),
      ).toHaveCount(1);
    }
    await Promise.all([
      page.waitForResponse((response) =>
        response.url().endsWith(`/sync/${user.id}/nodel`),
      ),
      page.getByRole("button", { name: "刷新云卡组", exact: true }).click(),
    ]);
    if (outcome === "deleted") await expect(row).toHaveCount(0);
    else await expect.poll(() => reads).toBeGreaterThanOrEqual(3);
    expect(state.writes).toEqual([]);
  });
}

for (const id of ["local:同名卡组", "cloud:12345:alpha"]) {
  test(`Chinese IME can rename a deck without interrupting composition (${id})`, async ({
    page,
  }) => {
    await setup(page);
    await entry(page, id)
      .getByRole("button", { name: "同名卡组", exact: true })
      .click();
    const input = nameInput(page);
    await input.fill("");
    const session = await page.context().newCDPSession(page);
    // 使用浏览器原生组合输入，直接 fill 中文无法复现候选词被重置的问题。
    for (const text of ["huo", "huoshan", "火山"]) {
      await session.send("Input.imeSetComposition", {
        text,
        selectionStart: text.length,
        selectionEnd: text.length,
      });
      await expect(input).toHaveValue(text, { timeout: 1_000 });
      await expect(input).toBeFocused();
    }
    await session.send("Input.insertText", { text: "火山" });
    await session.detach();
    await expect(input).toHaveValue("火山");
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const { editDeckStore } = await import("/src/ui/BuildDeck/store.ts");
          return { name: editDeckStore.deckName, edited: editDeckStore.edited };
        }),
      )
      .toEqual({ name: "火山", edited: true });
    await page.getByTestId("deck-save").click();
    await expect(page.getByTestId("deck-save-status")).toHaveText(
      id.startsWith("cloud:") ? "云端卡组 · 已保存" : "本地卡组",
    );
    await page.reload();
    await expect(nameInput(page)).toHaveValue("火山");
  });
}

test("personal decks appear automatically, preserve identity and restore selection, pins and groups offline", async ({
  page,
}) => {
  const state = await setup(page);
  await entry(page, "cloud:12345:beta")
    .getByRole("button", { name: "云端备用卡组", exact: true })
    .click();
  await expect(nameInput(page)).toHaveValue("云端备用卡组");
  await entry(page, "cloud:12345:beta")
    .getByRole("button", { name: "置顶卡组", exact: true })
    .click();
  await expect(
    page
      .getByTestId("deck-library-cloud")
      .getByTestId("deck-library-entry")
      .first(),
  ).toHaveAttribute("data-entry-id", "cloud:12345:beta");
  await page
    .getByTestId("deck-library-local")
    .getByRole("button", { name: /本地卡组/ })
    .click();
  await page.getByRole("textbox", { name: "搜索我的卡组" }).fill("备用");
  state.offline = true;
  await page.reload();
  await expect(nameInput(page)).toHaveValue("云端备用卡组");
  await expect(page.getByRole("textbox", { name: "搜索我的卡组" })).toHaveValue(
    "备用",
  );
  await expect(entry(page, "cloud:12345:beta")).toHaveAttribute(
    "data-selected",
    "true",
  );
  await expect(
    entry(page, "cloud:12345:beta").getByRole("button", {
      name: "取消置顶",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("textbox", { name: "搜索我的卡组" }).fill("");
  await expect(
    page
      .getByTestId("deck-library-local")
      .getByRole("button", { name: /本地卡组/ }),
  ).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("deck-library-cloud")).toContainText(
    "当前显示缓存",
  );
  expect(
    await page.evaluate(async () =>
      (await import("/src/stores/index.ts")).deckStore.decks.map(
        (deck) => deck.deckName,
      ),
    ),
  ).toEqual(["同名卡组"]);
});

test("a cloud deck is directly selectable in match and room and sends its exact cards without importing a copy", async ({
  page,
}) => {
  const state = await setup(page);
  await entry(page, "cloud:12345:alpha")
    .getByRole("button", { name: "同名卡组", exact: true })
    .click();
  await expect(entry(page, "cloud:12345:alpha")).toHaveAttribute(
    "data-selected",
    "true",
  );
  // 大厅读取列表后，另一台设备移除了旧号卡。选中后发包应采用更新后的卡组。
  state.decks[1].deckYdk = ydk.replace("1000001", String(legacyTrap));
  await Promise.all([
    page.waitForResponse((response) =>
      response.url().endsWith(`/sync/${user.id}/nodel`),
    ),
    page.goto("/match"),
  ]);
  const matchSelect = page.getByTestId("match-deck-select");
  await expect(matchSelect).toContainText("同名卡组");
  await matchSelect.click();
  await matchSelect.getByRole("combobox").fill("备用");
  await expect(
    page.locator('.neos-select-item-option[title="同名卡组"]'),
  ).toHaveCount(0);
  await expect(page.getByTitle("云端备用卡组", { exact: true })).toBeVisible();
  state.decks[1].deckYdk = ydk;
  await page.getByTitle("云端备用卡组", { exact: true }).click();
  await expect(matchSelect).toContainText("云端备用卡组");
  await page.evaluate(async () => {
    const { initUIContainer } = await import("/src/container/compat.ts");
    const { roomStore, ygopro } = {
      ...(await import("/src/stores/index.ts")),
      ...(await import("/src/api/index.ts")),
    };
    window.__cloudDeckPackets = [];
    // The test connection represents a room after JOIN_GAME.
    roomStore.joined = true;
    initUIContainer({
      isClosed: () => false,
      close: () => {},
      ws: {
        readyState: WebSocket.OPEN,
        send: (data: Uint8Array) => window.__cloudDeckPackets.push([...data]),
      },
    });
    roomStore.selfType = ygopro.StocTypeChange.SelfType.PLAYER1;
    roomStore.players = [
      {
        name: "测试用户",
        isMe: true,
        state: ygopro.StocHsPlayerChange.State.NO_READY,
      },
    ];
    history.pushState({}, "", "/waitroom");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  const roomSelect = page.getByTestId("waitroom-deck-select");
  await expect(roomSelect).toContainText("云端备用卡组");
  await expect
    .poll(() => page.evaluate(() => window.__cloudDeckPackets.length))
    .toBeGreaterThan(0);
  const bytes = await page.evaluate(() =>
    window.__cloudDeckPackets.find((packet: number[]) => packet[2] === 2),
  );
  const data = Buffer.from(bytes);
  expect(
    Array.from({ length: (data.length - 3) / 4 }, (_, i) =>
      data.readUInt32LE(3 + i * 4),
    ),
  ).toEqual([3, 1, 1000001, 1000002, 1000003, 1000002]);
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("side_deck")!)),
  ).toMatchObject({
    deckName: "云端备用卡组",
    main: [1000001, 1000002],
    extra: [1000003],
    side: [1000002],
  });
  expect(
    await page.evaluate(
      async () => (await import("/src/stores/index.ts")).deckStore.decks.length,
    ),
  ).toBe(1);
  // 已准备时刷新只更新卡组库，不改动已提交的对战卡组或换副缓存。
  await page.evaluate(async () => {
    const { roomStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    roomStore.getMePlayer().state = ygopro.StocHsPlayerChange.State.READY;
    window.__cloudDeckPackets = [];
  });
  state.decks[1].deckYdk = "#main\n1000002\n1000002\n1000001\n#extra\n!side\n";
  await roomSelect.click();
  await roomSelect.getByRole("combobox").fill("备用");
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (await import("/src/stores/deckLibraryStore.ts")).deckLibraryStore
            .selectedDeck.main.length,
      ),
    )
    .toBe(3);
  // A library change withdraws readiness. Wait for the server before sending a replacement deck.
  await expect
    .poll(() => page.evaluate(() => window.__cloudDeckPackets))
    .toEqual([[1, 0, CTOS_HS_NOT_READY]]);
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("side_deck")!).main,
    ),
  ).toEqual([1000001, 1000002]);
  await page.evaluate(async () => {
    const { roomStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    roomStore.getMePlayer().state = ygopro.StocHsPlayerChange.State.NO_READY;
  });
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem("side_deck")!).main),
    )
    .toEqual([1000002, 1000002, 1000001]);
});

test("Save changes is enabled only while the selected cloud deck differs from its saved version", async ({
  page,
}) => {
  const state = await setup(page);
  const save = page.getByTestId("deck-save");
  await expect(save).toHaveAccessibleName("保存到本地");
  await expect(save).toBeEnabled();
  await entry(page, "cloud:12345:alpha")
    .getByRole("button", { name: "同名卡组", exact: true })
    .click();
  await expect(save).toHaveText("保存修改");
  await expect(save).toHaveAccessibleName("保存修改");
  await expect(save).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "另存为本地", exact: true }),
  ).toBeEnabled();

  // Loading historical metadata changes the view without editing the saved deck.
  await page.route("**/1103/zh-CN.cdb", (route) => route.continue());
  const environment = page.getByTestId("deck-environment-select");
  await environment.click();
  await page.getByTitle("1103", { exact: true }).click();
  await expect(page.getByText("(5314)", { exact: true })).toBeVisible();
  await expect(save).toBeDisabled();
  await environment.click();
  await page.getByTitle("OCG", { exact: true }).click();
  await expect(save).toBeDisabled();
  expect(state.writes).toEqual([]);

  await nameInput(page).fill("修改名称");
  await expect(save).toBeEnabled();
  await nameInput(page).fill("同名卡组");
  await expect(save).toBeDisabled();
  await expect(page.getByTestId("deck-save-status")).toHaveText(
    "云端卡组 · 已保存",
  );
  await entry(page, "cloud:12345:beta")
    .getByRole("button", { name: "云端备用卡组", exact: true })
    .click();
  await expect(nameInput(page)).toHaveValue("云端备用卡组");
  for (const zone of ["main", "extra", "side"]) {
    await page
      .locator(`[data-card-source="${zone}"]`)
      .first()
      .click({ button: "right" });
    await expect(save).toBeEnabled();
    await page
      .getByTestId("deck-editor-header")
      .getByRole("button", { name: "重置", exact: true })
      .click();
    await expect(save).toBeDisabled();
    await expect(page.getByTestId("deck-save-status")).toHaveText(
      "云端卡组 · 已保存",
    );
  }
  expect(state.writes).toEqual([]);
  await page
    .locator('[data-card-source="main"]')
    .first()
    .click({ button: "right" });
  await save.click();
  await expect(page.getByTestId("deck-save-status")).toHaveText(
    "云端卡组 · 已保存",
  );
  await expect(save).toBeDisabled();
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0].body.deck.deckId).toBe("beta");
});

test("background refresh and failed cloud saves preserve edits, retry updates the same private deck", async ({
  page,
}) => {
  const state = await setup(page);
  await entry(page, "cloud:12345:alpha")
    .getByRole("button", { name: "同名卡组", exact: true })
    .click();
  await nameInput(page).fill("云端修改稿");
  state.decks[0].deckName = "其他设备的名称";
  state.decks[0].deckUpdateDate = 200;
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  await expect(entry(page, "cloud:12345:alpha")).toContainText(
    "其他设备的名称",
  );
  await expect(nameInput(page)).toHaveValue("云端修改稿");
  state.saveFails = true;
  await page.getByTestId("deck-save").click();
  await expect(page.getByTestId("deck-save-status")).toContainText(
    "修改已保留",
  );
  await expect(nameInput(page)).toHaveValue("云端修改稿");
  await expect(page.getByTestId("deck-save")).toBeEnabled();
  state.saveFails = false;
  await page.getByTestId("deck-save").click();
  await expect(page.getByTestId("deck-save-status")).toContainText("已保存");
  await expect(entry(page, "cloud:12345:alpha")).toContainText("云端修改稿");
  await expect(page.getByTestId("deck-save")).toBeDisabled();
  expect(state.writes).toHaveLength(2);
  expect(
    state.writes.every(
      (write) =>
        write.path.endsWith("/sync/single") &&
        write.body.deck.deckId === "alpha",
    ),
  ).toBe(true);
  expect(state.decks[0].isPublic).toBe(false);
  await page.reload();
  await expect(nameInput(page)).toHaveValue("云端修改稿");
});

test("cloud saves accept string true and preserve drafts for string false or unknown results", async ({
  page,
}) => {
  const state = await setup(page);
  await entry(page, "cloud:12345:alpha")
    .getByRole("button", { name: "同名卡组", exact: true })
    .click();
  await nameInput(page).fill("云端修改稿");
  for (const data of ["false", "unexpected"]) {
    state.saveData = data;
    await page.getByTestId("deck-save").click();
    await expect(page.getByTestId("deck-save-status")).toContainText(
      "修改已保留",
    );
    await expect(nameInput(page)).toHaveValue("云端修改稿");
    await expect(entry(page, "cloud:12345:alpha")).toContainText("同名卡组");
  }
  // 复现线上响应 { code: 0, message: "", data: "true" }。
  state.saveData = "true";
  await page.getByTestId("deck-save").click();
  await expect(page.getByTestId("deck-save-status")).toContainText("已保存");
  await expect(entry(page, "cloud:12345:alpha")).toContainText("云端修改稿");
  expect(state.writes).toHaveLength(3);
  await page.reload();
  await expect(nameInput(page)).toHaveValue("云端修改稿");
});

for (const stage of ["id", "save", "public"] as const) {
  test(`publishing a local deck reports a failure at the ${stage} step`, async ({
    page,
  }) => {
    await setup(page);
    let saves = 0;
    let publications = 0;
    await page.route("**/deck/deckId", (route) =>
      route.fulfill({
        json: {
          code: 0,
          message: "",
          data: stage === "id" ? undefined : "new-deck",
        },
      }),
    );
    await page.route("**/sync/single", (route) => {
      saves++;
      return route.fulfill({
        json: {
          code: 0,
          message: "",
          data: stage === "save" ? "false" : "true",
        },
      });
    });
    await page.route("**/deck/public", (route) => {
      publications++;
      return route.fulfill({ json: { code: 0, message: "false" } });
    });
    await entry(page, "local:同名卡组")
      .getByRole("button", { name: "卡组操作", exact: true })
      .click();
    await page.getByRole("menuitem", { name: /发布到卡组广场$/ }).click();
    const message =
      stage === "id"
        ? "云端未返回卡组 ID，请重试"
        : stage === "save"
        ? "云端未确认上传，请重试"
        : "卡组已保存到云端，但公开状态未更新，请稍后重试";
    await expect(page.getByText(message, { exact: true })).toBeVisible();
    await expect(page.getByText(/上传在线卡组.*成功/)).toHaveCount(0);
    expect(saves).toBe(stage === "id" ? 0 : 1);
    expect(publications).toBe(stage === "public" ? 1 : 0);
  });
}

for (const summaryOnly of [false, true]) {
  test(`cloud saves preserve group and YDK metadata from ${
    summaryOnly ? "details" : "the personal list"
  }`, async ({ page }) => {
    const state = await setup(page);
    const metadata =
      "#pickup\n#1000001\n#0\n#0\n#case\n#1082012\n#protector\n#1070008\n#field\n#1090009\n#grave\n#1100009\n#stand\n#1110001\n#mate\n#1000007\n##alpha\n###12345";
    state.decks[0] = {
      ...state.decks[0],
      deckType: "测试分组",
      deckProtector: 1070008,
      deckYdk: `${ydk}${metadata}`,
    };
    if (summaryOnly)
      await page.route("**/sync/12345/nodel", (route) =>
        route.fulfill({
          json: {
            code: 0,
            data: state.decks.map(
              ({ deckYdk: _ydk, deckType: _type, ...deck }) => deck,
            ),
          },
        }),
      );
    await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
    await entry(page, "cloud:12345:alpha")
      .getByRole("button", { name: "同名卡组", exact: true })
      .click();
    for (const name of ["元信息保留一", "元信息保留二"]) {
      await nameInput(page).fill(name);
      await page.getByTestId("deck-save").click();
      await expect(page.getByTestId("deck-save-status")).toContainText(
        "已保存",
      );
      const saved = state.writes.at(-1)!.body.deck;
      expect(saved).toMatchObject({
        deckType: "测试分组",
        deckProtector: 1070008,
      });
      expect(saved.deckYdk).toContain(metadata);
      expect(saved.deckYdk.match(/#field/g)).toHaveLength(1);
      await page.reload();
      await expect(nameInput(page)).toHaveValue(name);
    }
  });
}

test("cloud saves and refreshes show the server's HTTP error while preserving the draft", async ({
  page,
}) => {
  await setup(page);
  await entry(page, "cloud:12345:alpha")
    .getByRole("button", { name: "同名卡组", exact: true })
    .click();
  await nameInput(page).fill("待保存草稿");
  const failure = {
    status: 401,
    json: { code: 401, message: "登录已过期，请重新登录" },
  };
  await page.route("**/sync/single", (route) => route.fulfill(failure));
  await page.getByTestId("deck-save").click();
  await expect(page.getByTestId("deck-save-status")).toContainText(
    failure.json.message,
  );
  await page.route("**/sync/12345/nodel", (route) => route.fulfill(failure));
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  await expect(page.getByTestId("deck-library-cloud")).toContainText(
    failure.json.message,
  );
  await expect(nameInput(page)).toHaveValue("待保存草稿");
});

test("saving a local copy avoids same-name overwrite and unsaved switches require an explicit choice", async ({
  page,
}) => {
  await setup(page);
  await entry(page, "cloud:12345:alpha")
    .getByRole("button", { name: "同名卡组", exact: true })
    .click();
  await page.getByRole("button", { name: "另存为本地", exact: true }).click();
  await expect(entry(page, "local:同名卡组 (2)")).toHaveAttribute(
    "data-selected",
    "true",
  );
  const decks = await page.evaluate(async () =>
    JSON.parse(
      JSON.stringify((await import("/src/stores/index.ts")).deckStore.decks),
    ),
  );
  expect(decks.find((deck) => deck.deckName === "同名卡组").main).toEqual([
    1000002,
  ]);
  expect(decks.find((deck) => deck.deckName === "同名卡组 (2)").main).toEqual([
    1000001, 1000002,
  ]);
  await nameInput(page).fill("未保存草稿");
  await entry(page, "cloud:12345:beta")
    .getByRole("button", { name: "云端备用卡组", exact: true })
    .click();
  await page.getByRole("button", { name: "继续编辑", exact: true }).click();
  await expect(nameInput(page)).toHaveValue("未保存草稿");
  await entry(page, "cloud:12345:beta")
    .getByRole("button", { name: "云端备用卡组", exact: true })
    .click();
  await page
    .getByRole("button", { name: "放弃修改并切换", exact: true })
    .click();
  await expect(nameInput(page)).toHaveValue("云端备用卡组");
  await nameInput(page).fill("等待重置的草稿名");
  await page
    .getByTestId("deck-editor-header")
    .getByRole("button", { name: "重置", exact: true })
    .click();
  await expect(nameInput(page)).toHaveValue("云端备用卡组");
  await expect(page.getByTestId("deck-save-status")).toHaveText(
    "云端卡组 · 已保存",
  );
});

test("renaming and deleting a dirty local draft update its identity without an extra discard prompt", async ({
  page,
}) => {
  await setup(page);
  await entry(page, "local:同名卡组")
    .getByRole("button", { name: "同名卡组", exact: true })
    .click();
  await nameInput(page).fill("本地新名称");
  await page.getByTestId("deck-save").click();
  await expect(entry(page, "local:本地新名称")).toHaveAttribute(
    "data-selected",
    "true",
  );
  await expect(page.getByTestId("deck-save-status")).toHaveText("本地卡组");
  await nameInput(page).fill("删除前未保存修改");
  await entry(page, "local:本地新名称")
    .getByRole("button", { name: "卡组操作", exact: true })
    .click();
  await page.getByRole("menuitem", { name: /删除本地卡组$/ }).click();
  await expect(entry(page, "local:本地新名称")).toHaveCount(0);
  await expect(nameInput(page)).toHaveValue("");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a sidebar deletion also removes the online result and active dirty cloud draft", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/sync/multi", (route) =>
    route.fulfill({ json: { code: 0, message: "", data: 1 } }),
  );
  await entry(page, "cloud:12345:alpha")
    .getByRole("button", { name: "同名卡组", exact: true })
    .click();
  await nameInput(page).fill("未保存云端草稿");
  await page.getByRole("button", { name: "卡组广场", exact: true }).click();
  await page.getByTestId("mdpro-deck-scope").click();
  await page.getByText("只显示我上传的卡组", { exact: true }).click();
  await expect(page.getByTestId("mdpro-online-deck")).toHaveCount(2);
  await entry(page, "cloud:12345:alpha")
    .getByRole("button", { name: "卡组操作", exact: true })
    .click();
  await page.getByRole("menuitem", { name: /删除云卡组$/ }).click();
  await page.getByRole("button", { name: "删除云端卡组", exact: true }).click();
  await expect(entry(page, "cloud:12345:alpha")).toHaveCount(0);
  await expect(page.locator('[data-deck-id="alpha"]')).toHaveCount(0);
  await expect(page.getByTestId("mdpro-online-deck")).toHaveCount(1);
  await expect(nameInput(page)).toHaveValue("同名卡组");
});

test("switching accounts isolates cached decks, preferences and in-flight responses", async ({
  page,
}) => {
  await setup(page);
  await entry(page, "cloud:12345:alpha")
    .getByRole("button", { name: "同名卡组", exact: true })
    .click();
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/sync/12345/nodel", async (route) => {
    await delayed;
    await route.fulfill({
      json: { code: 0, data: [cloud("late", "旧账号迟到的数据")] },
    });
  });
  const requested = page.waitForRequest("**/sync/12345/nodel");
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  await requested;
  await nameInput(page).fill("原账号未保存草稿");
  // 离开编辑器后切换账号，再返回也不能恢复原账号的私有草稿。
  await page.evaluate(() => {
    history.pushState({}, "", "/match");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  await page.evaluate(async (user) => {
    (await import("/src/stores/index.ts")).accountStore.login({
      ...user,
      id: 54321,
      token: "second-token",
    });
  }, user);
  await page.evaluate(() => {
    history.pushState({}, "", "/build");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(entry(page, "cloud:54321:other")).toBeVisible();
  await expect(nameInput(page)).toHaveValue("同名卡组");
  release();
  await expect(entry(page, "cloud:12345:alpha")).toHaveCount(0);
  await expect(page.getByTestId("deck-library-cloud")).not.toContainText(
    "旧账号迟到的数据",
  );
  await page.evaluate(async () =>
    (await import("/src/stores/index.ts")).accountStore.logout(),
  );
  await expect(entry(page, "cloud:54321:other")).toHaveCount(0);
  await page.getByRole("button", { name: /我的云卡组/ }).click();
  await expect(page.getByRole("dialog", { name: "需要登录" })).toBeVisible();
});

test("summary-only decks fetch and refresh content, retain it on failure and fall back locally after deletion", async ({
  page,
}) => {
  const state = await setup(page);
  // 个人列表有时只包含摘要，内容在选中时读取。
  const summary = cloud("uncached", "新云卡组");
  delete (summary as Partial<typeof summary>).deckYdk;
  state.decks.push(summary);
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  let details = 0;
  let detailYdk = ydk;
  let detailFails = false;
  await page.route("**/deck/uncached", (route) => {
    details++;
    if (detailFails) return route.abort("failed");
    return route.fulfill({
      json: {
        code: 0,
        data: { ...cloud("uncached", "新云卡组"), deckYdk: detailYdk },
      },
    });
  });
  await entry(page, "cloud:12345:uncached")
    .getByRole("button", { name: "新云卡组", exact: true })
    .click();
  await expect(nameInput(page)).toHaveValue("新云卡组");
  expect(details).toBe(1);
  const mainCards = page
    .locator('[data-deck-zone="main"]')
    .getByTestId("deck-card");
  await expect(mainCards).toHaveCount(2);
  detailYdk = "#main\n1000002\n1000001\n1000002\n#extra\n!side\n";
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  await expect.poll(() => details).toBe(2);
  await expect(mainCards).toHaveCount(3);
  expect(details).toBe(2);
  detailFails = true;
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  await expect(page.getByTestId("deck-library-cloud")).toContainText(
    "更新卡组内容失败",
  );
  await expect(mainCards).toHaveCount(3);
  state.decks = state.decks.filter((deck) => deck.deckId !== "uncached");
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  await expect(nameInput(page)).toHaveValue("同名卡组");
  await expect(entry(page, "cloud:12345:uncached")).toHaveCount(0);
});

async function requestCloudDeletion(page: Page, id: string) {
  await entry(page, id)
    .getByRole("button", { name: "卡组操作", exact: true })
    .click();
  await page.getByRole("menuitem", { name: /删除云卡组$/ }).click();
  return page.getByRole("dialog");
}

test("cloud deletion warns about cloud storage, allows cancellation and removes cached selection only after confirmation", async ({
  page,
}) => {
  const state = await setup(page);
  const deleted = entry(page, "cloud:12345:alpha");
  await deleted.getByRole("button", { name: "同名卡组", exact: true }).click();
  await deleted.getByRole("button", { name: "置顶卡组", exact: true }).click();
  await nameInput(page).fill("未保存的云端修改");
  const requests: unknown[] = [];
  await page.route("**/sync/multi", (route) => {
    requests.push(route.request().postDataJSON());
    // 列表继续返回旧数据，检验服务端缓存不能让已删除卡组重新出现。
    return route.fulfill({ json: { code: 0, data: 1 } });
  });
  const dialog = await requestCloudDeletion(page, "cloud:12345:alpha");
  await expect(dialog).toContainText("云端保存");
  await expect(dialog).toContainText("无法撤销");
  await expect(dialog).toContainText("未保存的修改");
  await dialog.getByRole("button", { name: /取\s*消/ }).click();
  expect(requests).toEqual([]);
  await expect(nameInput(page)).toHaveValue("未保存的云端修改");
  await requestCloudDeletion(page, "cloud:12345:alpha");
  await dialog
    .getByRole("button", { name: "删除云端卡组", exact: true })
    .click();
  await expect(deleted).toHaveCount(0);
  await expect(nameInput(page)).toHaveValue("同名卡组");
  await expect(entry(page, "local:同名卡组")).toHaveAttribute(
    "data-selected",
    "true",
  );
  expect(requests).toEqual([
    {
      userId: user.id,
      deckContributor: user.username,
      decks: [{ deckId: "alpha", isDelete: true }],
    },
  ]);
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  await expect(deleted).toHaveCount(0);
  state.offline = true;
  await page.reload();
  await expect(page.getByTestId("deck-library-cloud")).toContainText(
    "当前显示缓存",
  );
  await expect(deleted).toHaveCount(0);
  const preferences = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("neos.deck-library.12345")!),
  );
  expect(preferences.pinned).not.toContain("cloud:12345:alpha");
  expect(preferences.selectedId).not.toBe("cloud:12345:alpha");
});

test("an unconfirmed cloud deletion keeps the deck and draft and allows retrying from the dialog", async ({
  page,
}) => {
  await setup(page);
  const deleted = entry(page, "cloud:12345:alpha");
  await deleted.getByRole("button", { name: "同名卡组", exact: true }).click();
  await nameInput(page).fill("删除失败时保留草稿");
  let attempts = 0;
  await page.route("**/sync/multi", (route) =>
    route.fulfill({ json: { code: 0, data: ++attempts === 1 ? 0 : 1 } }),
  );
  const dialog = await requestCloudDeletion(page, "cloud:12345:alpha");
  await dialog
    .getByRole("button", { name: "删除云端卡组", exact: true })
    .click();
  await expect(
    page.getByText("删除卡组失败，服务器未确认删除，请稍后重试。", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(deleted).toBeVisible();
  await expect(nameInput(page)).toHaveValue("删除失败时保留草稿");
  await dialog
    .getByRole("button", { name: "删除云端卡组", exact: true })
    .click();
  await expect(deleted).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  expect(attempts).toBe(2);
});

test("confirming deletion after switching accounts sends no request", async ({
  page,
}) => {
  const state = await setup(page);
  const dialog = await requestCloudDeletion(page, "cloud:12345:alpha");
  await page.evaluate(async (user) => {
    (await import("/src/stores/index.ts")).accountStore.login({
      ...user,
      id: 54321,
      token: "second-token",
    });
  }, user);
  await expect(entry(page, "cloud:54321:other")).toBeVisible();
  await dialog
    .getByRole("button", { name: "删除云端卡组", exact: true })
    .click();
  await expect(
    page.getByText("账号或卡组已变化，请重新打开删除确认", { exact: true }),
  ).toBeVisible();
  expect(state.writes).toEqual([]);
  await dialog.getByRole("button", { name: /取\s*消/ }).click();
  await expect(entry(page, "cloud:54321:other")).toBeVisible();
});

test("an offline reload without cached records preserves the selected cloud deck for retry", async ({
  page,
}) => {
  const state = await setup(page);
  await entry(page, "cloud:12345:beta")
    .getByRole("button", { name: "云端备用卡组", exact: true })
    .click();
  await expect(nameInput(page)).toHaveValue("云端备用卡组");
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("personal-cloud-decks");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const transaction = database.transaction("decks", "readwrite");
          transaction.objectStore("decks").clear();
          transaction.oncomplete = () => {
            database.close();
            resolve();
          };
          transaction.onerror = () => reject(transaction.error);
        };
      }),
  );
  state.offline = true;
  await page.reload();
  await expect(page.getByTestId("deck-library-cloud")).toContainText(
    "云卡组请求未完成",
  );
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("neos.deck-library.12345")!).selectedId,
    ),
  ).toBe("cloud:12345:beta");
  state.offline = false;
  await page.getByRole("button", { name: "刷新云卡组", exact: true }).click();
  await expect(nameInput(page)).toHaveValue("云端备用卡组");
  await expect(entry(page, "cloud:12345:beta")).toHaveAttribute(
    "data-selected",
    "true",
  );
});

test("a cloud deck copied from the sidebar survives a reload with all its cards", async ({
  page,
}) => {
  await setup(page);
  await entry(page, "cloud:12345:alpha")
    .getByRole("button", { name: "卡组操作", exact: true })
    .click();
  await page.getByRole("menuitem", { name: /另存为本地$/ }).click();
  await expect(
    page.getByText("已另存为本地卡组", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(entry(page, "local:同名卡组 (2)")).toBeVisible();
  expect(
    await page.evaluate(async () =>
      (await import("/src/stores/index.ts")).deckStore.get("同名卡组 (2)"),
    ),
  ).toEqual({
    deckName: "同名卡组 (2)",
    main: [1000001, 1000002],
    extra: [1000003],
    side: [1000002],
  });
});

test("a rejected local rename keeps the original and the concurrently saved deck", async ({
  page,
}) => {
  await setup(page);
  const results = await page.evaluate(async () => {
    const { deckStore } = await import("/src/stores/index.ts");
    const existing = deckStore.get("同名卡组")!;
    const deckName = "同时保存";
    return Promise.all([
      deckStore.add({ deckName, main: [], extra: [], side: [1000001] }),
      deckStore.update(existing.deckName, { ...existing, deckName }),
    ]);
  });
  expect(results).toEqual([true, false]);
  await expect(entry(page, "local:同名卡组")).toBeVisible();
  await page.reload();
  await expect(entry(page, "local:同名卡组")).toBeVisible();
  expect(
    await page.evaluate(async () => {
      const { deckStore } = await import("/src/stores/index.ts");
      return [deckStore.get("同名卡组")?.main, deckStore.get("同时保存")?.side];
    }),
  ).toEqual([[1000002], [1000001]]);
});

test.describe("deck editor tour", () => {
  const start = (page: Page) => page.getByRole("button", { name: "组卡引导" });
  const next = (page: Page) =>
    page.getByRole("button", { name: "下一步", exact: true });
  const highlights = (page: Page) => page.getByTestId("tour-highlight");
  const main = (page: Page) => page.locator('[data-card-source="main"]');
  const search = (page: Page) => page.getByTestId("deck-search-input");
  const result = (page: Page) =>
    page
      .locator('[data-card-source="search"][data-card-code="1000001"]')
      .first();

  async function pointsAt(page: Page, target: Locator, index = 0) {
    await expect
      .poll(async () => {
        const box = await target.boundingBox();
        const ring = await highlights(page).nth(index).boundingBox();
        return (
          !!box &&
          !!ring &&
          box.x + box.width / 2 > ring.x &&
          box.x + box.width / 2 < ring.x + ring.width &&
          box.y + box.height / 2 > ring.y &&
          box.y + box.height / 2 < ring.y + ring.height
        );
      })
      .toBe(true);
    await expect(highlights(page).nth(index)).toBeInViewport();
    await expect(page.locator("#tour-title")).toBeInViewport({ ratio: 1 });
  }

  test.describe("touch", () => {
    test.use({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
    });
    test("guides an empty Main Deck back to search for removal and moving", async ({
      page,
    }) => {
      await mockLibrary(page);
      await openLibrary(page, [{ ...localDeck, main: [] }]);
      await entry(page, "local:同名卡组")
        .getByRole("button", { name: "同名卡组" })
        .tap();
      await start(page).tap();
      await next(page).tap();
      for (const title of ["移除卡", "移到副卡组"]) {
        await next(page).tap();
        await expect(page.locator("#tour-title")).toHaveText(title);
        await expect(page.locator("#tour-body")).toHaveText(
          "请先给主卡组添加一张卡。",
        );
        await expect(highlights(page)).toHaveCount(1);
        await pointsAt(page, search(page));
        await search(page).fill("1000001");
        await page.getByTestId("deck-search-submit").tap();
        await result(page).tap();
        const plus = page.getByRole("button", { name: "添加到主卡组" });
        await pointsAt(page, plus);
        await plus.tap();
        await expect(main(page)).toHaveCount(1);
        if (title === "移除卡") {
          const minus = page.getByRole("button", { name: "从主卡组移除" });
          await pointsAt(page, minus);
          await minus.tap();
          await expect(main(page)).toHaveCount(0);
        }
        const close = page.getByRole("button", { name: "关闭卡片详情" });
        await pointsAt(page, close);
        await close.tap();
      }
      await pointsAt(page, main(page));
      await expect(highlights(page)).toHaveCount(2);
    });

    test("removes only the tapped zone's copy when both zones have the same card", async ({
      page,
    }) => {
      await mockLibrary(page);
      await openLibrary(page, [{ ...localDeck, side: [...localDeck.main] }]);
      await entry(page, "local:同名卡组")
        .getByRole("button", { name: "同名卡组" })
        .tap();
      await start(page).tap();
      await next(page).tap();
      await next(page).tap();
      const side = page.locator('[data-card-source="side"]');
      await side.tap();
      const remove = page.getByRole("button", { name: "从副卡组移除" });
      await pointsAt(page, remove);
      await remove.tap();
      await expect(side).toHaveCount(0);
      await expect(main(page)).toHaveCount(1);
      await expect(
        page.getByRole("button", { name: "从主卡组移除" }),
      ).toBeEnabled();
      const close = page.getByRole("button", { name: "关闭卡片详情" });
      await pointsAt(page, close);
      await close.tap();
      await pointsAt(page, main(page));
    });

    test("guides a touch player to free a Side Deck slot before moving", async ({
      page,
    }) => {
      await mockLibrary(page);
      await openLibrary(page, [
        { ...localDeck, side: Array(15).fill(1000001) },
      ]);
      await entry(page, "local:同名卡组")
        .getByRole("button", { name: "同名卡组" })
        .tap();
      await start(page).tap();
      for (let i = 0; i < 3; i++) await next(page).tap();
      const side = page.locator('[data-card-source="side"]');
      await expect(page.locator("#tour-body")).toContainText(
        "若已满请先移除一张",
      );
      await side.first().tap();
      const minus = page.getByRole("button", { name: "从副卡组移除" });
      await pointsAt(page, minus);
      await minus.tap();
      await expect(side).toHaveCount(14);
      const close = page.getByRole("button", { name: "关闭卡片详情" });
      await pointsAt(page, close);
      await close.tap();
      await pointsAt(page, main(page));
      await expect(highlights(page)).toHaveCount(2);
      await expect(page.locator("#tour-body")).toContainText(
        "按住主卡组中的卡",
      );
    });

    test("keeps both drag targets reachable with a full Extra Deck and multiple side rows", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 844, height: 390 });
      await mockLibrary(page);
      const deck = {
        ...localDeck,
        main: [...Array(39).fill(releasedTrap), 1000001],
        extra: Array(15).fill(1000003),
        side: Array(10).fill(1000002),
      };
      await openLibrary(page, [deck]);
      await entry(page, "local:同名卡组")
        .getByRole("button", { name: "同名卡组" })
        .tap();
      await start(page).tap();
      for (let i = 0; i < 3; ++i) await next(page).tap();
      const source = main(page).last();
      const drop = page.locator('[data-deck-zone="side"] h2');
      await pointsAt(page, source);
      await pointsAt(page, drop, 1);
      await expect(highlights(page).first()).toHaveCSS(
        "outline-color",
        "rgb(198, 165, 245)",
      );
      await expect(highlights(page).last()).toHaveCSS(
        "outline-color",
        "rgb(115, 225, 255)",
      );
      await expect(source).toBeInViewport({ ratio: 1 });
      await expect(drop).toBeInViewport({ ratio: 0.99 });
      const center = async (locator: Locator) => {
        const box = (await locator.boundingBox())!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const from = await center(source);
      const to = await center(drop);
      const touch = await page.context().newCDPSession(page);
      try {
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [from],
        });
        for (let i = 1; i <= 10; i++) {
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [
              {
                x: from.x + ((to.x - from.x) * i) / 10,
                y: from.y + ((to.y - from.y) * i) / 10,
              },
            ],
          });
        }
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
      } finally {
        await touch.detach();
      }
      await expect(main(page)).toHaveCount(39);
      await expect(page.locator('[data-card-source="side"]')).toHaveCount(11);
      await expect(
        page.locator('[data-card-source="side"]').last(),
      ).toHaveAttribute("data-card-code", "1000001");
    });

    test("keeps the next control tappable after removing a last copy in landscape", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 844, height: 390 });
      await mockLibrary(page);
      await openLibrary(page, [{ ...localDeck, main: [1000001, 1000002] }]);
      await entry(page, "local:同名卡组")
        .getByRole("button", { name: "同名卡组" })
        .tap();
      await start(page).tap();
      await next(page).tap();
      await next(page).tap();
      await main(page).last().tap();
      const remove = page.getByRole("button", { name: "从主卡组移除" });
      await remove.tap();
      await expect(remove).toBeDisabled();
      const close = page.getByRole("button", { name: "关闭卡片详情" });
      await pointsAt(page, close);
      await close.tap();
      await pointsAt(page, main(page));
      await main(page).tap();
      await expect(remove).toBeEnabled();
      await next(page).tap();
      await pointsAt(page, main(page));
      await main(page).tap();
      await pointsAt(page, close);
      await close.tap();
      await expect(highlights(page)).toHaveCount(2);
      await main(page).tap({ trial: true });
    });

    test("follows the inspector, import and publish menus, keeps edits and never writes on advance", async ({
      page,
    }) => {
      const state = await mockLibrary(page);
      await openLibrary(page, [localDeck]);
      await entry(page, "local:同名卡组")
        .getByRole("button", { name: "同名卡组" })
        .tap();
      await nameInput(page).fill("引导中的草稿");
      await start(page).tap();
      await pointsAt(page, search(page));
      await next(page).tap();
      await page.getByRole("button", { name: "关闭引导" }).tap();
      await expect(nameInput(page)).toHaveValue("引导中的草稿");
      await nameInput(page).fill("继续修改");
      await start(page).tap();
      await search(page).fill("1000001");
      await page.getByTestId("deck-search-submit").tap();
      await next(page).tap();
      await pointsAt(page, result(page));
      await result(page).tap();
      const add = page.getByRole("button", { name: "添加到主卡组" });
      await pointsAt(page, add);
      await add.tap();
      await expect(main(page)).toHaveCount(2);
      await next(page).tap();
      await pointsAt(page, main(page).last());
      await main(page).last().tap();
      const remove = page.getByRole("button", { name: "从主卡组移除" });
      await pointsAt(page, remove);
      await remove.tap();
      await expect(main(page)).toHaveCount(1);
      await expect(remove).toBeDisabled();
      const close = page.getByRole("button", { name: "关闭卡片详情" });
      await pointsAt(page, close);
      await close.tap();
      await pointsAt(page, main(page));
      await main(page).tap({ trial: true });
      await next(page).tap();
      await pointsAt(page, main(page));
      await pointsAt(page, page.locator('[data-deck-zone="side"]'), 1);
      await next(page).tap();
      const plus = page.getByTestId("deck-library-add");
      await pointsAt(page, plus);
      await plus.tap();
      await pointsAt(
        page,
        page.getByRole("menuitem", { name: /从本地文件导入/ }),
      );
      await page
        .getByRole("menuitem", { name: /从剪贴板导入/ })
        .tap({ trial: true });
      await next(page).tap();
      await pointsAt(page, page.getByTestId("deck-environment-select"));
      await next(page).tap();
      await pointsAt(
        page,
        page.getByRole("button", { name: "筛选", exact: true }),
      );
      await next(page).tap();
      const actions = entry(page, "local:同名卡组").getByRole("button", {
        name: "卡组操作",
      });
      await pointsAt(page, actions);
      await actions.tap();
      await pointsAt(
        page,
        page.getByRole("menuitem", { name: /发布到卡组广场/ }),
      );
      await next(page).tap();
      await expect(
        page.getByRole("button", { name: "卡组广场", exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      await pointsAt(page, search(page));
      await page.setViewportSize({ width: 844, height: 390 });
      await pointsAt(page, search(page));
      await next(page).tap();
      await expect(page.getByText("第 10 步，共 10 步")).toBeVisible();
      await expect(page.locator("#tour-body")).toContainText("若没有结果");
      await page.getByRole("button", { name: "完成", exact: true }).tap();
      await expect(highlights(page)).toHaveCount(0);
      await expect(nameInput(page)).toHaveValue("继续修改");
      await expect(main(page)).toHaveAttribute("data-card-code", "1000002");
      expect(state.writes).toEqual([]);
    });
  });

  test("focuses the next action and starts each instruction at the top", async ({
    page,
  }) => {
    await setup(page);
    await expect(page.getByTestId("route-veil")).toBeHidden();
    await expect(start(page)).toBeEnabled();
    await start(page).focus();
    await expect(start(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(next(page)).toBeFocused();
    // Constrain both paragraphs to one line to exercise their own scroller.
    await page.addStyleTag({ content: "#tour-body { max-height: 12px; }" });
    const body = page.locator("#tour-body");
    await body.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect
      .poll(() => body.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0);
    await page.keyboard.press("Enter");
    await expect(page.locator("#tour-title")).toHaveText("添加卡");
    await expect(next(page)).toBeFocused();
    await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBe(0);
    await page.keyboard.press("Escape");
    await expect(start(page)).toBeFocused();
  });

  test("updates the move hint as a full Side Deck gains room", async ({
    page,
  }) => {
    await setup(page, { ...localDeck, side: Array(15).fill(1000001) });
    await entry(page, "local:同名卡组")
      .getByRole("button", { name: "同名卡组" })
      .click();
    await start(page).click();
    for (let i = 0; i < 3; ++i) await next(page).click();
    const side = page.locator('[data-card-source="side"]');
    await expect(page.locator("#tour-body")).toContainText(
      "若已满请先移除一张",
    );
    await page.addStyleTag({ content: "#tour-body { max-height: 12px; }" });
    const body = page.locator("#tour-body");
    await body.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect
      .poll(() => body.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0);
    await side.first().click({ button: "right" });
    await expect(side).toHaveCount(14);
    await expect(page.locator("#tour-body")).toContainText("按住主卡组中的卡");
    await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBe(0);
    await expect(highlights(page)).toHaveCount(2);
  });

  test("skips cards at their copy limit and suggests a new query when none can be added", async ({
    page,
  }) => {
    await setup(page, {
      ...localDeck,
      main: [
        1000001,
        1000001,
        1000001,
        1000002,
        1000002,
        1000002,
        releasedTrap,
        releasedTrap,
        releasedTrap,
      ],
    });
    await entry(page, "local:同名卡组")
      .getByRole("button", { name: "同名卡组" })
      .click();
    await start(page).click();
    await next(page).click();
    await pointsAt(
      page,
      page
        .locator(
          '[data-card-source="search"]:is([data-card-code="1000003"],[data-card-code="17242022"])',
        )
        .first(),
    );
    await search(page).fill("1000001");
    await search(page).press("Enter");
    await expect(page.locator("#tour-body")).toContainText("已达添加上限");
    await pointsAt(page, search(page));
    await expect(main(page)).toHaveCount(9);
  });

  test("keeps personal search terms private and follows manual tab changes", async ({
    page,
  }) => {
    await setup(page);
    const plaza = page.getByRole("button", { name: "卡组广场", exact: true });
    const scope = page.getByTestId("mdpro-deck-scope");
    await plaza.click();
    await scope.click();
    await page.getByText("只显示我上传的卡组", { exact: true }).click();
    await search(page).fill("私人搜索");
    await search(page).press("Enter");
    const queries: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/deck/list?")) queries.push(request.url());
    });
    await start(page).click();
    await pointsAt(page, search(page));
    await plaza.click();
    await pointsAt(
      page,
      page.getByRole("button", { name: "卡片数据库", exact: true }),
    );
    for (let i = 1; i <= 8; i++) await next(page).click();
    await pointsAt(page, scope);
    await expect(search(page)).toHaveValue("私人搜索");
    await next(page).click();
    await pointsAt(page, scope);
    expect(queries).toEqual([]);
  });

  test("guides a collapsed local library to its toggle and follows the revealed actions", async ({
    page,
  }) => {
    await setup(page);
    const group = page.getByTestId("deck-library-local");
    const toggle = group.getByRole("button", { name: /本地卡组/ });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await start(page).click();
    for (let i = 0; i < 7; i++) await next(page).click();
    await pointsAt(page, toggle);
    await expect(page.locator("#tour-body")).toContainText("请先展开");
    await toggle.click();
    await pointsAt(page, group.locator('[data-tour="actions"]').first());
    await expect(page.locator("#tour-body")).not.toContainText("请先展开");
  });

  test("tracks the inspector close button after each desktop slide-in", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await setup(page);
    await start(page).click();
    await search(page).fill("1000001");
    await search(page).press("Enter");
    await next(page).click();
    const inspector = page.getByTestId("deck-card-detail");
    const close = page.getByRole("button", { name: "关闭卡片详情" });
    for (let i = 0; i < 3; i++) {
      await pointsAt(page, result(page));
      await result(page).click();
      await expect(close).toBeVisible();
      await inspector.evaluate(async (element) => {
        await Promise.all(element.getAnimations().map((a) => a.finished));
      });
      await pointsAt(page, close);
      await close.click();
      await expect(inspector).toBeHidden();
    }
  });

  test("guides card edits, YDK import and filtering without losing the draft", async ({
    page,
  }) => {
    const state = await setup(page);
    await entry(page, "local:同名卡组")
      .getByRole("button", { name: "同名卡组" })
      .click();
    await start(page).click();
    await search(page).fill("1000001");
    await search(page).press("Enter");
    await next(page).click();
    await pointsAt(page, result(page));
    await result(page).click({ button: "right" });
    await expect(main(page)).toHaveCount(2);
    await next(page).click();
    await pointsAt(page, main(page).last());
    await main(page).last().click({ button: "right" });
    await expect(main(page)).toHaveCount(1);
    await result(page).click({ button: "right" });
    await next(page).click();
    await main(page).last().dragTo(page.locator('[data-deck-zone="side"]'));
    await expect(main(page)).toHaveCount(1);
    await expect(page.locator('[data-card-source="side"]')).toHaveAttribute(
      "data-card-code",
      "1000001",
    );
    await next(page).click();
    await page.getByTestId("deck-library-add").click();
    await page.getByRole("menuitem", { name: /从本地文件导入/ }).click();
    const dialog = page.locator(".neos-modal");
    await dialog.locator("input[type=file]").setInputFiles({
      name: "导入示例.ydk",
      mimeType: "text/plain",
      buffer: Buffer.from(ydk),
    });
    await dialog.getByRole("button", { name: "上传", exact: true }).click();
    await expect(entry(page, "local:导入示例")).toBeVisible();
    await next(page).click();
    const environment = page.getByTestId("deck-environment-select");
    await pointsAt(page, environment);
    await expect(page.locator("#tour-body")).toHaveText(
      "点「环境」选择 OCG、TCG、408 或 1103。",
    );
    await next(page).click();
    await expect(environment).toHaveText("OCG");
    await expect(page.locator("#tour-title")).toHaveText("筛选卡片");
    await search(page).fill("测试卡");
    await page.getByRole("button", { name: "筛选", exact: true }).click();
    const filter = page.getByRole("dialog", { name: "卡片筛选" });
    await filter.getByRole("combobox", { name: "属性" }).click();
    await page.getByRole("option").first().click();
    await page.keyboard.press("Escape");
    await filter.getByRole("button", { name: "确定" }).click();
    // The release and prerelease fixtures contain the same records.
    await expect(result(page)).toBeVisible();
    await expect(
      page.locator(
        '[data-card-source="search"]:not([data-card-code="1000001"])',
      ),
    ).toHaveCount(0);
    await expect(next(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(highlights(page)).toHaveCount(0);
    await entry(page, "local:导入示例")
      .getByRole("button", { name: "导入示例" })
      .click();
    await page.getByRole("button", { name: "放弃修改并切换" }).click();
    for (const [zone, codes] of Object.entries({
      main: [1000001, 1000002],
      extra: [1000003],
      side: [1000002],
    })) {
      await expect
        .poll(() =>
          page
            .locator(`[data-card-source="${zone}"]`)
            .evaluateAll((cards) =>
              cards.map((c) => Number(c.getAttribute("data-card-code"))),
            ),
        )
        .toEqual(codes);
    }
    expect(state.writes).toEqual([]);
  });

  test("opens the published record and saves another player's deck as a local copy", async ({
    page,
  }) => {
    const state = await setup(page);
    const other = {
      ...cloud("public-example", "他人的公开卡组"),
      userId: 54321,
      deckContributor: "another",
      isPublic: true,
    };
    const published = {
      ...cloud("shared", localDeck.deckName),
      deckYdk: "#main\n1000002\n#extra\n!side\n",
      isPublic: true,
    };
    const publications: unknown[] = [];
    await page.route("**/deck/deckId", (route) =>
      route.fulfill({ json: { code: 0, data: published.deckId } }),
    );
    await page.route("**/deck/public", (route) => {
      publications.push(route.request().postDataJSON());
      state.decks.push(published);
      return route.fulfill({ json: { code: 0, message: "true" } });
    });
    await page.route("**/deck/list?*", (route) => {
      const word = new URL(route.request().url()).searchParams.get("keyWord");
      const records = [published, other].filter(
        (deck) => deck.deckName === word,
      );
      return route.fulfill({
        json: { code: 0, data: { records, total: records.length } },
      });
    });
    await page.route("**/deck/public-example", (route) =>
      route.fulfill({ json: { code: 0, data: other } }),
    );
    await start(page).click();
    for (let i = 1; i <= 7; i++) {
      await expect(page.getByText(`第 ${i} 步，共 10 步`)).toBeVisible();
      await next(page).click();
    }
    await entry(page, "local:同名卡组")
      .getByRole("button", { name: "卡组操作" })
      .click();
    const publish = page.getByRole("menuitem", { name: /发布到卡组广场/ });
    await pointsAt(page, publish);
    expect(state.writes).toHaveLength(0);
    await publish.click();
    await expect(entry(page, "cloud:12345:shared")).toBeVisible();
    expect(publications).toEqual([
      { deckId: "shared", userId: user.id, isPublic: true },
    ]);
    expect(state.writes[0].body.deck).toMatchObject({
      deckId: "shared",
      deckName: localDeck.deckName,
      deckYdk: expect.stringContaining("1000002"),
    });
    await next(page).click();
    await search(page).fill(localDeck.deckName);
    await search(page).press("Enter");
    await next(page).click();
    const row = page.getByTestId("mdpro-online-deck");
    await pointsAt(page, row);
    await row.click();
    await expect(page.getByTestId("deck-save")).toHaveText("保存修改");
    await expect(entry(page, "cloud:12345:shared")).toHaveAttribute(
      "data-selected",
      "true",
    );
    await page.getByRole("button", { name: "完成", exact: true }).click();
    await search(page).fill(other.deckName);
    await page.getByTestId("deck-search-submit").click();
    await expect(row).toContainText(other.deckName);
    await row.click();
    await expect(nameInput(page)).toHaveValue(other.deckName);
    await expect(main(page)).toHaveCount(2);
    await page.getByRole("button", { name: "保存到本地", exact: true }).click();
    await expect(entry(page, "local:" + other.deckName)).toHaveAttribute(
      "data-selected",
      "true",
    );
    expect(state.writes).toHaveLength(1);
    expect(publications).toHaveLength(1);
  });
});
