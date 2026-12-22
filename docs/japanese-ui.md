# Japanese interface

Players should be able to select 日本語 in System Settings, reload or reopen Neos,
and use the lobby, deck editor, room, duel and replay controls in Japanese.

## Language and resources

- Add `ja` to the existing language registry and selector. The provider still
  owns selection, saves it under `language`, reloads on change and sets the
  document language. Invalid stored values still recover to Simplified Chinese.
- Register each complete JSON catalogue with i18next. Keep the same namespace
  and interpolation contracts, including unescaped substitutions for names.
  Use Japanese counters and whole phrases where word order depends on a value.
  Cover controls, accessibility text, errors, progress and duel labels that
  previously lived outside the catalogues. Localize the overflow menu for
  narrow tab lists. Hide redundant seat avatars and decorative icons from
  screen readers so they announce the localized message without the icon
  library's English labels. The shared TypeScript messages also
  run in the replay worker and Node without React or a JSON loader. Send the
  selected language with each replay request. The browser registers the rest
  of the interface before rendering, including Japanese sleeve and AI deck
  names keyed by stable IDs. Preserve custom and server-provided names.
- Use the existing CDN's `ja-JP` release database and system strings. The
  SQLite cache already keys by URL. Scope system strings by locale, retaining
  the original Chinese keys, and preserve spaces inside a message. The Japanese
  image path returns HTTP 404 for common cards. Until Japanese images are
  available, the language registry selects `en-US` for release card images
  and waiting-room preloads. The editor, duel and replay share this choice
  through `getCardImgUrl`. Keep existing languages, prerelease JPGs, card
  backs and banlists unchanged. Preserve protocol values, selection responses
  and replay timing.
- Check the Japanese system templates used by card and location prompts.
  Preserve card names verbatim when filling them. The same display path serves
  live play and playback.

## Verification

Compare catalogue keys and interpolation tokens, exercise the language registry
and card-name templates, then use Chrome to select Japanese from the home page,
refresh, inspect the lobby, deck picker, replay dialog, filter, waiting room and
duel prompts, and switch back through all previous languages. Check real card
data in the built preview as well as deterministic browser fixtures. Verify
that card 97268403 shows the English print alongside its Japanese name and
effect, and check release and prerelease image paths in all four languages. Run the
unit suite, replay and relevant UI regressions, TypeScript, lint and build.
Keep a standalone preview of the reviewed commit for player approval.
