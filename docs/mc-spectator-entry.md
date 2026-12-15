# Joining a running MC duel

## Failure and scope

The lobby starts a live connection before React loads the waiting room and
duel routes. On a first visit, the server can deliver the opening before
the board exists. A reported case recorded game start in the lobby and
still had no turn or phase on the duel page 104 seconds later. A live
spectator recording starts with deck updates and two draws before the
first turn. The first hand changed in the browser but the second did not.

The dispatcher waits for each handler in order. The start delay is only
pacing. It cannot guarantee that a card has registered its animation
listeners. Sending a move to an absent card leaves the handler waiting
for an end event that can never arrive. More socket data can be recorded
while the display stays on turn zero.

## Behavior and ownership

Card state belongs to the stores. Use the card component's existing
registration lifetime to decide whether to await a presentation. When
the component is absent, its initial layout reads the current location
on mount. Mounted cards must still finish their own tasks in order.
Cover moves, focus and reveals as well as the existing guarded effects.
Keep packet decoding, recording, player input and replay controls intact.

## Reaching live play

A second live trace contained three games across hundreds of frames.
There was no explicit history boundary. The old display waited on the
first result even though the third game was in progress.

Only the MC watch action creates a SpectatorHistory for its socket.
Receipt still records every packet before presentation. The tracker
remembers the latest game packet and latest pending start by identity.
The dispatcher checks the server's observer role and processes the
backlog accumulated during the normal start delay in order. A later
burst can also require catch-up if another start or two phase boundaries
are pending. This can shorten presentation when live play advances a
whole phase ahead of the display. No time threshold discards messages.

During catch-up the card layer unmounts as it does during replay seeking.
The shared presentation checks suppress effects and waits, including
shuffle animations whose covered-card callbacks must still run. The
last received game packet restores ordinary presentation. Ending a burst
also increments the card layout revision so a batched React render still
positions the cards again, even if it missed the intermediate state.
That layout places the cards directly at their destinations and shows
the current life totals before paint. Later live actions animate normally.
The flag clears on exit or error, and a cancelled dispatcher cannot restore its
old flag after an await. Replay state and playback speed stay independent.

A win with another start queued is historical. Otherwise the result
remains visible and can be saved. If another game arrives while that
dialog is open, the same socket can release its wait. An explicit save
keeps the dialog until the server replay arrives or the existing wait
expires. Only an MC spectator whose next game arrived during the save
gets the recording through the selected game and its server replay.
Other live saves retain the entire recording available at download.

A server replay carries no game number. Associate it with the
most recent result and put it before the following start in the file.
If an earlier game had no decks, leave them absent. Saving or cancelling
lets an already received later result drain even after the socket closes.
An unfinished next game does not override normal disconnect navigation.
The request is scoped to its result and connection so a stale completion
cannot download or dismiss a later result. Normal players,
other rooms and replays keep their result handling.

## Verification

The lobby browser tests hold the lazy duel route past the initial burst,
send another draw before mount and check the rendered hands and turn.
Another case sends a completed game followed by another start, then
checks a live draw, a current result and a later game. Parse the saved
file and the full match after late or missing deck data. Check both save
and cancel after disconnect. Measure actual hand transforms after two
phase boundaries and a draw arrive in a single frame on a mounted board.
Sample the stationary deck and life totals across frames, including
a subsequent live damage animation.
Unit tests cover queue boundaries, repeated
bursts and session isolation. Also compare
fresh and reloaded entry into the same ongoing MC matches, then check
normal live play and replay rendering.
