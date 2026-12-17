# Can WebMCP replace Neos CDP access?

**Partially, in an opt-in experiment. Keep CDP available.** The tested
training sequence worked from a separate process without DevTools. Installing
a privileged adapter and enabling experimental browser features is still a
substantial setup cost. A stock external client cannot discover an arbitrary
open tab just because Neos registers tools. Nothing ships in this change.

## Two boundaries

Today the player launches isolated desktop Chrome with local remote debugging,
selects a target and trusts the client with arbitrary main-world evaluation.
See [the reference](../src/ui/Agent/guide.md). The browser endpoint reaches
beyond one site's game commands. Never expose it to the network.

According to [Chrome's overview](https://developer.chrome.com/docs/ai/webmcp),
the origin trial starts at Chrome 149 and local testing uses
`chrome://flags/#enable-webmcp-testing` with restart. Neither trial enrollment
nor that UI switch was tested. Check actual methods at runtime.
The [imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api)
lets a secure document register a named, described tool with an input schema
and async execute callback. Use object inputs (stringified inputs deprecated
from 155). Minimal illustrative read, after consent:

```js
await document.modelContext.registerTool({
  name: "neos_route",
  description: "Read the current Neos route",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  execute: async () => window.neosAgent.status().page,
});
```

A content script in the selected top frame can await
`document.modelContext.getTools()`, match a descriptor and await
`document.modelContext.executeTool(descriptor, {})`. Refresh on toolchange.
A document has no desktop tab picker or external process transport here.
Keep cross-origin frames excluded (delegating tools policy and exposing
origins would widen access). Treat descriptions, questions and card text as
untrusted data. Annotations do not grant authority.

## Redacted field record · 2026-12-17

macOS arm64, Node 24.15.0, application e157e5f81b9c61a94518d396ad79956ca55f39de,
Vite on 127.0.0.1:15172, fresh profiles, /for-agent and about:blank.
Use the main section of [this fixture](../tests/e2e/fixtures/live/decks/select-idle-cmd-basic.ydk)
(11 cards), training, first. Wait for the API, navigate before waiting for
canEdit. Waiting for loaded on the reference page stalled.

- **Baseline** Google Chrome 159.0.8154.59, port 0, Node selected the URL
  from two targets and sent Runtime.evaluate with awaitPromise and
  returnByValue. Both document and navigator modelContext were undefined.
  Closed debug profiles before the enabled run.
- **Default probe** Chrome for Testing 159.0.8154.107, unpacked MV3,
  no debugging arguments. Both contexts absent in the isolated script,
  so discovery stopped. This result alone rules out unconditional replacement.
- **Enabled probe** same testing build with
  `--enable-blink-features=WebMCP,WebMCPTesting`, no debugging port, pipe,
  debugger permission, Playwright or CDP. Main-world fixture registered nine
  probe\_ tools, each forwarding a fixed method below via an args string
  inside an object and a JSON result envelope. Isolated script found all
  nine through document.modelContext (navigator absent). External scripted
  Node client queued calls on loopback HTTP, extension worker relayed
  content-script polls and correlated replies by ID. Poll independently of
  outstanding waits so stop can overtake them. No model provider involved.
  The client knew method names, discovery ran inside the extension.
- **Scope** static host access and injection on http://127.0.0.1/*,
  script checked port 15172. Worker queried two tabs, one URL visible,
  only Neos reported tools. No tabs permission. A blank tab is a weak
  control. Host access covers other localhost ports on that IP and does
  not isolate duplicate Neos tabs. No per-tab user grant was tested.
  The disposable local relay lacked strong client authentication. Never
  deploy it or run it with personal data.

| Check                                                               | CDP                                 | Enabled external path                            |
| ------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------ |
| status, navigate, buildDeck                                         | /build, 11                          | /build, 11                                       |
| joinRoom, waitForAction                                             | duel, /duel                         | duel, /duel with original descriptors            |
| observe, waitForDecision, act                                       | SUMMON → PLACE self MZONE[2] → SSET | same, each submitted, fresh place → idle → place |
| Wait with current requestId, stop after 250 ms, submit saved choice | null, rejected, /duel               | null, rejected, /duel                            |
| 20 sequential warm status round trips, median and range (ms)        | 0.27 (0.18–0.53)                    | 8.28 (6.83–10.50)                                |

These are client wall times including a 5 ms poll interval on the extension
path, different browser patches, no inference or server wait. They cannot
isolate API cost or predict turn latency.

**Separate late run.** Page fixture alone built and joined, then signaled
/duel before extension discovery. First external status saw /duel, no
DevToolsActivePort file. Repeated the decisions and stop above without
reload or rejoin. A synthetic DOM click on a selectable SZONE left one
SZONE card and zero selectable zones on /duel. Physical input and installing
the extension mid-game remain untested. In both enabled runs the first
decision contained zero deck or non-self hand entries with code/name and
no password/token/cookie/authorization/credential pattern in serialized data.
This is a sample, possibly without opposing cards. The player's hand and
deck inputs are sensitive. No assurance for all effects, events or logs.

## Compatibility and proposed minimum

- **Covered in training only.** Add an optional document-lifetime adapter
  at agent initialization. Resolve the current bridge per call. Validate
  typed arguments and output, expose only granted operations and use existing
  projections. [Room](../src/ui/Agent/room.ts) owns seat, deck, single wait,
  one-shot string request IDs and handoff. Training bypasses manual prompts.
  Test ready/start/chooseHand/chooseTurn separately in controlled practice
  before claiming parity. Deck search, selection, declarations, reconnect,
  full games and result reporting also retain CDP pending tests.
- **Session safety.** [Duel bridge](../src/service/duel/agent/bridge.ts)
  appears at a playable prompt. Direct observe can acquire play. For a
  single read use attach("observe") internally. Keep handles in the page.
  Bind grant, connection and decision requestId/revision/actionId, check
  deadlines, wait once per step. On player input, Escape, abort, disconnect
  or document replacement, revoke the grant, stop pending work, unregister
  via signal and discard late replies. Never auto-reattach, retry unknown
  sends or switch transports mid-step. Test delayed calls after revocation.
- **Still required for deployment.** Prefer explicit player action with
  [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)
  and scripting, pin tab ID, top document ID and exact origin, reject
  duplicates and revoke on navigation even if same-origin access persists.
  Test two identical tabs and a denied origin. Pair a trusted local client
  via [Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)
  (nativeMessaging permission, installed host manifest, allowlisted extension
  ID) and authenticate the downstream client. These are proposals. A page
  grant alone cannot sandbox same-origin scripts or the existing globals.
  Minimize outputs and omit credentials, raw decisions and identifiers from
  logs. Verify cancellation and permission loss with real user input.
- **Fallback.** If any method, grant or host is missing, leave manual play
  available. Offer the existing isolated CDP guide only by explicit choice
  for a fresh session. Keep existing CLI automation on CDP until a client
  adapter and the missing scenarios pass.
