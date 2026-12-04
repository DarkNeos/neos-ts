# Reproducing the README duel footage

The English and Simplified Chinese READMEs share one GitHub-hosted recording and two stills. Place the video attachment URL on its own line so GitHub renders a player. The MP4 contains the full recording at its original 3012 × 1690 resolution, encoded in H.264 at 30 fps.

## Capture the two stills

Start Neos with the pinned field artwork and card databases loaded. In the duel lobby, open the replay dialog and load [replay fixture 2](../tests/e2e/fixtures/replays/2/replay.yrp3d). These frames were rendered by Chrome from commit `560dd766` in a 1440 × 900 viewport with a device pixel ratio of 3. Each WebP is 4320 × 2700 pixels.

| Frame | Replay message (zero-based) | What to capture |
| --- | --- | --- |
| Full field | 1861 | Close card details. The face-down card is in the center of the upper back row, with both players’ zones visible. |
| Special Summon | 291 → 292 | Open Blue-Eyes White Dragon’s details, set replay speed to 0.5× and advance once. Capture the ring around the monster as it appears. |

Wait for card artwork to load before taking either screenshot. Keep the two image paths relative in both READMEs. On the GitHub branch, play and seek through the recording, open each screenshot at full size, and follow the language switch to check the other page.
