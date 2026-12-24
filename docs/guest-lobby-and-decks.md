# Guest access to the lobby and deck editor

## Entry and ownership

Home currently sends guests to MyCard and the rail and phone menu disable two
routes that already work by URL. Give everyone the same Start game action and
links to /match and /build. Keep resource initialization, the queue readiness
check and the account menu in place.

AccountStore is the source of identity at click time. Layout subscribes to the
account ID and token while rendering so a change of account with the same
display name still replaces the library and invalidates stale selections.
A shared UI hook returns the current user or shows a localized, dismissible
confirmation through the existing feedback provider. Only its sign-in action starts MyCard SSO, with
the same /match/ callback as the account menu. Cancel, Escape and the close
button leave the page mounted. Browser navigation dismisses the prompt when
its owner unmounts. No operation is queued for automatic retry.
SSO navigates away, so tell players to save local edits before leaving.

## Protected actions

- In the lobby, give guests an explicit My cloud decks choice in the picker.
  Keep it separate from real entry IDs and intercept it before selection.
  Keep an empty picker controlled so repeated attempts still show the prompt.
  The waiting room shares this picker and must not gain an SSO exit mid-game.
  Guard both MC queues before setting loading state or fetching a secret.
- In the editor, guard the personal group, refresh, personal MDPro filter and
  publication of a saved local deck before changing state or making requests.
  Public MDPro browsing remains available. The existing cloud save button only
  appears for cloud drafts. Offer guests a secondary Save to cloud action on
  local drafts so they can discover the sign-in requirement without saving
  or publishing anything. Keep the primary local save and all signed-in
  destinations unchanged. Publishing is a separate explicit public action.
- The library retains its guest preferences and the draft retains its identity,
  cards and edited flag. IndexedDB, account-scoped caches, session checks,
  deck synchronization and the wire protocol are unchanged.

## Verification

Exercise guest initialization and account changes at the personal deck store
boundary. In Chrome, enter from home and by URL, reload both routes, search,
add and save a card, then select the persisted deck in the lobby. Dismiss
each protected action and check the draft, selection and network requests.
Intercept the SSO redirect, personal library and both queues to verify the
signed-in paths without publishing a deck or joining a live match. Also check
phone navigation, touch dismissal and layout in simulator Safari, the existing
cloud and local deck regressions, type checking, lint and a standalone build.
