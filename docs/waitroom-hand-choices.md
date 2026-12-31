# Waiting room hand and turn-order choices

Both the rock, scissors and paper prompt and the subsequent choice of who
goes first sit over the dark deck preview. Players need to see the boundary
and the available actions before they hover or tap, including after a tie.

## Scope

In the waiting room, `selectHand` requests `RoomStage.HAND_SELECTING` and
opens `MoraPopover`. When the server asks the player to choose the turn order,
`selectTp` requests `RoomStage.TP_SELECTING` and opens `TpPopover`. Both use
the same local class to identify their enclosing popover in the body portal.
A steady gold rim and a soft outer glow use the waiting room's action color.
The existing large default buttons give each icon and translated label a
visible surface, with the usual hover, focus and pressed states. The border
width, padding and anchor stay the same so the popup can still flip above the
prompt on short screens.

Selections still go through `roomActions.submit`. A successful `chooseHand`
or `chooseTurn` moves the current room to `HAND_SELECTED` or `TP_SELECTED`
respectively, closing the prompt. Automatic training choices, side decking,
card effects, replays, wire values and Agent selectors stay unchanged.

## Verification

- In a single AI duel check the resting hand prompt over the deck, tie with
  scissors against the fixed-scissors bot, then win with rock. Check the
  resting turn-order prompt and choose who goes first to enter the duel.
- Exercise all three hands and both turn orders in Chrome. Check the rim,
  button boundaries and visibility after scrolling in a short landscape
  viewport. Verify the outgoing values and the dismissal of each prompt.
- In iOS Safari, inspect both prompts before touching them and tap through
  to the duel.
