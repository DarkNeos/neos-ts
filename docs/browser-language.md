# Initial interface language

Older versions wrote Simplified Chinese to storage even on a first visit.
A player who never chose a language could no longer follow the browser.

## Resolution and ownership

Keep the existing `language` key. An old `cn` value could be either the automatic
default or a deliberate choice. Treat both as unset on every load. Preserve
`tw`, `en`, `ja` and `br`, and ignore unknown values. Opening a page never
rewrites storage.

Save an explicit Simplified Chinese choice as `manual:cn` in that same key.
Only the storage helper translates this value to and from the internal `cn`
ID. This keeps each choice atomic and avoids a separate migration flag.
Other languages keep their existing IDs. Activating an already checked radio
also saves the choice, so a player can keep the current automatic language
without switching away first. Support both a click and Space on the focused
radio. Moving focus alone never confirms a choice. Reload only when the
interface language changes.

On each new document without a valid choice, read `navigator.languages` in
order. Use `navigator.language` when the list is absent or empty. Skip malformed
and unsupported tags. Use `Intl.Locale` to recognize English and Japanese across
regions and distinguish Traditional Chinese (Hant, including Taiwan, Hong Kong
and Macao by default) from Simplified Chinese. An explicit script takes
precedence over region. Use the Brazilian translation for pt-BR and unqualified
pt. Skip other explicit Portuguese regions. Fall back to Simplified Chinese
when preferences are unreadable or nothing matches.

Cache the automatic result in memory for the document so card image lookups
do not repeatedly parse locale tags. Keep checking saved choices for existing
cross-tab image preloads. The shared helper feeds i18next, the settings radio
group and card resource mappings. The provider sets HTML `lang` from the active
interface. Replay requests still carry the active i18next language.

## Verification

Test preference order, scripts, regions, malformed tags, unreadable preferences
and legacy storage. Pin existing Chinese Playwright and standalone diagnostics
scenarios to a Chinese browser locale. In Chrome, check the home button,
selected radio and HTML language for all five interfaces. Reopen an old `cn`
profile with different preferences, including an unsupported one. Check that
all four other legacy IDs survive. Select Simplified Chinese both from another
language and while already selected, then reopen with a different browser
language. Check lobby, card resources, waiting-room preloads and replay.
