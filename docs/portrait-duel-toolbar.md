# One portrait row for live duel controls

At 375 × 667 the old 128px column clipped chat and hid surrender when a
diagnostic case was active. At 390 × 844 the same controls occupied a
second, mostly empty row. Resizing the browser chrome alone could switch
between the two arrangements. The board scaled but the buttons stayed
36px square.

## Layout and behavior

Use the same arrangement throughout a live portrait duel. FieldSelection
occupies the full width above a row shared by the chain on the left and
the toolbar on the right. With no chain the toolbar fills that row. Size
the toolbar to its contents, with room for a two-line translated case
label. Keep the chain independently scrollable for longer lists.

Scale touch targets, text and the chain thumbnail together from the viewport
width. Bound the targets between 36 and 44 CSS pixels. The space below the
hand after the safe inset caps the size on short screens. Use that same
measurement for the toolbar and the selection row so that the controls stay
clear of the hand. Let a short prompt use its natural width so more of
the off-field candidate name is visible.

On a tall phone, the field reaches its width limit first. Leave up to
156px below the hand plus the safe inset, enough for even a stacked menu.
Give any extra height to the card reader above the field. This changes the
vertical position once per viewport size. The [field transform](stable-portrait-duel.md)
is independent of the prompt, chain and menu. Replay, training, spectator
and active agent menus retain their height-based row arrangement.

A mixed field and hand choice uses FieldSelection. A choice with no field
target uses SelectCardsModal. Only the expanded portrait card dialog shields
surrender. Preserve its slot so chat stays in place. Neither the selection
state nor the live response, replay dispatcher or orientation handling changes.

## Verification

With diagnostics active, stage a tribute and check the row before a tap
can scroll any button. Compare 375 × 667 and 390 × 844, vary height alone,
and check minimum targets on a short phone. Open and close history, chat
and the chain detail, rotate and return, then submit the original selection
once. Check the toolbar after the chain ends. Exercise long labels, multiple
links, both choice types, the viewport unit suite, replay rendering and
iOS Safari. Compare the same Drytron Zeta Aldhibah play in a live AI room.
