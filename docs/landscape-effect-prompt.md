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
top offset when positioning the rail below it. Keep that offset separate
from the optional FPS badge. The shared rail already excludes the badge
and its gap. Add the centering offset to both the modal and the rail
without counting the badge twice. With the counter, a chain and a full
notice, keep at least 38px for the answer row and let the question scroll.
A transient notice can use the lower gap without moving the buttons.
Use the panel's existing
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

## Revision • Responsive duel text

The 568 × 240 example exposed a second issue. The prompt and its answers
stayed at 14px while the inspector, chain, LP and training controls each used
different sizing rules. The request extends to all duel copy, including
portrait, tablets, desktop and replay.

Scope shared type sizes to the duel route using the viewport hook that already
owns board and portal sizing. Include touch tablets that use the default board
layout. Define a bounded reading size and derive headings, captions and
numbers from it. Use the visible safe surface and available rail on landscape
phones. In portrait, fit the narrower of width and height budgets. On desktop
account for the existing portal zoom. Avoid changing the document rem or
scaling the board twice. Card labels attached to the mat already follow its
transform. Where board annotations compensate for that transform, derive their
readability floor from the same text size.

Use these values in shared controls, modal headings, questions, action rows,
card details, chain, life bars, phase controls, notices, history and chat.
Reserve tap targets independently of type. Keep editable touch inputs at
least 16px to avoid focus zoom. Let oversized translations scroll or wrap.
Use the artwork row height to stack long translated answers when possible.
For shorter rows wrap each answer inside its own button. Size artwork from
the full column before reserving notices. Measure the actual notice row
with the existing panel observer so a single line can share the gap below
a short question. Only move the panel up or limit the question height if
the remaining space needs it.
On the smallest rail, share space between the text, artwork and answers so
the normal activation can be read without scrolling. Put the two training
actions first, ahead of the scrollable diagnostic and reader controls. On
short portrait screens, remove excess padding around the centered card picker
to keep the outer lines clear of both hands. No protocol, storage,
session, turn sequencing or replay state changes are needed.

Test the same pending decision across short, medium and large landscape
surfaces and portrait, plus tablet and desktop. Compare computed sizes and
rendered bounds, check the full question, toolbar, chain and answers, and
ensure returning to the lobby restores shared styles. Exercise long prompts,
real training, replay controls and iOS rotation.

## Revision • Compact illustrated controls

At 568 × 240 a 38px painted answer almost fills the height of the 45px
card. The 36px minimize disc competes with the question set in 11px
type. Keep the action targets and make the visible controls lighter.
For illustrated landscape prompts, draw a compact label inside each real
button and leave the minimize and restore glyphs unframed. The painted
height follows the text, with room to grow for wrapped translations.
Keep feedback on press, keyboard focus and the primary answer distinct.

YesNoModal owns the two answers. NeosModal still owns the movement and
minimized state. Keep the same buttons, names, event handlers and request.
Do not change shared dialog styles, portrait layout or replay behavior.

Compare the same small touch viewport before and after the change. Check
that both labels fit, the visible button faces are shorter than the touch
areas, tapping near an edge still submits once, and the minimize glyph
restores the same request. Repeat with long translations, a pending chain,
a scrolling question and a real training session on Safari.

### Replay deck text

When a player opens the deck list during playback, the title, game number,
player name and pile labels use the same responsive sizes as the other
duel dialogs. The lobby shares this component and keeps its original
sizes through the CSS fallbacks. Check a multi-game replay at 667 × 320,
390 × 844 and 1440 × 900. The last deck and export action must stay
reachable, and closing the dialog must return to playback.
