# Playing a live tag duel

In the lobby open the custom room dialog and use **高级选项** → **对局模式** → **双人组队（2v2）** (Tag) on either Koishi or Ultra Preemptive. The advanced selector fills the password with `T#<room name>` (for example `T#Neos-xxxx` when the room name is left blank); share that room password with the other three players. Each player chooses their own deck and joins in a separate session. The host can start once the server acknowledges all four ready seats. Share the entire password and use the same server. On MyCard the private-room mode selector encodes tag as mode 2. The waiting room shows the mode confirmed by the server.

## Seats and the board

The waiting room labels A1, A2, B1 and B2 by server seat and places the local row first. The two captains receive the opening choices. Before the duel, hand results belong to the captains. During the duel, the name on each life bar belongs to its current team member. Room seats remain stable for the whole session.

MSG_START establishes which team went first, using the local seat and engine perspective (the observer follows team A). The first team opens with its first member and the second team with its second member. MSG_TAG_SWAP switches the active seat on the named engine side and replaces its three private zones. LP, field cards, chains and the other side's zones retain their identities. A broadcast clock needs a confirmation only from the active seat on the named side. Selection packets are addressed to one connection, including when responding on the other team's turn. Other seats retain a waiting indicator across public announcements such as dice rolls until their own selection arrives.

The room roster owns live identities. Recorded names remain packet-driven during playback. The receiving connection's card codes determine what it can inspect. Masked hand and extra cards have no identity, including cards on the viewer's own team.

## Verification

Exercise each opening team in four independent browsers on a tag-capable WebSocket server. Check the host's start gate, opening choices, four turns of names and control ownership, off-turn responses, card visibility and the shared board. Keep clock confirmations enabled. Replay the existing tag fixture separately to check playback names and the four saved decks.
