# Connection feedback across the client

A player who switches tabs during a connected duel gets a reminder on return. The default blue Ant alert and yellow hover text on a white button made the action hard to read over the field. The connection store, initialization store and current route determine the message and actions. The visibility and network listeners, the blocking layer, the replay download and the destination after leaving a session all belong to the existing session flow.

## Presentation

Use the duel heading's ink surface, light text and yellow edge for the viewport-level connection notice. A warning symbol and warm edge identify a failure or offline state. Reserve solid yellow for the acknowledgement. Use paper and dark teal for secondary actions, including their hover and pressed states. The icon and message stay together as actions wrap on narrow screens. Long resource errors must wrap and remain accessible even on short screens.

Inline notices on paper, temporary messages, chat notifications, keyboard focus in card lists and the chain list need the same distinction between foreground and surface. Preserve the chain owner, resolution, negation and target indicators. Existing paper dialogs, light navigation, artwork and the on-field game symbols retain their established roles.

## Route inventory

| Entry | Components and states |
| --- | --- |
| Home and settings | Entry and resource progress, sign-in/start, navigation, account menu, language, audio, animation and duel settings. |
| Lobby and spectating | Queue, deck library, custom room, watch list and empty results, AI, appearance, replay import and extraction. Shared connection and temporary feedback overlay these routes. |
| Deck editor and training | Library, draft, card database, filters, details, empty/loading results, editor actions, training options, inline deck notice and validation feedback. |
| Waiting room | Seats, empty or disconnected room, role, deck, ready, chat, sign and first-player choice. |
| Duel and spectator field | Cards, zones, stats, phase, clock, selection, chain list, toolbars, card inspection, movable and minimized choices, notices, chat, history, result and disconnect. |
| Side deck and replay | Zone counts, reset/submit and next choice. Replay transport, inspection, prompts, extraction and leave share the field and dialogs. |

## Verification

Exercise the return reminder with real browser tabs in a connected AI duel at desktop and phone widths. Verify dismissal and a subsequent duel action. Use deterministic network and protocol fixtures for timeout, offline, initialization retry, card focus, chain resolution and disconnect. Exercise shared components from the route that owns their public controls and record the trigger, result and screenshot for human review.

The unsupported-message alert also needs a viewport portal. Inside the scaled board, a life panel could cover the first line and the close control could fall below another field layer. The alert and the connection notice share viewport bounds. The connection notice remains above the session blocker. Closing an unsupported-message alert continues to send the existing surrender packet and return to the lobby.

Ant uses separate foreground tokens for the resting primary button, its hovered/pressed state, and secondary actions. Verify the computed colors after the hover transition has finished. On the returned-to-duel notice, the hovered acknowledgement uses ink text on a yellow background.

The connection notice reserves its measured height for top-of-screen chat and temporary messages. Both use body portals. Resizing a window or wrapping the actions on a phone updates that space, and dismissing the banner releases it.

Incoming duel chat uses an ink header with a chat glyph, the actual sender name and a close control. The paper body wraps the server or player text and scrolls for long messages. On a phone the close target is 44 pixels square. The notification continues to use Ant's existing timeout, close behavior and session reset.
