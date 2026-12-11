# Card codes at replay startup

Opening a local replay prepares its timeline and embedded decks before publishing either to the player. A failed changelog request during deck extraction can be retried while preparing playback. Resolve the decks against the resulting map before the import session publishes them. This keeps the replay menu’s YDK export consistent with cards drawn or revealed on the board. Extraction alone retains its existing offline fallback. The import session owns cancellation across both operations.

Build the list of playable packets, timeline names and need for a changelog in one game-message decoding pass. Embedded YRP records supply decks and have no playback index. Keep packet bytes for playback and seeking so each dispatch gets a fresh game message.

A selection hint preceding a place selection can carry the card password directly. Other selection hints carry a system string or a packed effect description. Track the selection hint for each player until a prompt consumes it. Field updates and waiting messages can occur in between. Only MSG_SELECT_PLACE takes a card ID. MSG_SELECT_DISFIELD takes a description. Interpret effect descriptions as unsigned 32-bit words when extracting the card and four-bit string index.

Chrome coverage exercises a failed lookup followed by a successful lookup, a board draw, menu export and both forms of selection hint. Wire-level unit tests cover signed descriptions. Managed replay checkpoints use a local changelog derived from the paired card IDs in their historical and current snapshots.
