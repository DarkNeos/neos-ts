# One Main Phase over CDP

[Using the page API](../agent/README.md) covers setup and examples. Chrome
owns the endpoint. The player chooses a trusted harness and isolated tab.
Same-page JavaScript can also call the API. A requested AI rule limits scope
but cannot prove who controls a remote opponent.

## Setup

The router publishes window.neosAgent once. Wait for route and card data
initialization before mutating local decks. Await the editor transaction
to keep its draft and selection consistent. Insert only new names.
The normal connection flow joins a configured AI server. Upload at Ready
because the server may start on upload alone. Keep Ready and Start receipts
for the room lifetime. A repeated hand or turn request gets a fresh ID.
Takeover stops automatic training responses and preserves the room,
editor snapshot and validation of already submitted steps.

## Decision lifetime

The ordered dispatcher retires old prompts before presentation awaits.
An eligible idle or single-place prompt with a supported choice publishes
window.neosDuelAgent. Direct evaluations and an explicit handle are exclusive.
Bind a session to its document, UI connection generation, seat and perspective.
A new session uses fresh request IDs. Foreign replies cannot cancel it.

Projection uses the player's view. Unknown hands and decks contribute counts.
Card backs omit identity. A graveyard inspection restriction hides that pile.
Visible instances keep short IDs until hidden or shuffled. History retains side
and operation only. Choices describe projected cards. Logs omit provider errors,
credentials, URLs and raw stores.

Recheck live eligibility, request, board revision and choice before submission.
A clock tick alone preserves revision. Reserve two seconds of the active
player's finite clock. Consume the request before dispatch. Reuse
ActiveActionProcess and board placement handlers. A failed placement rolls
back its final selection. A send receipt is local. An uncertain result ends
automation. Only the next prompt or phase transition confirms progress.

Manual input, disconnect, unsupported interaction, timeout or invalid answers
return control. Honor automatic chain settings and leave interactive chains,
combat and complex selections to the player.

## Optional CLI

Attach only to the unique matching page target and original bridge. Bound
target checks, provider work and submission by one deadline checked again
inside Chrome. On interruption settle queued operations within that deadline,
release the handle and disconnect the debugger. Never resend, reconnect,
navigate or close the player's tab. The live tests compare both seats, the
game connection and an unrelated tab before and after control.
