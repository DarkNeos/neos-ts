# Current diagnostic IDs in the lobby and duel

On a portrait phone the account menu's only nested action can appear over
the duel lobby heading. Remove the entire Help and feedback group from
Layout's shared account items, its open state and the recent-ID dialog.
There is no replacement history entry. The remaining actions keep their
current order and settings still closes the dropdown.

PageDiagnostics still assigns the displayed page's error ID. The waiting
room and duel use the active connection's ID. Both paths use CopyCase,
as do connection notices. Tell players to copy before the existing
redirect, since the menu no longer offers recovery. Keep diagnostic
collection, local retention, delivery retries and replay isolation unchanged.

In portrait and desktop Chrome, open the account menu on /match, check
both labels are absent, dismiss it and reopen it to launch settings.
Check the title and taps in portrait Safari. In the built Chrome fixture,
compare the clipboard with the current error ID and the collector event
before leaving the fallback. Check the live ID survives a duel error and
that a subsequent replay has a separate ID.
