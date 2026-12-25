# Dragging the add-to-hand card picker scrollbar

When a live duel asks for a card to add to the hand, deck candidates do not
resolve to board targets. The request therefore uses the horizontal
`SelectCardsModal` gallery. A long list shows the first three candidates and
part of the next one; a short track under the row carries a gold thumb that
shows how much of the list is visible. The track was a visual indicator only:
`pointer-events: none` and no scroll handler meant pressing and dragging it
did not change the row.

## Behavior

Make the track an active pointer drag target. Remember the pointer id, its
`clientX` and the row scroll position on `pointerdown`, then set pointer
capture so moves keep arriving outside the 8px bar. Convert horizontal travel
over the part of the track the thumb can use into the row scroll range with
`pickerDragScroll`, clamp to the two ends, and assign `scrollLeft`. The
scroll listener that already runs on every scroll event recalculates the
thumb width and offset, so the thumb follows the pointer without a second
source of state. Dragging back to the left edge restores the first candidate.
Pointer up, pointer cancel and a lost capture end the drag. `touch-action:
none` and preventing the default on pointerdown stop a touch drag from
scrolling the page or selecting text. Grab cursors show the available input
on desktop, and the thumb is no longer hidden behind the pointer target.

The track keeps its 4px layout height so the picker fit does not change; a
`scaleY(2)` transform paints its bar and thumb 8px tall. A pseudo-element
extends the pointer target 4px above and below that visible bar, giving a
16px-tall band that reaches into the existing margin without covering an
option button. The dialog gallery clips overflow, so it reserves 6px bottom
padding to keep the whole bar and both extensions visible and hit-testable.
The short-screen portrait rule no longer reduces the track top margin; the
band therefore ends below the candidate buttons.

## Boundaries and compatibility

The drag only writes the row scroll position. It starts and ends on the
track, not on an option button, and never calls selection controls. Active
selections, the 0 / 1 progress, the confirmation button state and the
response indices stay exactly as they were. Tapping a revealed option,
submitting or cancelling continue through the existing `duelSelection`
controls. Replays skip player choices; no protocol, request ordering or
replay path changes.

`CardChoices` uses the same track for the mixed field picker gallery. That
gallery also gains the same drag interaction and thicker bar, without changing
wheel handling, resize reveal or accessible option buttons. The 8px bar and
its wider pointer band, its short-list hidden state and its `aria-hidden`
decorative role keep button labels and keyboard focus as the accessible path.
The pure helper lives beside `pickerThumb` in `usePickerScroll.ts` and is
covered with it in
`tests/unit/picker-scroll.test.ts`.

## Verification

Open the add-to-hand dialog in the local live duel at 390 × 797 with eight
DECK candidates. Check that three complete candidates and part of a fourth
are visible, the rendered track is 8px tall with a 16px elementFromPoint hit
band (4px above and below), the option bottom is still hit by that option,
and the progress reads 0 / 1 and the submit button is disabled. Repeat the
band scan at 390 × 600, 390 × 560 and 320 × 480. Drag the thumb center to half
of its travel: its offset and `scrollLeft` are half the range and no option
is pressed. Continue to the end: the last candidate
is fully in view and the progress is still 0 / 1. Drag back to the start and
repeat, then tap the last candidate, confirm 1 / 1, submit and check the
response index of that candidate. Repeat the flow in the Chrome e2e test
`tests/e2e/selection-dialogs.spec.ts` and check the mixed field picker
gallery still scrolls by wheel. Run `node --test
tests/unit/picker-scroll.test.ts`, `npm run typecheck`, `npm run lint` and
`npm run build`, then exercise the same drag in iOS Simulator Safari.
