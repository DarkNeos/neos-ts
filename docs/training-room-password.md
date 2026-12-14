# Full-width training room passwords

With six starting cards and shuffling disabled, the training settings produce
`AI,SS,NC,NS,ST6#梦前菜菜`. Both starting and restarting training pass this
value to the socket handshake. The join adapter cuts it to 19 UTF-16 code
units, dropping the final character of the opponent's name.

Pass the room password directly to `YGOProCtosJoinGame`. Its
[`CTOS_JOIN_GAME` layout](protocol-audit.md#ctos-19) reserves 40 bytes for
the password. The codec writes up to 20 UTF-16LE code units, zero-filling
unused bytes in shorter passwords. A full-width password occupies all 40
bytes in the 51-byte frame.

Check the adapter at the field boundary with exact-width and overlong inputs.
The existing short-password fixture checks zero padding. In the Chrome
six-card training regression, decode the first join frame on each connection
and verify the complete password, deck order and return to the editor.
