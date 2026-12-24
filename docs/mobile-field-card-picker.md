# Mobile field card picker

A live card request with a field target and a hand or pile candidate enters
`selectCards` → `displayFieldSelection` → `FieldSelection`. The phone rail used
to fit the hint, count, card names and submit button in a single strip. The
strip could show only a fragment of one name. On rotation the same list moved
to the top of the right rail.

## Interaction and ownership

- Center the mixed picker on the phone's visible surface. Keep the hint,
  progress and actions above a single horizontally scrollable row. Use the
  existing YgoCard renderer, a location label and a check on the art.
  A compact panel with matching side borders leaves more of the field
  visible. Cap its width at 320 CSS pixels and scale the art with the
  viewport height. Keep each name in the accessible button label and
  the inspection view. Omit the name from the visible caption, including
  for mandatory cards.
- Center short lists. When the choices overflow, leave part of the next
  card visible at the right edge. Keep a track below the cards and size
  its thumb to the visible share of the row. Measure the native scroll
  position on scroll and resize, including rotation and reopening. Hide
  the track when everything fits. Long effect text can still scroll
  vertically. Swiping never changes the selection.
- Preserve effect text, locked choices, unknown cards and the distinction
  between two copies of one card. Reveal the single selected card when
  switching via the field or rotating the phone. Let players scroll freely
  between these changes. A field card offering several effects keeps its
  per-card effect numbering in the gallery before and after a field tap.
  Reuse the store's mapping of response indices to cards. Group a card's
  effects at its first occurrence in the gallery. Other cards keep their
  relative order and every choice keeps its protocol index. A prompt with
  only field targets continues to show its effect menu in the rail.
  Track direct field taps separately from selection changes. Tapping
  the same multi-effect card again should reveal its choices even when
  the response indices and the selected card have not changed. Bring the
  whole group into view if it fits, otherwise prioritize the selected
  effect or the first one.
- Keep actual field cards directly tappable. Reserve the area below the picker
  for the relevant rows of the live mat, leaving inspection and chain controls
  available. Measure the available space independently of scroll or selection.
  Keep a 120-unit monster row at least 24 CSS pixels high, or at its
  normal size if the viewport is even smaller. If the rows cannot fit,
  allow collapsing the gallery into the usual action rail to expose
  the full, unscaled field. Reopen on a field choice or an explicit tap.
  Restore the usual board framing as soon as the prompt ends.
- Keep response indices, test IDs and request-bound controls. The same
  CardSelectionProcess receives both kinds of taps, owns legality, replaces
  a single selection, and submits the last choice. The view never sends a
  packet. There is no change to the dispatcher, replay skipping or the Agent.
- Preserve desktop presentation, field-only prompts, counter payments and the
  separate already-illustrated dialog used when there is no field target.

## Verification

Check layout boundaries in unit tests. In Chrome, exercise both orientations,
a short portrait phone, a long list, same-name choices, and direct taps on
both players' field cards. Check the panel and thumbnail size, matching
side borders, visible locations and accessible card names. Check progress,
markers, horizontal swipes in both directions, the partial next card,
thumb position at both ends and partway through, stable controls and
the final wire response. Compare the same portrait viewport before and
after activating Drytron Zeta Aldhibah in a live duel. Verify the last tribute reaches the graveyard and the
summon proceeds. Repeat touch interactions in iOS Safari and check the
production build.
