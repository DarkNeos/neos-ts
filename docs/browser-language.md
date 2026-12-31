# Initial interface language

A new profile always started in Simplified Chinese. Mounting the provider then
saved that default, so later visits could not follow browser preferences.

## Resolution and ownership

Keep the existing `language` key. A valid Neos ID (`cn`, `tw`, `en`, `ja` or
`br`) wins, including a pre-upgrade `cn`. Older versions left no way to tell a
saved default from an explicit choice. Ignore unknown IDs without rewriting them.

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
cross-tab image preloads. The shared language helper feeds i18next, the settings
radio group and the existing card resource mappings. The provider sets HTML
`lang` from the selected interface. Only a settings change writes the ID and
reloads the page. Replay requests still carry the active i18next language.
There are no catalogue, layout, protocol or worker changes.

## Verification

Exercise preference order, scripts, regions, malformed tags and unavailable
preferences in unit tests. Pin the existing Chinese Playwright scenarios and the
standalone diagnostics scripts to a Chinese browser locale. In fresh Chrome profiles check the home button,
selected radio and HTML language for all five interfaces. Reopen pages with
the same storage and different preferences, with and without manual choices.
Check valid legacy IDs and invalid data. Recheck lobby, card resources,
waiting-room preloads and replay behavior. Verify the built home page through
the settings menu in a separate browser session.
