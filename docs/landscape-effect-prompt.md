# Landscape effect activation prompt

## Problem and scope

After a summon, the event hint, zone and card name can take five or more lines
in the narrow right column. The shared touch dock starts at the top and caps
the title at 32% of an already capped panel height. This can hide the end of
the question even when the column is mostly empty.

The change applies to illustrated yes/no prompts in landscape touch duels.
Text-only prompts, other selections, portrait and desktop keep their positions.
The board, hands and card inspector keep their existing space.

## Layout and interaction

`selectEffectYn` formats the localized question. `displayYesNoModal` prepends
the event hint and owns the answer request. `YesNoModal` supplies the artwork
and answer buttons to `NeosModal`. Keep this path, the response bytes, agent
offers and replay skipping unchanged.

Use the safe duel surface and the dock's existing reservations for the toolbar,
notices and chain. On very short screens the chain already moves above the
inspector. Center the illustrated prompt in the remaining height. Include its
top offset when positioning the rail below it. A transient notice can use
the lower gap without moving the buttons. Use the panel's existing
untransformed height so a drag never pushes the other controls around.

Allow the title to use the remaining height after the artwork and answers.
Only the question scrolls when it runs out of space. Key that text by the
illustrated request ID so the next question starts at the first line, even
when the same modal is reused with identical text. Keep the grip separate
from the scrolling text. Minimize, restore and rotation continue to use the
same request and the existing movement and resize handlers.

## Verification

Compare the same landscape training state before and after the change with a
summon hint, long card name, inspector, both hands and restart toolbar. Verify
that the complete question fits, the image and buttons are visible, and each
answer sends the correct response once. Check drag, minimize, restore, a long
scrollable prompt with chain links on both sides of the 300px breakpoint, and
rotation with a pending answer. Run viewport and dialog unit tests, Chrome
interaction tests, Lexmount and iOS Safari. Record screenshots and limitations
in the task report.
