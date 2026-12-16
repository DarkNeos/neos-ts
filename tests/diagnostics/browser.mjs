// Exercise the built app under its production origin in an isolated Chrome profile.
// Only the collector request may leave the fixture. The route wrapper injects
// controlled React and loader failures without shipping a client test switch.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import initSqlJs from "sql.js";

const origin = "https://neos.moecube.com";
const endpoint = "https://neos-diagnostics.moecube.com:444/v1/events";
const root = path.resolve(process.env.NEOS_DIAGNOSTICS_DIST || "dist");
const save = process.env.NEOS_DIAGNOSTICS_EVIDENCE;
const online = process.env.NEOS_DIAGNOSTICS_LIVE === "1";
const output = {};
const received = [];
const html = await readFile(path.join(root, "index.html"), "utf8");
const entry = html.match(
  /<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"/,
)?.[1];
assert(entry, "the test requires a built module entry");
const entryURL = new URL(entry, origin).href;
const { release } = JSON.parse(
  await readFile(path.join(root, "diagnostics-release.json")),
);
const sql = await initSqlJs();
const db = new sql.Database();
db.run(
  "CREATE TABLE datas (id INTEGER, type INTEGER, alias INTEGER DEFAULT 0); CREATE TABLE texts (id INTEGER, name TEXT, desc TEXT)",
);
const cards = Buffer.from(db.export());
db.close();
const args = [];
if (process.env.NEOS_DIAGNOSTICS_EDGE) {
  const { isIPv4 } = await import("node:net");
  assert(isIPv4(process.env.NEOS_DIAGNOSTICS_EDGE));
  args.push(
    "--no-proxy-server",
    "--host-resolver-rules=MAP neos-diagnostics.moecube.com " +
      process.env.NEOS_DIAGNOSTICS_EDGE,
  );
}
const browser = await chromium.launch({ channel: "chrome", args });
try {
  const context = await browser.newContext({
    permissions: ["clipboard-read", "clipboard-write"],
    viewport: { width: 1366, height: 900 },
  });
  await context.addInitScript(() => {
    delete AbortSignal.timeout;
    const renderError = new TypeError("controlled render");
    window.wrapDiagnosticLoad =
      (name, preload) =>
      (...args) =>
        preload(...args).then((module) => ({
          ...module,
          loader: async (...args) => {
            if (name === "/duel") await window.beforeDuelRender;
            if (sessionStorage.getItem("loaderFault") === name)
              throw new RangeError("controlled loader");
            return module.loader?.(...args) ?? null;
          },
          Component: (...args) => {
            if (sessionStorage.getItem("renderFault") === name)
              throw renderError;
            return module.Component(...args);
          },
        }));
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  if (save) await mkdir(save, { recursive: true });
  let mismatch = !online;
  let legacyReceiver = false;
  let resourceFailure = false;
  let blockedResources = 0;
  let resumeLeft;
  const holdLeft = new Promise((resolve) => {
    resumeLeft = resolve;
  });
  await context.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.url() === endpoint) {
      if (
        legacyReceiver &&
        req.method() === "POST" &&
        req.postDataJSON().events[0].error_kind === "cdb_release_etag"
      )
        return route.fulfill({
          status: 400,
          headers: { "Access-Control-Allow-Origin": origin },
        });
      // Fill the in-memory queue locally without sending the filler to production.
      if (
        req.method() === "POST" &&
        req
          .postDataJSON()
          .events.some(
            (event) =>
              event.event === "script_error" &&
              event.error_kind === "SyntaxError",
          )
      )
        return route.fulfill({
          status: 503,
          headers: { "Access-Control-Allow-Origin": origin },
        });
      if (
        req.method() === "POST" &&
        req.postDataJSON().events.some((e) => e.event === "left")
      )
        await holdLeft;
      if (online) return route.continue();
      return route.fulfill({
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Allow-Methods": "POST",
        },
      });
    }
    // The card database can already be in IndexedDB after the earlier scenarios.
    if (
      resourceFailure &&
      /\/sql-wasm(?:-[a-f0-9]+)?\.wasm$/.test(url.pathname)
    ) {
      blockedResources++;
      return route.fulfill({ status: 503 });
    }
    if (mismatch && url.pathname.endsWith("/cards.cdb")) {
      const start = req.headers().range === "bytes=0-4999999" ? 0 : 4;
      return route.fulfill({
        status: 206,
        headers: {
          "Content-Range": `bytes ${start}-${start + 3}/8`,
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Expose-Headers": "Content-Range, ETag",
          ETag: start ? '"new"' : '"old"',
        },
        body: "data",
      });
    }
    if (url.pathname.endsWith(".cdb")) return route.fulfill({ body: cards });
    if (url.pathname.endsWith(".conf"))
      return route.fulfill({ body: "!system 1211 确认" });
    if (url.pathname.endsWith("/version.txt"))
      return route.fulfill({ body: "1792173550" });
    if (url.pathname.endsWith("test-release-v2.json"))
      return route.fulfill({ json: [] });
    if (url.pathname.includes("/api/mdpro3/deck/list"))
      return route.fulfill({
        json: { code: 0, data: { total: 0, records: [] } },
      });
    const filePath = url.pathname.replace(/^\/neos\//, "/");
    if (url.origin !== origin && !filePath.startsWith("/assets/"))
      return route.abort();
    const local = path.resolve(
      root,
      "." + (req.isNavigationRequest() ? "/index.html" : filePath),
    );
    if (!local.startsWith(root + path.sep)) return route.abort();
    if (req.url() === entryURL) {
      const js = await readFile(local, "utf8");
      const wrapped = js.replace(
        /path:"([^"]+)",lazy:\(\)=>(\w+)\(/g,
        (_, name, preload) =>
          "path:" +
          JSON.stringify(name) +
          ",lazy:()=>window.wrapDiagnosticLoad(" +
          JSON.stringify(name) +
          "," +
          preload +
          ")(",
      );
      assert.notEqual(
        wrapped,
        js,
        "the test must wrap the compiled lazy routes",
      );
      return route.fulfill({
        headers: { "Access-Control-Allow-Origin": origin },
        body: wrapped,
        contentType: "application/javascript",
      });
    }
    try {
      return await route.fulfill({
        path: local,
        headers: { "Access-Control-Allow-Origin": origin },
      });
    } catch {
      return route.abort();
    }
  });
  page.on("response", (response) => {
    const req = response.request();
    if (req.url() === endpoint && req.method() === "POST") {
      received.push({ ...req.postDataJSON(), status: response.status() });
    }
  });
  function packet(proto, payload) {
    const body = Buffer.from(payload);
    const data = Buffer.alloc(body.length + 3);
    data.writeUInt16LE(body.length + 1);
    data[2] = proto;
    body.copy(data, 3);
    return data;
  }
  let connection;
  await page.routeWebSocket(/wss?:\/\//, (socket) => {
    connection = socket;
    socket.onMessage((message) => {
      if (Buffer.from(message)[2] !== 18) return;
      const room = Buffer.alloc(20);
      room[4] = 5;
      room[16] = 5;
      room[17] = 1;
      room.writeUInt32LE(8000, 12);
      socket.send(Buffer.concat([packet(18, room), packet(19, [0])]));
    });
  });
  async function fault(key, value) {
    await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [key, value]);
  }
  async function copy(locator) {
    const id = await locator.locator("code").first().innerText();
    await locator
      .getByRole("button", { name: /复制诊断编号|已复制/ })
      .first()
      .click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), id);
    return id;
  }
  async function delivered(id, kind) {
    await expect
      .poll(
        () =>
          received.filter(
            (b) =>
              b.case_id === id &&
              b.release === release &&
              b.status === 204 &&
              b.events.some((e) => e.event === kind),
          ).length,
        { timeout: 20000 },
      )
      .toBeGreaterThan(0);
  }
  async function capture(name, kind = "render_error") {
    const alert = page
      .getByRole("alert")
      .filter({ has: page.getByText("页面加载失败", { exact: true }) });
    const id = await copy(alert);
    output[name] = id;
    if (save) {
      await page.getByTestId("site-entrance").waitFor({ state: "hidden" });
      await page.getByTestId("route-veil").waitFor({ state: "hidden" });
      await page.screenshot({ path: path.join(save, name + ".png") });
    }
    await delivered(id, kind);
    return id;
  }
  async function history(id) {
    await page.getByRole("button", { name: "账号菜单" }).click();
    await page.getByText("帮助与反馈", { exact: true }).hover();
    await page.getByText("最近诊断编号", { exact: true }).last().click();
    const dialog = page.getByRole("dialog", { name: "最近诊断编号" });
    assert.equal(await copy(dialog.locator("li").filter({ hasText: id })), id);
    if (save) await page.screenshot({ path: path.join(save, "recent.png") });
    await page.keyboard.press("Escape");
  }
  async function connect() {
    await page.goto(origin + "/match");
    await page.getByTestId("match-mode-custom-room").click();
    await page.evaluate(() => {
      const NativeWebSocket = window.WebSocket;
      window.WebSocket = class extends NativeWebSocket {
        constructor(...args) {
          super(...args);
          window.fixtureSocket = this;
        }
      };
    });
    await page.getByTestId("match-modal-join").click();
    await expect(page).toHaveURL(/\/waitroom$/);
    await page.getByRole("button", { name: "诊断编号", exact: true }).click();
    const id = await copy(page.getByRole("dialog", { name: "诊断编号" }));
    await page.keyboard.press("Escape");
    return id;
  }
  if (!online) {
    for (const legacy of [false, true]) {
      legacyReceiver = legacy;
      await page.goto(origin + "/match");
      const id = await copy(page.getByTestId("connection-status"));
      await delivered(id, "resource_error");
      const attempts = received.filter((batch) => batch.case_id === id);
      const detail = {
        event: "resource_error",
        route: "lobby",
        seq: 1,
        error_kind: "cdb_release_etag",
      };
      assert.deepEqual(
        attempts.map((batch) => batch.events[0]),
        legacy ? [detail, { ...detail, error_kind: "Error" }] : [detail],
      );
      console.log(
        "database range diagnostics",
        legacy ? "legacy" : "current",
        attempts.map((b) => b.status),
      );
    }
    legacyReceiver = false;
    mismatch = false;
  }
  await page.goto(origin);
  if (process.env.NEOS_DIAGNOSTICS_FRESH_RELEASE === "1") {
    assert(online && save);
    await expect(page.getByRole("navigation")).toBeVisible();
    await page.evaluate(() => {
      for (let i = 0; i < 20; i++)
        dispatchEvent(
          new ErrorEvent("error", {
            error: new SyntaxError("controlled backlog"),
          }),
        );
    });
    await expect
      .poll(() => received.filter((batch) => batch.status === 503).length)
      .toBeGreaterThanOrEqual(5);
    await fault("renderFault", "/build");
    await page.evaluate(() => {
      history.pushState({}, "", "/build");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    const id = await copy(
      page.getByRole("alert").filter({ has: page.locator("code") }),
    );
    await expect
      .poll(() =>
        received.some((batch) => batch.case_id === id && batch.status === 409),
      )
      .toBe(true);
    await expect(page).toHaveURL(origin + "/", { timeout: 10000 });
    await history(id);
    await writeFile(
      path.join(save, "awaiting-registration.json"),
      JSON.stringify({ release, id }),
    );
    console.log(
      "Ready to register the new release after the automatic redirect:",
      release,
    );
    await expect
      .poll(
        () =>
          received.some(
            (batch) => batch.case_id === id && batch.status === 204,
          ),
        { timeout: 200000 },
      )
      .toBe(true);
    const accepted = received.find(
      (batch) => batch.case_id === id && batch.status === 204,
    );
    const rejected = received.find(
      (batch) => batch.case_id === id && batch.status === 409,
    );
    assert.deepEqual(accepted.events, rejected.events);
    output.registration = id;
    await fault("renderFault", "");
    await page.reload();
  }
  // Global script errors and rejected promises share the displayed page ID.
  await expect(page.getByRole("navigation")).toBeVisible();
  await page.evaluate(() => {
    const repeated = new ReferenceError("controlled script");
    const fail = () => {
      throw repeated;
    };
    setTimeout(fail, 0);
    setTimeout(fail, 100);
    void Promise.reject(new RangeError("controlled rejection"));
  });
  await expect
    .poll(
      () =>
        received.filter(
          (batch) =>
            batch.status === 204 &&
            batch.events.some(
              (event) =>
                event.event === "script_error" ||
                event.event === "unhandled_rejection",
            ),
        ).length,
      { timeout: 20000 },
    )
    .toBe(3);
  const scriptCase = received.find(
    (batch) =>
      batch.status === 204 &&
      batch.events.some((event) => event.event === "script_error"),
  ).case_id;
  await history(scriptCase);
  output.script = scriptCase;
  for (const [name, route, target] of [
    ["lobby", "/match/*", "/match"],
    ["build", "/build", "/build"],
  ]) {
    await fault("renderFault", route);
    await page.goto(origin + target);
    const id = await capture(name);
    if (name === "lobby") {
      // Recover to another location in the same section before the old redirect.
      await fault("renderFault", "");
      await page.evaluate(() => {
        history.pushState({ key: "fixture-lobby-recovery" }, "", "/match/");
        dispatchEvent(new PopStateEvent("popstate"));
      });
      await expect(page.getByTestId("match-mode-custom-room")).toBeVisible();
    } else await expect(page).toHaveURL(origin + "/", { timeout: 10000 });
    await page.reload();
    await history(id);
    await fault("renderFault", "");
    console.log(name, id);
  }
  await fault("loaderFault", "/build");
  await page.goto(origin + "/build");
  await capture("loader", "route_error");
  await fault("loaderFault", "");
  resourceFailure = true;
  await page.goto(origin + "/match");
  const resourceNotice = page.getByTestId("connection-status");
  const resourceId = await copy(resourceNotice);
  assert.ok(blockedResources > 0);
  const lobbyFailures = blockedResources;
  await delivered(resourceId, "resource_error");
  output.resource = resourceId;
  await page.getByTestId("match-mode-custom-room").click();
  await page.getByTestId("match-modal-join").click();
  await expect(resourceNotice.locator("code")).not.toHaveText(resourceId);
  const attemptFailure = await copy(resourceNotice);
  assert.ok(blockedResources > lobbyFailures);
  await delivered(attemptFailure, "resource_error");
  output.attemptResource = attemptFailure;
  resourceFailure = false;
  const disconnected = await connect();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: false,
    });
    window.dispatchEvent(new Event("offline"));
  });
  const offlineBanner = page.getByTestId("connection-status");
  assert.equal(await copy(offlineBanner), disconnected);
  await page.evaluate(() => {
    delete navigator.onLine;
    window.dispatchEvent(new Event("online"));
  });
  connection.close({ code: 1001, reason: "fixture" });
  const status = page.getByTestId("connection-status");
  assert.equal(await copy(status), disconnected);
  await delivered(disconnected, "connection_closed");
  output.disconnect = disconnected;
  for (const reason of ["closing", "sendThrow"]) {
    const id = await connect();
    await page.evaluate((reason) => {
      if (reason === "sendThrow")
        window.fixtureSocket.send = () => {
          throw new Error("controlled send failure");
        };
      else
        Object.defineProperty(window.fixtureSocket, "readyState", {
          configurable: true,
          get() {
            delete this.readyState;
            return WebSocket.CLOSING;
          },
        });
    }, reason);
    await page.getByRole("button", { name: "加入观战" }).click();
    assert.equal(await copy(page.getByTestId("connection-status")), id);
    await delivered(
      id,
      reason === "closing" ? "connection_closed" : "connection_error",
    );
    output[reason] = id;
  }
  const live = await connect();
  assert.notEqual(live, disconnected);
  const start = Buffer.alloc(18);
  start[0] = 4;
  start.writeInt32LE(8000, 2);
  start.writeInt32LE(8000, 6);
  await fault("renderFault", "/duel");
  const originalDocument = await page.evaluate(() => {
    window.beforeDuelRender = new Promise((resolve) => {
      window.allowDuelRender = resolve;
    });
    return performance.timeOrigin;
  });
  connection.send(
    Buffer.concat([
      packet(1, start),
      packet(1, [40, 0]),
      packet(1, [41, 4, 0]),
    ]),
  );
  await delivered(live, "phase_changed");
  await page.evaluate(() => window.allowDuelRender());
  assert.equal(await capture("live"), live);
  // Navigate away before the automatic full reload to exercise replay replacement
  // in the same document and module instances as the previous connection.
  await page.evaluate(() => {
    history.pushState({}, "", "/match");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.getByTestId("match-mode-replay").click();
  await page
    .locator('input[type="file"]')
    .setInputFiles("tests/e2e/fixtures/replays/minimal-duel/replay.yrp3d");
  await page.getByRole("button", { name: "开始回放" }).click();
  const replay = await capture("replay");
  resumeLeft();
  await delivered(live, "left");
  assert.notEqual(replay, live);
  assert.equal(
    await page.evaluate(() => performance.timeOrigin),
    originalDocument,
  );
  assert.equal(new Set(Object.values(output)).size, Object.keys(output).length);
  for (const [name, id] of Object.entries(output)) {
    const events = received
      .filter((b) => b.case_id === id && b.status === 204)
      .flatMap((b) => b.events);
    if (["lobby", "build", "replay", "loader"].includes(name)) {
      assert.equal(events.length, 1);
      assert.equal(
        events[0].route,
        { replay: "duel", loader: "build" }[name] ?? name,
      );
      assert.equal(
        events[0].error_kind,
        name === "loader" ? "RangeError" : "TypeError",
      );
      assert.equal(events[0].phase, undefined);
    }
    if (["resource", "attemptResource"].includes(name)) {
      assert.equal(events.filter((e) => e.error_kind).length, 1);
      assert(events.some((e) => e.event === "resource_error"));
      assert(!events.some((e) => e.event === "connection_error"));
    }
    if (["closing", "sendThrow", "disconnect"].includes(name)) {
      const failures = events.filter((e) => e.error_kind);
      assert.equal(failures.length, 1);
      assert.equal(
        failures[0].error_kind,
        name === "sendThrow" ? "ws_error" : "ws_closed",
      );
    }
    if (name === "script") {
      assert.deepEqual(
        events
          .map((event) => [event.route, event.event, event.error_kind])
          .sort(),
        [
          ["home", "script_error", "ReferenceError"],
          ["home", "script_error", "ReferenceError"],
          ["home", "unhandled_rejection", "RangeError"],
        ],
      );
    }
    if (name === "live") {
      const error = events.find((e) => e.event === "render_error");
      assert.deepEqual(
        [error.route, error.game_no, error.turn, error.phase],
        ["duel", 1, 1, "MAIN1"],
      );
    }
  }
  console.log(JSON.stringify({ release, cases: output }));
  if (save)
    await writeFile(
      path.join(save, "cases.json"),
      JSON.stringify({ release, cases: output }, null, 2),
    );
} catch (error) {
  console.error(error.message);
  throw error;
} finally {
  await browser.close();
}
