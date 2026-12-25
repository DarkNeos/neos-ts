# Waiting room chat composer

The waiting room's flat chat textarea resets its padding and its composer row
aligned items to the bottom. The text sits against the border in a 22px field
beside a 32px send button, and an autosized wrapped line is clipped. The
textarea also drew its own background and border instead of the shared input
surface.

Center the composer row on its cross axis. Size the textarea with border-box
and 6px/10px padding so autosize includes the inset when text wraps. Reuse the
Neos input border, 9px corner radius, `--well` shadow and 2px focus outline;
the duel chat composer already centers its row the same way. The existing
`maxRows: 4` still caps the field, but when the text is taller than four lines
the field scrolls instead of hiding the remainder. `useChat` still owns the
draft, Enter and click sending, and clearing after a successful send, so no
transport or replay behavior changes.

In Chrome at 1280px and 390px, focus the field and check its padding, the
single-line center, the icon alignment, wrapped growth, clipping and overlap
with the send button, and the restored single-line height after Enter, click
send and clearing. The regression case is
`tests/e2e/waitroom-chat-input.spec.ts`.
