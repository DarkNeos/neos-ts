# When do live duel faces become readable?

**Decision.** Keep the browser image cache. Test a small, optional waiting-room
queue for cold images before considering a rollout. A second persistent store
would do little for a player who already saw these faces in Chrome. This study
changes no client behavior.

## Where the time goes

In one live cold start the server supplied all five codes at once. The client
began all five image requests **1,010 ms later**. The slowest response finished
at 1,785 ms, its decode promise resolved at 1,787 ms and all five faces matched
their settled hand positions at 1,836 ms. The preceding frame at 1,786 ms
still had an empty slot.

- [Match](../src/ui/Match/index.tsx) previews the first four distinct codes
  (Extra Deck before Main Deck). In this fixture those were all Extra Deck
  cards. A four-type deck with no Extra Deck can mask cold hand loads.
- The [connection queue](../src/service/onSocketMessage.ts) awaits each
  handler. [Start](../src/service/duel/start.ts) creates unknown cards and
  holds dispatch for the configured 1,000 ms while the UI initializes.
  [Draw](../src/service/duel/draw.ts) then assigns known codes, changes zones
  and staggers movement by 60 ms per additional card at default speed.
- [PlayMat](../src/ui/Duel/PlayMat/Card/index.tsx) mounts the face through
  [YgoCard](../src/ui/Shared/YgoCard/index.tsx). It already uses eager loading
  and asynchronous decoding. [getCardImgUrl](../src/api/cards.ts) selects the
  back, release WebP or prerelease JPG. The card database in IndexedDB is
  separate from the art.

For the same five codes after restarting Chrome, requests began at 1,010 ms,
all five disk reads finished by 1,011 ms and decoding finished by 1,021 ms.
The last card still took until 1,477 ms to settle. A faster cache cannot
remove the startup hold or the deal animation.

## Live results

Two separate players ran in isolated Chrome profiles on Koishi on
2026-12-15. Each row is one game. All times are milliseconds. Join runs
from clicking Join to seeing the selected deck in the waiting room.
Wait runs from that point to the first /duel DOM update. Action runs from that
update until the live helper observed the phase control enabled, including
polling and logging overhead. Hand starts at receipt of the opening draw.
Board measures the same five settled faces from /duel. New and Repeat
start at the next draw packet. Bytes cover the first player's card images.

| Run           |  Join |  Wait | Action |  Hand | Board |   New | Repeat |   Bytes |
| ------------- | ----: | ----: | -----: | ----: | ----: | ----: | -----: | ------: |
| stock-cold    |   621 | 2,550 |  4,004 | 1,836 | 1,789 |   745 |    528 | 581,374 |
| warm-cold     |   426 | 2,111 |  3,953 | 1,295 | 1,437 |   489 |    539 | 880,253 |
| stock-same    |   347 | 2,112 |  3,982 | 1,449 | 1,452 |   476 |    526 |       0 |
| warm-same     |   406 | 2,005 |  3,941 | 1,454 | 1,462 |   459 |    509 |       0 |
| stock-restart |   540 | 2,155 |  3,981 | 1,477 | 1,435 |   500 |    550 |       0 |
| warm-restart  |   406 | 2,106 |  3,963 | 1,520 | 1,480 |   460 |    526 |       0 |
| std-cold      |   477 | 2,060 |  3,981 | 1,771 | 1,795 |   560 |    510 | 581,374 |
| extra-cold    |   512 | 2,357 |  3,990 | 1,507 | 1,461 |   466 |    532 | 880,253 |
| slow-cold     |   401 | 2,132 |  3,965 | 3,730 | 3,678 | 1,160 |    561 | 581,374 |
| ahead-cold    |   598 | 2,359 |  4,085 | 1,484 | 1,424 | 1,033 |    533 | 581,374 |
| slow2-cold    |   428 | 2,181 |  3,994 | 3,731 | 3,688 | 1,080 |    530 | 581,374 |
| ahead2-cold   | 1,321 | 2,470 |  3,978 | 1,984 | 1,994 | 1,149 |    533 | 581,374 |
| miss-cold     |   363 | 2,168 |  3,991 | 3,670 | 3,632 | 1,130 |    530 | 792,809 |

- **Previously seen cards.** On the stock client the second game in the
  same document and the game after a full restart had 8/8 and 11/11 CDP
  disk hits respectively. Other image uses generated no new request.
  Compared with the first game, the hand settled 337 and 354 ms sooner
  from /duel. Adding speculation changed that warm time by +10 and +45 ms,
  within the 50 ms spacing of these hand samples.
- **Ordinary connection.** Pair stock with warm and std with extra.
  Waiting-room speculation cut cold Board time by 352 and 334 ms and New
  by 256 and 94 ms. In each trial it fetched all 12 distinct Main Deck
  faces. Six unused URLs added 298,879 network bytes (294,286 bytes of
  compressed image bodies). Total unique art bodies rose from 572,922
  to 867,208 bytes. There was no additional application-managed storage.
- **Slow images.** Pair slow with ahead and slow2 with ahead2. Five and
  four correct starts cut Board time by 2,254 and 1,694 ms. All the
  speculative URLs were used. Neither queue reached the sixth distinct
  face. Its later draw changed by −127 and +69 ms, with no consistent
  benefit. In miss, moving the first six distinct codes to the end of
  the queue kept the actual draw order identical but wasted four requests
  (211,435 network bytes, 208,364 body bytes). Board was within 56 ms of
  both slow controls. The favorable saved order is a best case.
- **Playing and revealing.** In stock-cold the repeated Elf decoded 227 ms
  after the second draw with no new request. The new face first requested
  at 226 ms took until 669 ms to finish and 672 ms to decode. Moving the
  Elf to the field reused the face and settled at 394 ms. The opponent's
  set card stayed at code zero. Its URL first appeared 4 ms after public
  disclosure, decoded at 295 ms and was readable by the 398 ms sample.
  The unobstructed field match came much later (1,248 ms). No run
  requested that face on the measured client before disclosure.
- **Entry.** Speculation started only after joining. Choosing first to
  /duel took 421–738 ms for cold controls and 473–722 ms with aligned
  speculation. Across all games Action ranged from 3,941 to 4,085 ms.
  These small samples cannot isolate network and server jitter or rule
  out contention. The first stock and warm draw packets arrived 5 and
  190 ms after MSG_START respectively. Use Board for player comparisons
  so that differences in packet timing do not inflate the apparent gain.

The [per-card observations](duel-card-loading.csv) use milliseconds since
navigation for packet_ms. DOM, request, finish, decoded, settled and public
sample times are relative to that packet. Preload start and load completion
are relative to the opening draw, even for later cards. Negative times
indicate advance work. Empty request fields mean no separate demand
request. The byte and disk columns describe that demand request alone.
The run table includes preview and speculative traffic as well.

## Reproducing the experiment

Use revision `aaf024e249c90be45a6b35510b02b19096923cb3`, Node 24.15.0,
Chrome 159.0.8154.59, a 1280 × 713 viewport, Chinese resources and default
animations. Run `npm run fields:init`, `npm ci`, `npm run build` and
`npm run preview -- --host 127.0.0.1 --port 15175 --strictPort`. The preview
uses production card URLs at `https://cdn02.moecube.com:444/images/ygopro-images-zh-CN/`.
Keep HTTP caching enabled. Use fresh, disposable Chrome profiles for each pair
of players. Never seed a personal profile.

1. Use [the live helpers](../tests/e2e/helpers/live.ts) to install one local
   deck per player before opening `/match`. The seed handler is removed before
   navigation. No HTTP interception or cache disabling during play.
   Use these Main Deck codes in order, then the four Extra Deck codes.
   Both Side Decks are empty. The second browser uses twelve copies of
   72302403 and no Extra Deck.

   ```text
   55144522 15025844 83968380 81439173 83764719 89631139 15025844
   46986414 24094653 21844576 58932615 65367484 43422537 15025844
   #extra
   98978921 84013237 44508094 35809262
   ```

2. Open a private Koishi custom room with `NS,NC,TIME0#<unique suffix>`.
   Wait for the card database before clicking Join. Join from the second
   browser, ready both seats and start. Choose paper against rock. Choose
   first no earlier than 1,600 ms after the selected deck appears in the
   waiting room. Keep both chain settings on ignore. No step waits for
   speculative loads.
3. Confirm the first five cards. Activate Pot of Greed (55144522) in slot 2.
   Draw Blue-Eyes White Dragon (89631139) and a second Mystical Elf
   (15025844). Summon an Elf to slot 2 and pass. Have the second player set
   Swords of Revealing Light (72302403) in slot 2, then activate it. Check
   the first player's view for a back, code 0 and no request before the reveal.
   Surrender, decline saving and rejoin from the same document with a new
   room and names. Close Chrome, reopen the same profiles and repeat.
4. For the experimental arm only, when the selected deck appears on
   `/waitroom`, run two low-priority `new Image()` workers over distinct Main
   Deck URLs in saved order. Advance on load or error. Stop taking work on
   route exit. The probe uses the fixture's known Chinese WebPs and no
   server draw information. Compare fresh profiles. For slow runs apply
   CDP `Network.emulateNetworkConditionsByRule` to the image prefix only
   with 300 ms latency and 100,000 bytes/s in each direction. The WebSocket,
   app and database remain unthrottled.

### Reading the measurements

Use the first player's WebSocket message event for each known MSG_DRAW,
MSG_MOVE or public MSG_POS_CHANGE as zero. Split length-prefixed packets.
Record the first matching card image in the DOM via MutationObserver, then
its `decode()` resolution. This probes decode readiness and can encourage
decoding. It does not measure CPU time or the exact store mutation.
Use Resource Timing `startTime` and `responseEnd` on the same monotonic
clock as the page events. Match each URL in start order to CDP Network
events for `fromDiskCache` and loadingFinished `encodedDataLength`.
Check a one-to-one match and compare the durations before rounding.
Count every numbered release image from Match through the public reveal,
including previews, duplicate requests and speculation. Exclude the second
browser, backs and unrelated assets. A reused image can have no new CDP
request. Zero network bytes alone do not identify a disk hit.

Capture JPEG frames at quality 88 with CDP Page screencast, keeping samples
at least 40 ms apart. Compare the inner artwork (21–79% across and 26–64%
down each settled card rectangle) to the same stage's reference screenshot.
After decode, use the first of two consecutive samples with mean absolute RGB error below
16 out of 255 for each target. Require all five simultaneously for the hand.
This is a conservative, sample-limited measure of readability at rest.
A moving face can be recognized earlier. For the public flip the chain
marker covers the final position, so inspect an earlier sample separately
at or after both 215 ms and decode plus 55 ms. Keep the first clear stable
frame as a separate metric.

Frame and Action timestamps use wall time minus `performance.timeOrigin`.
The largest observed offset between wall and page request clocks was
about 22 ms. Treat those two measures as estimates subject to clock skew
as well as sampling or polling. Small differences are inconclusive.

The AI pilot, failed joins and recordings clipped by the browser window were
excluded. Sampling frames and observing decoding can affect timing. This
study covers a small no-shuffle deck on desktop Chrome. Mobile devices, real
shuffle distributions, other locales and prerelease images remain unmeasured.

## Would a second cache help?

In two isolated Chrome profiles on the preview origin, request the six distinct
Main Deck faces seen above in parallel. Restart Chrome between steps. All six
sampled URLs returned `Cache-Control: max-age=315360000`. This is the observed
policy for these URLs, with no guarantee of retention. Their WebP bodies total
268,596 bytes. Use `new Image()` and await all six decodes for native reads.
For the second copy, fetch with CORS, put a clone of each successful response
in Cache Storage, decode via Blob URLs and revoke them. Use the same Blob path
for cache matches. Only here, in the two isolated profiles,
clear Chrome's HTTP cache via CDP once to simulate losing that layer.

| Step                                     | Batch through last decode, ms (two runs) | Network bytes per run |
| ---------------------------------------- | ---------------------------------------: | --------------------: |
| Native cold                              |                            2,242 / 2,944 |               273,162 |
| Native disk                              |                                  32 / 16 |                     0 |
| Populate Cache Storage after native load |                              2,384 / 790 |                 5,429 |
| Cache Storage hit                        |                                  50 / 21 |                     0 |
| Cache Storage after clearing HTTP cache  |                                  55 / 18 |                     0 |
| Native after clearing HTTP cache         |                            3,049 / 1,902 |               273,162 |

The second run's Network extra-info showed six wire 304s on the copy step,
even though Chrome exposed successful cached responses to fetch. This is
the cost of a separate CORS pass in this experiment. Writing during the
original fetch could avoid it. The additional storage estimate was 282,880
bytes per profile (`navigator.storage.estimate().usageDetails.caches`).
The browser's HTTP cache footprint is unknown. Payload sizes exclude
metadata and decoded surfaces. A second store saved about 1.88–2.99 s per
batch only after forced HTTP cache loss here. It offered no measured
improvement on a normal restart. These are isolated read costs. There is
no measured in-game gain or join-time result for a persistent client.
IndexedDB was not benchmarked.

If ordinary eviction later proves frequent, key entries by the full resolved
URL and artwork revision. Chinese uses zh-CN, English and Portuguese use
en-US. Prerelease JPGs have a separate path. A database revision alone does
not establish freshness for art replaced at the same URL. Prefer versioned
URLs from the publisher. Otherwise expire entries and revalidate against
ETag or Last-Modified. Use a byte budget, evict least recently used entries
first, and stop writing on quota errors. Treat absent, stale, unreadable or
undecodable entries as misses. Discard bad copies, release object URLs and
fall back once to the original image path without delaying room actions.

## Smallest follow-up

- Add a cancellable, low-priority image queue beside the selected deck effect
  in [WaitRoom](../src/ui/WaitRoom/index.tsx). Only start after the player's
  seat and selection are confirmed. Use positive Main Deck codes from the
  player's selection and deduplicate the final URLs with getCardImgUrl.
  Exclude Side Decks, spectators, training, opponents and every unknown code.
  Do not inspect the server's deck order or replay records.
- Start with two workers and cap the trial at five distinct URLs per room. Measure coverage on
  shuffled decks before expanding this proposed cap. The measured queue
  had no such cap. Skip speculation when saving data.
  Stop scheduling on deck, locale, seat or session changes, unmount and duel
  entry. Ignore late completions from the previous queue and allow normal
  eager images to reuse in-flight requests. Never await this work in
  connectSrvpro, deck upload, ready, start or packet handling.
- Leave the default guard, draw animation, YgoCard, protocol, shared replay
  path and persistence unchanged. Investigate replacing the startup timer
  with an explicit board-ready signal separately. That needs live AI,
  reconnect and replay-seek tests for early packets and abandoned sessions.
- Validate a follow-up with duplicate URLs, language and deck changes,
  cancellation, failed loads, short waits and mobile data constraints.
  Recheck cold and warm time to readable hand, time to first action and
  extra bytes with ordinary shuffled decks. Stop if cold gains depend on
  knowing the opening order or contention delays visible requests.
