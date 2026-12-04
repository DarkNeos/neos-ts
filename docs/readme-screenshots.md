# Capturing the README gallery

The two READMEs introduce the same client to English and Simplified Chinese readers. Both start the gallery in the duel lobby, where a new player can choose a mode or open the deck editor. The four following images come from replay playback on the duel board.

## Updating the captures

Start the client from the current main branch with the pinned field artwork and card databases loaded. Open the lobby and capture its primary actions. Use the lobby's replay dialog to load a recorded duel. Choose a chain with multiple numbered links, a board with a clearly visible set card, an activated Field Spell and a monster entering the field. Include both players' zones in at least one frame.

Store the captures in `screenshots/` and reference the same files with relative Markdown links in both languages. Open each README on the PR branch and follow the language switch. Check the image order, the legibility of the board at full size and the correspondence between each caption and its frame.

## Gallery frames

The README gallery was captured in Chrome at 1440 × 900 from commit `560dd766`. Replay numbers refer to the directories in [the replay fixtures](../tests/e2e/fixtures/replays). The message indices are zero-based.

| Capture | Route or replay position | Cue to look for |
| --- | --- | --- |
| Lobby | `/match`, with the Drytron starter deck selected | Both queues and the replay entry are visible. |
| Chain | Replay 1, message 89 | The field and the chain list show links 1 and 2. |
| Set card | Replay 2, message 1861 | One card is face-down at the center of the upper back row. |
| Field Spell | Replay 2, message 260 | Open Mausoleum of White in the lower Field Zone to see its name and effects. |
| Special Summon | Replay 2, advance from message 291 to 292 at 0.5× speed | Open Blue-Eyes White Dragon’s details before advancing, then capture the summon ring. |
