# Agent access follows the room entry point

A player can enter MyCard athletic or entertainment matchmaking manually.
A match ticket is opaque. Its password can start with `AI`, even when the
opponent is another player. Previously that prefix alone could expose the
duel API after an otherwise valid single-game join.

## Ownership and lifetime

The application assigns the source when it starts a connection. The two
match buttons use the selected arena, independently of the ticket. The
Agent can request only practice, AI or training. Neos chooses the server,
room settings and source for those paths. The single-player and training
screens also identify their sessions explicitly. Custom codes, private
rooms, watching, replays and unknown sources grant no access.

Keep that source on the live session and copy it to each connection's
container, including the replacement created by resume. Reuse one allowlist
for room operations, duel publication, results and the control indicator.
Check the actual container after asynchronous joins. The existing prompt
and grant checks still require the current container, generation, seat,
perspective and active prompt. Disconnect retires the offer and settles
outstanding waits before the next game. A delayed answer must pass the
same checks again before touching a choice.

This governs the two Neos browser APIs. CDP itself can operate the browser
and is outside this boundary. Manual controls, packet order, the wire
protocol and replay dispatch remain unchanged.

## Verification

Exercise the allowlist, cancellation and delayed answers in unit tests.
In desktop Chrome, use controlled matchmaking and duel packets, including
AI-looking tickets, real lobby buttons, a retained training handle and a
restored connection. Exercise foreground resume and automatic recovery
after suspension. Check that the player alone can submit each prompt.
Verify all three supported modes and run the CLI with a real model over
loopback CDP against both denied and allowed prompts.
