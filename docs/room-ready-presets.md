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
  regains deleted presets. As before, an empty library gets all three.
  A background migration must never overwrite an independent cloud edit.
- Display waiting-room deck rejection feedback near the deck controls until
  the player switches decks, succeeds or leaves. The room stays usable.
  The local seat records the last upload and tracks each expected check
  in wire order. The protocol has no request ID. Each Ready attempt expects
  one check after the send succeeds. A failed Ready send leaves only the
  successful upload recorded. The configured Koishi server also checks passive uploads
  followed by HS_NOT_READY. A READY or DECKERROR settles one check.
  NO_READY can precede a rejection or acknowledge cancellation.
- Other endpoints do not advertise this behavior in JOIN_GAME. Count
  both uploads and explicit attempts. More results than explicit attempts
  establish implicit checking for this seat. While either mode is possible,
  show an ambiguous error as the server's last response, without attributing
  it to the selected deck. Subsequent results replace it. Unexpected errors
  outside the tracked submissions retain the original transient feedback.
- Changing decks invalidates earlier checks but preserves their positions,
  even if the player switches back before a reply arrives. A failed upload
  still clears old feedback and retains the last successful upload key for
  synchronization. This also applies
  after manual takeover of an agent session with passive uploads disabled.
  A trip to the editor without changes preserves the message. The agent
  stops on rejection as before. Training, side decking, replays and other
  errors keep their existing paths.

## Checks

Check zone sizes and copy limits across all three zones. Seed an existing
library with both unchanged and changed rows, reload and inspect the saved
contents. Exercise rejection and recovery with a controlled transport.
With two isolated clients, choose each preset in a regular Koishi room with
deck checking enabled, confirm both ready states, then start a duel.
