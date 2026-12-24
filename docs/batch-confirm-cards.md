# One confirmation per reveal of four or more cards

In a live duel, Kashtira Ogre (94392192) calls `Duel.ConfirmDecktop` on
the opponent's deck before asking the player to banish one card. Kashtira
Unicorn (68304193) calls `Duel.ConfirmCards` with the skip-panel flag on
the opponent's Extra Deck. The adapter already maps both messages and
Extra Deck top reveals to `confirm_cards`. The original presentation handler
excluded these variants from the local dialog, forcing sequential reveals.

## Behavior and ownership

- Choose the presentation once per message, after resolving the targets.
  For either live player, show four or more cards in the existing confirmation
  dialog. This is a reading step even when animations are disabled. Keep the
  one-to-three-card animation path, including its disabled-animation shortcut.
  Observers and replay playback always use the automatic path.
- Keep the wire flags. The top flags select the main deck or face-down
  Extra Deck in descending sequence order. Other confirmations use each
  transmitted location in message order. Preserve card identity and history.
  Never combine successive messages or infer a reveal from a selection.
- Await the existing local choice in the per-connection queue. Done closes
  only this choice and sends no packet. A subsequent selection opens its own
  request with the server's candidate indexes. Keep the existing Agent
  acknowledgement, dialog reset and cancellation behavior.

## Group animation and touch layout

For a confirmation of at least four cards from a stack (main deck, Extra
Deck, Graveyard or banishment), divide the message in order into groups
of up to five. Twelve cards produce groups of five, five and two. Never
apply the threshold again to the last group. Use this grouping during
playback and observation too, with no local prompt. For a mixed message,
keep the same order and group limit. A live non-stack confirmation of
four or more cards animates the cards together in place.

Use the same board springs as a single confirmation. Lift the actual cards
from their source, spread the stack cards across their side of the mat,
turn them together and restore each spring and its stacking order before
the next group. Face-up cards make a full turn. Hands keep their angles.
Board coordinates follow the camera as the phone rotates. Only after all
groups return, show one static reading dialog in the original order.

Run each group at the configured duel speed. A reset
cancels the group. Check the request generation and connection again after
the wait so a replacement session cannot receive an old dialog. Disabling
motion skips the board presentation without skipping the reading step.

Fit four cards in two pairs and five in centered rows of three and two on
portrait phones. Fit one row across a landscape phone. Limit card size by
both available width and dynamic viewport height, keeping Done outside the
scrolling list. Use native scrolling for longer lists. Rotate without changing
the current request.
When the player taps a card, put that detail drawer above the active dialog
so it can be read and dismissed without acknowledging the reveal.

## Verification

Check the effect messages against the local duel engine and exercise the
wire adapter in unit tests. Drive the duel page with animations enabled.
Check ordered faces, one local acknowledgement, the next selection and its
sole response, three sequential flips, two distinct two-card reveals, and
automatic observer and replay progress. Cover disabled animations, resets
and ordinary hand confirmations. Run type checking, lint, build and the
relevant Chrome regressions without changing replay checkpoints.

Check the actual board cards as they spread, turn face up and return.
Check groups of five and the short final group for all four stack zones,
automatic progression and a reset before the next group. With motion off,
check that all faces are available immediately.
Exercise portrait and landscape touch layouts, including a rotation
while waiting and the separate selection after Done.
