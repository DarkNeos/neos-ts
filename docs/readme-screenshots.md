# The project homepage and its duel footage

The two READMEs follow the same route as a new player. The first screen links to the client, the first-duel instructions use the lobby's translated control names, and the footage shows what happens on the field. Each language links directly to the other so the reader stays on the same revision.

## What the architecture diagram follows

The diagram follows a draw from either input to the same field. A live server sends a WebSocket frame. A YRP or YRP2 replay runs the recorded decisions through the browser's WASM engine to produce YRP3D records. A YRP3D file already contains those records. The [socket middleware](../src/middleware/socket.ts) wraps the replay records as game packets, and the [session loop](../src/service/executor.ts) delivers events from either stream to [handleSocketMessage](../src/service/onSocketMessage.ts).

The [game dispatcher](../src/service/duel/gameMsg.ts) selects the [draw handler](../src/service/duel/draw.ts), which moves the drawn card from the Deck to the hand in the card store. The [React mat](../src/ui/Duel/PlayMat/Mat/index.tsx) reads that store. Replay controls govern when the next message runs. The README keeps deck preparation alongside this diagram because the editor and MDPro service operate before a player sends a deck to the room.

To check a revision, compare the media targets in each README with its parent, including badge sources and the linked QQ image. Open both rendered files on GitHub, switch languages in both directions, inspect the diagram, load the full-size stills, and play and seek the recording. Use the same revision for the GitHub preview and the source links.

## Recording

The English and Simplified Chinese READMEs share one GitHub-hosted recording and two stills. Place the video attachment URL on its own line so GitHub renders a player. The MP4 contains the full recording at its original 3012 × 1690 resolution, encoded in H.264 at 30 fps.

## Capture the two stills

Start Neos with the pinned field artwork and card databases loaded. In the duel lobby, open the replay dialog and load [replay fixture 2](../tests/e2e/fixtures/replays/2/replay.yrp3d). These frames were rendered by Chrome from commit `560dd766` in a 1440 × 900 viewport with a device pixel ratio of 3. Each WebP is 4320 × 2700 pixels.

| Frame | Replay message (zero-based) | What to capture |
| --- | --- | --- |
| Full field | 1861 | Close card details. The face-down card is in the center of the upper back row, with both players’ zones visible. |
| Special Summon | 291 → 292 | Open Blue-Eyes White Dragon’s details, set replay speed to 0.5× and advance once. Capture the ring around the monster as it appears. |

Wait for card artwork to load before taking either screenshot. Keep the two image paths relative in both READMEs. On the GitHub branch, play and seek through the recording, open each screenshot at full size, and follow the language switch to check the other page.
