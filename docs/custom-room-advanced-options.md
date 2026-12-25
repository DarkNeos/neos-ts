# Advanced custom-room options

Custom-room hosts currently have to remember the room-name code syntax in order to set a
match mode, card pool, LP or turn time. The MyCard private-room dialog already sends a
structured `Options` header, but its fields are always visible and do not constrain what
the header can encode. This change gives players point-and-click controls for the settings
each server actually accepts, without changing the ordinary create-room flow.

## Entry points and channels

| Entry point | Server | Transport |
| --- | --- | --- |
| Lobby → MC custom room → Create private room | MyCard custom room | The existing `getCreateRoomPasswd(Options, ...)` six-byte request header |
| Lobby → Custom room → server Koishi | SRVPro2 room password | Room name code before `#`, parsed by the server |
| Lobby → Custom room → server Ultra Preemptive | SRVPro2 room password | The same room name code syntax |

The 408 environment and a user-entered server keep the existing form and have no advanced
options. Their capabilities are unknown and the old free-text password remains the only
input. Switching servers resets the advanced draft and the password field so a value
created for one server cannot be submitted to another.

The MyCard request header carries mode (0 single, 1 match, 2 tag), card pool (0–5), duel
rule (1–5), start LP (16 bits), start hand (4 bits), draws per turn (4 bits), no deck check,
no shuffle and the 40 minute auto-death flag. It does not carry a banlist or turn time;
the two unused fields in `Options` are not encoded, so the UI must not offer them for
MyCard. Koishi and Ultra Preemptive share the SRVPro2 code parser. Their defaults differ
(Koishi compares OCG; Ultra Preemptive starts with the all-cards pool), which is why the
default choice means omitting the code instead of sending a fixed pool token.

## Room name code

Codes follow the 233 server reference: comma-separated short codes before `#`, in any order,
case-insensitive. The form emits the shortest spelling accepted by the SRVPro2 parser:

- mode: Match → `M`; Tag (2v2) → `T`; single → no code
- card pool: OCG only → `OO`, TCG only → `TO`, OCG and TCG → `OT`, Simplified Chinese →
  `SC`, custom cards → `DIY`, no exclusive cards → `NU`; server default → no code
- initial LP 1–99999 → `LP<n>`
- turn time: `TM<n>` (the 233 short code); seconds 60–999 are sent as-is except 60, which
  must be sent as `TM1` because the server reads 1–60 as minutes; the minutes control
  sends 1–60 and uses the server's capped result of 999 seconds above 16 minutes; 0
  means no limit
- start hand 1–40 → `ST<n>`; draws per turn 0–35 → `DR<n>`
- banlist 1–105 → `LF<n>`; no banlist → `NF`; server default → no code
- duel rule 1–5 → `MR<n>`; no deck check → `NC`; no shuffle → `NS`

The longer spellings (`TIME…`, `CCG`) are still accepted from the manually edited
password field, but generated strings use these short aliases so more options fit under
the same 20-unit limit.

Only non-default choices are emitted. The draft is converted to a single password string;
the password field is filled with that exact string and is still editable. An explicit
preview shows the string that will be sent. Empty room names get a generated `Neos-xxxx`
name, shortened to the room the selected codes leave (for example
`TM10,ST6,DR2,LF1#Neo` at the 20-unit limit), so choosing options does not by itself
make the password too long. A name the player typed is never truncated. A room name may
not contain `#`. A composed password over 20 UTF-16 units is rejected before submit
with the current length shown; when the selected codes leave no room for a name the
player must remove options. Invalid numeric values are described inline, block submission
and never reach the socket.

The old one-click tag-room password button is removed: Tag (2v2) is selected in the
same advanced duel-mode control, which emits `T` and leaves name/LP defaults to the
same code path as the other modes.

The draft is a single-select model (one mode, one pool, one duel rule, one banlist choice),
so conflicting codes cannot be composed. Options that imply a banlist are applied in the
same order as the server parser: an explicit `LF`/`NF` choice is placed after the pool
code and therefore takes precedence, as it does on the server.

## MyCard options

All existing MyCard host controls move inside the same collapsible advanced section. When
it is closed, submitting creates the room with the existing defaults. Values are limited
to what the header can carry: LP 1–65535, start hand and draw count 0–15, and the designed
ranges for mode, card pool and duel rule. Invalid numbers are reported and block submit
instead of being silently truncated by the byte packing. The existing start-LP/tag-LP
split, auto-death flag, and deck-rule controls remain. Defaults still come from
`defaultOptions`.

## Accessibility and layout

The section stays in the dialog flow behind one hairline divider instead of a second
bordered card or repeated heading. It uses a button with `aria-expanded`/`aria-controls`
and an `aria-label` form section.
Inputs have explicit labels, min/max values, `aria-invalid` and error descriptions; selects
use the existing accessible controls. The room-code panel collapses from two columns to
one on a phone; the MyCard field grid keeps its compact two-column layout. Both fit the
existing LobbyDialog scrolling. All new strings are added to the Chinese, English,
Japanese and Brazilian catalogues.

## Verification

Unit tests (`tests/unit/room-code.test.ts`, `tests/unit/mycard-room-options.test.ts`) cover
every token, numeric boundary, time-unit conversion, length accounting, room-name
validation, default-name composition and server eligibility. Chrome tests
(`tests/e2e/room-advanced-options.spec.ts`) drive the three entry points, decode the
MyCard request header and capture the submitted room password, exercise invalid/overlong
blocking, manual password editing and server switching. The gated live test
(`tests/e2e/live/room-advanced-options.spec.ts`) checks the actual join reply for the
generated codes on Koishi and Ultra Preemptive; MyCard's decode follows the published
host-password format. Lexmount Browser and iOS Safari verify the expanded panel at desktop
and narrow widths.

## Sources

- [233 server room name codes](https://ygo233.com/usage)
- [MyCard host password format](https://docs.google.com/document/d/1rvrCGIONua2KeRaYNjKBLqyG9uybs9ZI-AmzZKNftOI/edit)
- [SRVPro2 default host info provider](https://github.com/purerosefallen/srvpro2/blob/master/src/room/default-hostinfo-provder.ts)
