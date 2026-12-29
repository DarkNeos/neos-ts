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
- Each time the page enters or restores 408, request the
  [standard 408 pool](https://masteryuten.github.io/ygo408/Articles/Cardpool%20Banlist/Cardpool.html)
  through the card resource downloader, bypassing the HTTP cache. Only the
  passwords in the current response determine membership. The localized
  database supplies searchable text and the separate 408 list supplies copy
  limits. That list assigns zero copies both to excluded cards and to some
  cards in the pool, so a limit cannot establish membership.
- 1103 retains its own localized database, including effects and alternate art.

Switching environments never removes, reorders or saves draft cards. Keep
out-of-pool copies visible with a forbidden badge, allow moving or removing
them and explain the restriction in details. Apply the same membership
check to additions from the grid, inspector and double-click. In-pool forbidden
cards remain searchable. The room server still decides legality. Match,
training and replay card sources are unchanged.

## 408 request lifetime

The Card Database stays mounted while Deck Plaza is open. It owns one request
per 408 selection or retry and cancels it on exit. Read the numbered password
column from an inert HTML template. Comments and script text do not become
tables, and the template never enters the document or loads its images.
Require one complete table with unique sequence and password headers.
Read labels and numbers as plain text or a single text span so embedded
scripts and styles cannot contribute digits. The published labels and their
ancestors have no inline styles. Preserve the attributes of the HTML and body
wrappers on inert containers during fragment parsing. Reject hidden attributes
and inline styles on this path because the template has no computed layout. If the source starts
styling these fields inline, review the new markup before accepting it.
Reject shifted columns, merged cells, invalid or duplicate passwords and
broken numbering. A void element after each explicit table ending marks
complete tables without closing HTML comments or script strings. This
prevents browser error recovery from accepting a truncated download.
Publish the complete set to the banlist store only while that request is current.
Search, sorting and banlist changes reuse this set. Discard it on exit.
Only the environment and banlist preferences persist. There is no bundled
membership list, pinned count or fallback to an earlier response.

Until the request succeeds, clear local results, hide unverified badges and
block additions. A failed download or a change in table format leaves 408
selected and offers a retry in the Card Database. Existing cards remain
movable and removable. The player can switch formats or use Deck Plaza.

## Verification

Compare OCG, TCG and 408 with the same query. Search for 灰流丽 in OCG,
switch to 408 and repeat the search. It should disappear immediately and
return in OCG. In 408, 强欲之壶 remains searchable with a forbidden badge.
Change lists without changing environments and compare both grids. Repeat
while viewing Deck Plaza and verify its results and request count stay fixed.
Check selector placement, the guided step and dropdown access at phone and
desktop widths. Exercise delayed 1103 loads and restored preferences.

Serve two different tables across selections and reloads. Verify that added
and removed passwords affect results, badges and additions. Delay or fail a
request, retry it and switch away during a download. Confirm the previous
response cannot repopulate the grid. Compare the real page's passwords with
the loaded set and check that no remote images or scripts are requested.
