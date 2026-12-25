# Duel chat composer

The flat textarea resets padding and the desktop flex row leaves the autosized
field at the top beside a taller send button. In the toolbar chat drawer,
center both controls on the row's cross axis and inset the text with symmetric
padding. Use border-box sizing so autosizing accounts for padding when wrapping.
Keep the touch height cap and scrolling; the waiting room composer now uses the
same centered, padded row (see [waitroom-chat-input.md](waitroom-chat-input.md)).
The existing useChat hook still owns the draft and clears it after a successful
send. No transport or replay behavior changes.

In Chrome, open chat, type he, compare the field and icon centers, wrap a line,
send and check the outgoing message and restored height. Check the same layout
in Safari on a phone, including access to the button after wrapping.
