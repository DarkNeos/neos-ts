# One confirmation per reveal of four or more cards

In a live duel, Kashtira Ogre (94392192) calls `Duel.ConfirmDecktop` on
the opponent's deck before asking the player to banish one card. Kashtira
Unicorn (68304193) calls `Duel.ConfirmCards` with the skip-panel flag on
the opponent's Extra Deck. The adapter already maps both messages and
Extra Deck top reveals to `confirm_cards`. The presentation handler currently
excludes these variants from the local dialog, forcing sequential reveals.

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

## Verification

Check the effect messages against the local duel engine and exercise the
wire adapter in unit tests. Drive the duel page with animations enabled.
Check ordered faces, one local acknowledgement, the next selection and its
sole response, three sequential flips, two distinct two-card reveals, and
automatic observer and replay progress. Cover disabled animations, resets
and ordinary hand confirmations. Run type checking, lint, build and the
relevant Chrome regressions without changing replay checkpoints.
