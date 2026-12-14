# Keeping an unsaved deck name across training

A player edits a local deck, goes second with shuffling enabled and three
starting cards, then exits directly. The editor should retain the new name
and cards. The deck library and IndexedDB should retain the saved version.

## When the editor can accept input

The [route shutters](duel-lobby.md#route-shutters-and-keyboard-focus) keep
the main content inert while the new page appears. The training button can
already be enabled at that point. In Chrome, filling the name during this
interval produced no input event. The test had changed the cards directly,
so the draft was dirty even though it still had the saved name.

Wait for the editor to mount and the route veil to disappear, as in the
deck order tests. Fill the name through the input and verify it before
opening training. This also works with motion disabled. Keep the existing
route interaction guard and draft lifecycle unchanged.

## Verification

The training dialog reads the current editor draft into a session snapshot.
On return, `DeckDraft` resumes synchronization while preserving dirty edits.
Exercise a local rename before suspension and verify that resetting after
resume still restores the saved version.

Run the Chrome case `supports going second and shuffling, and remembers the settings`.
It checks the handshake, turn choice, connection closure, editor name, card
order, dirty flag, local selection and stored deck. Reopening the dialog
also checks that the three training options survive the round trip.
