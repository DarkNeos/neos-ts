# Add Neos to the Home Screen from Safari

The Start route at `/` exposes sign-in and play, but neither tells a player
how to install Neos. Show a dismissible LobbyDialog on that route in iPhone
and iPad Safari, including iPad's desktop user agent with multitouch. Exclude
other browsers, embedded views without Safari's version signature, and
standalone launches. Reuse the two standalone signals from session recovery.
The existing [manifest and touch icon](ios-home-screen.md) still launch
`/match`. Leave sign-in, initialization, game sessions and routing unchanged.

Safari covers the page as soon as the player opens the share sheet. Show
all three numbered actions together, so the player can read ahead without
returning to the page between native taps. Illustrate Share, Add to Home
Screen and Add. Mention the menu path when the toolbar hides Share and
the optional Open as Web App switch. Each arrow and highlight belong to
the same in-page illustration. Never infer the position of browser chrome.
Use the lobby's body-level dialog, dynamic viewport height and safe margins.
Reflow the same list in landscape without remounting. Keep close accessible
if larger text needs scrolling. Localize the instructions in all four UI
languages. Dismissal lasts for this visit to Start and requires no storage
or claim that the installation succeeded.

Test browser identification and standalone detection in isolation. Exercise
the Start route with touch input, rotation in both directions, dismissal,
login and play, and negative cases for other routes and launch modes. Check
the built site in iOS Simulator Safari with controls visible, follow the
system share flow and reopen Neos from the resulting Home Screen icon.
