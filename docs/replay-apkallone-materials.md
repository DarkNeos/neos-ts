# Replaying an undone Fusion Material selection for El Shaddoll Apkallone

The lobby prepares the whole YRP timeline before entering the duel. In
12035.yrp, 95072744 resolves its Graveyard effect and asks the selected
Fusion Monster to choose materials. Response 170 (01 04) selects Apkallone
(50907446) in Extra Deck slot 7 from nine cards. Response 171 (01 03)
picks Wendi (51023024) from six monsters on the field and in the Graveyard.

The December 14 script for **Apkallone** makes two independent SelectCard
requests. The second offers five partners and rejects response 172 (01 05)
at record 730. [MyCard's Fusion procedure](https://github.com/mycard/ygopro-scripts/commit/977058e560773f51799758f7cdea0b43a44a878d)
registers two Shaddolls with different Fusion Attributes via
`AddFusionProcFunRep`. The supplied mixed-material helper calls
`SelectSubGroup`, which includes the selected card after the legal partners
in SelectUnselectCard. Index 5 can undo Wendi, leaving responses 173 and
174 (both 01 02) to select a new pair before placement.

## Compatibility

The YRP2 header does not identify a script branch. Keep the original
attempt and the existing single retry in the local replay worker. After
a core rejection, recognize the Extra Deck choice and two single-card
material prompts for the same player. Require a valid first choice and
an index exactly at the end of the list of remaining partners. Only
replace the Fusion registration of the known Apkallone script revision
for this import, using the supplied helpers. Restart the duel with the
original seed and responses. Retain normal failure on any further rejection.
Leave the activating card, Winda's separate selection case, other scripts,
live duels, YRP3D playback and comparison rules unchanged.

## Verification

Cover the undo boundary, wrong targets, players and responses, script
identity and isolation in unit tests. Record the same lobby import before
and after. Use [the comparison runner](yrp-state-comparison.md) with
the unchanged snapshot to inspect the first changed prompt, both choices
after the undo, the summoned monster and all paired boards through the
last of the 191 responses. Recheck Winda and the Chrome replay suite.

The first changed event is checkpoint 506 (record 728). The six
candidates are unchanged. Record 729 now offers five partners and the
undo. Record 730 restores all six choices. The next pair is 32467459
and 4939890, banished at the boundaries ending at records 735 and 738.
Apkallone enters monster zone 3 in face-up Defense Position at the
boundary ending at record 746. Expect 559 paired checkpoints through
record 799, ending with responses exhausted.
