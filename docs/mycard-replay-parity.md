# Finding the first disagreement in a YRP2 replay

On mock sample `00135.yrp`, the MyCard desktop replay client and Neos consumed all 39 responses. All 121 core messages (24 opcodes) matched in order, response cursor, length and bytes. The final message was another idle-command prompt with no response left. Neither client received a win message. This is one end-to-end comparison. The corpus counts below measure file parsing. All supplied samples are mock-generated.

## Versions and resources

| Input | Version used |
| --- | --- |
| MyCard YGOPro | Instrumented Linux arm64 source build of tag `1.036.2-20`, commit `b2aaeaf943e2de6dd7d0a61f09599eb1e6a8f7c1`, protocol `0x1362`. GitLab maps the release tag to this exact commit. |
| MyCard core | The tag's `moecube/ygopro-core` submodule at `ba5fb41c07d1141d610e2f852d634a9cd45303ca`. Linked with Debian Lua C++ 5.4.7. MyCard Irrlicht `59ac4e49c345cb549068e243c45e8a53d6c44d94`; Xvfb displayed the client. |
| Neos | `be6d0989a5a94c2dcc33ee6b729914c84e1e3e9f`, Node 24.15.0 and local Chrome 158.0.8127.108. Lockfile versions include `koishipro-core.js` 1.5.5, `ygopro-yrp-encode` 1.0.8, `ygopro-msg-encode` 1.3.0, `ygopro-yrp3d-encode` 1.0.1, `sql.js` 1.14.2. |
| Neos core | ESM vendor WASM SHA-256 `33c16bcbb6f88ef0e5b22ba0576d76fd6577892aa8cc287962ae9cee68572524`. The package downloads a Koishi WASM artifact. Its exact native source commit was unavailable. |
| Unity cross-check | Public YGOPro2 source `b90f5bbdb0ae60df4060152b94e25a60783040b8`. Source inspection only. The installed build, native plugin and asset revision of any particular community distribution remain unverified. |

The native build used the script archive below in place of the release's `moecube/ygopro-scripts` gitlink (`d9b3e876f8d38cd3793c8e9f2eacf17329fe6470`). This controls resource differences across the two clients. The YRP2 header records the wire version and eight seed words. The body stores the initial LP, hand size, draw count and duel flags immediately after the player names. The recording does not identify the producer build, recording-time Lua or card database. A successful replay establishes compatibility for these inputs. [MyCard release tag](https://code.moenext.com/mycard/ygopro/-/tags/1.036.2-20) · [MyCard replay driver](https://github.com/mycard/ygopro/blob/b2aaeaf943e2de6dd7d0a61f09599eb1e6a8f7c1/gframe/replay_mode.cpp#L53-L220) · [Neos replay engine](../src/api/ocgcore/localReplayEngine.ts)

| Resource snapshot | SHA-256 of downloaded bytes |
| --- | --- |
| [Release SQLite database](https://cdn02.moecube.com:444/ygopro-database/zh-CN/cards.cdb) | `79a6f05c25026ac5c818687a74c6eddd830d3e3af1cf86503d126fa3d1f66d3e` |
| [Prerelease SQLite database](https://cdn02.moecube.com:444/ygopro-super-pre/data/test-release.cdb) | `ab727ead8fe67645207c6cc363ba2448b458cdda573272882ffbde7b9b8dc0fe` |
| [Lua script ZIP](https://cdn02.moecube.com:444/koishipro/script-zip/script.zip) | `e1c2054da859354106861390c94e41419976a44383fbfe86e00339276c32aca6` |

These URLs can change. Keep verified copies for reruns. Neos read the ZIP and both databases through its normal resource loading code. MyCard read the unpacked files in `script/`. Both sides used the same release card data for the selected decks. The handoff preserves the resource snapshots locally. The public results contain only sample fingerprints and protocol-level observations.

## Measured checkpoints

The current Neos parser read 35,198 locally supplied files with 35,198 unique SHA-256 digests and 7,291,006 response records. There were 66 zero-response files. `00828.yrp` (0) and `01233.yrp` (2,365) exercised the parser boundaries. Their full replay paths were outside this experiment. The suggested opening sample `00003.yrp` (`c0aa4f28c7e4c7fa03ad4b9a237200d8a9ec3fb7371891f697c6fd9726f12fca`, 61 responses) produced a missing-card error in the Neos Worker before the first core message.

We selected the first filename in sorted order with 3–100 responses whose decks used only release database IDs absent from the prerelease database. Its SHA-256 is `c08ce6583f99f19d47a9a68cf47685d55ad05683db3900d25f9c8f1538202d59`. Both sides used the original uncompressed YRP2 with flags `0x10`, LP 8000, starting hand 5, draw count 1 and duel flags `0x50000`.

The SHA-256 over the eight little-endian seed words agreed on both sides: `c7008a8def0baf183549fc026c832d6849114448c24fccb1d3c9ec8b4c29549d`.

The **response cursor** is the number of responses already supplied before the message. Core frame numbers start at zero. The hex includes the opcode and the complete payload. Seats are in replay order, with seat 0 at the bottom. LP comes from the native client model and the rendered Neos life elements. Phase comes from the native phase button text and the Neos store after dispatch.

| Core frame | Cursor | Native MSG bytes | Neos MSG bytes | Native / Neos turn and phase | LP by seat, both | Hand counts | Deck counts |
| ---: | ---: | --- | --- | --- | --- | --- | --- |
| 3 | 0 | `29 01 00` | `29 01 00` | Turn 1, draw | 8000 / 8000 | 5 / 5 | 55 / 35 |
| 65 | 18 | `29 02 00` | `29 02 00` | Turn 1, standby | 8000 / 8000 | 3 / 4 | 53 / 34 |
| 68 | 19 | `29 04 00` | `29 04 00` | Turn 1, main 1 | 8000 / 8000 | 3 / 4 | 53 / 34 |
| 86 | 27 | `29 00 02` | `29 00 02` | Turn 1, end | 8000 / 8000 | 2 / 4 | 53 / 34 |
| 90 | 28 | `29 01 00` | `29 01 00` | Turn 2, draw | 8000 / 8000 | 2 / 4 | 53 / 34 |
| 97 | 31 | `29 02 00` | `29 02 00` | Turn 2, standby | 8000 / 8000 | 2 / 5 | 53 / 33 |
| 100 | 32 | `29 04 00` | `29 04 00` | Turn 2, main 1 | 8000 / 8000 | 2 / 5 | 53 / 33 |

At cursor 11, the native and Neos messages both requested `MSG_SELECT_YESNO` from seat 0. The twelfth recorded response was “yes”. Calling the same Neos `sendSelectEffectYnResponse(connection, true)` used by the dialog produced `05 00 01 01 00 00 00` on a capture socket. Removing the two-byte little-endian length and CTOS opcode leaves `01 00 00 00`, exactly the four recorded bytes. This tests one unambiguous encoder operation. Replay itself bypasses interactive selection. [Neos yes/no dialog](../src/ui/Duel/Message/YesNoModal/index.tsx) · [Response encoder](../src/api/ocgcore/ocgHelper.ts)

## Reproducing the comparison

1. Identify the input by SHA-256 and pin the resources above. In MyCard, build the release with its core submodule. Immediately before `create_duel_v2`, record a digest of the eight little-endian u32 seed words. For the non-tag sample both clients insert main/extra decks in recorded order. Check seat, starting LP, hand/draw counts and options before consuming input.
2. Instrument `gframe/replay_mode.cpp`. In the `ReplayAnalyze` loop save the cursor and start pointer before reading the opcode and record the bytes up to the advanced pointer on **all** exits of that iteration, including prompt returns. Increment the cursor only when `ReadNextResponse` succeeds and hands bytes to `set_responseb`. Record end-of-input, win and retry separately. After `DuelClient::ClientAnalyze` in the phase case, read the phase button, turn, both LPs and zone counts. Fast-forward skips animations. It still runs the client's state handlers. [Native message splitting and dispatch](https://github.com/mycard/ygopro/blob/b2aaeaf943e2de6dd7d0a61f09599eb1e6a8f7c1/gframe/replay_mode.cpp#L284-L525) · [Native phase handler](https://github.com/mycard/ygopro/blob/b2aaeaf943e2de6dd7d0a61f09599eb1e6a8f7c1/gframe/duelclient.cpp#L2594-L2638)
3. Open the same file at the Neos lobby replay button in local Chrome. Serve the pinned files as the configured resource responses and capture the successful Worker reply in memory. Inspect the output of `parseYrp3dRecords`. For **this non-tag trace** exclude the wrapper-generated START (4), query updates (6), name record (235) and embedded original (231). Increment the response cursor for each response-taking prompt while recorded responses remain. Seek to the original playback packet index, retaining wrapper/query packets for playback. Wait for dispatch and a rendered frame. Read `matStore.phase.currentPhase`, turn count, life and per-seat zone counts; never publish an omniscient DOM snapshot. [Replay import](../src/service/replayImport.ts) · [Filtering the embedded attachment](../src/api/ocgcore/replay.ts) · [DOM checkpoint helpers](../tests/e2e/helpers/replay.ts)
4. Compare ordered tuples of cursor, opcode, length and payload. For the first differing tuple, include its core index and byte offset in the private report. Then compare state at stable message boundaries. Detect extra and missing tail records explicitly. As a control, change only the observed phase at cursor 19 in a copied state table to standby. The comparator reported its first differing field as `phase` on `00135.yrp`, cursor 19, `MSG_NEW_PHASE 29 04 00`, main 1 (3) → standby (2). The original input and both core traces stay identical.

On the verification host, the handoff includes the reference source diff, pinned resources, browser probe, comparator and runner. From that directory run:

```sh
bash run-local.sh "$MOCK_REPLAYS/00135.yrp"
node inventory.cjs "$MOCK_REPLAYS"
```

For a manual run in an independently prepared checkout, use the instrumented MyCard binary from its resource directory and serve Neos from its own checkout. The browser must use the digest-checked resources above.

```sh
# MyCard resource directory contains cards.cdb, expansions/test-release.cdb and script/.
xvfb-run -a ./ygopro-probe "$MOCK_REPLAYS/00135.yrp"

# In a second shell, from the Neos checkout:
npm ci
npm run fields:init
npm run dev -- --host 127.0.0.1 --port 15171 --strictPort
```

## Attributing a difference

- **Core output.** Split each `get_message` batch by the native replay driver's boundaries. Keep the batch index and byte offset for diagnostics. Compare the flat ordered messages across batches. Missing resources, `MSG_RETRY`, Lua errors, leftover responses at engine termination, or differing prompt options before the same input are reconstruction findings. First isolate core build, bootstrap scripts and card lookup precedence by changing one input at a time. One matching seed and wire version cannot establish matching engines.
- **Messages consumed by the client.** MyCard consumes replay prompts in the driver and forwards field events to `ClientAnalyze`. Its refresh routines can update the field directly from queries. Neos adds records from queries after a process batch and wraps records for the shared dispatcher. Log the origin (core, query, wrapper), cursor, seat, mask and timing. Compare a refresh's state after both sides have applied the same core events. For other modes, classify at the producer; TAG can add a field-info reload with an opcode also used by the core.
- **Client state.** On matching input bytes, compare Neos `splitCoreMessages`, `adaptStoc`, the corresponding handler/store, then the visible DOM. Canonicalize controller relative to seat 0, zone, zero-based sequence, overlay subsequence, position bits, active seat, turn, phase, LP and chain order. Publish identities only for cards visible to the chosen perspective. Compare counts for hands, decks and face-down extra decks. A phase button or board checkpoint confirms those observed fields; byte equality alone cannot confirm a UI transition.
- **Terminal conditions.** Record `MSG_WIN` with its winner and reason when emitted. A pending prompt with no next response means input exhaustion; preserve the final board and leave the outcome unknown. Report processor termination separately and surface an unused response tail. Timeouts and errors are distinct outcomes.
- **Second client.** YGOPro2's `getYRP` reads eight YRP2 seed words, four reserved words, decks and length-prefixed responses. Its raw YRP path invokes `PrecyOcg` to reconstruct a packet collection. Ordinary YRP3D playback reads recorded packets; the alternate omniscient option can rebuild the embedded YRP. For a decoder-only comparison feed a reference-produced YRP3D message sequence, select ordinary playback and capture the public board after `flushPackages`. To compare engines, replay the YRP and record the Unity binary, native plugin, CDB and Lua hashes. Neither Unity execution nor equivalence to a currently distributed Unity binary was measured. [Unity reader and playback branches](https://github.com/lllyasviel/YGOProUnity_V2/blob/b90f5bbdb0ae60df4060152b94e25a60783040b8/Assets/SibylSystem/selectReplay/selectReplay.cs#L437-L493) · [YRP2 header and responses](https://github.com/lllyasviel/YGOProUnity_V2/blob/b90f5bbdb0ae60df4060152b94e25a60783040b8/Assets/SibylSystem/selectReplay/selectReplay.cs#L158-L250)

## Integrating a regression suite

| Proposed work | Acceptance evidence | Estimate for one maintainer |
| --- | --- | --- |
| Capture and freeze native expectations | Versioned trace schema, reference executable and resource hashes, seed digest, reproducible replay of a short fixture, separate terminal reason and negative control | 2–3 days |
| Add PR checks | Greedy selection of short cases that add an observed opcode, prompt kind/response shape, transition or termination mode. Assert core tuples and semantic fields against independently generated expectations. Include an explicit win and an exhausted prompt. | 1–2 days |
| Add offline coverage | Hash-deduplicate inputs, then group by observed opcode/choice/transition signature. Retain the shortest successful representative plus failure, zero-response and long-run examples. Report counts by type, transition, outcome and earliest divergence per sample. Shard by digest and cache by resource manifest. | 1–2 days |
| Add browser assertions | A few reference phase/LP/zone and response examples through the lobby and real controls. Run managed YRP3D cases for deterministic UI seeking. Confirm an injected discrepancy fails at the intended checkpoint. | 1–2 days |

The estimate is 5–9 maintainer-days with the current local build and resources available. Unity packaging and investigation of mismatched historical resources require separate estimates. Keep local input files in a restricted, content-addressed collection; retain the expected output, capture version and a manifest separately. Regenerate expectations only through a pinned reference and review the first changed event. For public CI, generate redistributable synthetic fixtures with a published procedure, then capture independent expectations for those fixtures. The attachments used here stay on the verification host.

Use the existing wire inventory for packet layouts, the codec tests for CTOS/envelope bytes, and managed replay tests for the board. A YRP response stream contains no lobby handshake, room frames, transport lengths or per-seat redactions. Exercise those with the existing handshake tests plus a scripted room or local host capture of both seats and an observer. A player-view test needs independently recorded visibility transitions for face-down, revealed and re-hidden cards. [Wire audit](protocol-audit.md) · [Codec unit tests](../tests/unit/ygopro-codecs.test.ts) · [Worker tests](../tests/e2e/ygopro-codecs.spec.ts) · [Managed replay fixtures](../tests/e2e/fixtures/replays/README.md)
