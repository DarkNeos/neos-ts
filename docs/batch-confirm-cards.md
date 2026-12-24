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

## Group animation and touch layout

Start all cards back-up as the dialog opens and rotate them together about
their vertical axes. Animate inside each stable button so a tap still hits
the intended card. Use the duel speed and show the faces immediately when
animations are disabled. The visual effect never submits or delays a choice.
A new request owns a new flip, even for the same cards.

Fit four cards in two pairs and five in centered rows of three and two on
portrait phones. Fit one row across a landscape phone. Limit card size by
both available width and dynamic viewport height, keeping Done outside the
scrolling list. Use native scrolling to keep the animated elements mounted
in place from the first frame. Rotate without changing the current request.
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

Check synchronized back, edge and face frames and immediate faces with
motion off. Exercise portrait and landscape touch layouts, including a
rotation while waiting and the separate selection after Done.
