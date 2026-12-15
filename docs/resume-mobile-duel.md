# Resume a live duel from the Home Screen

## Failure and scope

A suspended standalone page can return with a closed WebSocket. The error handler closes the stream and dismisses pending choices. Checking the socket on focus alone leaves the player behind the disconnect banner. Restore a seated player on `/duel` while the page and the server's original duel still exist. Leave a healthy connection alone. Do not restart matchmaking, replay a response, or auto-ready a room.

This is an in-memory recovery. A process killed by the OS, an expired room, a server without reconnect support, observers, local playback and training are outside it. A normal foreground disconnect retains the existing failure UI.

## Session and handshake

- The connection owner in Match retains the original address, nickname and join code for the live session only. Keep the last successful waiting-room UPDATE_DECK bytes with it. [SrvPro](https://github.com/mycard/srvpro/blob/35de43716ef33029f3c777f9551ff442f28210a0/ygopro-server.coffee#L1031-L1102) checks the starting deck byte for byte, even after side decking. Never read the current library selection or persist credentials.
- Arm recovery when the installed app backgrounds during play. Handle a transport failure before or shortly after visibility returns, starting the 15-second grace period only once the page is both visible and online. Cancel the previous stream and its choices, replace the UI connection and use the existing attempt identity to reject late callbacks. A normal close after a server result must still drain queued packets, including when a send detects the closed socket. An unconfirmed surrender request does not end a duel. A single foreground attempt has a deadline, a cancel action and the usual failure path.
- Send PLAYER_INFO and JOIN_GAME to the same endpoint. Check the server's room mode, seat and seated roster before sending only the saved deck. Ignore spectator entries in the reconnect roster. A lobby acknowledgement cannot unlock the board. Require a field snapshot for the original perspective. Reject an incompatible handshake and keep the old board unavailable.
- Koishi sends DUEL_START, a synthetic MSG_START, turn markers and phase, MSG_RELOAD_FIELD, zone queries and any pending prompt. SrvPro consumes FIELD_FINISH. Drop the redundant start and repeated current turn before recording and dispatch. On the second player’s turn Koishi sends both 0 and 1. Require a valid phase following the last turn marker before accepting the field. Compare the last turn marker separately with the last recorded owner and the displayed owner. An earlier packet may have reached the recorder but still be waiting for an animation when the stream closes. The protocol does not specify an absolute turn number in the snapshot. Preserve the in-progress recording and route, and feed the snapshot and subsequent packets through the normal ordered handlers. Rebind board controls to the new connection. Keep notifications mounted so a previous chat or dice roll does not appear again. Keep the chat history and draft mounted across recovery and send the draft only on explicit submission after recovery.

## Tag teams

[TagDuel.RequestField](https://github.com/moecube/ygopro/blob/ca3f921bed80237327663a3a33c3a738267b1083/gframe/tag_duel.cpp#L2016-L2047) sends one to four turn markers and omits intervening TAG_SWAP messages. For engine sides A and B, the active pairs cycle through A1/B2, A1/B1, A2/B1 and A2/B2. Resolve room seats in the original play order before processing the clock. This lets the correct partner confirm the time limit. Update the name record if the active pair changed. The four-turn cycle only identifies the shortest forward distance, so a full unseen cycle cannot be counted from this snapshot alone.

## Verification

Test handshake validation, duplicate notifications, cancellation, stale callbacks, an intact socket and a changed turn. Use two test players and an installed iOS simulator web app. Compare the turn, field, hand and both LP across suspension. Verify that an opponent's move appears, and that a legal post-return phase change reaches the other player. Exercise replay and ordinary disconnect behavior and run type checking, lint, unit tests and a build.
