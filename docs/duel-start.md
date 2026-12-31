# Entering a live duel on a slow connection

The room asks for hands and turn order before the game starts. Only the
ordered MSG_START handler sets RoomStage.DUEL_START. At that point the
waiting room requests /duel. React Router retains the old outlet until the
lazy module and loader finish. Meanwhile the same connection can apply the
first turn, reach Main Phase 1 and wait for player input. The old disabled
waiting button hides that progress. A rejected import can produce a route
TypeError without a transport close. Neither the exception class alone nor
the visible room establishes why a particular connection ended.

## Behavior and ownership

- Warm the duel module while players choose hands and turn order. Keep the
  route loader responsible for changing music. A speculative load must
  never navigate, block selection or mutate a session. Reuse the import
  promise, including any stylesheet failure, until the document is replaced.
  Ignore a late loader when its navigation has been aborted.
- After MSG_START, replace waiting controls with loading feedback showing
  the latest turn and phase from the same stores as the board. Offer an
  immediate exit and explain the delay after eight seconds. Keep processing
  packets in order and allow a late board to mount at the current prompt.
  Leave the existing connection notice responsible for transport failures.
- Keep a failed live duel on a readable error page with its diagnostic code
  and an explicit link to /match. Record the failure before retiring the
  session. Load a fresh document on return so a rejected module cannot
  poison a new game. Preserve home, replay and direct URL recovery.
- Leaving during selection or loading cancels navigation, but the browser
  can still finish or reject the import. Until it succeeds, show a reload
  action in the lobby and prevent a new live or replay stream from starting
  with the abandoned request. Vite can mark styles as seen even when they
  failed, so reloading the document is safer than calling import again.
  Keep both matchmaking queues disabled until the field is available.
  Start replay mode only when opening the replay stream, so an aborted
  attempt cannot suppress input in the next live game.
- No protocol, engine, animation delay, replay checkpoint or deck changes.

## Verification

Use two independent Chrome contexts in one Koishi room, one in portrait.
Play rock against scissors, choose first and end the turn. Check both
boards and the second player's controls. Hold the portrait module through
Main Phase 1 and test release and rejection separately. With controlled
packets also check socket loss, leaving before a late module resolves, and
rejoining after a late rejection and an explicit reload.
Exercise recovery policy in Node and run the route, spectator and replay
regressions in Chrome.
