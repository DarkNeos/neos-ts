# Returning to a custom room

A player who saves or skips the recording of a completed custom duel can
return to the waiting room or leave for the lobby. Each player decides
independently. Returning never readies the player. The original host starts
the next duel after both players have chosen their decks and readied again.

## What the servers support

[SRVPro](https://github.com/mycard/srvpro/blob/35de43716ef33029f3c777f9551ff442f28210a0/ygopro-server.coffee#L1547-L1550)
removes the room on process exit.
[SRVPro2](https://github.com/purerosefallen/srvpro2/blob/9ff7ba15ed6b96ccb9832abb3e82d9193302a3b4/src/room/room.ts#L710-L739)
changes sides within a match and finalizes the room at match end. Its
reconnect service restores an unfinished duel. Neither implementation exposes
a return-to-lobby command for a finished room. These are source observations,
not a guarantee about every deployment. Reuse the existing join protocols.

* For [MyCard private rooms](https://github.com/mycard/srvpro/blob/35de43716ef33029f3c777f9551ff442f28210a0/ygopro-server.coffee#L2430-L2528),
  retain the original create options or join title in memory. Check the account
  and acquire a fresh rotating secret for each new handshake. Only the creator
  sends a create request. A guest can safely retry joining by title.
* Ordinary [named joins](https://github.com/purerosefallen/srvpro2/blob/9ff7ba15ed6b96ccb9832abb3e82d9193302a3b4/src/room/room-manager.ts#L43-L60)
  also create a room if it is absent. Koishi and Ultra Preemptive both serve
  the [L menu](https://github.com/purerosefallen/srvpro2/blob/9ff7ba15ed6b96ccb9832abb3e82d9193302a3b4/src/join-handlers/join-roomlist.ts).
  Guests wait for a waiting entry before sending the full original code.
  This menu is a hint only. Names may be clipped and the host may leave
  between lookup and join. Hidden rooms containing a dollar sign and other
  servers lack that lookup. Give the host a head start in that case. A guest
  assigned host must close immediately and back off. Such servers can briefly
  allocate an empty room before reporting the role. Never keep it or ready it.

## Session boundaries

Keep the return details only on a live session created by the two lobby
forms. Exclude menus, random codes, solo, matchmaking, observers, training,
Agent sessions and playback. The result dialog still owns recording. For
singles a dismissed WIN suffices. Only the ordered DUEL_END opens the choice
for matches and tag, as a tag match can also report mode 2. CHANGE_SIDE
continues through the existing side editor.
Keep incoming replay packets flowing while the result is displayed.

If WIN was dismissed before DUEL_END, give the old server its five-second
replay window before joining. Reject the server's [pre-reconnect notice](https://github.com/purerosefallen/srvpro2/blob/9ff7ba15ed6b96ccb9832abb3e82d9193302a3b4/src/feats/reconnect/index.ts#L338-L381)
before it can send a convincing copy of the old roster and request a deck.
Trim the room list lookup as the server does, keeping the full join code.
Match the decoded title if the server cuts a surrogate pair. Distinct names
can produce identical pages. Bound room browsing to 128 pages per lookup
and keep the stricter loop check for bot menus.

Use a single cancelable sequence with a deadline. End the previous session
and reset duel, recording, side and room state. Preserve the deck library.
Validate the new server rules, seated role and original opponent before
exposing controls. Discard stale spectator or in-progress traffic before
recording. Stop on exit, session replacement, success or timeout. Offer a
lobby exit throughout. Never include room codes or account material in
navigation, storage, diagnostics or errors.

## Verification

Exercise membership, roles, rule changes and stale packets in unit tests.
In Chrome use two independent clients, non-default LP and guest-first
settlement. Check both roles, two fresh starts, opposite results and
separate downloaded recordings. Simulate unavailable rooms, cancellation,
MyCard requests, side decking and ordinary matchmaking. Check the returned
room in a browser using the built preview.
