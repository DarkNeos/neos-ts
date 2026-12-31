# Optional card selection in the duel dialog

Virus Berserker can return one or two Codebreakers. After one tap, the
existing fraction and enabled confirmation button can look like the end of
the choice. Virus Swordsman's earlier summon of Zero Day is a separate
effect. Neither the recording nor a two-tap packet trace shows a lost card.

## Behavior and ownership

For a variable count prompt that allows multiple cards, show the current
count and how many more cards can be added. Cap that number at the actual
candidate count. At the limit say so. If a player checks too many, report
how many to remove. Keep the minimum visible before a valid selection.
Include the count on the confirmation button. Use the existing per-card
checks to identify the submission and keep the live status next to the
actions, including on a narrow landscape screen.

The decoder and selectCard pass the original candidate indices and limits
to selectCards. Pile-only prompts open SelectCardsModal with a horizontal
CardChoices row. Read the same CardSelectionProcess snapshot that drives
the checks and button validity. Do not track a second selection, add touch
handlers, fill an optional slot, or change submission order. The player
can confirm one card or keep editing. Preserve existing selection rules,
including single picks, incremental choices, chains, tributes and sums.
Field targets, replay prompt skipping, connection ownership, Agent selectors
and the wire format are unchanged.

## Verification

Exercise both tap orders, either single choice, and deselection on a
landscape tablet. Check selection marks, progress and button state before
confirmation, then the single response and the resulting zones in the
local engine. Check fixed-count and incremental prompts separately. Verify
the editor training entry with the player's deck and record any fixture
setup needed to reproduce the linked monsters.
