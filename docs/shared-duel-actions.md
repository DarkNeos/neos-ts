# Shared duel decisions

## Contract

On main at 9623bc3b the player and a controller can take turns editing a
prompt. A sort of three entries starting with entry three and completed in
list order sends ranks [1, 2, 0]. Attribute responses 1 and 2 send mask 3.
Preserve these responses, selection feedback and the public /for-agent
vocabulary. A player click (including an automated one) is human. Only
the validated session action supplies agent. The source of a card or phase
command remains idle or battle.

## Ownership and timing

Game messages retire the previous request before awaiting presentation
or metadata. A new request has fresh identity even when the message is
identical. Connection reset and game end release outstanding waits. Stop
and takeover revoke the controller while leaving the live request intact.
Skip interactive messages for observers and replay. Keep the existing
ordered dispatcher and the separate animation path for revealed cards.

The rule modules in stores accept typed candidates and response callbacks.
They can run under Node with no mounted UI, socket or browser globals.
The duel service binds these callbacks to the owning connection and the
existing protocol senders. The stores expose request-bound operations to
both adapters.

* ActiveActionProcess owns card, effect and phase legality. Nested pickers
  only return a value to the parent. Placement uses the offered slots and
  tracks shared extra monster zones and ordered picks.
* CardSelectionProcess owns mandatory and incremental cards, preselection,
  validity, quick answers, cancellation and finish. Board highlights derive
  from the same selection as the modal. Initialize it before publication.
* DuelChoice owns one submission and wait per dialog. DuelList owns ordered
  choices, completion, masks and ranks. Counter payments and declarations
  own their pending edits, legal candidates and final validation. Reveals
  only acknowledge local state.

React renders snapshots and binds events to the request it rendered. Search
text, focus, paging and exit animations belong to presentation. The bridge
projects public labels and maps opaque, revision-checked IDs to the same
operations. Hidden identities never come from cached card metadata.
A successful edit produces one edit event. A successful answer produces
one submit event even if cleanup resets the owner synchronously. A rejected
send keeps a still-live request editable. Automatic responses, initial
defaults and reset are silent. No changes to rooms, routing, deck editing,
replay fixtures or wire formats are needed.

## Verification

Compare recorded messages, candidate order, edits, packet bytes and
notifications on both paths. Exercise takeover in both directions, undo,
replacement, failed sends, nested cleanup and terminal states. Run the
Node and Agent suites, Chrome field, selection, confirmation and replay
checks and controlled AI games from /for-agent, including both starting
positions and a server result.

## Failure and replacement boundaries

An automatic pick or pass only consumes its prompt on successful transport.
If the browser is offline before the connection store catches up, expose a
player retry while the same request is live. A purely local reveal can still
finish while the socket closes. A server result retires input immediately
for both ordinary players and practice players, before queued presentation
reaches the result. Spectators and replay keep their own presentation order.

Keep the dispatch generation for asynchronous metadata separate from the
prompt version used during synchronous transport cleanup. A nested or
replacement dialog may open inside a response callback without a new
network message. In that case, the original waiter gets its own result
and a late cleanup failure cannot reset the new dialog. Rendered controls
subscribe to the bound action itself so identical replacement data still
installs a fresh callback.

DuelChoice keeps the existing dialog result for presentation cancellation.
Its answer promise additionally captures the validated submission, including
a false answer, if the sender replaces the dialog in the same call stack.
Card hints belong to the originating prompt version. Retiring a request
runs the individual cleanups independently, so a faulty presentation cannot
leave unrelated stale answers live.

On reset, release only the retiring selection's unchanged hint fields
before advancing the version. A newer hint may arrive before a question.
Ignore focus events from obsolete counter requests. Reject phase commands
once the socket has a result even if board cleanup encounters an error.

The board binds its visible field click handler at render time. Discard a
stale pointer or keyboard event even if the same card is selectable again.
Only an explicit false result invites a retry. If a completion callback
throws, release its own wait, preserve any replacement and propagate the
exception without reporting a successful action.
