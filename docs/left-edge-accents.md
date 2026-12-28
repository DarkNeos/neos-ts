# Remove yellow left-edge accents

A gold stripe competes with the deck name and with selection and focus feedback.
The lobby and waiting room share DeckLibraryPicker and DeckShelf. The picker
label already has the same thin rim as the field. Its popup uses the shared
select styles. The private room code and the two waiting room headings have
their own borders. Remove the one-sided treatments where they are drawn, and
let the shelf use its normal glass rim. Give both headings the same inset.

Remove equivalent inset shadows and pseudo-elements from navigation, settings,
deck sections, lists and duel panels. Keep existing checks, fills, text and
focus rings. Use the active icon, a bottom rule or a highlight on the name
where the stripe distinguishes a choice or the player whose turn it is.
Keep the timer independent of the turn. Preserve full outlines, horizontal
rules, alert icons and neutral dividers. This is a stylesheet change. The
library store still owns deck selection, the room handler confirms entry and
live and replay views still read the same duel state.

Check the shelf, label, keyboard selection and focus in Chrome, switch decks
and enter a waiting room through a custom room. Compare the two headings and
check the separate MyCard room code. Exercise vertical settings tabs, the
editor, duel choices and replay. Repeat the lobby flow on a phone and check
the standalone build before handing it off for visual review.
