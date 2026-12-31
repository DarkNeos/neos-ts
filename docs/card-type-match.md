# Match any or all card types

In the deck editor, open Card Database → Filter → Type. Selecting Tuner and
Synchro previously included cards with either flag, so players could not
isolate Synchro Tuners. **Match any** keeps that default. Choose **Match all**
and confirm to require both flags on the same card. Formula Synchron still
matches even though it has additional types.

## State and query

- DeckDatabase keeps the applied conditions. Filter edits a local copy,
  including the mode visible above the type selector even when it is closed.
  Switching modes keeps the tags. Confirm applies both, and Cancel discards
  the draft. Reopening shows the applied values.
- The switch is disabled with fewer than two tags. One tag works the same in
  either mode. Removing the last tag, clearing the dialog or resetting the
  search restores Match any. An empty list imposes no type constraint.
- The regular and 1103 searches both use invokeFts. Each selected type is a
  single bit. Join the existing bit tests with AND for all, or OR for any
  (including callers that omit the mode). Group that expression before
  combining it with keywords and other filters. Other multi-select fields
  keep OR within each field. Deck Plaza sends its own keyword to MDPro and
  does not read these conditions. No preferences or deck data change.

## Verification

Exercise the SQL predicate with SQLite and the editor with Chrome at desktop
and phone widths. In OCG, compare Formula Synchron, Junk Synchron and Stardust
Dragon in both modes. Monster and Fusion should keep Blue-Eyes Ultimate Dragon
in Match all, excluding Blue-Eyes White Dragon and the spell Polymerization.
Spell and Trap should show the empty state until switched back to Match any.
Check cancellation, reopening, both clear actions, reset, level and keyword
filters, and an independent Deck Plaza search. Repeat a type intersection
against the bundled 1103 database.
