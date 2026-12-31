# Classic rooms in the duel lobby

The duel lobby at `/match` offers Classic servers next to Custom Room. The
home page keeps its existing Start Game action. Both desktop and mobile
layouts keep the two lobby actions next to each other. The classic picker
shows the summoning restrictions for 408 and 1103 before a player chooses a
format. Each choice resolves its configured server index by name.

Use an antique card frame for the Classic servers button, the two picker
cards and the shared room form when its current preset is 408 or 1103.
Reuse Dark Magician (sleeve 1070059) for 408 and Stardust Dragon (1070095)
for 1103. Crop each local sleeve around the monster's face without showing
the sleeve border or tournament logo. The brass and silver palettes carry
into the corresponding room forms. Keep the illustrations decorative,
the instructions in localized text and each entire card a single button.
Do not derive the theme from the entry route or keep a separate theme
preference. Switching to an ordinary server must restore the ordinary form.
Check both cards, advanced settings, keyboard navigation, portrait and short
landscape layouts, including switching and dismissal.

The lobby keeps one MatchModal mounted. Custom Room edits a persistent lobby
draft. Choosing a format from the picker creates a separate draft which
lasts only while the room form is open. Both use the same fields and
connection handler. Choosing a format stays on the current page and keeps
the selected deck and browser history intact. Keep keyboard focus inside the
room form while the picker closes. Restore focus to the Classic servers
button only when dismissing the picker or the form. The waiting room can
still request Custom Room with a nickname.

The lobby consumes that request once so a reload will not reopen the dialog.
During exit rc-dialog keeps the last visible form and its event handlers.
Ignore further input and join clicks from that form as soon as it closes.
Closing a classic room discards its draft before ordinary lobby entry, even
when the player selected the classic preset from inside Custom Room. Keep
ordinary server drafts and the saved custom endpoint unchanged. Verify that
a nickname, password and rules entered on Ultra Preemptive survive opening
and cancelling both picker choices.

Keep a manually entered address with its draft so a temporary address never
gets paired with an ordinary room password. Only Custom Room writes its
address to local storage. Passwords remain in memory.

Changing servers or cancelling a classic preset in Custom Room preserves
the edited nickname. It resets the password, fallback name, rule fields and
validation. The lobby loader resets the session, and its existing joined
observer routes to the waiting room after server confirmation. The route
veil can retain a departing lobby until the animation finishes. Abort a
pending join when the path changes and only navigate on confirmation while
the lobby route matches. A successful join closes the dialog immediately.
Ignore submit and cancel during its exit so neither can replace or
disconnect the confirmed session while the waiting-room module loads. Keep
the 408 hint and the 1103 path, AI and spectator restrictions. The [1103 editor pool](1103-environment.md#deck-editor)
is independent of the room preset. Packet layout, saved deck IDs and
replays remain unchanged.

After a duel, guests on both classic servers use the named-room return
path with the original room code. Keep menu lookup limited to Koishi and
Ultra Preemptive, the two presets with verified room lists. The guest
tests in `custom-room-rematch.spec.ts` check the second join on both servers.

## Rules and transport

Both servers accept the existing 20 UTF-16 unit join password. A plain
password goes through unchanged. AdvancedRoomOptions composes the same short
codes and room name used by the lobby. Live STOC_JOIN_GAME replies from each
preset confirmed the following settings in separate, fresh named rooms.

| Codes | 408 and 1103 results |
| --- | --- |
| M,TM10,ST6 | Match, 600 seconds, six starting cards |
| LP6000,DR2 | 6000 LP, two cards per draw |
| T,NC,NS,TM20 | Tag, deck check and shuffle off, 999 seconds |
| TM0,ST40,DR0 | Unlimited, 40 starting cards, zero draws |
| LP99999,TM90 | 99999 LP, 90 seconds |

The default 408 reply reports list 1903781364, rule 5 and 240 seconds. 1103
reports list 1944862801, rule 2 and 180 seconds. Keep the server's format by
omitting card pool, banlist and master rule overrides from both the classic
controls and generated codes. The general banlist catalog belongs to the
modern formats. Koishi and Ultra Preemptive keep all existing controls. A
free-form endpoint keeps plain password entry only.

## Verification

Check eligibility and code generation with unit tests. In Chrome, open
`/match` directly and via Start Game. Verify the separate entry, picker
cancellation, history, descriptions, addresses, passwords, visible rules,
switching in both directions and ordinary lobby re-entry. Verify keyboard
focus after both dialogs close. Exercise fresh plain and advanced rooms on
both live endpoints, checking outgoing join passwords and server replies.
Check small screens and the retained preview using a local origin accepted
by 1103 (127.0.0.1 on port 4173 or 5173).
