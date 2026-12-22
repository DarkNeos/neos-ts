# Desktop duel viewport

Layout selects the duel viewport on /duel for both live play and replay.
The shared unit scale cap leaves unused space on large displays. Fit the
centered field to the projected hand height and the width remaining between
the fixed player, inspector and chain panels. Reserve space even when a
drawer closes so inspecting a card cannot move its hit target. Use the
existing root transform and inverse dimensions to keep the camera, field
and phase controls in one coordinate system. Keep touch layouts and other
routes capped. No session, protocol or replay state changes.

Check the limiting axis in unit tests. Resize a populated duel with both
panels open, compare hand bounds and edge targets, exercise the phase
picker and check a replay and touch orientations.

Use 1000 × 960 design units including the tilted stacks and full hand arc.
The inspector is the wider panel, with a 12px inset and 4px clearance.
Retain the existing minimum desktop scale for extremely small windows.
Hands beyond ten cards use the existing touch spacing limit on desktop
as well, preventing outer cards from spreading into the side panels.
