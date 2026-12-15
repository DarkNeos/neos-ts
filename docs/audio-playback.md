# Lobby music and duel sounds

## Symptoms and ownership

With the default settings, turning on music in the lobby produced no audio
request. The route loader reported the menu scene, but the environment switch
discarded it. Even after selecting a scene, switching music off during a slow
download only suspended its context. The late track could then register a click
listener and resume when the player enabled sound effects.

The draw and phase handlers already call `playEffect` independently. In Chrome,
replay fixture 1 produced two audible draw buffers with effects alone and none
with effects off. With a draw request still pending, leaving the replay and
disabling effects did allow a late draw to play in the lobby. Keep the event
handlers, their timing and the replay seek guard. Apply setting changes to
pending and active sounds in the audio manager.

## Playback rules

- Route loaders and duel events report scenes. Record the initial scene and
  keep it current while music is off. While playing, change playlists only for
  a different scene with environment switching enabled. A one-track result
  playlist can repeat its only track. Seeking triggers no sounds or changes
  to the playlist.
- Use the persisted music switch and volume on startup and when settings
  change. Enabling music starts the selected playlist. Adjusting its gain
  leaves the current track running.
- Each track owns its Web Audio context. Close it on disable or replacement.
  A stale load, decode, user gesture or end event must never start a track or
  advance a newer playlist. An active context can resume on interaction after
  refresh, including when the interaction precedes decoding.
- Track each effect from creation until its context closes, including failures.
  Apply gain changes to this set and close all of them when disabling effects.
  Re-enabling effects cannot revive the previous sounds. Music has its own
  context and gain. No new assets, storage keys or protocol messages are needed.

## Verification

Exercise cancellation during decoding and gesture handling in Node. In Chrome,
use the lobby audio settings, check music with environment switching off,
change volume, reload and interact, then disable during a delayed download.
Import `tests/e2e/fixtures/replays/1/replay.yrp3d` at normal speed with effects
on and off. Verify both five-card hands and both draw sounds before the first
phase. Hold back a draw response, leave the replay without reloading, disable
effects and release the response. Only newly enabled music should play. Check both
channels together in a live AI duel. Measure the signal after gain, including
muted playback, and compare the replay board against its existing checkpoints.
