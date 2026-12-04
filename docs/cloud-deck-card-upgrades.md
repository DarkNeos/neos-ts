# Automatic card ID updates in personal cloud decks

Opening a deck may replace a prerelease ID with its confirmed release ID. A successful lookup on an open page only identifies a possible change. Before saving a personal cloud deck, the editor refreshes the owner's list, resolves the selected deck's details when needed, and applies the ID mapping to those cards and that name. A detail marked as deleted, or with an update time older than the list record, cannot confirm an automatic write. An unavailable mapping or an unconfirmed remote record leaves the cloud deck untouched. Opening the deck again can retry.

The cloud store remembers the highest update time it has seen for each deck. An older list leaves the known version available for viewing and requires another detail read, even when the list contains a whole deck. When full records disagree and timestamps cannot order them, an independent detail read must confirm the list's contents or supply a newer version. The response must identify the selected deck and its owner. A detail cannot overrule a conflicting summary name without a later timestamp. If the service omits a timestamp needed to check a known version, the user can still view the available cards and refresh later.

A confirmed deletion removes the deck and prevents a lagging list from restoring it during the session. A summary with the same update time retains the last confirmed card list for comparison. A conflicting detail may be shown for inspection while automatic writes remain disabled.

The draft checks its generation, selection and contents after asynchronous work so a late read cannot replace a different selection or an edit made during loading. The cloud API accepts a whole-deck write without an expected-version field. An edit on another device between the final remote read and the write still requires server-side conditional updates for full protection.

The match and waiting-room selectors still check a possibly outdated cloud deck before handing it to the game. Local decks and manual saves keep their existing behavior.

The Chrome regression tests simulate a failed lookup followed by a retry, a rename in a newer detail, a complete list that lags behind that detail, and conflicting names without a detail timestamp. They inspect the outgoing save request, the name in the editor and whether an uncertain record stays readable without a write. Unit tests also cover account and deck identity, deleted details, and conflicting complete records with equal update times.
