import assert from "node:assert/strict";
import { test } from "node:test";
import {
  YGOProMsgSelectCard,
  YGOProMsgSelectUnselectCard,
  YGOProMsgSortCard,
} from "ygopro-msg-encode";
import { REPLAY_ID_YRP2, ReplayHeader } from "ygopro-yrp-encode";

import { retryShaddollFusion } from "../../src/api/ocgcore/replayScriptHistory.ts";

const path = "./script/c32467459.lua";
const header = Object.assign(new ReplayHeader(), { id: REPLAY_ID_YRP2 });
const select = "local g=mg:SelectSubGroup(tp,s.FShaddollCheck,false,3,3,gc)";
const pick = (index: number) => Uint8Array.of(1, index);

function packet(message: { toPayload(): Uint8Array }) {
  const raw = message.toPayload();
  return { type: raw[0], payload: raw.slice(1) };
}

function cards(location: number, codes: number[]) {
  return codes.map((code, sequence) => ({
    code,
    controller: 0,
    location,
    sequence,
    subsequence: 8,
  }));
}

function selection(location: number, ...codes: number[]) {
  const prompt = new YGOProMsgSelectCard();
  prompt.player = prompt.cancelable = 0;
  prompt.min = prompt.max = 1;
  prompt.cards = cards(location, codes);
  prompt.count = codes.length;
  return packet(prompt);
}

function material(available: number[], selected: number[]) {
  const prompt = new YGOProMsgSelectUnselectCard();
  prompt.player = prompt.cancelable = prompt.finishable = 0;
  prompt.min = prompt.max = 3;
  prompt.selectableCards = cards(16, available);
  prompt.selectableCount = available.length;
  prompt.unselectableCards = cards(16, selected);
  prompt.unselectableCount = selected.length;
  return packet(prompt);
}

// Keep the relevant selections from 17518, including an intervening search.
function history() {
  const sort = new YGOProMsgSortCard();
  sort.player = 0;
  sort.cards = cards(1, [23434539, 572850, 77723643]);
  sort.count = 3;
  const prompts = [
    selection(64, 94977269, 32467459),
    material([77723643, 51023024, 70405001, 572850, 23434539, 95072744], []),
    material([70405001, 572850, 23434539, 95072744], [77723643]),
    material([572850], [23434539, 77723643]),
    packet(sort),
    selection(1, 97462632, 50073633, 24088928, 98684220, 98684220, 44001993),
    selection(1, 97462632, 24088928, 98684220, 98684220, 44001993),
  ];
  const responses = [
    pick(1),
    pick(0),
    pick(2),
    pick(0),
    Uint8Array.of(2, 1, 0),
    pick(1),
    pick(5),
  ];
  return { prompts, responses };
}

test("a later deck rejection can reveal three accepted but shifted material picks", async (t) => {
  const scripts = (file: string) => (file === path ? select : "unchanged");
  const { prompts, responses } = history();
  const original = structuredClone(responses);
  // The real digest and resulting core prompts are checked by the lobby comparison.
  t.mock.method(
    crypto.subtle,
    "digest",
    async (name: string, bytes: Uint8Array) => {
      assert.equal(name, "SHA-256");
      assert.equal(new TextDecoder().decode(bytes), select);
      return Uint8Array.from(
        Buffer.from(
          "e0917b423ad4706b44d10225772fa8c97147388a0e090efdb5a954b70aeb13b2",
          "hex",
        ),
      ).buffer;
    },
  );
  const read = await retryShaddollFusion(scripts, header, prompts, responses);
  assert.equal(
    read(path),
    "if gc then Duel.SetSelectedCard(gc) end\n\t" + select,
  );
  assert.equal(read("./script/c24749710.lua"), "unchanged");
  assert.equal(scripts(path), select);
  assert.deepEqual(responses, original);
});

test("unrelated targets, material sequences and rejections never request alternate scripts", async () => {
  const unexpected = () => assert.fail("unexpected script read");
  const cases: Record<string, (input: ReturnType<typeof history>) => void> = {
    "other fusion target": ({ responses }) => (responses[0] = pick(0)),
    "cannot confirm a single card": ({ responses }) => (responses[1] = pick(1)),
    "in range": ({ responses }) => (responses[6] = pick(4)),
    "more than one missing": ({ responses }) => (responses[6] = pick(6)),
    "unpaired prompts": ({ responses }) => responses.pop(),
    "other player": ({ prompts }) => (prompts[1].payload[0] = 1),
    "free last pick": ({ prompts }) =>
      (prompts[3] = material([572850, 70405001], [23434539, 77723643])),
    "no sort": ({ prompts }) => (prompts[4] = prompts[5]),
    "cancelable search": ({ prompts }) => (prompts[6].payload[1] = 1),
    "hand selection": ({ prompts }) =>
      (prompts[6] = selection(2, 1, 2, 3, 4, 5)),
  };
  for (const [name, change] of Object.entries(cases)) {
    const input = history();
    change(input);
    const result = await retryShaddollFusion(
      unexpected,
      header,
      input.prompts,
      input.responses,
    );
    assert.equal(result, unexpected, name);
  }
  const { prompts, responses } = history();
  assert.equal(
    await retryShaddollFusion(unexpected, null, prompts, responses),
    unexpected,
  );
  for (const read of [() => null, () => select])
    assert.equal(
      await retryShaddollFusion(read, header, prompts, responses),
      read,
    );
});
