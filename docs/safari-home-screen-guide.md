# Add Neos to the Home Screen from Safari

Show a short tour on the first visit to Start (`/`) in iPhone and iPad
Safari, including iPads requesting desktop sites. Exclude other browsers
and embedded views without Safari's version signature. Reuse the
standalone check from session recovery.
Keep the [manifest and touch icon](ios-home-screen.md), launch route
(`/match`), sign-in, session lifecycle and game initialization unchanged.

## A tour before entering the system share sheet

Follow the [masked walkthrough example](https://juejin.cn/post/6960493325061193735).
Show one highlighted target at a time with a white callout pointing at it,
a short instruction, progress and navigation. Use the first heading to
explain the benefit of launching from the Home Screen. Players can duel
without Safari's toolbar while the iOS status area stays visible.

## First visit and manual replay

Layout owns the open state because the navigation rail and the account
menu already share the Fullscreen action. In mobile Safari, also expose
that action in the narrow header. From any lobby route with those controls,
it opens the guide at step one. Other browsers keep their native fullscreen
action. Standalone launches skip the guide. Route changes close the dialog.

Only the first visit to `/` opens it automatically. Save a single local
flag when the guide appears so refreshing mid-tour, skipping, finishing or
returning home does not trigger it again. Share the flag across accounts on
this origin. Clearing site data allows the first visit again. If storage
fails, remember the display in memory for the current page session. The
flag does not imply installation. Each dialog owns its own current step.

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
excluded modes in a touch browser. Reload with the guide still open,
return from the lobby, and reopen from the header and account menu.
Check blocked storage and pointer alignment in both orientations.
In Simulator Safari, rotate midway, dismiss, follow the real share sheet
and open Neos from the resulting Home Screen icon. Return
to Start in the web app and check that the tour stays hidden.
