# Automatic card ID updates in personal cloud decks

Opening a deck may replace a prerelease ID with its confirmed release ID. A successful lookup on an open page only identifies a possible change. Before saving a personal cloud deck, the editor refreshes the owner's list, resolves the selected deck's details when needed, and applies the ID mapping to those cards and that name. A detail marked as deleted, or with an update time older than the list record, cannot confirm an automatic write. An unavailable mapping or an unconfirmed remote record leaves the cloud deck untouched. Opening the deck again can retry.

The draft checks its generation, selection and contents after asynchronous work so a late read cannot replace a different selection or an edit made during loading. The cloud API accepts a whole-deck write without an expected-version field. An edit on another device between the final remote read and the write still requires server-side conditional updates for full protection.

The match and waiting-room selectors still check a possibly outdated cloud deck before handing it to the game. Local decks and manual saves keep their existing behavior.

The Chrome regression tests simulate a temporary lookup failure followed by a retry, and a summary with an older name than the full detail. They inspect the outgoing save request and the name in the editor. Unit tests cover failed confirmation, an older detail, and a deleted detail.
