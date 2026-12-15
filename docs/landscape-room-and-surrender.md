# Landscape room and surrender controls

A player on a short touch screen must see the room prompt and all three hand
choices at once, including after a tie. During a live duel the same player needs
the diagnostic case, history, chat and surrender controls within the safe area.
The question and both actions must clear the toolbar. Cancelling keeps the duel
open and confirming sends one surrender.

## Ownership and layout

The room's select-hand and turn-order handlers advance the room stage. The
waiting room renders the current prompt, sends the selected value and waits for
the next server message. Keep the choices anchored to the visible start control
when changing stages or scrolling the roster. The turn-order prompt uses the
same space after a win. Align their right edges and let the popover flip
above the prompt when there is too little room below it.

The landscape viewport hook already sizes the right rail from the safe drawable
area. Keep that sizing and the existing touch targets. Allow only the live
player's diagnostic label to wrap within the remaining space. Stretch the buttons to the toolbar's inner height so an
upward menu anchored to surrender clears the padding and border. Both room and
surrender overlays use their intrinsic width, capped by the existing viewport
limit. This avoids a second line changing their height after alignment near
the right edge. Bring the room anchor into view when hand icons replace the
ready controls or a new selection arrives while the player is reading chat.
Limit the changes to these controls. Replays, spectators and training retain
their own exit actions. No wire values, session lifetimes or packet ordering
change.

## Checks

Compare the same 844 × 390 landscape screen with safe insets before and after
the change, including both closed and open surrender states. Check a shorter
viewport and an open prompt after scrolling. Verify that the controls receive
taps at their visible positions. Play all three hands against a second client,
repeat after ties, then enter a single duel. Check cancellation and the final
loss on surrender. Run the browser regressions and repeat the player flow in
iPhone Simulator Safari with browser controls visible.
