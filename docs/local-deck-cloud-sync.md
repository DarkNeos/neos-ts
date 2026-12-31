# Private sync for saved local decks

## Player contract

The My decks switch in the editor defaults to on. Its browser-wide preference
follows the local library across guest access, reloads and sign-in. If reading
the preference fails, pause until the player explicitly chooses in this tab.
If the player turns sync on while storage is unavailable, use the in-memory
choice only while reads still fail. Once readable, a persisted opt-out wins.
On login, after local initialization, on successful local commits and when
re-enabled,
scan the saved library for pending work for the current account. This includes
the starter decks saved by initialization. Refreshing My cloud decks also retries
failed uploads. Editing a draft, entering training, selecting a deck and deleting
a local copy do not request a cloud write or a cloud deletion.

## Signing in with a fresh local library

An empty IndexedDB gets the three starter decks again. A different browser
or a cleared site has no previous account links, so it used to upload the
same three decks under new IDs on every fresh installation.

For an unlinked local deck, check the fresh personal list used to validate
the proposed ID before reserving it. Compare the name and the ordered card
IDs in Main, Extra and Side, including duplicates. Ignore public, deleted
and other players' records. Exclude IDs linked to another local row.
For example, a pending rename may still show its old name and cards
online after a player has reused the name. Read missing or unreadable
cards from the owner's detail endpoint. Require all three YDK sections
in order and valid card numbers before deciding that a zone is empty.
Group records by ID first so conflicting versions of one ID cannot win
by list order. Continue checking other IDs if one detail fails.
Ignore conflicts confined to public or deleted copies. Treat CR, LF
and CRLF line endings consistently. Remember candidates from the whole
list for this session, including other local rows' IDs seen only during
preflight. If a refresh omits one, look up its detail before creating a
copy. Track the newest revision separately from possible names, even
when the detail cannot be parsed. This lets a clean list resolve a
rename without pairing an old name with its new timestamp. A stale
deletion in a mixed list does not permanently hide a live record.
A strictly newer deletion wins. Newer public versions cannot block
a private save. Keep the actual record at the highest revision to
detect conflicting cards or ownership flags across preflights, and
exclude previously observed IDs from newly generated write targets.
Observe the entire list even when a proposed ID collides with a
reservation or a cloud entry. Contradictory copies at the same
revision stay unresolved until a clean refresh or a newer revision.
A public record supersedes older private rows in a mixed list only
when its revision is strictly newer. An explicit refresh can confirm
non-private visibility without a card list. If an undisputed newer
deletion disappears from the list, no further detail is required.
Private summaries without cards cannot resolve a same-revision dispute.
Remember foreign IDs only to prevent write-target collisions in this
session. Never use another owner's cards as evidence of a match.
An older, missing or conflicting list entry cannot
prove that a copy exists or that creation is safe. Without a verified match,
leave uncertain rows pending until a refresh resolves the discrepancy.
This check never accepts the offline display cache as proof of a match.

One or more exact copies satisfy the current save. Record only the account
ID on that local version in the same IndexedDB transaction that guards ID
reservation. The proposed ID is discarded without a cloud write. Matching
cards do not establish ownership of a particular remote ID. A later local
edit or rename clears this marker and can create its own private copy.
Existing links continue to update their original ID. Leave historical
duplicates visible and untouched. Two independent devices that both read
an empty list before either writes still need server-side coordination for
an atomic first upload.

## Storage and ordering

- Keep the local name key and the public four-field deck shape. Each IndexedDB
  record may additionally carry a private map from MyCard account ID to MDPro
  deck ID and sync state. Legacy rows start with no links. Preserve links in
  the same transaction as a rename. An edit marks synced links dirty for all
  accounts. A new copy or a reused name starts with no links.
- Read pending work from disk. After the cloud list and any required detail
  reads, recheck the local row and reserve a new, unused MDPro ID in that row
  **before** sending cards, so even a lost acknowledgement can retry that ID.
  Reject IDs already reserved by another local row for that account in the
  same transaction. Check the saved name, ordered zones and link when
  reserving and acknowledging.
  A concurrent rename or save must remain eligible for the next pass. No token,
  draft or authentication data is stored in the link.
- Broadcast a wakeup without card or account data so a commit in an older
  tab reaches the currently signed-in tab. Coalesce wakeups and run one pass
  at a time, using a browser lock across tabs where available. Without locks,
  an obsolete response marks the latest row
  dirty again and schedules a repair even if another tab already acknowledged
  that row. Each committed name or card change advances the link’s
  revision even if a later edit restores the exact original deck. Obsolete
  completions also advance it, including a lost response. An acknowledgement
  for a previous revision cannot clear the pending repair. Drop a fresh
  reservation if a refresh or session change stops creation before the request,
  unless a retry has already adopted that ID in a transaction. A retry that
  loses the reservation during preparation rescans disk for the current ID.
  If a peer uploads first, refresh My cloud decks to see the peer’s updates.
  A repair also
  wakes other tabs in case the original session no longer matches the cookie.
  Recheck the live login cookie, account, token and persisted switch
  before issuing writes and after asynchronous preparation. Turning the switch off stops pending
  work. Record success for an already sent request even when disabled, so
  re-enabling cannot replay it over a subsequent cloud edit. Verify a reserved
  ID against a fresh server list before retrying. Check newly generated IDs
  against a new list read as well, without invalidating the open editor.
  Each deck can fail independently,
  and local saves never wait for the network.
- Use the existing personal cloud store for session checks, write exclusion,
  exact acknowledgement, list and cache updates. Create private records through
  ID generation and single sync only. For an existing link, verify the owned
  record before replacing the cards and name, preserving YDK metadata, grouping
  and cosmetics. Skip public or deleted records. Never match by name alone or invoke
  publication. This is one-way upload of local changes. An unchanged local copy
  does not continually overwrite separate cloud edits.

## Verification

Sign in to the same simulated account from two isolated Chrome profiles.
Check that the second startup, reload, refresh and opt-out cycle add no
cloud rows or writes. Repeat with historical duplicates. Edit a matched
local deck and verify the original remote IDs and contents are unchanged.
Exercise account changes, interrupted writes, retries, renames and the private
save contract in unit tests. In Chrome, use isolated MDPro responses and the
editor to verify guest backfill, saved versus draft cards, import, rename,
same-name collision, reload, opt-out, catch-up and failed saves. Check the
switch on a short phone and in simulator Safari, and repeat the public UI flow
against a detached preview. Run the existing local and cloud regressions,
type checking, lint, the unit suite and a production build.

## Saving a personal cloud deck

The editor labels the existing personal save action “Save changes”. It updates
the selected cloud record without publishing it. Disable the button when the
draft matches the last loaded or acknowledged name and ordered card IDs in
all three zones. Use the same comparison for unsaved status and the discard
prompt, so undoing a change by hand counts as clean. Keep newer edits made
during a save and allow a retry if a changed draft fails to save. Local saves,
local copies and publishing remain separate actions.

Check the button's visible and accessible names, disabled state, manual
reversion, reset, failed save, retry and successful acknowledgement in Chrome.
Verify the control on a phone and retain the local and public deck flows.
