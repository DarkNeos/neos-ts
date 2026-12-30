# Comparing decks in a replay

Open **Replay** in the lobby, select a file and choose **Extract decks**. During playback the replay menu opens the same dialog. Previously each entry repeated the game number, counts followed the nickname and both buttons were stacked below the text. Different name lengths made the two players difficult to compare.

## Presentation

Keep the shared dark LobbyDialog frame and its focus, scrolling and dismissal behavior. Compact only this dialog's banner. Start the list directly below the title, without the Side Deck notice or its icon. Show the recorded game number once before its players. Keep extraction errors and the explanation for missing data visible. Give names room to wrap and align Main Deck and Extra Deck counts (known cards / recorded slots), status and actions across players. On narrow screens move the actions below their player. Distinguish incomplete data from an empty deck in text as well as color.

## Data and compatibility

ReplayImportSession publishes the extracted decks and any extraction error to replayStore before the picker or replay opens the dialog. The extractor already emits players in game order, including tag players and gaps in game numbers. Render that order directly, using the original index for both actions. Do not infer cards, re-sort, or change playback or import state. Only complete decks with at least one Main or Extra Deck card can be exported or saved. Keep YDK serialization, local name collision handling, the empty Side Deck, and feedback unchanged. Use the existing translations for zone names and actions and localize the shorter dialog copy in all four locales.

## Verification

Compare the same replay from both entry points on desktop and a landscape phone. Export the first player's YDK and inspect the second player's local deck in the editor, including duplicates and the Extra Deck. Exercise multiple games, long names, missing cards, empty decks, missing server data, scrolling and resuming playback after dismissal. Check keyboard focus and narrow layouts as well as the standard type, lint, unit and build checks.
