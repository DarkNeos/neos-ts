# Classic rooms from the home page

Players should see the summoning restrictions before choosing a format. Home
opens a localized dialog with just 408 and 1103. The choice navigates to
`/match` with the preset name in router state. The lobby resolves the name
against configured servers and opens its existing MatchModal. No password,
address or rule travels in router state or the URL.

The lobby owns dialog visibility for its lifetime. After opening a shortcut it
replaces the current history entry without the opening flags, preserving any
nickname and other state. Reloading the page will not reopen a closed dialog. Entering from the waiting
room still opens the same dialog with the player's nickname. Closing a classic
shortcut discards its draft before ordinary lobby entry. Changing server in
the form resets the password, fallback name, rule fields and validation. The
lobby loader resets the session, and its existing joined observer routes to
the waiting room after server confirmation. The route veil can retain a
departing lobby until the animation finishes. Abort a pending join when the
path changes and only navigate on confirmation while the lobby route matches.
A successful join closes the dialog immediately. Ignore submit and cancel
during its exit so neither can replace or disconnect the confirmed session
while the waiting-room module loads. Keep the 408 hint and the 1103 path,
AI and spectator restrictions. No changes to packets, decks or replay.

## Rules and transport

Both servers accept the existing 20 UTF-16 unit join password. A plain password
goes through unchanged. AdvancedRoomOptions composes the same short codes and
room name used by the lobby. Live STOC_JOIN_GAME replies from each preset
confirmed the following settings in separate, fresh named rooms.

| Codes | 408 and 1103 results |
| --- | --- |
| M,TM10,ST6 | Match, 600 seconds, six starting cards |
| LP6000,DR2 | 6000 LP, two cards per draw |
| T,NC,NS,TM20 | Tag, deck check and shuffle off, 999 seconds |
| TM0,ST40,DR0 | Unlimited, 40 starting cards, zero draws |
| LP99999,TM90 | 99999 LP, 90 seconds |

The default 408 reply reports list 1903781364, rule 5 and 240 seconds.
1103 reports list 1944862801, rule 2 and 180 seconds. Keep the server's format
by omitting card pool, banlist and master rule overrides from both the classic
controls and generated codes. The general banlist catalog belongs to the modern
formats. Koishi and Ultra Preemptive keep all existing controls. A free-form
endpoint keeps plain password entry only.

## Verification

Check eligibility and code generation with unit tests. In Chrome, verify the
two descriptions, address, password, rule visibility, both switching directions,
cancellation and ordinary lobby re-entry. Exercise fresh plain and advanced
rooms on both live endpoints, checking outgoing join passwords and server
replies. Check small screens and the retained preview using a local origin
accepted by 1103 (127.0.0.1 on port 4173 or 5173).
