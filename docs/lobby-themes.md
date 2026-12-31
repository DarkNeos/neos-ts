# Optional lobby decorations

The home screen, matchmaking lobby and deck editor can share seasonal artwork.
Developers choose what ships at build time. Players see it on entry, regardless
of the clock, with no setting, stored preference or extra initialization.

## Mount, replace and remove

The only selection point is `src/themes/active.ts`. To mount the pilot, use

```ts
export { default as activeTheme } from "./sheep2027";
```

For another event, put a module next to `sheep2027` (for example
`winter/index.tsx`), export a default object satisfying `LobbyTheme` and
change the path in that line. Keep images, components and CSS Modules together
and import assets by relative path so Vite includes only referenced artwork.

To restore the default UI, replace the **entire** selection file with

```ts
export const activeTheme = {};
```

The old module can now be deleted. Rebuild and deploy as usual. No changes to
routes, UI source, environment JSON or preferences are needed.

## Rendering contract

A theme maps optional slots to presentational React components. The shared
decoration host renders nothing for a missing slot. It hides decorations from
accessibility APIs and excludes them from pointer interaction. Supply only
non-interactive children, with no focus targets, global selectors, effects or
independent state. Respect reduced motion and keep artwork inside its bounds.

| Slot | Position |
| --- | --- |
| `backdrop` | Inside the shared lobby scenery behind the pages |
| `home` | Inside the clipped home hero, before the introduction |
| `match`, `build` | Flexible space between the heading and tools in each header |

The existing router owns page lifetime, including the retained outlet during
a shutter transition. The backdrop uses the same lobby boundary as the layout.
There is no imperative DOM insertion, state subscription or change to network,
replay, training or deck state. The pilot uses a ram, lanterns and gilded
clouds. Compact headers can drop peripheral details to preserve control space.

## Verification

Record all three direct entries with an empty selection, then mount the pilot.
Check one decoration per slot across repeated navigation, including the home
action, a deck selection, card search and adding a result. Check a non-lobby
route, first-visit guides and narrow viewports. Switch to the empty selection,
delete the pilot, type-check, build and compare the same pages again. Run the
theme unit tests and Chrome lobby scenarios with either selection.
