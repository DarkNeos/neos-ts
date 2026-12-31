# Measuring stalls in a live duel

The [frame counter](duel-fps-counter.md) reports callback frequency over at
least half a second. Even a brief interruption during a draw can be visible to
a player while the last displayed value still looks normal. Before changing
the board, correlate the actual badge text with callback gaps, main-thread
tasks and rendering work in the foreground tab.

## Experiment and boundaries

Use a production build, a fresh Chrome context and the lobby's Show frame rate
control. Keep animation, field artwork, refresh rate, viewport and deck order
fixed across runs. In an AI room with shuffling and deck checks disabled, go
first. Wait in Main Phase 1, activate Pot of Greed, resolve the chain and draw
two, normal summon Mystical Elf, then select it as material for Link Spider.
Check the resulting hand, field and graveyard. Separate opening work and
action windows from recovery. Exclude backgrounded runs and keep screenshots
outside the measured intervals. Repeat before attributing a stall to an action.

The socket queue and game handlers own packet order, the field stores own card
state, and the board and HUD render it for both live play and replay. Keep
sampling outside the app. Preserve the counter, animation timing, player
choices and replay checkpoints. Only optimize work identified by the trace.
Check any change with a focused regression, the same live sequence and the
shared replay path.

## Locating the stall

In three baseline runs the first Extra Deck choice triggered a 77–107 ms
main-thread task. Chrome sampled the portal scroll lock in
`getTargetScrollBarSize(document.body)` during the click. Its temporary
scrollbar element forced layout. Layout alone took 44–60 ms in this task.
Test whether a separate portal container avoids this cost or merely shifts
the same layout to another reader. The board is already fixed with hidden
overflow. A prompt must remain outside the transformed board, retain focus,
scrolling and cancellation, and still allow the touch dock to work.

The later material question also invalidates every card's field click
subscription, even for inert pile surfaces. Check this separately with the
existing card render probe. Neither an isolated garbage collection pause nor
network wait time is sufficient evidence to change the animation system.

## Removing work at its source

A test container that skipped the scroll lock still spent 29 ms in one
layout. The call stack identified the first code to read layout, but not all
the work that the browser had to do. In an otherwise empty headed Chrome
page, laying out the drag handle's six-dot Braille character for the first
time in the same system font took 25–28 ms after ordinary Chinese text.
Repeating the character cost less than 1 ms. Draw the six dots with CSS
instead. Keep the original portal, scroll lock, handle, drag target and
accessible name. Verify that the initial layout spike disappears in a fresh
browser and that dragging still works.

With the test-only Card probe, opening and answering a two-monster question
caused 160 renders of the 32 covered cards in a 35-card deck. Keep inert
surfaces off the live field-click subscription until exposed or animated.
The card still observes its own location, properties and animation events.
As soon as it shows details it reads the current handler again. Keep the
handler identity check on clicks, including between consecutive prompts.
Verify the response bytes, skipped renders and reactivation of a previously
covered card independently of machine-specific timings.
