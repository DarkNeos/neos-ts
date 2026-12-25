# Adding an AI in a custom room

Hosts currently have to remember both the chat command and an identifier accepted
by the server. In the waiting room, offer one **Add AI** action while the host
has a free seat. The server assigns the seat and owns the roster. The picker
never edits the chat input, uploads a deck or changes ready state.

Keep each deck label next to its character. The searchable list shows two
opponents per row on wide screens and one on phones, with wrapping for long
names. Search and random selection stay together above the scrolling list.

## Room lifetime

Classify the custom join at connection setup without storing the password.
Exclude matchmaking, training, solo play, server menus and reserved random
duel codes. Check the confirmed mode (two seats for single and match, four for
tag), host flag, connection and waiting stage again at submission. Close the
picker if eligibility is lost. A selection sends one ordinary chat packet on
the original room connection. Random sends `/ai`. A named choice sends
`/ai <identifier>`. Manual chat continues through the existing chat hook.

## Public list

[SRVPro2's B menu](https://github.com/purerosefallen/srvpro2/blob/9ff7ba15ed6b96ccb9832abb3e82d9193302a3b4/src/join-handlers/join-botlist.ts#L14-L45)
uses the server's public WindBot list. Query the active WebSocket URL on demand
with a separate short-lived stream and a neutral nickname. Never install it as
a UI connection or dispatch its messages to the room, replay or diagnostics.
408 accepts `/ai` but treats B as an ordinary room, so skip lookup there.

[Menu navigation](https://github.com/purerosefallen/srvpro2/blob/9ff7ba15ed6b96ccb9832abb3e82d9193302a3b4/src/feats/menu-manager.ts#L103-L205)
uses the same opcode as kicking a player. Require a host observer, the correct
mode, ordered virtual slots, bot titles and explicit page markers before
sending a next-page action on the query socket only. Require at least one
visible name/deck separator on the first page. Keep clipped names without a
visible separator disabled in an otherwise valid menu. Reject unexpected
packets, repeated whole pages (including navigation slots) and timeouts.
Cancel on dismissal or room change. A failed lookup leaves random and manual
commands available.

## Cache and refresh

Reading all 29 pages on Koishi takes multiple seconds. Reuse a complete public
menu for 24 hours across dialog openings, rooms and browser reloads. Key the
browser cache by a SHA-256 digest of the full WebSocket URL. Distinct paths
and queries stay isolated without storing the address in the cache. Keep only
the eight most recently fetched menus, dropping expired entries on write.
Preserve title order and duplicates so that the current resolver can
recheck ambiguities and expand deck labels on every read. Never persist room
passwords, player names, or executable chat commands.

A missing, expired or invalid entry triggers a live lookup. If Web Crypto or
browser storage is unavailable, go straight to the server. Only save a
validated final result, never a partial or aborted query.
Reading a cache entry does not renew its lifetime. The refresh button bypasses
the cache so a player can get a server change before the day is up. Keep the
last successful entry if that attempt fails. 408 skips the cache and lookup.

## Selection

Count identical titles before merging overlapping pages. Titles stop at 20
UTF-16 code units. A repeated title at that limit could conceal different
decks, even at a page boundary. Disable it and titles with ambiguous separators.
When the cutoff hides the entire deck, keep the other choices usable.
Use the local solo catalog only to expand a uniquely matching display title.
Prefer a complete, unique character name. For namesakes
use a complete unambiguous deck ID. Check earlier rows for a possible deck
match after each separator. A 20-unit title ending with a space or a space
and a hyphen may hide the real separator and the entire deck. In that case
even a later name could match the hidden deck, so preserve only earlier
unambiguous choices. The menu cannot reveal a separator that lies entirely
beyond the title limit or names of hidden bots. Disable choices that cannot be addressed
safely under the [server's first-match rule](https://github.com/purerosefallen/srvpro2/blob/9ff7ba15ed6b96ccb9832abb3e82d9193302a3b4/src/feats/windbot/windbot-provider.ts#L83-L126).
No protocol or replay format changes are needed.

## Verification

Exercise pagination, truncation, collisions and reserved codes in unit tests.
In Chrome, drive custom joins, cancellation with a chat draft, seat changes,
server replacement, failure and repeated clicks. Count menu connections on a
cold open, a warm reopen, a page reload and an explicit refresh. Exercise cache
expiry, unavailable storage and cancellation. Compare the visible choices
against Koishi's live menu and check the seated opponent for random, named and
manual commands in fresh rooms. Check touch layout and scrolling on iOS Safari.
