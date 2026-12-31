// Launched by visits.sh. The only HTTP upstream is the disposable nginx.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chromium, expect } from "@playwright/test";
import { endpoint, mockRoom, origin, packet, serveAsset } from "./fixture.mjs";

const container = process.argv[2];
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
const run = (...args) => docker("exec", container, ...args);
const sql = (query) =>
  run(
    "runuser",
    "-u",
    "postgres",
    "--",
    "psql",
    "-XAt",
    "-v",
    "ON_ERROR_STOP=1",
    "-d",
    "neos_diagnostics",
    "-c",
    query,
  );
const setTime = (time) =>
  run(
    "sh",
    "-c",
    'echo "$1" > /tmp/clock',
    "clock",
    time.slice(0, 19).replace("T", " "),
  );
const address = docker("port", container, "80/tcp");
assert.match(address, /^127\.0\.0\.1:\d+$/);
const local = "http://" + address;
const visits = "https://neos-diagnostics.moecube.com:444/v1/visits";
const day = "2026-12-31";
const next = "2027-01-01";
const sent = [];
const failed = [];
const browser = await chromium.launch({ channel: "chrome" });

async function profile(time) {
  const context = await browser.newContext({
    locale: "zh-CN",
    timezoneId: "America/Los_Angeles",
  });
  await context.clock.setFixedTime(new Date(time));
  await context.addCookies([
    { name: "fixture", value: "private", url: visits, secure: true },
  ]);
  await context.addInitScript(() => {
    localStorage.setItem("neos.matchTour.seen", "1");
    localStorage.setItem("neos.deckTour.seen", "1");
  });
  await context.route("**/*", async (route) => {
    const req = route.request();
    const visit = req.url() === visits;
    if (!visit && req.url() !== endpoint) return serveAsset(route);
    assert.equal(req.method(), "POST");
    const headers = await req.allHeaders();
    assert.equal(headers.origin, origin);
    for (const key of ["cookie", "authorization", "referer"])
      assert.equal(headers[key], undefined);
    const body = req.postDataJSON();
    if (visit)
      assert.deepEqual(Object.keys(body).sort(), [
        "day",
        "event_id",
        "visitor_id",
      ]);
    const response = await fetch(local + new URL(req.url()).pathname, {
      method: "POST",
      headers: { origin, "content-type": headers["content-type"] },
      body: req.postData(),
    });
    assert.equal(response.headers.get("access-control-allow-origin"), origin);
    if (visit) {
      if (response.status === 503) failed.push(body);
      else {
        assert.equal(response.status, 204);
        sent.push(body);
      }
    } else assert.equal(response.status, 204);
    return route.fulfill({
      status: response.status,
      headers: { "Access-Control-Allow-Origin": origin },
    });
  });
  return context;
}

async function totals(label, date, pv, uv, browserViews = pv) {
  // A database commit can be visible to psql before the browser's response
  // handler has recorded it. Wait for both before advancing to another tab.
  await expect
    .poll(() => sent.filter((v) => v.day === date).length)
    .toBe(browserViews);
  const expected = date + "," + pv + "," + uv;
  await expect
    .poll(() => run("/receiver/visits", date), { timeout: 10000 })
    .toBe("day,pv,uv\n" + expected);
  console.log(label, expected);
}

try {
  const url = local + "/v1/visits";
  const preflight = await fetch(url, {
    method: "OPTIONS",
    headers: {
      origin,
      "access-control-request-method": "POST",
      "access-control-request-headers": "content-type",
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  assert.equal((await fetch(url, { headers: { origin } })).status, 405);
  assert.equal((await fetch(url + "?x", { headers: { origin } })).status, 404);
  assert.equal((await fetch(url)).status, 403);
  assert.equal(
    (
      await fetch(url, {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: "x".repeat(257),
      })
    ).status,
    413,
  );
  console.log(visits, "preflight 204, GET 405, query 404, no origin 403");
  await totals("empty", day, 0, 0);
  const blocked = await profile("2026-12-31T15:59:59Z");
  await blocked.addInitScript(() => {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name, ...args) => {
      if (name === "neos-visits")
        throw new DOMException("blocked", "SecurityError");
      return open(name, ...args);
    };
  });
  const limited = await blocked.newPage();
  await limited.goto(origin);
  await limited.locator('nav a[href="/match"]').click();
  await expect(limited.getByTestId("match-mode-custom-room")).toBeVisible();
  await blocked.close();
  await totals("blocked visit storage, navigation works", day, 0, 0);
  const first = await profile("2026-12-31T15:59:59Z");
  const page = await first.newPage();
  page.setDefaultTimeout(10000);
  let socket;
  const answers = [];
  await mockRoom(
    page,
    (s) => {
      socket = s;
    },
    (data) => {
      if (data[2] === 1) answers.push(data.readUInt32LE(3));
    },
  );
  await page.goto(origin);
  await totals("home", day, 1, 1);
  await page.locator('nav a[href="/match"]').click();
  await expect(page.getByTestId("match-mode-custom-room")).toBeVisible();
  await totals("lobby", day, 2, 1);
  await page.locator('nav a[href="/build"]').click();
  await expect(page.getByTestId("deck-editor-header")).toBeVisible();
  await totals("editor", day, 3, 1);
  await page.reload();
  await totals("refresh", day, 4, 1);
  await page.getByRole("button", { name: "系统设置", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "系统设置" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.evaluate(() => {
    history.replaceState(history.state, "", "/build/?fixture=private#state");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  const replay = (body) =>
    fetch(url, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  assert.equal((await replay({ ...sent.at(-1), url: "/build" })).status, 400);
  const retries = await Promise.all(
    Array.from({ length: 4 }, () => replay(sent.at(-1))),
  );
  assert(retries.every((r) => r.status === 204));
  await totals("dialog, state, four retries", day, 4, 1);
  assert.equal(sent.length, 4);
  await (await first.newPage()).goto(origin);
  await totals("second tab", day, 5, 1);
  const other = await profile("2026-12-31T15:59:59Z");
  await (await other.newPage()).goto(origin);
  await totals("new profile", day, 6, 2);
  assert.equal(new Set(sent.slice(0, 5).map((v) => v.visitor_id)).size, 1);
  assert.notEqual(sent[5].visitor_id, sent[0].visitor_id);
  assert.equal(new Set(sent.map((v) => v.event_id)).size, 6);
  assert.equal(sql("SELECT count(*) FROM client_events"), "0");
  console.log(
    "POST keys",
    Object.keys(sent[0]),
    "no cookie/auth/referrer, diagnostic rows 0",
  );

  const midnight = "2026-12-31T16:00:00Z";
  setTime(midnight);
  await first.clock.setFixedTime(new Date(midnight));
  await page.goBack();
  await expect(page.getByTestId("match-mode-custom-room")).toBeVisible();
  await totals("back, Beijing midnight", next, 1, 1);
  assert.notEqual(sent.at(-1).visitor_id, sent[0].visitor_id);
  assert.equal((await replay(sent[3])).status, 204);
  await totals("previous day after late retry", day, 6, 2);
  await page.goForward();
  await expect(page.getByTestId("deck-editor-header")).toBeVisible();
  await totals("forward", next, 2, 1);
  const fresh = await profile(midnight);
  await Promise.all(
    [0, 1].map(async () => (await fresh.newPage()).goto(origin)),
  );
  await totals("two simultaneous new tabs", next, 4, 2);

  // Exercise activation and an IndexedDB open that straddles midnight
  // independently of the main two-day counts.
  setTime("2027-01-02T16:00:00Z");
  const speculative = await profile("2027-01-02T15:59:59.999Z");
  await speculative.addInitScript(() => {
    Object.defineProperty(document, "prerendering", {
      value: true,
      configurable: true,
    });
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name, ...args) => {
      if (name === "neos-visits")
        Date.now = () => Date.parse("2027-01-02T16:00:00Z");
      return open(name, ...args);
    };
  });
  const discarded = await speculative.newPage();
  await discarded.goto(origin);
  await expect(discarded.getByRole("navigation")).toBeVisible();
  await discarded.close();
  const guide = await speculative.newPage();
  await guide.goto(origin + "/for-agent");
  await expect(guide.getByRole("main")).toBeVisible();
  await totals("discarded and inactive prerenders", "2027-01-02", 0, 0);
  await guide.evaluate(() => {
    Object.defineProperty(document, "prerendering", { value: false });
    document.dispatchEvent(new Event("prerenderingchange"));
    document.dispatchEvent(new Event("prerenderingchange"));
  });
  await totals(
    "single activation, midnight during storage",
    "2027-01-02",
    1,
    1,
  );
  await totals("no carryover", "2027-01-03", 0, 0);
  await speculative.close();

  // Reproduce both persisted pageshow sequences without depending on
  // whether the test browser elects to cache a document under automation.
  const restoreTime = "2027-01-04T00:00:00Z";
  setTime(restoreTime);
  await fresh.clock.setFixedTime(new Date(restoreTime));
  const restored = fresh.pages()[0];
  await restored.evaluate(() => {
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  await totals("restored same section", "2027-01-04", 1, 1);
  await restored.locator('nav a[href="/build"]').click();
  await expect(restored.getByTestId("deck-editor-header")).toBeVisible();
  await totals("editor before leaving document", "2027-01-04", 2, 1);
  await restored.evaluate(() => {
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    history.replaceState({ key: "restored-home" }, "", "/");
    dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
  });
  await expect(restored.getByTestId("deck-editor-header")).toBeHidden();
  await expect(restored.getByTestId("route-veil")).toBeHidden();
  await totals("restored editor then popstate to home", "2027-01-04", 3, 1);
  setTime(midnight);

  assert.equal(
    sql(
      "SELECT has_table_privilege('neos_reader','visit_events','SELECT'), has_table_privilege('neos_reader','visit_visitors','SELECT'), has_table_privilege('neos_reader','daily_visits','UPDATE'), has_function_privilege('neos_reader','collect_visit(date,uuid,uuid)','EXECUTE')",
    ),
    "f|f|f|f",
  );
  sql("SELECT collect_visit('2000-01-01',gen_random_uuid(),gen_random_uuid())");
  run(
    "runuser",
    "-u",
    "neos_expiry",
    "--",
    "psql",
    "-X",
    "-v",
    "ON_ERROR_STOP=1",
    "-d",
    "neos_diagnostics",
    "-c",
    "SELECT expire_events()",
  );
  assert.equal(
    sql(
      "SELECT (SELECT count(*) FROM visit_events WHERE day='2000-01-01'), (SELECT count(*) FROM visit_visitors WHERE day='2000-01-01')",
    ),
    "0|0",
  );
  await totals(
    "expired keys, retained counts, reader privileges checked",
    "2000-01-01",
    1,
    1,
    0, // Seeded directly in PostgreSQL to exercise expiry.
  );

  sql(
    "REVOKE EXECUTE ON FUNCTION collect_visit(date,uuid,uuid) FROM neos_collector",
  );
  await page.locator('nav a[href="/match"]').click();
  await page.getByTestId("match-mode-custom-room").click();
  await page.getByTestId("match-modal-join").click();
  await page.getByRole("button", { name: "诊断编号", exact: true }).click();
  const id = await page
    .getByRole("dialog", { name: "诊断编号" })
    .locator("code")
    .innerText();
  await page.keyboard.press("Escape");
  const start = Buffer.alloc(18);
  start[0] = 4;
  start.writeInt32LE(8000, 2);
  start.writeInt32LE(8000, 6);
  socket.send(
    Buffer.concat([
      packet(1, start),
      packet(1, [40, 0]),
      packet(1, [41, 4, 0]),
      packet(1, [14, 0, 2, 1, 0, 0, 0, 2, 0, 0, 0]),
    ]),
  );
  await page.getByTestId("duel-option-item").nth(1).click();
  await page.getByTestId("duel-option-submit").click();
  await expect.poll(() => answers).toEqual([1]);
  await expect.poll(() => failed.length).toBe(6);
  for (const visit of failed)
    assert.equal(
      failed.filter(
        (v) =>
          v.event_id === visit.event_id && v.visitor_id === visit.visitor_id,
      ).length,
      2,
    );
  const lookup = () => run("/receiver/lookup", id);
  await expect.poll(lookup).toContain("phase_changed");
  const result = lookup();
  assert.match(result, /phase_changed,1,1,MAIN1/);
  console.log(
    "visit 503 x6 (three pages and bounded retries), duel answer",
    answers,
    "diagnostic",
    id,
    "\n" + result,
  );
  await totals("outage", next, 4, 2);

  // Exercise the original diagnostic contract against the same database.
  const batch = {
    case_id: crypto.randomUUID(),
    release: run("cat", "/etc/neos-diagnostics/releases"),
    events: [
      {
        seq: 1,
        event: "resource_error",
        route: "home",
        error_kind: "cdb_release_etag",
      },
    ],
  };
  const postEvents = (body) =>
    fetch(local + "/v1/events", {
      method: "POST",
      headers: { origin, "content-type": "application/json; charset=UTF-8" },
      body: JSON.stringify(body),
    });
  assert.equal(
    (await postEvents({ ...batch, release: "unknown" })).status,
    409,
  );
  assert.equal((await postEvents({ ...batch, url: "/" })).status, 400);
  assert.equal((await postEvents(batch)).status, 204);
  assert.equal((await postEvents(batch)).status, 204);
  const rows = run("/receiver/lookup", batch.case_id).split("\n");
  assert.equal(rows.length, 2);
  assert.match(rows[1], /resource_error,,,,cdb_release_etag$/);
  const errors = Array.from({ length: 5 }, (_, i) => ({
    ...batch.events[0],
    seq: i + 2,
  }));
  assert.equal((await postEvents({ ...batch, events: errors })).status, 429);
  assert.equal(run("/receiver/lookup", batch.case_id), rows.join("\n"));
  console.log(
    "events: unknown release 409, invalid field 400, duplicate 204, over quota 429, original row unchanged",
  );
} finally {
  await browser.close();
}
