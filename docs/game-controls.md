# Neos game controls

## Scope and ownership

The home screen, navigation rail and lobby have bespoke actions. The deck picker,
room creation, spectators, waiting room and settings share fields, menus and dialogs.
The editor adds filters, search, deck actions, training and card data. Side decking
reuses deck zones. Live play, training, spectating and imported replays share the
board, choice prompts, inspector, chain, chat, history and toolbar. A light editor
theme, a second dialog theme and Pro check cards currently compete with these
surfaces. A selected label can cover the illustration on narrow phones.

Use a single dark blue-black, etched panel with fine metallic edges and cyan focus
marks. Reserve bright gold for commitment and choice. Mark selected items with
a check or a persistent shape and expose the state to assistive technology.
Put choice marks outside artwork. Leave LP, board markers and card art legible.
Keep scrollable content separate from dialog actions and respect the board's
measured hand, toolbar, safe area and zoom boundaries.

Let the two illustrated arenas, compact actions and deck shelf establish the
lobby hierarchy. Keep mode descriptions available to screen readers. Show the
selection count beside the cards and express validity on the submit button.
Reserve readable inspector space even with Safari's address bar expanded.
Mount editor confirmations inside the route so leaving the editor dismisses
any pending destructive action.

## Component boundary

Own appearance, composition and control states in src/ui/controls and shared
styles. Remove Ant Design, Pro components, their providers, private overrides
and the editor's nested theme. Keep the existing SVG icons (including the
project icon font). Reuse unstyled rc primitives where keyboard navigation,
IME input, positioning, focus containment and restoration, or virtualization
would otherwise need new implementations. Buttons, choices and pagination use native HTML. Give each page action one
keyboard target, a visible symbol and a localized accessible name.
Render overlays outside the scaled board. Keep localization, reduced motion,
test IDs, accessible action names, file handling and focus after closing.
Page modules own layout and responsive sizing.

Preserve the connection, packet dispatcher, replay and store boundaries. A
candidate's index and the server response remain independent of display order.
Only the active request may submit. Use the process for validity, toggling and
quick submit. Distinguish mandatory, cumulative and pending selection. An
inspector must never take focus from the current choice. Keep chain inspection
reachable on phones even with the choice expanded.

## Verification

Compare equal browser sizes at the baseline and reviewed build. Exercise
keyboard, mouse and touch, including Escape, scrolling, filter reset and
switching between two tribute candidates with a chain pending. Check portrait
and landscape in Chrome and iOS Simulator Safari. Run the unit, Agent, type,
lint, build, lobby, editor, board, side and replay suites and a live tribute
scenario. Verify the final preview independently of the development checkout.

## Glass and interaction depth

The arena illustration is a shared depth cue. On the landing screen the identity
and entry action sit together on one pane. Queue art fills its card under a
frosted caption. Utility tiles use recessed icon mounts, a fine light edge and
a raised hover. In the editor, group each column behind one pane and leave
the card grid clear. Use graduated reflections, a luminous upper edge, a thin
shadow at the base and a restrained cyan or gold highlight. Concentric dial
marks and the emblem identify a duel panel. Inset wells distinguish editable
values from raised actions. Keep the focus ring outside the clipped artwork.

Use backdrop filtering on the surfaces only. Never filter a card, a board, a
whole-screen mask during a duel or a scrolling list item. Keep saturation and
blur lower in play. The toolbar and information panels have independent
boundaries. Preserve high contrast over bright fields with a dark tint and an
opaque fallback for reduced transparency or browsers without backdrop support.
Verify both routes against a bright scene, a dark field and small safe areas.

## Motion

Use a split glass shutter for the first lobby visit and for navigation between
home, match and deck building. A seam of light and an etched ring frame the
emblem while the next page loads. Keep the closed panes opaque so that the old
and new pages never overlap. The navigation rail stays usable during a route
change. Live rooms, duels and side decking bypass the shutter.

Let headings and controls settle as the panes part. Dialogs use a short lift
and a glint along the heading. Menus and drawers fade in without moving their
hit targets. In the account menu, Enter follows a link once whether focus is
on the menu row or on its anchor. Selection and order marks appear immediately
below the art and briefly catch the light. These effects never delay game responses.

Check the first visit, cached and slow routes, cancellation via the rail, and
navigation into play. Both the animation setting and the system reduced-motion
preference must skip the shutter and decorative effects, including if the
preference changes during a pending navigation.
