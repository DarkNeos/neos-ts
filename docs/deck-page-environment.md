# One environment for the deck page

On `/build`, use the Environment and Banlist selectors beside the page title.
They apply to the working deck and Card Database, even when another deck
is selected. The old editor toolbar switched list badges but kept the entire
modern database searchable in 408. Deck Plaza has its own query, scope, results
and pagination. Changing either selector leaves all four alone.

## Data and state

The page header uses the existing banlist store and its per-environment list
preferences. It owns the [1103 load and rollback](1103-environment.md#deck-editor).
Selecting a format re-runs the local query with the existing filters, name
option and sort, including when Deck Plaza is open. A list change only
refreshes badges. Both grids use DeckCard and the same list lookup by ID and
alias. Room side decking continues to use the server hash.

- OCG and TCG use the corresponding bits (1 and 2) of the database's `ot`
  field in both release and prerelease results. Legacy rows without the field
  stay visible in both modern formats.
- 408 uses the exact passwords from the [standard 408 pool](https://github.com/MasterYuten/ygo408/blob/8a9020f3a2699ded429de55968be6b0f21ce2bdf/Articles/Cardpool%20Banlist/Cardpool.html).
  The 2006.3.1 list gives zero copies to both excluded cards and forbidden
  cards in the pool. It also cannot anticipate newly released cards.
  Ship only the 2,386 numeric IDs. Keep using the localized database for
  text and the existing 408 resource for limits. No extra network request
  or change to historical effect text is needed.
- 1103 retains its own localized database, including effects and alternate art.

Switching environments never removes, reorders or saves draft cards. Keep
out-of-pool copies visible with a forbidden badge, allow moving or removing
them and explain the restriction in details. Apply the same membership
check to additions from the grid, inspector and double-click. In-pool forbidden
cards remain searchable. The room server still decides legality. Match,
training and replay card sources are unchanged.

## Verification

Compare OCG, TCG and 408 with the same query. Search for 灰流丽 in OCG,
switch to 408 and repeat the search. It should disappear immediately and
return in OCG. In 408, 强欲之壶 remains searchable with a forbidden badge.
Change lists without changing environments and compare both grids. Repeat
while viewing Deck Plaza and verify its results and request count stay fixed.
Check selector placement, the guided step and dropdown access at phone and
desktop widths. Exercise delayed 1103 loads and restored preferences.

## Updating the 408 list

Download the pinned page above as `Cardpool.html` from its raw GitHub link.
Extract numeric passwords from the table's card links, preserving IDs with
leading zeroes as decimal numbers. To update the pin, review additions and
removals, check that every ID resolves in the release database and adjust
the count assertion. From the repository root run

```python
import re
from pathlib import Path

html = Path("Cardpool.html").read_text(encoding="utf-8")
ids = sorted(int(x) for x in re.findall(r"ygocdb.com/\?search=(\d+)", html))
assert len(ids) == len(set(ids)) == 2386
file = Path("src/assets/408/pool.ts")
header = file.read_text().split("new Set([")[0]
rows = ["  " + ", ".join(map(str, ids[i:i+8])) + "," for i in range(0, len(ids), 8)]
file.write_text(header + "new Set([\n" + "\n".join(rows) + "\n]);\n")
```
