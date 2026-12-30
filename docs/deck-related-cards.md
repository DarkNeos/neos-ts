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
projection has text, stats, alias and a lossless decimal setcode. The same
language's strings.conf supplies series and monster race labels. Portuguese
uses English card resources. Use this data for both new and historical cards
without maintaining a separate card list or shipping scripts to the browser.

The local experiment on 15,032 non-token Chinese release IDs found quoted
names and series for 10,175 sources, including 55 results for Blue-Eyes and
none for Reinforcement of the Army. A script-derived comparison index covered
14,086 sources at ~1.7 MB gzip with shared lists. Its 651 Reinforcement results
included 11 Extra Deck monsters. It also missed a White Stone reference from
alternate art. A generated index would need a licensed generator and
synchronized releases for multiple pools. Use a lazy local index with
conservative text patterns for common Level and race conditions. This trades
coverage of complex effects for small transfer cost and updates with the
active databases.

- Use the same unfiltered pool as ordinary search. Keep one representative
  per artwork family, preferring the base if available and otherwise the first
  eligible printing. Use the artwork alias even when two printings have
  different translations. Pool the eligible printings' labels, descriptions
  and series codes before indexing references and conditions. Normalize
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
- Put condition matches last with a visible qualification. Look for explicit
  localized Level and race phrases, excluding Extra Deck monsters. This is
  a discovery aid. It cannot determine effect legality, interpret arbitrary
  Lua, or resolve every restriction, alternative, unquoted or translated name.

With the same Chinese release input, the implementation found at least one
match for 12,627 IDs. Reinforcement had 622 candidates including Avian and
zero Extra Deck monsters. Under the OCG filter with prereleases those numbers
were 12,703 of 15,107 sources and 623 candidates. The Chinese 1103 pool yielded
3,605 of 5,314 sources and 285 candidates. These counts depend on the resource
versions and include broad conditions. They describe coverage only.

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
the index by catalog identity and drops results from stale sources. The lazy
JavaScript chunk measured about 1.47 kB gzip in the local build. Changing
format or receiving a new dynamic 408 response replaces the catalog. OCG/TCG
use the same availability bits as keyword search. Resolve the source label
in the current catalog, as historical names can differ. A missing source
keeps its label and yields no matches. While the pool loads or fails, keep the
shared status and retry controls. No second download or banlist-based
inference is needed.

## Verification

Check both layouts and entry points, Blue-Eyes and its alternate art, Ultimate
Dragon's repeated material, both White Stones, and Reinforcement with Avian
and Clay Guardsman. Exercise the localized parsers, subtype masks, aliases,
empty data and duplicated IDs. Switch sources, environments and banlists,
including during a delayed request. Verify return to a filtered, sorted query,
a failed resource, explicit additions and the copy cap. Recheck Deck Plaza,
the tour and side decking. Exercise 408 failure and retry with changing
responses.
