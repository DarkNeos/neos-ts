# Neos contributor guide

Neos is a browser-based YGOPro client built with React, TypeScript, and Vite. Live duels and replays share the same message handlers and board components. When changing how a card moves or an effect resolves, check both the live sequence and the board reconstructed by replay. Use the project's [glossary](GLOSSARY.md) for duel, deck, and replay terminology.

## Architecture

| Area | Entry points and responsibilities |
| --- | --- |
| Application and routes | [NeosRouter](src/ui/NeosRouter.tsx) defines the lobby, deck editor, waiting room, duel, and side-deck routes. [initializeApp](src/ui/Layout/utils.ts) shares an in-flight initialization promise and retries resources that failed to load. |
| Room and connection | [connectSrvpro](src/ui/Match/util.ts) owns the session lifecycle. Opening the WebSocket starts the handshake. The [join handler](src/service/room/joinGame.ts) sets `roomStore.joined` after the server confirms the room and any training rules. The [waiting room](src/ui/WaitRoom/index.tsx) sends the deck and ready message. |
| Duel protocol and state | [onSocketMessage](src/service/onSocketMessage.ts) splits frames into packets and processes them in order per connection container. The [adapter](src/api/ocgcore/ocgAdapter/adapter.ts) and [game decoder](src/api/ocgcore/ocgAdapter/decodeGame.ts) produce typed messages. The [duel dispatcher](src/service/duel/gameMsg.ts) calls handlers that update Valtio stores or prompt the player. |
| Replays | The [socket middleware](src/middleware/socket.ts) records incoming packets before animations or prompts can delay processing. [Replay import](src/service/replayImport.ts) reconstructs YRP files with the local engine or reads YRP3D records. [LocalReplayStream](src/infra/localReplayStream.ts) feeds the shared dispatcher, and [ReplayPlayback](src/stores/replayPlayback.ts) coordinates stepping, seeking, and render confirmation. |
| Cards and decks | [CardSources](src/api/ocgcore/cardSources.ts) reads the release and prerelease SQLite databases. The [editor draft](src/stores/deckDraftStore.ts) holds unsaved edits. [Local decks](src/stores/deckStore.ts) persist in IndexedDB. [Personal cloud decks](src/stores/personalCloudDeckStore.ts) use the MDPro API and an account-specific cache. |
| Duel Agent | The [Agent CLI](agent/src/cli.ts) drives the browser through Playwright. Changes to controls can affect both the Agent and browser tests. Check callers before renaming accessible controls or changing `data-testid` values. See the [Agent guide](agent/README.md). |

When adding a player prompt, trace `select_option` end to end. Its [handler](src/service/duel/selectOption.ts) looks up display text by description code. The [option dialog](src/ui/Duel/Message/OptionModal/index.tsx) sends the option's index and uses [DuelChoice](src/stores/duelChoice.ts) to reject stale or duplicate submissions. Check the dispatcher's `ActiveList` so replay can advance past prompts without waiting for input.

Preserve packet order when changing handlers. Return the promise for any selection, animation, or state update that the next packet depends on. After an asynchronous operation, check that its session is still current before applying its result. This matters when reconnecting, replacing a replay import, and restoring an unsaved deck after training.

## Development workflow

Run these commands from the repository root. Node.js 24 is a suitable development version for the tests and Agent CLI, which run TypeScript directly.

```sh
npm run fields:init
npm ci
npm run dev
```

- `fields:init` checks out the pinned field artwork in `neos-filed`. Use `npm run fields:update` when intentionally advancing that submodule.
- When adding a configuration field, update both `neos.config.json` and `neos.config.prod.json`. The [environment selector](src/config/env.ts) checks that their shapes match.
- Protocol bindings are checked in at `src/api/ocgcore/idl/ocgcore.ts`. For a schema change, initialize the `neos-protobuf` submodule and regenerate from `idl/ocgcore.proto` using [sync_proto.sh](sync_proto.sh). Review the diff because the script also runs ESLint fixes across `src`.

Choose checks that exercise the changed behavior. The [GitLab pipeline](.gitlab-ci.yml) runs the type check, lint, and production build. Run relevant unit or browser scenarios locally.

| Change | Verification |
| --- | --- |
| TypeScript or application code | `npx tsc` and `npm run lint` |
| Protocol, stores, or data conversion | `npm run test:unit`, or a focused file such as `node --test tests/unit/duel-choice.test.ts` |
| Browser UI or replay rendering | `npm run test:e2e -- tests/e2e/replay.spec.ts` (substitute the relevant spec) |
| Interaction with a real duel server | `npm run test:e2e:live -- tests/e2e/live/select-option.spec.ts` (choose the matching scenario) |
| Duel Agent | `npm run test:agent` for unit and black-box tests |
| Assets, workers, or bundling | `npm run build` |

[Playwright](playwright.config.ts) uses installed Chrome and starts or reuses a local Vite server. Replay fixtures compare board state at successive checkpoints. Update `expected.json` only for an intentional behavior change and review the first checkpoint that differs. See the [replay fixture guide](tests/e2e/fixtures/replays/README.md) and [live deck fixture guide](tests/e2e/fixtures/live/decks/README.md).

## Code style

- Use strict TypeScript. Use `interface` for object shapes and `type` for unions. Use the `@/` alias for cross-directory imports within the app. In modules run directly by Node, follow the existing relative imports with explicit `.ts` extensions. See [tsconfig.json](tsconfig.json).
- Follow the repository's Prettier defaults and ESLint import and export ordering. Use strict equality and prefix intentionally unused parameters with `_`. Generated protocol bindings are excluded from lint. See the [ESLint rules](.eslintrc.json) and [Prettier configuration](.prettierrc.json).
- In React components, read reactive state with `useSnapshot` and apply changes through the store's methods or writable proxy. Keep wire-format conversion in the protocol adapter so components can work with typed game data.
- Keep formatting changes scoped to the files being edited. `npm run lint` checks `src`, while `npm run fmt` type-checks and applies ESLint fixes across `src`.

## Pull requests and merge requests

Submit contributions as merge requests to the [Neos GitLab repository](https://code.mycard.moe/mycard/Neos), as directed in the [README](README.md). Prepare the change on a topic branch and keep each request focused on one reviewable behavior or maintenance task.

- **Title.** Name the observable change. Recent commit subjects use prefixes such as `fix:`, `feat:`, and `docs:`. For example, `fix: ignore clicks from a closed duel prompt`.
- **Description.** Explain what triggers the problem, what happens after the change, and how a reviewer can verify it. Link the issue when available. For shared duel handlers, identify the affected live and replay paths.
- **Evidence.** List the checks you ran and their results. If a relevant live scenario could not run, state why. For a visible UI change, include a screenshot or short recording when it helps the reviewer verify the behavior.
- **Diff review.** Explain intentional changes to replay expectations, generated bindings, or submodule revisions. Keep unrelated formatting and generated files out of the request.
