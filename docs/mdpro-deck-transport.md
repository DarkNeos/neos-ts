# Restore MDPro deck access

The deck editor reads the signed-in player's list when the account changes and
when the player clicks Refresh. Both paths reach `getPersonalList` via
`PersonalCloudDecks.refresh`. The browser used to send its CORS preflight to
`zgai.tech:38443`. On 2026-12-14 that name resolved to
`expired.hichina.com`, and no connection was established within the client's
30-second deadline. Even the public deck list timed out.

The [deck service](https://github.com/rarnu/mdpro3-deck-center) and
[MDPro3 client](https://code.moenext.com/sherry_chaos/MDPro3/-/blob/5b4083a8cffffc3d92e13660fa253d39efc77316/Assets/Scripts/MDPro3/Net/OnlineDeck.cs)
identify `rarnu.xyz` as the server. It still serves the API over TLS on 38443
with a certificate for `zgai.tech`. Browsers cannot select separate DNS and
TLS names. Sending a MyCard token to the native client's HTTP URL would
expose it and HTTPS pages would block the request.

## Request path

Route the existing deck API through the player origin. Vite development and
preview and the production reverse proxy use the same handler. It connects to
`rarnu.xyz:38443` with the original TLS name and Host header, verifies the
certificate, and forwards only the deck operations used by Neos. The upstream
currently sends only its leaf certificate. Supply the missing public
[YE1 and Root YE signed by ISRG Root X2](https://letsencrypt.org/certificates/)
certificates to complete the chain to a trusted root. Check for issuer changes
at renewal. The observed leaf expires on 2027-01-24 UTC. Verification failures
must stop the request.

Keep browser cookies, referrers and unrelated headers out of the relay.
Disable caching and redirects, including on errors. Never retry writes.
Keep the existing API envelopes, timeout, account ownership, in-flight
deduplication, session checks, and per-account IndexedDB cache. Read the
account ID and token during layout rendering so Valtio tracks them even
when the displayed username stays the same. The existing store decides
whether a session change requires a fresh list.

## Verification

Check the public list over verified TLS and compare it with the old preflight.
Use an account with a known saved deck and open /build. Verify that the initial
list and a separate Refresh response both contain the deck and the sidebar
shows it without a timeout. Exercise forwarding with isolated tests and run
the cloud library and online deck browser suites. Test the built site
with the relay in front of the SPA fallback.

## Serving a build

Both configurations use an empty `mdproServer` for same-origin requests.
Before rolling out the static build, run `node ops/mdpro/server.ts` on Node 24
under the host's process supervisor. Keep the three files in `ops/mdpro`
together. The listener binds to loopback only. Route the API on the HTTPS
player host before the SPA fallback. For example, in the nginx server block:

```nginx
location ^~ /api/mdpro3/ {
    access_log off;
    client_max_body_size 1m;
    proxy_cache off;
    proxy_set_header Cookie "";
    proxy_set_header Referer "";
    proxy_pass http://127.0.0.1:38444;
}
```

Keep tokens, account paths, and request bodies out of edge logs. For a
static-only provider, route the same prefix to the trusted relay at the edge
or set `mdproServer` to an operator-provided HTTPS API origin that supports
the Neos request headers and CORS. Uploading `dist` alone does not start a
relay. Check routing before switching the web build:

```sh
curl -fsS -H 'ReqSource: MDPro3' -H 'ClientSource: Web' \
  "https://$PLAYER_HOST/api/mdpro3/deck/list?page=1&size=1"
```

Expect JSON with code 0 and one record. An HTML page means the SPA caught
the request. If the service publishes an HTTPS name matching its certificate,
the same configuration field can point directly at it.
