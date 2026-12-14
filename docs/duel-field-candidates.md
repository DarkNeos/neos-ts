# Choosing duel candidates by field position

A card code describes a printed card. A target, chain effect or counter payment belongs to a particular instance. Two face-down copies can expose the same artwork while occupying different slots.

## Presentation and identity

Resolve each advertised monster or spell/trap slot against the current board by controller, zone and sequence. Incremental material selection also accepts individual hand cards. Piles, overlay materials and missing board instances keep their own candidate entries. If the request has board candidates, highlight those instances and offer the remaining entries alongside the field controls. Requests with no addressable card retain the existing dialog.

CardSelectionProcess owns candidate indices, validity, mandatory cards, cancellation and incremental undo/finish. Both controls act on the original array. A chain slot can correspond to several effects. Clicking it exposes those descriptions before confirmation. Optional and forced prompts retain their existing timing rules.

Counter payments have a quantity per advertised entry. A board click focuses that entry and lets the player edit its quantity. Validate integer quantities against the per-card supply and required total. Send the vector in server order. The server's subsequent counter update changes the board.

Release highlights and pending input on completion, disconnect or session reset. Replay already skips interactive requests in the dispatcher. Its chain and counter updates continue to resolve against their recorded locations.

## Verification

Exercise the browser with two set copies of Jar of Greed and choose each slot in turn. Check the chain marker and the remaining set card. For mixed targets, choose each of two board instances and a graveyard entry and inspect the response. Exercise same-slot effects, incremental undo, tribute, exact counter allocation and a server counter update. Run unit, browser, Agent and repository quality checks.
