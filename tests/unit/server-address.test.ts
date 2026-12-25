import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { formatServerAddress } from "../../src/config/server.ts";

interface TestServer {
  name: string;
  ip: string;
  port: string;
  path?: string;
}

for (const file of ["neos.config.json", "neos.config.prod.json"]) {
  test(`${file} keeps the 1103 endpoint path`, () => {
    const config = JSON.parse(
      readFileSync(new URL(`../../${file}`, import.meta.url), "utf8"),
    ) as { servers: TestServer[] };
    const server = config.servers.find(({ name }) => name === "1103");
    assert.deepEqual(server, {
      name: "1103",
      ip: "ws.ocg1103nexus.com",
      port: "",
      path: "/neos",
    });
    assert.equal(
      `wss://${formatServerAddress(server!)}`,
      "wss://ws.ocg1103nexus.com/neos",
    );
  });
}

test("presets without a path retain the authority and default root", () => {
  assert.equal(
    formatServerAddress({ ip: "koishi.momobako.com", port: "7211" }),
    "koishi.momobako.com:7211",
  );
  assert.equal(
    new URL("wss://koishi.momobako.com:7211").href,
    "wss://koishi.momobako.com:7211/",
  );
});
