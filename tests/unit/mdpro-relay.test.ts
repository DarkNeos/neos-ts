import assert from "node:assert/strict";
import { once } from "node:events";
import http from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";

import { relayDecks } from "../../ops/mdpro/relay.ts";

const headers = {
  ReqSource: "MDPro3",
  ClientSource: "Web",
  token: "test-token",
  Cookie: "user=private",
  Referer: "https://example.test/",
  Authorization: "private",
};

async function listen(t: TestContext, handler: http.RequestListener) {
  const server = http.createServer(handler).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  return (server.address() as AddressInfo).port;
}

async function startRelay(t: TestContext, handle: http.RequestListener) {
  const upstream = await listen(t, handle);
  const calls: https.RequestOptions[] = [];
  t.mock.method(https, "request", (options: https.RequestOptions) => {
    calls.push(options);
    const { method, path, headers } = options;
    return http.request({
      hostname: "127.0.0.1",
      port: upstream,
      method,
      path,
      headers,
    });
  });
  const port = await listen(t, (req, res) => {
    relayDecks(req, res, () => res.writeHead(404).end());
  });
  return { calls, base: `http://127.0.0.1:${port}` };
}

test("each personal list read uses the deck host and verified TLS name without forwarding browser state", async (t) => {
  let reads = 0;
  const { calls, base } = await startRelay(t, (req, res) => {
    res.setHeader("Set-Cookie", "upstream=private");
    res.end(JSON.stringify({ code: 0, data: [++reads] }));
  });
  const path = "/api/mdpro3/sync/12345/nodel";
  for (const count of [1, 2]) {
    const response = await fetch(base + path, { headers });
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("set-cookie"), null);
    assert.deepEqual(await response.json(), { code: 0, data: [count] });
    assert.equal(calls.length, count);
    const call = calls[count - 1];
    assert.equal(call.hostname, "rarnu.xyz");
    assert.equal(call.servername, "zgai.tech");
    assert.notEqual(call.rejectUnauthorized, false);
    assert.equal(call.path, path);
    assert.equal(call.method, "GET");
    assert.deepEqual(call.headers, {
      Host: "zgai.tech:38443",
      ReqSource: "MDPro3",
      ClientSource: "Web",
      token: headers.token,
    });
  }
});

test("the relay preserves query strings, writes once and passes through API errors", async (t) => {
  let body = "";
  const { calls, base } = await startRelay(t, async (req, res) => {
    for await (const chunk of req) body += chunk;
    res.writeHead(401).end('{"code":401,"message":"expired"}');
  });
  const query = "/api/mdpro3/deck/list?page=1&keyWord=a%2Fb";
  const list = await fetch(base + query, { headers });
  assert.equal(list.status, 401);
  assert.equal((await list.json()).message, "expired");
  assert.equal(calls[0].path, query);
  const data = '{"deck":{"deckName":"测试"}}';
  const save = await fetch(base + "/api/mdpro3/sync/single", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: data,
  });
  assert.equal(save.status, 401);
  assert.equal(body, data);
  assert.equal(calls.length, 2);
});

test("only deck routes reach the upstream and redirects never leave the relay", async (t) => {
  const { calls, base } = await startRelay(t, (_req, res) => {
    res.writeHead(307, { Location: "/build" }).end();
  });
  assert.equal((await fetch(base + "/build")).status, 404);
  assert.equal(
    (await fetch(base + "/api/mdpro3/sync/single", { headers })).status,
    400,
  );
  assert.equal((await fetch(base + "/api/mdpro3/deck/list")).status, 400);
  assert.equal(calls.length, 0);
  const redirected = await fetch(base + "/api/mdpro3/deck/list", { headers });
  assert.equal(redirected.status, 502);
  assert.equal(redirected.headers.has("location"), false);
  assert.equal(calls.length, 1);
});
