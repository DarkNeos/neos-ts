# TypeScript duel protocol

Neos uses length-prefixed YGOPro packets for room setup, live duels and recorded games. The socket reader splits a frame, the adapter decodes the packet, and the dispatcher waits for each handler before processing the next packet in the same session. Replay feeds recorded packets to that same dispatcher. Player actions go through the CTOS encoder.

## Message ownership

Define the application message types alongside the adapter. Use explicit discriminators for room messages, game messages and player responses. Keep the existing enum values, field names and defaults used by board state, replay navigation and prompt handlers. Grouped names allow the existing store and UI types to describe the same data. A query can omit a position or a nested card, so presence and the query flags must survive decoding. Counters remain maps. History takes a copy of each saved location.

The adapter owns byte conversions. The wire library reads and writes standard payloads. Neos handles historical start packets, shuffled set-card layouts, replay names and unsupported commands at this boundary. Recording continues to store original bytes before dispatch. Session cancellation, asynchronous handler ordering, UI selection indices and replay checkpoints keep their existing owners.

## Verification

Compare decoded fields for the managed replay samples and exact CTOS frames for handshake, deck, ready and selection examples against the previous adapter. Exercise a live AI duel through a summon and zone choice, and import a recorded duel in Chrome to compare board checkpoints. Install from the reviewed commit in a clean checkout with the pinned field artwork, then run TypeScript, ESLint, unit tests and Vite builds.

## Upstream compatibility audit

Use the Fluorohydride core writer and its host's TCP structs and packet dispatcher as independent references. Keep one inventory for each opcode namespace, including reserved constants, host-generated messages and Neos recording extensions. Check count fields with non-empty arrays and distinct values at adjacent offsets. Keep complete original bytes when replaying core batches. Test response bytes against the reading side of the core, including cancellation, mandatory sum cards, field selection and sorting. Apply compatibility fixes at the shared boundary and check both the live client and recorded games. An opcode without an upstream writer must not be assigned a guessed payload.
