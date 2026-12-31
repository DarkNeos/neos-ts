# Waiting room hand choices

In a single duel, the rock, scissors and paper prompt can blend into the deck
preview before the player hovers or taps. The player needs to see the boundary
of the prompt and three distinct actions as soon as both seats are ready and
the server asks for a hand.

## Scope

`selectHand` requests `RoomStage.HAND_SELECTING`. The waiting room's
`MoraPopover` opens for this stage, including after a tie. Give its content a
local class and use it to identify the enclosing popover in the body portal.
Draw a steady gold rim and a soft outer glow using the waiting room's action
color. Use the existing large default buttons so each icon and translated label
has a visible surface, with the usual hover, focus and pressed states. The
border width, padding and anchor stay the same so the popup can still flip
above the prompt on short screens.

A selection still goes through `roomActions.submit("chooseHand", hand)`.
A successful send moves the current room to `HAND_SELECTED` and closes the
prompt. The change leaves turn selection, automatic training choices, card
effects, replays, wire values and Agent selectors alone.

## Verification

- In a single AI duel check the resting prompt over the deck, submit a hand,
  and check the result and the next decision.
- Exercise all three hand values and results in Chrome. Check the rim and
  individual buttons before input, including repeated prompts after scrolling
  in a short landscape viewport.
- Check the prompt and a tap in iOS Safari. Verify that the turn-order prompt
  keeps its existing appearance.
