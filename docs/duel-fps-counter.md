# Page frame rate during duels

A player trying to reproduce a stutter needs to see when it happens relative to
a draw, summon or chain. In the lobby, open **System Settings → Duel → Show
frame rate** before entering a duel. The preference is off by default. The
existing duel settings merge and persistence code supplies the default for old
profiles and remembers the choice across visits.

## Display and sampling

The shared duel life panel reserves space for one non-interactive FPS readout in
the upper left. It stays outside the card plane and the action toolbar. The same
setting applies to live play, spectating, training and replay, including when
playback is paused. It measures the local page. Neither server timing nor the
replay speed determines the number.

On short desktop windows, a player hint and the FPS readout can put the bottom
of the panel below the card inspector's usual top edge. When the counter is
present the inspector uses the existing measured opponent panel height to
reserve space for both rows. Touch layouts retain their own measured docks.

While enabled, one component counts intervals between animation frame callbacks
over successive windows of at least 500 ms. The first timestamp establishes a
baseline. Each result is the rounded interval count divided by actual elapsed
seconds. A long foreground frame contributes its full delay. This estimates
browser callback cadence and cannot measure individual GPU presentations. The
display starts with a dash and can update only when the browser runs callbacks
again after a stall.

Only the counter owns sample state. No per-frame store writes, packet handling
changes or replay checkpoints are needed. Hiding the document cancels the frame
request and discards the sample. Showing it starts a fresh window. Disabling the
setting, leaving the board or replacing a session unmounts the counter and
removes its listener and outstanding request.

## Verification

- Feed known timestamps to the sampler, including fast refresh, a long interval
  and recovery. Check rounding and the first window boundary.
- In Chrome, toggle the preference through the lobby and enter a replay.
  Inspect the pending frame requests when hidden, restored, disabled and after
  leaving. Check a single readout on re-entry and exercise touch layouts.
- In a live AI duel, observe the display while waiting and summoning. Select a
  material, confirm and check the final monster. Compare a foreground Chrome
  performance trace and the readout before, during and after repeated long tasks
  relative to the machine's own baseline.
