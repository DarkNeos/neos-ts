# Edit the deck shown in the lobby

The lobby picker commits a local or personal cloud entry to `deckLibraryStore`.
The preview shows that entry's name, counts and artwork. Make the entire strip
one link to `/build` inside the existing labelled region. Preserve the heading,
zone descriptions and header controls. Use the lobby focus ring and an accented
border to indicate the link to keyboard and pointer users.

The editor normally syncs with the library but deliberately keeps unsaved drafts
and online previews. A plain route change can therefore show another deck. Pass
the entry ID in navigation state so the editor can distinguish an explicit edit
request from ordinary navigation, even for local and cloud decks with identical
names. Consume the request once on a new navigation after the database is ready
and any save has settled. Do not replay it on browser history traversal.

Use the editor's existing selection flow when the requested entry is still
selected and differs from the open draft. It already protects edits, handles
errors and rejects stale loads. Keeping the draft leaves it open in the editor.
Discarding it opens the chosen deck. For an identical entry, ordinary sync
retains edits. The header button, direct visits and training return keep their
existing behavior. No changes to persistence, network protocols or duel state
are needed.

Verify all three zones against the shipped Hero and Drytron decks in Chrome.
Exercise name, count, artwork and empty space, the header controls, keyboard
activation, renaming and both answers to the discard prompt. Check the same
interaction after scrolling in iOS Safari and run the draft unit tests.
