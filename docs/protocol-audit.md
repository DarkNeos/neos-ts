# Upstream wire protocol audit

The core writes GAME messages into an unframed byte stream. The host both consumes that stream and generates additional GAME messages from card queries and room state. Its network wrapper adds a little-endian u16 length including the opcode. CTOS and STOC have independent opcode spaces. References below are pinned to the audited sources. The host pins core `e5ce3178a7d78d3d31de0ef40993cb83b34772ce`; the current core also marks publicly revealed cards with position bit 7. Overlay subsequences occupy the same physical byte and retain all eight bits.

Each layout below excludes its opcode. Fields default to u8, `h` denotes a two-byte word and `w` a four-byte word, little endian unless marked BE. Code flags and query masks use unsigned bit patterns, while ATK, DEF, and integer responses can be signed. A star denotes a u8 count followed by that many records. Fixed strings contain 20 UTF-16LE code units; chat includes a terminating zero. The fixture hex in `tests/fixtures/upstream-wire.json` follows these layouts; the tests also exercise the adapter and unframed replay reader. Reserved rows have no invented payload.

| Record | Ordered fields |
|---|---|
| loc4 | controller zone sequence position |
| loc3 | controller zone sequence |
| card | code:w loc3 |
| activate | card desc:w |
| attackable | card direct |
| located | code:w loc4 |
| tribute | card release |
| counterCard | card available:h |
| sumCard | card operand:w |
| chainEntry | flag forced code:w loc4 desc:w |
| hostInfo | list:w rule mode duelRule noCheck noShuffle pad3 lp:w hand draw limit:h |

## CTOS (19)

| ID | Message | Payload | Source |
|---:|---|---|---|
| 0x01 | CTOS_RESPONSE | `response` | [netserver.cpp L243](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L243) |
| 0x02 | CTOS_UPDATE_DECK | `mainCount:w sideCount:w deckCodes` | [netserver.cpp L269](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L269) |
| 0x03 | CTOS_HAND_RESULT | `hand` | [netserver.cpp L277](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L277) |
| 0x04 | CTOS_TP_RESULT | `first` | [netserver.cpp L288](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L288) |
| 0x10 | CTOS_PLAYER_INFO | `name:fixed` | [netserver.cpp L299](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L299) |
| 0x11 | CTOS_CREATE_GAME | `hostInfo name:fixed pass:fixed` | [netserver.cpp L318](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L318) |
| 0x12 | CTOS_JOIN_GAME | `version:h pad:h gameid:w pass:fixed` | [netserver.cpp L364](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L364) |
| 0x13 | CTOS_LEAVE_GAME | `-` | [netserver.cpp L372](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L372) |
| 0x14 | CTOS_SURRENDER | `-` | [netserver.cpp L378](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L378) |
| 0x15 | CTOS_TIME_CONFIRM | `-` | [netserver.cpp L251](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L251) |
| 0x16 | CTOS_CHAT | `chat` | [netserver.cpp L257](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L257) |
| 0x17 | CTOS_EXTERNAL_ADDRESS | `ipv4:be hostname:chat` | [netserver.cpp L309](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L309) |
| 0x20 | CTOS_HS_TODUELIST | `-` | [netserver.cpp L384](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L384) |
| 0x21 | CTOS_HS_TOOBSERVER | `-` | [netserver.cpp L390](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L390) |
| 0x22 | CTOS_HS_READY | `-` | [netserver.cpp L396](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L396) |
| 0x23 | CTOS_HS_NOTREADY | `-` | [netserver.cpp L397](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L397) |
| 0x24 | CTOS_HS_KICK | `seat` | [netserver.cpp L403](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L403) |
| 0x25 | CTOS_HS_START | `-` | [netserver.cpp L414](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/netserver.cpp#L414) |
| 0x30 | CTOS_REQUEST_FIELD | `-` | [network.h L276](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/network.h#L276) |

## STOC (23)

| ID | Message | Payload | Source |
|---:|---|---|---|
| 0x01 | STOC_GAME_MSG | `gameMessage` | [duelclient.cpp L286](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L286) |
| 0x02 | STOC_ERROR_MSG | `error pad3 code:w` | [duelclient.cpp L292](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L292) |
| 0x03 | STOC_SELECT_HAND | `-` | [duelclient.cpp L400](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L400) |
| 0x04 | STOC_SELECT_TP | `-` | [duelclient.cpp L404](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L404) |
| 0x05 | STOC_HAND_RESULT | `hand0 hand1` | [duelclient.cpp L410](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L410) |
| 0x06 | STOC_TP_RESULT | `reserved` | [duelclient.cpp L424](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L424) |
| 0x07 | STOC_CHANGE_SIDE | `-` | [duelclient.cpp L427](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L427) |
| 0x08 | STOC_WAITING_SIDE | `-` | [duelclient.cpp L460](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L460) |
| 0x09 | STOC_DECK_COUNT | `main0:h extra0:h side0:h main1:h extra1:h side1:h` | [duelclient.cpp L469](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L469) |
| 0x11 | STOC_CREATE_GAME | `reserved` | [network.h L130](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/network.h#L130) |
| 0x12 | STOC_JOIN_GAME | `hostInfo` | [duelclient.cpp L484](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L484) |
| 0x13 | STOC_TYPE_CHANGE | `role` | [duelclient.cpp L568](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L568) |
| 0x14 | STOC_LEAVE_GAME | `reserved` | [network.h L149](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/network.h#L149) |
| 0x15 | STOC_DUEL_START | `-` | [duelclient.cpp L668](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L668) |
| 0x16 | STOC_DUEL_END | `-` | [duelclient.cpp L745](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L745) |
| 0x17 | STOC_REPLAY | `replay` | [duelclient.cpp L782](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L782) |
| 0x18 | STOC_TIME_LIMIT | `player pad time:h` | [duelclient.cpp L834](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L834) |
| 0x19 | STOC_CHAT | `player:h chat` | [duelclient.cpp L847](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L847) |
| 0x20 | STOC_HS_PLAYER_ENTER | `name:fixed seat` | [duelclient.cpp L890](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L890) |
| 0x21 | STOC_HS_PLAYER_CHANGE | `status` | [duelclient.cpp L927](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L927) |
| 0x22 | STOC_HS_WATCH_CHANGE | `count:h` | [duelclient.cpp L991](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L991) |
| 0x23 | STOC_TEAMMATE_SURRENDER | `-` | [duelclient.cpp L1005](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L1005) |
| 0x30 | STOC_FIELD_FINISH | `-` | [network.h L300](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/network.h#L300) |

## MSG (93)

| ID | Message | Payload | Source |
|---:|---|---|---|
| 0x01 | MSG_RETRY | `-` | [playerop.cpp L77](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L77) |
| 0x02 | MSG_HINT | `type player desc:w` | [processor.cpp L633](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L633) |
| 0x03 | MSG_WAITING | `-` | [duelclient.cpp L1310](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L1310) |
| 0x04 | MSG_START | `role rule lp0:w lp1:w main0:h extra0:h main1:h extra1:h` | [duelclient.cpp L1318](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L1318) |
| 0x05 | MSG_WIN | `winner reason` | [processor.cpp L4866](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L4866) |
| 0x06 | MSG_UPDATE_DATA | `player zone queries` | [duelclient.cpp L1364](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L1364) |
| 0x07 | MSG_UPDATE_CARD | `player zone sequence query` | [duelclient.cpp L1372](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L1372) |
| 0x08 | MSG_REQUEST_DECK | `reserved` | [network.h L307](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/network.h#L307) |
| 0x0a | MSG_SELECT_BATTLECMD | `player *activate *attackable main2 end` | [playerop.cpp L33](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L33) |
| 0x0b | MSG_SELECT_IDLECMD | `player *card *card *card *card *card *activate battle end shuffle` | [playerop.cpp L85](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L85) |
| 0x0c | MSG_SELECT_EFFECTYN | `player code:w loc4 desc:w` | [playerop.cpp L181](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L181) |
| 0x0d | MSG_SELECT_YESNO | `player desc:w` | [playerop.cpp L202](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L202) |
| 0x0e | MSG_SELECT_OPTION | `player *w` | [playerop.cpp L224](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L224) |
| 0x0f | MSG_SELECT_CARD | `player cancel min max *located` | [playerop.cpp L258](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L258) |
| 0x10 | MSG_SELECT_CHAIN | `player n special hint0:w hint1:w chains[n]` | [playerop.cpp L354](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L354) |
| 0x12 | MSG_SELECT_PLACE | `player count excluded:w` | [playerop.cpp L444](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L444) |
| 0x13 | MSG_SELECT_POSITION | `player code:w positions` | [playerop.cpp L500](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L500) |
| 0x14 | MSG_SELECT_TRIBUTE | `player cancel min max *tribute` | [playerop.cpp L534](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L534) |
| 0x16 | MSG_SELECT_COUNTER | `player counter:h total:h *counterCard` | [playerop.cpp L608](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L608) |
| 0x17 | MSG_SELECT_SUM | `mode player sum:w min max *sumCard *sumCard` | [playerop.cpp L661](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L661) |
| 0x18 | MSG_SELECT_DISFIELD | `player count excluded:w` | [playerop.cpp L446](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L446) |
| 0x19 | MSG_SORT_CARD | `player *card` | [playerop.cpp L765](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L765) |
| 0x1a | MSG_SELECT_UNSELECT_CARD | `player finish cancel min max *located *located` | [playerop.cpp L301](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L301) |
| 0x1e | MSG_CONFIRM_DECKTOP | `player *card` | [libduel.cpp L1012](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/libduel.cpp#L1012) |
| 0x1f | MSG_CONFIRM_CARDS | `player skipPanel *card` | [operations.cpp L407](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L407) |
| 0x20 | MSG_SHUFFLE_DECK | `player` | [field.cpp L993](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/field.cpp#L993) |
| 0x21 | MSG_SHUFFLE_HAND | `player *w` | [field.cpp L973](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/field.cpp#L973) |
| 0x22 | MSG_REFRESH_DECK | `player` | [duelclient.cpp L2430](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L2430) |
| 0x23 | MSG_SWAP_GRAVE_DECK | `player` | [field.cpp L1105](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/field.cpp#L1105) |
| 0x24 | MSG_SHUFFLE_SET_CARD | `zone n oldLocations[n] newLocations[n]` | [operations.cpp L2658](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L2658) |
| 0x25 | MSG_REVERSE_DECK | `-` | [processor.cpp L5077](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L5077) |
| 0x26 | MSG_DECK_TOP | `player offset code:w` | [processor.cpp L703](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L703) |
| 0x27 | MSG_SHUFFLE_EXTRA | `player *w` | [field.cpp L973](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/field.cpp#L973) |
| 0x28 | MSG_NEW_TURN | `player` | [processor.cpp L3761](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L3761) |
| 0x29 | MSG_NEW_PHASE | `phase:h` | [processor.cpp L3792](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L3792) |
| 0x2a | MSG_CONFIRM_EXTRATOP | `player *card` | [libduel.cpp L1034](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/libduel.cpp#L1034) |
| 0x32 | MSG_MOVE | `code:w loc4 loc4 reason:w` | [processor.cpp L692](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L692) |
| 0x35 | MSG_POS_CHANGE | `code:w loc3 previous current` | [operations.cpp L4948](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L4948) |
| 0x36 | MSG_SET | `code:w loc4` | [operations.cpp L2408](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L2408) |
| 0x37 | MSG_SWAP | `code:w loc4 code:w loc4` | [field.cpp L443](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/field.cpp#L443) |
| 0x38 | MSG_FIELD_DISABLED | `disabled:w` | [processor.cpp L4665](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L4665) |
| 0x3c | MSG_SUMMONING | `code:w loc4` | [operations.cpp L1875](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L1875) |
| 0x3d | MSG_SUMMONED | `-` | [operations.cpp L1954](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L1954) |
| 0x3e | MSG_SPSUMMONING | `code:w loc4` | [operations.cpp L2872](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L2872) |
| 0x3f | MSG_SPSUMMONED | `-` | [operations.cpp L2954](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L2954) |
| 0x40 | MSG_FLIPSUMMONING | `code:w loc4` | [operations.cpp L2016](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L2016) |
| 0x41 | MSG_FLIPSUMMONED | `-` | [operations.cpp L2063](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L2063) |
| 0x46 | MSG_CHAINING | `code:w loc4 loc3 desc:w chainIndex` | [processor.cpp L4070](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L4070) |
| 0x47 | MSG_CHAINED | `chainIndex` | [processor.cpp L4284](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L4284) |
| 0x48 | MSG_CHAIN_SOLVING | `chainIndex` | [processor.cpp L4401](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L4401) |
| 0x49 | MSG_CHAIN_SOLVED | `chainIndex` | [processor.cpp L4505](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L4505) |
| 0x4a | MSG_CHAIN_END | `-` | [processor.cpp L4577](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L4577) |
| 0x4b | MSG_CHAIN_NEGATED | `chainIndex` | [operations.cpp L32](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L32) |
| 0x4c | MSG_CHAIN_DISABLED | `chainIndex` | [processor.cpp L4454](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L4454) |
| 0x50 | MSG_CARD_SELECTED | `player *loc4` | [duelclient.cpp L3126](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L3126) |
| 0x51 | MSG_RANDOM_SELECTED | `player *loc4` | [libgroup.cpp L359](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/libgroup.cpp#L359) |
| 0x53 | MSG_BECOME_TARGET | `*loc4` | [processor.cpp L2625](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L2625) |
| 0x5a | MSG_DRAW | `player *w` | [operations.cpp L401](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L401) |
| 0x5b | MSG_DAMAGE | `player amount:w` | [operations.cpp L530](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L530) |
| 0x5c | MSG_RECOVER | `player amount:w` | [operations.cpp L600](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L600) |
| 0x5d | MSG_EQUIP | `loc4 loc4` | [card.cpp L1538](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/card.cpp#L1538) |
| 0x5e | MSG_LPUPDATE | `player life:w` | [libduel.cpp L46](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/libduel.cpp#L46) |
| 0x5f | MSG_UNEQUIP | `loc4` | [duelclient.cpp L3339](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/duelclient.cpp#L3339) |
| 0x60 | MSG_CARD_TARGET | `loc4 loc4` | [card.cpp L2480](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/card.cpp#L2480) |
| 0x61 | MSG_CANCEL_TARGET | `loc4 loc4` | [card.cpp L2493](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/card.cpp#L2493) |
| 0x64 | MSG_PAY_LPCOST | `player amount:w` | [operations.cpp L679](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L679) |
| 0x65 | MSG_ADD_COUNTER | `counter:h loc3 count:h` | [card.cpp L2368](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/card.cpp#L2368) |
| 0x66 | MSG_REMOVE_COUNTER | `counter:h loc3 count:h` | [libcard.cpp L2976](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/libcard.cpp#L2976) |
| 0x6e | MSG_ATTACK | `loc4 loc4` | [processor.cpp L2699](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L2699) |
| 0x6f | MSG_BATTLE | `loc4 atk:w def:w destroyed loc4 atk:w def:w destroyed` | [processor.cpp L2986](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L2986) |
| 0x70 | MSG_ATTACK_DISABLED | `-` | [processor.cpp L2755](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L2755) |
| 0x71 | MSG_DAMAGE_STEP_START | `-` | [processor.cpp L2837](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L2837) |
| 0x72 | MSG_DAMAGE_STEP_END | `-` | [processor.cpp L3249](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L3249) |
| 0x78 | MSG_MISSED_EFFECT | `loc4 code:w` | [processor.cpp L4615](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/processor.cpp#L4615) |
| 0x79 | MSG_BE_CHAIN_TARGET | `reserved` | [network.h L311](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/network.h#L311) |
| 0x7a | MSG_CREATE_RELATION | `reserved` | [network.h L312](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/network.h#L312) |
| 0x7b | MSG_RELEASE_RELATION | `reserved` | [network.h L313](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/network.h#L313) |
| 0x82 | MSG_TOSS_COIN | `player *u8` | [operations.cpp L6465](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L6465) |
| 0x83 | MSG_TOSS_DICE | `player *u8` | [operations.cpp L6533](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L6533) |
| 0x84 | MSG_ROCK_PAPER_SCISSORS | `player` | [operations.cpp L6569](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L6569) |
| 0x85 | MSG_HAND_RES | `packedHands` | [operations.cpp L6582](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L6582) |
| 0x8c | MSG_ANNOUNCE_RACE | `player count available:w` | [playerop.cpp L803](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L803) |
| 0x8d | MSG_ANNOUNCE_ATTRIB | `player count available:w` | [playerop.cpp L843](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L843) |
| 0x8e | MSG_ANNOUNCE_CARD | `player *w` | [playerop.cpp L1008](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L1008) |
| 0x8f | MSG_ANNOUNCE_NUMBER | `player *w` | [playerop.cpp L1039](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L1039) |
| 0xa0 | MSG_CARD_HINT | `loc4 hint value:w` | [libcard.cpp L3346](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/libcard.cpp#L3346) |
| 0xa1 | MSG_TAG_SWAP | `player deck extra faceupExtra hand top:w handCodes[hand] extraCodes[extra]` | [field.cpp L1165](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/field.cpp#L1165) |
| 0xa2 | MSG_RELOAD_FIELD | `rule twoFields chains` | [field.cpp L78](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/field.cpp#L78) |
| 0xa3 | MSG_AI_NAME | `text` | [libdebug.cpp L175](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/libdebug.cpp#L175) |
| 0xa4 | MSG_SHOW_HINT | `text` | [libdebug.cpp L192](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/libdebug.cpp#L192) |
| 0xa5 | MSG_PLAYER_HINT | `player hint value:w` | [field.cpp L1238](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/field.cpp#L1238) |
| 0xaa | MSG_MATCH_KILL | `code:w` | [operations.cpp L536](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/operations.cpp#L536) |
| 0xb4 | MSG_CUSTOM_MSG | `reserved` | [common.h L356](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/common.h#L356) |

## Variable payloads and replies

* **Card queries (0x06 and 0x07).** Each slot starts with its own u32 size including the size word. Size 4 skips the slot. Size 8 with flags zero clears cached properties. An explicit QUERY_CODE with value zero also hides the identity. The flag order covers code, position, alias, type, level, rank, attribute, race, signed ATK/DEF and base values, reason and reason card, equip and target locations, material codes, counters, owner, status, pendulum scales, and link rating/markers. List counts are u32. Each counter packs a u16 type below a u16 quantity. [Core writer](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/card.cpp#L160-L388) · [Client reader](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/client_card.cpp#L49-L184)
* **Grouped and variable records.** SHUFFLE_SET_CARD writes every old location before the first new location. RELOAD_FIELD writes two complete player fields, then a shared chain stack. TAG_SWAP writes deck, extra, face-up extra and hand counts, a top-deck code, then the hand and extra codes. AI_NAME and SHOW_HINT carry a u16 byte count, UTF-8 bytes and a trailing zero. The unframed local replay reader must find these boundaries before reading the following opcode.
* **Client replies.** The [response table](../prompts/MSG_PROTOCOL_REFERENCE.md) lists the payload for every input prompt. In particular, cancelling SELECT_PLACE uses a three-byte empty location, cancelling a card selection uses signed -1, skipping SORT_CARD uses one byte FF, and a game of rock-paper-scissors uses a four-byte integer. Hand selection in the room uses a separate one-byte CTOS_HAND_RESULT. See the [core response checks](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp).
* **Announcements.** The current core checks signed 32-bit stack operands, masked card fields and set membership. The host loads database aliases and adds extra set memberships for two cards. Older cores can have a different eligible card list even when their CTOS_RESPONSE bytes are identical. [Core eligibility check](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp#L870-L1005) · [Host card reader](https://github.com/Fluorohydride/ygopro/blob/b3301c9d56a401dc5364649b0995df1b3d810d65/gframe/data_manager.cpp#L20-L109)

## Coverage and compatibility

The 93 GAME numbers include the 11 additional declarations in the host network header. Five GAME numbers have no upstream producer with a defined payload in the audited trees. The three reserved STOC messages remain opaque. The host declares a four-byte game ID for reserved CREATE_GAME and a one-byte position for reserved LEAVE_GAME. REQUEST_FIELD and FIELD_FINISH have registered empty payloads in the deployed codec. The framed client keeps unknown GAME data, and an unrecognized unframed core message stops local replay with its offset. Neos continues to read the pre-duel-rule START layout in framed recordings, the 600-byte YRP3D name record, and the Koishi reset-time extension.

Run `npm run test:unit` for the 135-row byte inventory, field examples, handler projections, response encodings, adjacent core messages and replay samples. The browser fixtures additionally exercise actual game state. An inventory entry or synthetic sample does not imply that a live server emitted that opcode during the test duel.
