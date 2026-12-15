# Preparing the local player's card images in a live room

The lobby shows up to four distinct cards, often all from the Extra Deck. With
a cold HTTP cache, even the first five cards may need the network during the
deal. A shuffled deck gives the client no way to predict the hand.

## Scope and ownership

Start in the mounted waiting room once the connection has joined, the local
seat exists and the deck library has resolved the selection. Keep working
through Ready, rock-paper-scissors and turn selection. Do not run in training,
replays, the virtual menu, observer mode or a disconnected room. Take only the
local Main Deck followed by the Extra Deck. Skip unknown IDs, validate against
the loaded card data and deduplicate by the final URL from `getCardImgUrl`.
This keeps localized WebP and prerelease JPG paths identical to `YgoCard`.

Use two detached, low-priority images. Each completion or error frees a slot.
The queue can exhaust all URLs. It has no promises on the upload, Ready,
handshake, dispatch or rendering paths. Save-Data disables this work. Ordinary
image elements remain responsible for visible faces, including retries after
errors. The browser controls reuse and eviction. No new persistent data,
protocol changes or replay logic are needed.

Retire a queue when its selection, card locale, seat or connection changes,
when the duel starts or when the page goes away. Recheck currency before
issuing more work so that a late event cannot race React cleanup. The language
selector reloads the page. A change in another tab can also change the URL in
the current document through local storage.

## Verification

- Exercise ordering, duplicate URLs, invalid cards, concurrency, failures and
  superseded work with controlled image completions.
- In Chrome, verify room transitions, deck and locale changes, Save-Data and
  excluded modes. Hold images through Ready and duel entry.
- Compare the baseline and change in shuffled private live rooms with normal
  and throttled images, both immediate starts and longer waits. Record entry,
  start and time to five readable faces, card traffic, later draws and Extra
  Deck use. Check a second duel in the same page and after a browser restart
  with the native cache enabled. Check that the opponent's hidden faces
  remain absent from requests.
