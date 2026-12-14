# Card choices and current chain on portrait phones

Activating Drytron Zeta Aldhibah in hand can leave a two-card tribute choice
open during chain construction. The centered dialog can reach the opponent's
hand, and the right-hand chain list can cover several zones.

## Placement and interaction

Use the same portrait touch breakpoint and scaled hand bounds as the duel
inspectors. The space above the opponent's hand bounds the expanded choice.
The title, selection count and actions stay in view while each row scrolls
horizontally. Multiple rows can also scroll vertically. On tall phones leave
space for the opponent's life total above the choice. On shorter screens use
the entire top area for the prompt.

Use the space below the player's hand, to the right of the life total and
above the measured controls, for a scrollable chain list. Keep the chain out
of the measured controls' flow so a new link cannot resize the board.

The selection process still owns candidate indices, validity and submission.
Keep the modal mounted through rotation. A chain link should open its
inspection drawer even during a choice. Closing the drawer must return to the
same selection. Keep the full-screen backdrop over the board and toolbar.
While the choice is expanded, raise only the chain panel and a deliberately
opened chain inspection above the backdrop. Limit that elevation to a link
tapped during the current expanded request. Clear it on minimization,
replacement or dismissal so an earlier inspection cannot cover a new prompt.
A candidate tap can show its
automatic preview when the player minimizes or submits. Other prompts,
landscape touch duels and desktop windows retain their original layers.

Live messages and replay rendering share the chain panel. No packet, replay,
card movement or response semantics change.

## Verification

Compare identical portrait, rotated landscape and desktop viewports with the
base commit. Exercise the two-card choice against the AI server, verify the
tribute in the graveyard and continue the summon. Check short viewports,
overflowing lists, individual link states and detail taps, the prompt and
chain in isolation, and rotation with a pending choice. Run viewport unit
tests, Chrome browser and replay checks, and try the built page in iOS Safari.
