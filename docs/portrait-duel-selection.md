# Card choices and current chain on portrait phones

Activating Drytron Zeta Aldhibah in hand can leave a two-card tribute choice
open during chain construction. The centered dialog can reach the opponent's
hand, and the right-hand chain list can cover several zones.

## Placement and interaction

Follow the [shared duel layout](mobile-duel-ui.md). Keep the choice between
the life row and the opposing hand, with horizontally scrollable candidate
rows. Multiple rows can also scroll vertically. Give the chain a scrolling
row between our hand and the toolbar. On short screens let it share a row
with the toolbar. Measure the combined height to fit the board.

Keep the selection mounted across rotation. A tap on a chain link or
candidate opens the inspector below the player's hand during a choice.
The inspector stays outside the choice, so closing it or inspecting another
link preserves the selected indices and progress. On short screens the
inspector can temporarily cover the lower edge of the board until closed.
The player can reach history and chat during the choice. Hide surrender in
portrait while the card choice is expanded. Minimizing or submitting it
restores that control.

Live messages and replay rendering share the chain panel. No packet, replay,
card movement or response semantics change.

## Verification

Compare identical portrait, rotated landscape and desktop viewports with the
base commit. Exercise the two-card choice against the AI server, verify the
tribute in the graveyard and continue the summon. Check short viewports,
overflowing lists, individual link states and detail taps, the prompt and
chain in isolation, and rotation with a pending choice. Run viewport unit
tests, Chrome browser and replay checks, and try the built page in iOS Safari.
