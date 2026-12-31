# Traditional Chinese interface for Taiwan

Players need a persistent 繁體中文（台灣） choice in System Settings. The existing
provider saves the language key, reloads the page and sets the document language.
Register `tw` with `zh-TW` for HTML. Keep the current invalid-value recovery,
other language IDs and the order of existing controls.

## Text and data

- Use a complete Taiwan catalogue for navigation, settings, matchmaking, deck
  editing, rooms, duels and replay. Use 牌組, 額外牌組, 備牌, 連鎖 and
  同步召喚 consistently. Keep interpolations and escaping intact. Register
  shared TypeScript messages for the replay worker and main thread. Key sleeve
  and built-in AI labels by their stable IDs.
- The configured CDN returned HTTP 404 for `zh-TW/cards.cdb`, `zh-TW/strings.conf`
  and the `zh-TW` print of 89631139. Reuse the existing `zh-CN` card data,
  artwork, set search terms and raw string cache. Card names, effect text,
  server messages and player data retain their source spelling.
- Some controls, including the filter options and live/replay prompts, use
  YGOPro system string IDs. Resolve their localized labels at display time.
  Keep the raw cache available for new IDs, retain template markers for
  locations and card names, and avoid overwriting Simplified Chinese labels.
  Preserve deck identities, worker requests, packet order and choice values.

## Verification

Compare namespace keys, interpolation tokens, catalogue IDs and placeholders.
Use Chrome to select the new language from the home page, reload and switch
back through existing languages. Check the deck picker, replay import and
playback, filter options, waiting room, and duel prompts with dynamic numbers
and response bytes. Check real card data and narrow settings in a built
preview, then run the unit, type, lint, build and relevant browser suites.
Keep the reviewed build and evidence available for human approval.
