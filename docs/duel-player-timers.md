# Showing remaining time on the duel board

The shared LifeBar used to render both tracks even in replays. It also filled in
a missing player reading with the room limit. Players could see an empty strip
beside their LP or a full bar for an opponent whose clock had never arrived.

## Display rules

The join handler stores the room limit. A zero limit disables both timers, as
does replay playback, even when a previous reading is present. For other live
rooms, use the larger of the room limit and the highest observed reading as
the scale. A missing room limit still allows a positive server reading to
establish the scale.

Time-limit and reset messages update the board's per-player readings. A value
of -1 means that player has no reading. Only show a timer when the scale is
positive and that player has a reading. Zero seconds on a known scale is a
valid 00:00. The active reading counts down from its timestamp in gold.
When control changes, keep the previous player's frozen reading in blue-grey.

Render the mobile time text and accessible progress bar from the same value.
Omit the entire timer container when hidden so the player flex layout has no
second child or gap. Existing panel observers measure the resulting heights.
Keep message ordering, clock storage, Agent observations and replay data intact.

## Verification

Check display boundaries in unit tests. In Chrome, check both LP panels and
their heights before and after each side syncs, the bar colours and changing
widths as control passes, and suppression during replay and unlimited play.
Exercise replay import and live rooms through the lobby. Check the compact
layout in mobile Safari and verify that hidden timers schedule no ticks.
