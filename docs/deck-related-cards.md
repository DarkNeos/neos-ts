# Related cards in the deck editor

On `/build`, select a card in the draft or Card Database and choose **Related
cards** in its details. The database identifies the source and replaces the
search controls with a return action. Inspecting or adding a candidate keeps
the source. Choose Related cards again on a candidate to follow it. Return
to search to see the previous keyword, name-only setting, filters and sort.
On a phone each request dismisses the inspector and brings the list into
view, even when reopening the same card from the draft. Only explicit
editing actions change the draft. Side decking has no such action.

## Data and trade-offs

At main `fbf65b38`, the release and prerelease CDBs are already searchable
through sql.js. Format 1103 supplies its own card rows. The existing FTS
projection has text, alias and a lossless decimal setcode. The same
language's strings.conf supplies series labels. Portuguese
uses English card resources. Use this data for both new and historical cards
without maintaining a separate card list or shipping scripts to the browser.

The local experiment on 15,032 non-token Chinese release IDs found quoted
names and series for 10,175 sources, including 55 results for Blue-Eyes and
none for Reinforcement of the Army. A script-derived comparison index covered
14,086 sources at ~1.7 MB gzip with shared lists. Its 651 Reinforcement results
included 11 Extra Deck monsters. It also missed a White Stone reference from
alternate art. A generated index would need a licensed generator and
synchronized releases for multiple pools.

The two groups use a lazy index over the active database. The editor
deliberately omits Level and monster type (race)
suggestions in both directions. Matching these attributes alone produces
large lists without establishing a specific link. The normal search filters
remain available for players who want to explore those attributes.

- Use the same unfiltered pool as ordinary search. Keep one representative
  per artwork family, preferring the base if available and otherwise the first
  eligible printing. Use the artwork alias even when two printings have
  different translations. Pool the eligible printings' labels, descriptions
  and series codes before indexing references. Normalize
  lookup keys with NFKC for Japanese punctuation and compatibility
  characters. Display the original text. Rule-name aliases remain distinct.
  Exclude tokens and the source family.
- Rank quoted full names (including named materials) and reverse mentions
  first, then quoted series support in both directions and shared series.
  Decode four 16-bit entries. A shared parent mask connects sibling series
  in both directions. A quoted subseries only expands to its members. Keep
  exact labels like /Assault Mode and D/D, and split multi-character
  synonyms like Polymerization/Fusion. Some names such as 融合 also
  identify a series. Text alone cannot always disambiguate them.
- A card with only generic conditions can have no results. It can still
  appear through an explicit mention or series link. Return to search and
  the normal card controls remain available in the empty state.

## State and compatibility

The workbench owns a transient source separate from the selected inspector
card. The database retains ordinary search state. Deck Plaza keeps its own
query and results. Keep loading, empty and failed views escapable, and discard
work after a source or pool change. The grid uses CardResults, DeckCard and
the existing add actions for badges, drag, quantity and copy checks. Banlist
changes update badges independently of pool membership. The editor currently
allows three copies across zones even when a list shows a lower limit.

Both searches use [the page pool](deck-page-environment.md). A blank search
supplies the catalog. The related module loads only on first use, caches
the index by catalog identity and drops results from stale sources. Changing
format or receiving a new dynamic 408 response replaces the catalog. OCG/TCG
use the same availability bits as keyword search. Resolve the source label
in the current catalog, as historical names can differ. A missing source
keeps its label and yields no matches. While the pool loads or fails, keep the
shared status and retry controls. No second download or banlist-based
inference is needed.

## Verification

Check both layouts and entry points, Blue-Eyes and its alternate art, Ultimate
Dragon's repeated material and both White Stones. Verify that Reinforcement
and Avian do not suggest each other solely by Level and race, even when a
card also has an explicit reference. Exercise localized names, subtype
masks, aliases, empty data and duplicated IDs. Switch sources, environments
and banlists, including during a delayed request. Verify return to a filtered, sorted query,
a failed resource, explicit additions and the copy cap. Recheck Deck Plaza,
the tour and side decking. Exercise 408 failure and retry with changing
responses.
