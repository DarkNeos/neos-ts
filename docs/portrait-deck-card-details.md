# Card details in the portrait deck editor

On a phone, tapping a search result or a card in a deck opens the same detail panel. The previous panel filled the viewport and stacked the artwork and the labels above the effect. Drytron Meteonis Draconids required scrolling just to reach its effect.

For portrait viewports up to 767 CSS pixels wide, place a content-sized panel at the bottom of the editor and limit its height to leave cards visible underneath. Keep the close button accessible while the panel scrolls. Put the artwork beside the existing metadata, wrap long values and use the full panel width for the existing effect paragraphs. The desktop editor and side-deck screen retain their existing layout.

The editor owns the selected card and open flag. Both the close button and a completed one-finger left swipe clear the open flag. The database and deck remain mounted to preserve the query, results and scroll offsets. Vertical motion is handled by the native scroll container. Cancel swipe recognition on vertical intent, an additional contact or a cancelled touch. Opening another card starts at the top.

Verify the direction and distance rules in unit tests. In portrait Safari, search for 龙仪巧, open 龙仪巧-天龙流星DRA and compare the first view with the same device at the baseline commit. Check the name, statistics, first effect line and exposed cards. Read to the end, swipe left and compare list positions. Open a short spell and close it with the button. Exercise the deck editor's existing desktop card selection and the narrow layout in browser tests.
