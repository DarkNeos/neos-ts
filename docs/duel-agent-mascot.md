# A companion for accepted CDP moves

## Player experience

In a desktop Chrome training or controlled AI duel, the Stop button indicates
control even while the harness is only reading. Show a small companion by the
local player's life panel after the first accepted Agent input. An edit lifts a card.
A submission presses a button. Return to idle between actions. Keep
the companion out of hit testing and below prompts. Reserve its height in
the scrollable card inspector while it is visible so a pinned card does not
hide the next Agent move. In narrow windows move above the Extra Deck
and its count. In very narrow desktop windows use the upper right if there
is room above the board, or keep just the illustration beside the Field Zone.
Follow the life panel when a full-width toolbar moves it up. On short
windows a pinned inspector keeps its full height.
Move the companion to the upper right while reading, or hide it if that
window is also narrow. With reduced motion or client animations disabled, display
the static companion.

## Ownership and lifetime

- Direct and attached play share the same optional per-answer `model` hint.
  Read plain data under the existing answer guard. Only map known families to
  artwork. Missing or unknown values select a robot, even after a known model.
  No model is inferred from permission or sent to the game server.
- The bridge already wraps synchronous choice dispatch. Listen to
  `onDuelAction` during that dispatch, taking the stage only from an accepted
  Agent event. Keep the event contract, validation, initiator, revision and
  receipt unchanged. An observation, an AI opponent or a rejected answer
  cannot start a gesture.
- Keep only presentation data for the current grant. Check its abort signal
  after dispatch because closing a prompt can synchronously end the duel.
  Clear the companion on release, including takeover, Stop, result,
  disconnection and session replacement. No replay or spectator path changes.
- Use one transparent WebP sheet for three original chibi designs and
  their idle, pick and press poses. Start loading the sheet when granted
  control. Hold only the visual timer until the art is ready, for at most
  two seconds. On failure or timeout use the inline SVG robot for this
  grant and ignore late loads. The next grant can retry. Unknown models
  always use the robot without waiting for artwork. A queued robot also
  releases any blocked earlier gestures with the SVG fallback. Keep that
  choice until each gesture ends. Key the view by the initial prompt ID
  of its grant so synchronous reattachment starts a fresh load.
- The [AI-chan gallery](https://github.com/lmy414/ai-chan-sheets) informed
  the dragon, flower and winter whale themes. The new sheet was generated
  from text with OpenAI image generation. It contains no gallery assets.
- Give quick consecutive
  inputs distinct beats with a bounded visual queue. Keep each appearance
  with its gesture, even when two models act in the same frame. Never wait for a frame
  or timer in the input or packet path. Discard excess intermediate beats
  under sustained input and cancel pending animation work on release.

## Verification

Exercise optional metadata and the existing stale, duplicate and revoked
answer checks in unit tests. In Chrome compare manual and CDP picks, confirmation
and phase changes against events and packet counts. Check each appearance,
idle, bursts, click-through, takeover mid-selection, Stop, and a fresh game.
Run the Agent suites and controlled live opening, plus type, lint and build
checks. Retain side-by-side evidence and a separate trial build for review.
