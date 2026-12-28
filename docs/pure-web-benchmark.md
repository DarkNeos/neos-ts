# Measuring the desktop web client

Compare two independent production builds at the player boundary. Main and the
pinned pure-web branch diverged, so this experiment measures their combined
differences. It cannot isolate a renderer change. No game code, fixture
expectations or renderer preferences change.

## Controls and observations

- Launch installed Chrome on one host with a fixed viewport and a new context
  per trial. Record the GPU backend and the board surface that actually appears.
  Keep animation enabled at the same speed. Alternate build order between pairs.
  Warm up both, then keep at least five complete pairs. Keep failures separate.
- Freeze the remote card resources on loopback. Preserve HTTP caching. Compare
  a first visit to /match with a second navigation in the same context. Check
  that the lobby controls can be used and count received bytes to that point.
- Enter the editor through the lobby. Time input to the expected visible card,
  check the last query after a burst, and report first and later searches
  separately. Start from a returning editor's tour preference.
- Drive the room handshake and choices with controlled protocol messages. Check
  identities, options and outgoing response bytes. Measure local feedback
  separately from transport or server time.
- Upload fixture 1 from the lobby, check the opening hands and controls, and
  follow continuous playback through draws, moves and a chain. Compare visible
  state, life, animation timing, frame gaps and main-thread blocking. A browser
  paint opportunity is a proxy for presentation. It cannot measure physical
  input or dropped compositor frames.
- Retain raw observations with the environment and sampling boundaries. Report
  paired variability and avoid directional claims where differences overlap
  noise. Exercise the aggregation math independently of the browser.

## Reproduction

Use Node 24, Google Chrome, OpenSSL, Bash, curl and shasum. Run from this
checkout after `npm run fields:init` and `npm ci`. Two separate clones under
a fresh directory keep production configuration and generated files isolated.
Only the test runner comes from this branch. The game runs at the pinned SHAs.

```bash
set -e
bench=$(mktemp -d)
echo "$bench"
git clone https://github.com/DarkNeos/neos-ts.git "$bench/main"
git clone https://github.com/hexzhou/neos-ts.git "$bench/parity"
git -C "$bench/main" checkout --detach 251ad138fe6b28a5900977b15ace75c1d75735c7
git -C "$bench/parity" checkout --detach 614b095c6685abc7f75d6a52bb6262e540f5f9ed
for variant in main parity; do
  (cd "$bench/$variant"
   npm run fields:init
   npm ci
   cp neos.config.prod.json neos.config.json
   npm run build:prod)
done
bash scripts/pure-web/freeze.sh "$bench/assets"
node --test scripts/pure-web/*.test.mjs
for scenario in replay editor choices; do
  node scripts/pure-web/run.mjs "$bench" "$scenario"
done
node scripts/pure-web/stats.mjs "$bench/raw" > "$bench/summary.json"
```

The CDN changes over time. If hashes differ, use the retained assets directory
from this run and verify it with `freeze.sh` before comparing to these numbers.
The runner maps upstream names to temporary loopback servers only in its own
Chrome instance. It pins a short-lived local certificate, preserves the two
production request paths including ranges and the candidate's CDN proxy, and
returns an empty cloud deck list. There is no traffic shaping or compression.
External icon and font hosts are offline. No OS trust settings are changed.

Pair zero captures screenshots and warms up the process. Each measured build
gets a fresh browser context per scenario and pair. Warm visits open a new page
in that context. A failure stops the run and saves a separate file. To resume
after diagnosing a failure in pair 3, use `node scripts/pure-web/run.mjs
"$bench" editor 7 4` for pairs 4 through 7 of that scenario. Each new Chrome
process prewarms both builds. A resumed run writes its warmup records under
a separate prefix and keeps the original screenshots. Use a fresh directory
if changing a measurement. Only complete pairs enter the statistics.

## Boundaries

- Lobby time ends after the entrance overlay leaves, matching is enabled and
  replay and editor links pass center hit tests. Resource Timing counts completed
  page resources, including Chrome's header estimate. The server's independent
  body count includes worker traffic through the readiness sample. Timestamp
  the ready frame and capture its completed entries together. Use aligned
  epoch timestamps to cut off server response finishes and omit HEAD bodies.
  Each request keeps its original trial's log even when it finishes late.
- The editor measurement waits for the result grid and route transition.
  Search starts at the input event and includes Enter. Check the first result
  image, result count, leading codes and the sole final result after three
  quick submissions. The timed card must have a complete, visible image whose
  current WebP path matches the expected ID. An unidentifiable thumbnail
  fails the measurement.
- Selection feedback starts at click and ends one animation frame after the
  selected flag or restored modal option has visible geometry. Check both
  viewport axes, opacity and CSS visibility, and bound the wait even if an
  expected input event never fires. This covers
  client-side reopening of a minimized pile picker. The separate initial
  server prompt and response are checked for correctness only.
- Replay starts at the import confirmation click. Record 4 waits for all
  five moves of the second draw. On the first frame at or beyond record 5
  require two five-card hands and a visible, enabled toggle passing a center
  hit test. Reject a missed opening before the new turn at record 11. Hands are intentionally
  hidden in this fixture. Compare the first frame at or after records 3 and
  114 for continuous playback. Sample the two draws (3 to 5), first move
  (56 to 57) and second chain link (86 to 87). Check fixture snapshots 2 and
  9 for cards, positions and LP, plus the visible chain link numbers at
  exactly records 47, 78 and 86. Ignore hidden and off-screen markers.
  Reject missing controls during the measured segment.
  Reject action spans whose initial record was missed or whose start and
  end are indistinguishable in the frame trace.
- Use nearest-rank P95/P99. For repeated inputs pool the equally sized rounds,
  retaining per-round statistics. For frames take each run's percentile and
  report the median across runs. Count long tasks starting in the segment and
  sum time beyond 50 ms per task. Timing observers and DOM reads incur some
  overhead. Check the screenshots alongside the timing data.
