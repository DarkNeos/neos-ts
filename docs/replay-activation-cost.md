# Querying the field during an activation cost

## Failure and ownership

The lobby turns YRP responses into a local replay in `renderYrp`. Each
`process` result can produce messages and a field refresh. The comparison
worker independently reads the same duel after that refresh. Both readers
can invoke Lua when they ask for effective stats.

In 05729.yrp, the second chain link (20726052) uses the effect that lets
a trap activate on the turn it was set. Its description is 20726052 × 16 + 2.
The core emits `HINT_OPSELECTED` with that description and queues the
triggering effect as an extra argument for the cost in c20726052.lua.
The cost runs on the next process call. While that argument is pending,
a query for attack can invoke the field target c32061192.lua registers
as `s.atktg(e,c)`. In koishipro-core.js 1.5.5 the interpreter sees three
arguments, clears the pending parameters and returns false. Dormouse
temporarily loses its 600 ATK increase. The observer's second query sees
1500 again. The script error interrupts the import.

## Engine and codec versions

Use koishipro-core.js 2.0.1. The WASM shipped with 1.5.6 is identical
to 1.5.5. With 2.0.1 a full uncached query returns 1500 at the hint
and the cost still receives the triggering effect. Keep every refresh,
the independent observer and the error handler unchanged. This also
keeps the fix independent of specific card IDs or hint descriptions.

Share ygopro-yrp-encode 1.0.10 with the engine so that both sides use
the same YRP constructor. Keep the app on ygopro-msg-encode 1.3.0.
Version 1.4.1, required by the engine, rejects values covered by the
wire compatibility tests, including room mode 6 and hand result 0.
The lockfile installs 1.4.1 under the engine. Fixture generators use
the replay dispatcher's opcode check because parsed messages from
separate packages have different prototypes. Live packets and YRP3D
playback retain their existing codec.

## Verification

Run `npm run test:unit` for protocol and file compatibility and
`npm run test:replay-comparison` for the synthetic lobby import. The
activation fixture registers a Lua target for a 600 ATK increase. A
trap activated in its set turn checks the pending argument before
paying 500 LP. Both snapshots must show 3600 ATK before, at and after
the selection hint, and 7500 LP after payment.

Compare 05729.yrp with the supplied databases and scripts using the
[comparison command](yrp-state-comparison.md). At checkpoint 758 the
invalid refresh used to add a record for the transient 900 ATK. With
the increase intact, batch 762 ends at record 1046. Check records 1045
through 1047 for 1500 ATK on both sides. The final prompt should exhaust
all 308 responses, with 796 paired checkpoints and no differences.
