# Live controls beside the portrait chain

On a short portrait phone, the chain and the menu share the last 40 pixels
of the duel rail. The menu column stops at 128 pixels. A live session adds a
diagnostic case button before history and chat, pushing chat and surrender
past the scroll edge. A card dialog also hides surrender while leaving its
width reserved.

## Layout and behavior

Keep the [portrait field geometry](stable-portrait-duel.md) and the existing
decision about when to share a row. Let the live controls use the width of
their buttons, reserving space for a tappable chain. Keep the 36 pixel icon
targets and allow the case label to wrap on narrow screens. Long chains
still scroll within their own column. Keep the separate rows on taller
screens and the existing scroll behavior for larger tool sets such as replay.

A mixed field and hand choice uses FieldSelection. A choice with no field
target uses SelectCardsModal. Only the expanded portrait card dialog shields
surrender. Keep its slot so chat does not shift under a finger. Restore it
when the dialog is minimized or submitted. Neither selection state nor the
live response, replay dispatcher or viewport transform needs to change.

## Verification

With live diagnostics active, stage a tribute and check the entire toolbar
before any tap could scroll it. Open and close history, chat and the chain
detail, rotate and return, then check the original selection and submit once.
Check the toolbar again after the chain ends. Exercise both choice types,
short and tall touch screens, the viewport unit suite, shared replay rendering
and iOS Safari. Compare the same Drytron Zeta Aldhibah choice in a live AI
room at 375 × 667 and 390 × 844 before and after the change.
