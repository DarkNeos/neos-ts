# Ready with a starter deck in a standard room

## Reproduction and scope

Two fresh Chrome profiles can enter a password-protected Koishi room with the
default rules. With the OCG 2026.10 list (room hash `0xac64e7a1`), every
bundled deck fails the server's check. Drytron, Hero and Sky Striker Ace
respectively produced `DECKERROR` for 27552504, 24224830 and 50588353. The
server also reports the seat as unready. The original error toast disappears
after three seconds, leaving both players in the room without a way to start
using any of the presets. Tests with the NC room option skip this check.

A connection closing while the player is editing a deck is a separate event.
A room join followed by a close cannot identify a player's deck or establish
that the browser crashed. Keep the existing transport and diagnostics behavior.

## Behavior

- Keep the three deck names and zone sizes. Replace prohibited cards and
  excess copies across the Main, Extra and Side Decks. The server continues
  to decide legality under its own rules.
- New libraries use the updated files. Existing browsers initialize from
  IndexedDB, so changing the files alone would leave returning players stuck.
  In one transaction, upgrade only unlinked local copies that exactly match the
  previous name and every card in order in all three zones. Preserve edits,
  renamed decks and any rows with account links. A nonempty library never
  regains deleted presets. As before, an empty library gets all three. A background
  migration must never overwrite an independent cloud edit.
- Display waiting-room deck rejection feedback near the deck controls until
  the player switches decks, succeeds or leaves. The room stays usable.
  The local seat records the last upload and the decks submitted for Ready
  in order. The protocol has no request ID. A NO_READY packet may precede
  the reason, so only a deck error consumes a rejected attempt. Ignore errors
  without an explicit attempt or for a superseded upload. READY clears the
  outstanding attempts. This state survives an unchanged trip to the editor.
  The agent stops on a rejection, just as
  it did on the transient error. Training, side decking, replays and other
  errors keep their existing paths.

## Checks

Check zone sizes and copy limits across all three zones. Seed an existing
library with both unchanged and changed rows, reload and inspect the saved
contents. Exercise rejection and recovery with a controlled transport.
With two isolated clients, choose each preset in a regular Koishi room with
deck checking enabled, confirm both ready states, then start a duel.
