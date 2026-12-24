import assert from "node:assert/strict";
import { test } from "node:test";

import { isMobileSafari } from "../../src/infra/browser.ts";

const phone =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const desktop =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

test("Safari on phones and both iPad site modes, excluding Mac Safari", () => {
  for (const userAgent of [phone, phone.replaceAll("iPhone", "iPad"), desktop])
    assert.ok(isMobileSafari({ userAgent, maxTouchPoints: 5 }));
  assert.equal(
    isMobileSafari({ userAgent: desktop, maxTouchPoints: 0 }),
    false,
  );
});

test("Safari tokens alone do not identify mobile Safari", () => {
  for (const userAgent of [
    phone.replace("Version/26.0 ", ""),
    phone.replace(/Version.*/, "Mobile/15E148"),
    phone.replace("Version/26.0", "CriOS/131.0.6778.154"),
    phone.replace("Version/26.0", "FxiOS/120.0"),
    phone.replace("Version/", "EdgiOS/123.0 Version/"),
    phone + " MicroMessenger/8.0",
    "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Mobile Safari/537.36",
  ])
    assert.equal(
      isMobileSafari({ userAgent, maxTouchPoints: 5 }),
      false,
      userAgent,
    );
});
