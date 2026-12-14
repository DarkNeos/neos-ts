# From the lobby to the field

PR #24 established the paper panels, dark headings, squared controls and yellow action marks on the home, lobby, settings, editor and waiting room. Carry those cues into the duel and side-deck routes. The play surface stays dark to separate the cards and their game-specific signs from the surrounding controls.

## Ownership and compatibility

Use the application ConfigProvider for Ant components and portals, including confirmations created by App.useApp. Reuse the lobby dialog frame for protocol prompts, training and replay extraction. NeosModal still owns minimize, bounded dragging, right-click dispatch and the lightly shaded movable mask. Keep a translucent surface for movable prompts. Preserve independent stacking for card inspection, result and training exit. The centered field retains its camera, card geometry, wire values and server-driven lifecycle. Narrow screens need physical-width controls outside that scaled field and scroll access to all deck zones.

## Inventory and acceptance

| Entry | Surfaces and transition to check |
| --- | --- |
| Home and shared rail | Account, sign-in, mobile navigation, full screen and settings. Settings sections and account menu return focus to the opener. |
| Lobby | Queue and deck picker, private room, custom server, watch, solo AI choice, replay import, appearance and sleeve catalog. Cancel returns to lobby. Replay extraction saves or exports an available deck. |
| Editor | Library groups and menus, import, deck name, delete, filters, card detail, remote deck preview and draft replacement or save confirmation. Training options validate before connecting. |
| Room | Deck and readiness, seats including observer and empty states, chat, rock-paper-scissors and turn-order popovers. Server acknowledgement controls progress. |
| Duel board | Live, observer, training and replay share cards, stats, clock, hints, zone inspection, field selection, phase/status, chain mode, card action menu, chat and action history. An observer cannot send participant actions. |
| Duel messages | Choose cards, actions, sums and tributes or toggle a selection. Order cards. Allocate counters. Select an option or effects, answer yes/no or a chain, declare a card/number, select position, inspect revealed cards. Minimize or drag where supported. Submit only a valid response. |
| Duel exits and failures | Surrender confirmation, waiting and error notices, disconnect/retry, result, replay save, training resume/discard/save and route-load failure. Stale choices close on reset. |
| Replay | Import from lobby, pause/resume, step, seek or restart, inspect a card, extract decks, close result or leave locally. |
| Side deck | Inspect a card, move between zones, reset and submit. Keep section counts, room chat and the subsequent first/second choice available. |

Use desktop and mobile Chrome, the real-server option scenario, packet-backed prompt/room tests and a managed replay. Check actual clicks and submitted responses, capture the board and overlays, and verify the production bundle served from outside the workspace pool.

## Field and viewport details

Health panels use an edge mark for the active turn. The phase control retains owner colors and the indication of an available move. The selected card frame uses yellow over artwork. Status notes in the inspection drawer use dark colors on paper, while renamed cards retain their yellow title on ink. The replay toolbar renders in the viewport with a width limit derived from the scaled board so the rightmost hand card stays clickable. On portrait phones the toolbar spans the lower edge and the life panels reserve its measured height. The side-deck screen uses two adjacent panels at tablet widths and stacks the zones, details and chat on phones.

The browser regressions exercise a real click on a replay hand card and a subsequent deck-extraction dialog at 1440 and 390 pixels. The side-deck fixture checks zone access, the update-deck packet and the next game's turn selection at 390 pixels. The direct waiting-room route retains the disconnected-room recovery introduced in #24.

### First paint of a duel prompt

Ant Design owns the panel’s opacity during entrance and exit. A blanket CSS transition on the duel panel also interpolated the switch to its transparent starting state, briefly showing the panel at full opacity before the fade. The panel keeps its positioning styles and leaves opacity to the existing dialog animation. Chrome tests sample the first and subsequent openings on desktop and phone viewports, check the instant appearance with animations disabled, and submit each choice once.

### Card picker during a special summon

The idle-command handler opens the shared card picker when a pile contains
several eligible monsters. A protocol request can also open this picker through
the duel selection store. Both paths mount a new dialog for each request.
With motion enabled, the lobby entrance starts the panel transparent, moves
and clips it, then animates the title and mask while the player can interact.

Show this picker at its final position and opacity on its first visible frame.
Use the dialog's existing transition controls at the shared picker call site.
The selection process still owns the candidates, confirmation and response.
Replay continues to skip player input.

In Chrome, open a multi-candidate special summon twice, sample the panel and
first candidate on animation frames, then select different candidates. Check
that each confirmation sends the chosen server index exactly once.
