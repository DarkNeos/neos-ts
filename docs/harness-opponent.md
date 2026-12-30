# Play against your own Harness

Open Single Player in the lobby on desktop Chrome. In the Chinese UI,
**Winbot** opens the server bot picker and **本地 Agent** opens the local
invitation. Switching back to Winbot cancels a pending invitation.

Choose both decks and the server in the same dialog. The guest gets all
three zones of its deck. The agent cannot select a library entry, endpoint,
nickname or room code. Only use a trusted server and a trusted local CDP
client in a dedicated profile. A debugger can inspect the entire page.

## Boundaries

One document owns one visible player and one headless guest. Each has a
Container, a Context, an ordered socket consumer and independent prompt,
clock and command state. The coordinator owns the one-use invitation,
pair identity and lease. It waits for the host before opening the guest
and verifies standard single rules, roles and both complete rosters before
enabling uploads. Only the host starts a game. No automatic recovery,
spectator switching, server bot or rematch runs in this mode.

Both seats use the same room operations and duel handlers. Input adapters
only select a current operation. Its owner validates and edits the request,
sends through its captured connection and handles reset. The guest skips
presentation and recording. Its private decision stream derives from its
own incoming messages. The existing agent allowlist and takeover semantics
apply only to the visible client outside this mode.

## Presentation per seat

Bind presentation once when creating a context. The visible client and
replay use the table's sounds, animation callbacks and timing. An isolated
context starts with silent presentation. A page-wide mute flag would also
affect the player while the two socket queues run concurrently.

Handlers apply state, publish prompts and clean up their own scope even
when presentation is silent. Use the context's presentation methods for
effects and its lazy runner for a sequence of UI work. Return or await the
result when subsequent packets depend on the animation. A hand shuffle
commits new identities when cards are covered on screen and immediately
on a silent seat. Cancellation still invalidates that commit.

Verify simultaneous host and guest damage, a shuffled guest hand and the
next legal decision in Chrome. Check host animation, cancellation and the
replay path independently. No packet, permission or replay format changes.

## Verification

Exercise Koishi with two clients in one tab first. Check both perspectives,
deck bytes, independent deadlines and packet order. Compare UI and CDP
edits and a single confirmation of picks 3, undo, 2, 1. Test revoked and
late requests, seat changes, rejection, disconnect and result delivery.
Replay only the host recording. Run type, lint, build, unit, Agent and
Chrome suites including ordinary bot and training sessions.

## Invitation and play

In **Match → Single Player → My Harness**, select a saved local deck or a
confirmed personal cloud deck. The two seats may use the same list.

The server menu uses the same named-room presets as Custom Room. Koishi
is the default. Pre-release, 408 and 1103 use their configured endpoints,
including the 1103 path. For a custom server, enter a host and port or a
full `wss://` address. The input is local to this dialog. Both sockets use
the same normalized address captured on invitation. The server must
support named, checked, shuffled single games and two guest connections.
MyCard matchmaking and authenticated private rooms have separate login
and pairing flows. For local testing on 1103, open Neos at an
[accepted origin](1103-environment.md), such as `http://127.0.0.1:4173`.

After inviting, copy the prompt beside the waiting status and give it to
the local agent. The prompt identifies the pending invitation and tells
the agent how to read the guest API guide. It omits deck contents, server
address and session credentials. A copied prompt is for one invitation
only. Verify its ID before creation. Invitations expire ten minutes after
the player clicks Invite. Copying the prompt leaves the deadline unchanged.
Changing account, cancelling, leaving or refreshing revokes the invitation
immediately. On acceptance the 60-second heartbeat timer takes over.

Test that both sockets target the chosen server, invalid addresses block
invitation, cancellation invalidates old prompts and clipboard errors
leave the invitation usable.

Use the same page's main world through CDP with `Runtime.evaluate`,
`awaitPromise: true` and `returnByValue: true`. Keep the session ID in the
client. Set `expectedId` to the invitation ID in the copied prompt.

```js
const api = window.neosAgent.opponent;
const invitation = api.pending();
if (!invitation || invitation.inviteId !== expectedId) throw Error("Wrong invitation");
const session = api.create(expectedId);
if (!session) throw Error("Invitation no longer available");
const { sessionId } = session;
const timer = setInterval(() => api.heartbeat(sessionId), 10000);
try {
  for (;;) {
    const step = await api.waitForAction(sessionId);
    if (!step) return;
    if (step.action === "duel") break;
    const answer = { ready: [], chooseHand: ["rock"], chooseTurn: ["first"] };
    const receipt = api[step.action](sessionId, step.requestId, ...answer[step.action]);
    if (receipt !== "submitted") return;
  }
  let after;
  for (;;) {
    const d = await api.waitForDecision(sessionId, after);
    if (!d) break;
    const actionId = await chooseOne(d);
    if (api.act(sessionId, {requestId: d.requestId, revision: d.revision, actionId}) !== "submitted") break;
    after = d.requestId;
  }
  console.log(api.status(sessionId));
} finally {
  clearInterval(timer);
  api.stop(sessionId);
}
```

Wrap the example in an async function. Supply `chooseOne` from your own
Harness. Run the heartbeat independently of model inference. A 60-second
gap closes the guest. Never retry an uncertain response. Read the
[API reference](../src/ui/Agent/guide.md) for declaration search, decision
labels and failure handling. The player clicks Ready and Start and operates
all human prompts. Either party can stop the guest. During play the host
keeps the table and can exit or receive the server result. A disconnect
alone supplies no winner.

## Implementation and limits

- `OpponentMatch` creates the normal UI connection first and a separate
  registered guest after room, host and seat confirmation. The random
  room code and matching player names are consistency checks.
  Room list privacy and authentication of other players are not guaranteed.
  Both peers must report matching checked, shuffled single-game rules.
- `roomActions` binds the seat, stage, choice generation and connection.
  Both CDP adapters and the waiting room call its eligibility and submission
  functions. Each seat uses a separate pending-send set. An accepted local
  send is distinct from the server's ready notification.
- Each Context has its own stores and DuelScope. `captureRequest` guards
  async work. Commands, phases and exact card actions validate through
  ActiveActionProcess. A temporary play setting requests available chains.
  CardSelectionProcess owns preselection, legality, toggles and ordered
  confirmation. At capacity both interfaces only allow removal in a
  multi-pick. Changing readiness retires an outstanding start and the
  host must wait for the server to acknowledge a cancellation. A fresh
  server readiness cycle grants a new request ID. A reversal of the
  visible client's own Ready still ends a legacy takeover, so that the
  player decides whether to upload the deck again. The successful upload
  is recorded in the shared action even when CDP prepared the deck.
  Switching decks on takeover prevents Start until confirmed again.
  Placement, declaration, counter and dialog handlers bind
  to the same request regardless of presentation. Only the UI scope has
  React consumers, manual takeover, global feedback and recording.
- `socketOwner` resolves the original connection at receipt and send.
  A detached socket cannot mutate a replacement. The guest never writes
  the stored side deck or the host playback stream. The public API hides
  unconfirmed opponent identities across the board, effect questions,
  sort labels and selection candidates. Materials inherit visibility
  from the card holding them. Explicit reveals last for the prompt.
  For up to three cards the animation has no confirmation step. The
  next decision includes the disclosed codes once, without consulting
  stored deck identities. A zero code stays unknown.
  A full CDP debugger has access to the
  host page. Use trusted software on a loopback port.

For a reproducible comparison run `npm run test:e2e -- --project=chrome tests/e2e/harness-opponent.spec.ts`.
The deterministic server fixtures use actual Chrome and CDP. For the live
room run `npm run test:e2e:live -- tests/e2e/live/harness-opponent.spec.ts`.
This opens a Koishi game with two test decks, plays through a phase change,
surrenders the human seat and checks the downloaded replay in the player.
