# First visit to the duel lobby

Players can reach several different room forms from /match. In particular,
two-on-two games use Custom Room, and the two MC queues apply different
rules. The lobby header offers a Lobby tour for guests and signed-in players.
It starts automatically once the lobby resources are ready and the entrance
or route transition has cleared. Players can also start it from the header.

## What the guide shows

Ten steps point to Deck Edit, Single Player, Custom Room for tag play,
Classic servers, Custom Room for advanced rules, the competitive and casual
queues, Replay, Spectator List and Appearance. The Simplified Chinese
guide opens with short hints about deck editing, one-on-one play against
the AI, the menu path for tag rooms and classic play. Players choose
408 or 1103 after opening Classic servers.
The next steps point to advanced room options and distinguish ranked
ladder play from casual matchmaking. The hints describe the modes
without starting a game or changing the selected deck.

Next and Finish only change the tour. They never activate a mode, change a
deck, edit a room draft or contact a server. A player can still click the
highlighted button. Menus and dialogs take priority over the guide and own Escape
while open, including the frame when a dialog first appears. The lobby
checks the focused control when the automatic tour starts and when a
resize brings the target back into view. If a dialog is open during a
resize, the guide checks the restored focus when the dialog closes.
The check follows each automatic scroll once the hint has its final
size, even when a rapid resize ends at the original viewport dimensions.
A partially visible button keeps focus. If the hint or scrolling hides
it completely, focus moves to Next so Enter cannot activate a hidden mode.
The editor still focuses Next. Closing or finishing the lobby guide brings
the launcher back into view and restores focus, even if it already had
focus when the player scrolled away and pressed Escape.
Reopening it always starts at Deck Edit.

## Ownership and compatibility

Match owns its current step. The shared tour presents the same callout,
highlight, progress and keyboard controls as the deck editor. Each page
resolves its own targets and keeps its own actions. The overlay measures
the real controls in viewport coordinates and follows scrolling and
resizing. Keep the editor's card selection, inspector and tab logic local
to the editor.

Remember the first visible step immediately, even if the player leaves
early. Store the lobby preference in neos.matchTour.seen independently
of neos.deckTour.seen. Both fall back to session storage and then to
memory within the document. Recheck the preference before revealing a
pending automatic tour in case another tab has already shown it.

## Checks

Use fresh Chrome contexts on desktop and mobile. Hold the initial curtain
and delay resources to check that neither consumes the visit. Check early
dismissal, completion, reload, navigation in both directions between the
editor and lobby, two manual restarts and keyboard focus. Inspect each
anchor and instruction, the tag and classic server choices and the final
password preview. Monitor network and preference changes while advancing.
Run the existing deck tour and lobby regressions alongside the unit checks
for positioning and first-visit state.
