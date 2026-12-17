# Closing a live duel during the final attack

The socket records WIN and DUEL_END synchronously. Dispatch can still be waiting
for battle impact, the returning card or the LP animation. Previously both
receipt and transport failure reset these presentations, and failure published
a disconnect banner even though the result remained queued.

Cancel player questions on result receipt but preserve the attack and LP
timers. Let WIN wait for the card to return before clearing the attack. Keep
the existing ordered dispatcher as the only owner of result presentation.
Track the latest terminal packet per live connection until its result has been
handled. A transport close or error during that window needs no failure UI.
DUEL_END ends the room, while a dismissed game result alone does not excuse
a later disconnect between games. Starting another game clears the marker.
Keep explicit cancellation, dispatch errors, timeouts and unexpected loss
independent of LP. Replay uses the same battle ordering without socket state.

Test reset behavior in Node. Drive editor training in Chrome with controlled
binary frames, closing during battle or damage. Check zero and negative LP,
one result, replay download, discard and premature loss. Exercise existing
session and replay tests for shared behavior.
