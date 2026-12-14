# Hand activation costs in local YRP playback

In 01631 the second link (23002292) activates from hand after response 173.
The core reports the activation method with HINT_OPSELECTED. At this point
the interpreter already holds the triggering effect for the cost coroutine.
The next process call supplies the rest of its arguments. Reading the monster
zone between the two calls runs a one-argument Lua condition with two values.
The core clears its argument list on failure, so ignoring the error would also
lose the cost's triggering effect.

Use koishipro-core.js 2.0.1 with its matching YRP codec. With this
WASM build the field query and the cost can both run with their own arguments.
The lobby and the independent diagnostic observer can query each process
result, including the hint immediately before payment. This keeps separate
checkpoints and all recorded responses intact. Missing scripts still restart
reconstruction and script errors still abort it. No wire format or shared
duel handler changes are required for the cost.

Keep the app's message codec at 1.3.0. Version 1.4.1 rejects existing room
modes and hand values. Let the core load its required 1.4.1 privately.
Fixture generators recognize prompts by wire identifier because constructors
from separate copies have distinct identities.

Two earlier conditions affect the full comparison. An unchanged hand order
still requires a refresh after shuffling because the shared handler clears
card properties. An activation-negated link leaves the queried stack without
a solve packet when the next link starts resolving. Check the effective
alias and the active stack alongside the cost and the final prompt.

Exercise a synthetic second-link activation in Chrome with a one-argument
ATK condition and a cost that requires the triggering effect. Verify both
boards, the payment and the following prompt. Compare all 175 inputs of the
original lobby import with the supplied resource snapshot.
