# Reading the board while making a choice

The effect prompt for Diviner of the Herald fits only a few characters per line on a phone. The lobby emblem, grip and minimize control compete with the question. The picture and buttons then occupy separate rows. The prompt, inspector and chain can all cover the same cards.

## Interaction and layout

| State | What the player needs | Placement on a phone |
| --- | --- | --- |
| Opening hand and idle command | Both hands, life, time, active player, turn, phase, card actions and chain preference | Preserve field coordinates and hand fan. Compact the player information, keep touch controls legible and reserve the measured toolbar. |
| Effect confirmation | Full question, source picture and valid answers | Use a plain heading, a reachable drag grip and minimize button. Group the image and answers. Omit the image space for text-only questions. |
| Selection, tribute and chain | Requirement, candidate identities, progress, submission, link order and resolution | Dock the choice above the opposing hand in portrait. Keep chains below the other hand. In landscape use the free space beside the board. Scroll excess candidates independently of submission. |
| Inspection | Card effect, original identity, stats, pile contents | Give the inspector the opposite edge during a choice. Keep the list and card close controls reachable. Keep both drawers mounted on rotation. Show thumbnails without name captions in both orientations. Keep the names accessible to screen readers and show them in the inspector on tap. |
| Field choices, counters and positions | Target on the field or in a pile, quantity, validity and current action | Bound long instructions and keep field targets free. Use the full width available for position choices. |
| Options, sorting, declaration and reveals | Read text, browse the last item and submit | Compact headers and footers with an independently scrolling body for large tasks. |
| Notices, chat and history | Timing, waiting, previous moves, messages and input | Bound transient content and give secondary drawers a scrollable area with a clear exit. Keep the disconnect message above the diagnostic ID and recovery buttons on phones. |
| Results, training and playback | Read outcome, save, continue or exit | Fit the reason and choices inside the safe surface. Keep wrapped controls reachable. |

## Ownership and compatibility

The dispatcher waits for yes/no and effect answers. Card and chain selection keep their existing dispatch behavior. The effect handler resolves the localized string and opens YesNoModal. Card selections use the same SelectCardsModal for protocol and idle requests. Keep the request IDs, original response indices, validity checks and event handlers. The viewport hook owns board scale. The toolbar and prompt report their unscaled occupied area. The shared modal owns drag, scrolling and minimization. No change to wire data, timing, card transforms or replay skipping. The board layout changes apply to portrait touch phones and short landscape touch screens. Duel yes/no prompts omit the lobby emblem and any empty card row at all widths. This also gives narrow windows without touch input more room for the question. Other desktop dialogs keep their lobby presentation.

## Verification

Compare identical portrait and landscape scenes with details open, measure line count, prompt bounds and clearance to the hands. Submit both answers and check the response bytes. Exercise single and multiple candidates, a later link, long text, rotation, inspection of a later extra deck card, chat, history, field and phase commands and a scrollable result. Check small viewports, replay controls and desktop regression. Repeat key taps in simulator Safari. Keep screenshots and measurements outside the checkout.

## Space constraints

In portrait, the measured edge of the life row includes the safe inset and any player hints. The upper reservation then uses the question height, or room for a card inspector when there is no question. The lower rail reports its first visible row including field actions, notices and links. Clamp the center between these reservations, shrinking the field only when it cannot fit. In the lower inspection area a pile and the selected card can share the width. Chat and history temporarily occupy this area. During a portrait question, opening a pile or inspecting a link brings the list and details forward together. The player can return to a draft with one tap.

In landscape, use otherwise unused space beside a height-limited field. On short windows up to 300 CSS pixels high a simultaneous chain moves under the opposing life bar, above the detail drawer. This keeps the link list usable while the prompt scrolls in the other column. A new message or waiting status temporarily reserves one 38-pixel row and its gap above the toolbar. The prompt or field action gives up that space until the notice closes. Docked choices let taps reach the inspector and chain. Centered tasks such as sorting retain their mask. A horizontal toolbar keeps wrapped training and replay controls from taking multiple rows.

## When rows do not fit

On short portrait screens, combine the links and the scrolling toolbar in one row. Put the sender, scrollable message and close button in one row above the waiting status. With a docked choice, give the board the first 216 pixels of the remaining height before reserving an inspector. If that leaves less than a readable row, an explicitly opened reader can cover the lower edge of the field until dismissed.

Landscape details start below the measured opponent panel, including player hints, and stop above our own clock. In either orientation, when the inspector has 88 pixels or less, give the title one horizontally scrollable line and reserve a separate column for the close button. Keep the effects vertically scrollable. Hide a closing dock during its exit cleanup so it cannot jump back to the middle or block the next choice. Limit field actions and counter entry to a scrolling region, with space for a link and the toolbar. A temporary reader such as chat, history or a pile takes the right column until closed. Keep the choice mounted and restore its scroll position and selection when the reader closes. On narrow screens keep both ways to submit a sort on the same row.

Opening order matters in the landscape column. A new choice, including one triggered from the extra deck menu, takes precedence over an existing reader. The player may bring a reader back during the request. Closing that reader reveals the same prompt. Keep the reader mounted while it is behind the choice so that drafts and scroll positions survive. Apply the same field-height priority to mixed field choices and counter entry as to a docked question.

Toolbar taps bring a covered reader forward even after a new question resets the preferred reader. Once history closes, a single tap hides the chat visible underneath. On very short landscape screens, keep one usable field-action row. Let the right column scroll behind the toolbar if the keyboard leaves too little room for an action, a message and a chain. Keep all readers below modal masks and dropdowns so a player can still change phase with history open. On mixed mouse and touch devices the board also accepts a right click for a visible cancelable dock. A minimized or obscured prompt does not intercept board input. Long presses and context menus on tools leave the request pending. Tab can leave the dock, while centered dialogs retain modal navigation. Bound the upper inspector by the opposing hand. A field choice reserves only spare space above that hand until a player opens the inspector. The open panel needs at least 44 pixels for its title, close target and one line of text.
