# Add Neos to the Home Screen from Safari

Show a short tour on Start (`/`) in iPhone and iPad Safari, including iPads
requesting desktop sites. Exclude other browsers and embedded views without
Safari's version signature. Reuse the standalone check from session recovery.
Keep the [manifest and touch icon](ios-home-screen.md), launch route
(`/match`), sign-in, session lifecycle and game initialization unchanged.

## A tour before entering the system share sheet

Follow the [masked walkthrough example](https://juejin.cn/post/6960493325061193735).
Show one highlighted target at a time with a white callout pointing at it,
a short instruction, progress and navigation. Use the first heading to
explain the benefit of launching from the Home Screen. Players can duel
without Safari's toolbar while the iOS status area stays visible.

Start owns the current step for this visit. Players can go back, advance
with Next or the highlighted example, and exit at any point. Finish only
dismisses the tour. Returning to Start can show it again. No storage or
installation tracking is needed.

Safari owns the toolbar and covers the page with its native sheets. A web
page cannot highlight those controls or observe taps on them. Label the
walkthrough as a demo. Illustrate the toolbar, a share sheet row and the
confirmation bar in the page. Mention the alternate menu path and optional
Open as Web App switch. Nothing in the tour invokes sharing or installs an app.

Use the shared Modal for focus, Escape and the backdrop. Inside it, dim the
illustration except for the current control. The callout pointer and control
share a layout anchor. Reflow with the safe viewport, moving the toolbar
above the prompt in landscape. Rotation preserves the step. Keep navigation
reachable on short displays and announce each change in all four languages.

## Verification

Unit test browser and standalone detection. Exercise forward and backward
navigation, target taps, rotation on each step, dismissal, login, play and
excluded modes in a touch browser. Check pointer alignment and clipping in
both orientations. In Simulator Safari, rotate midway, dismiss, follow the
real share sheet and open Neos from the resulting Home Screen icon. Return
to Start in the web app and check that the tour stays hidden.
