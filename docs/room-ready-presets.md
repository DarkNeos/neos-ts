# Starter decks for standard rooms

The default Koishi room checks decks against OCG 2026.10 (0xac64e7a1).
The server rejected the previous Drytron, Hero and Sky Striker Ace lists
for cards 27552504, 24224830 and 50588353 respectively. Other cards also
exceeded their copy limits across the Main, Extra and Side Decks.

Only the three bundled YDK files change at runtime. Keep their names and
zone sizes. The existing initialization path copies these lists into an
empty local library. Existing local and cloud decks stay untouched. A
returning player with a rejected deck can select a legal deck or import
a corrected list under a different name. Room controls, error messages
and server validation stay unchanged.

The unit checks cover zone sizes and the affected limits. For an end-to-end
check, join a normal Koishi room from two fresh browser profiles without the
NC option. Ready each starter, check the opponent sees the change, then
ready both players and enter a duel.
