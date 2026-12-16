import type { ScriptReaderFn } from "koishipro-core.js";
import {
  OcgcoreCommonConstants,
  YGOProMsgSelectCard,
  YGOProMsgSelectPlace,
  YGOProMsgSelectPosition,
  YGOProMsgSelectUnselectCard,
  YGOProMsgSortCard,
} from "ygopro-msg-encode";
import { REPLAY_ID_YRP2, type ReplayHeader } from "ygopro-yrp-encode";
import type { YGOProYrp3dRawPacket } from "ygopro-yrp3d-encode";

// Fluorohydride/ygopro@b3482765e introduced YRP2.
const YRP2_INTRODUCED = Date.parse("2025-06-18T07:47:55Z") / 1000;
// Fluorohydride/ygopro-scripts@cef0812a added a Battle Phase check to
// Amazoness Call. Only reverse that exact revision for earlier recordings.
const BP_CHECK_ADDED = Date.parse("2026-11-28T03:33:24Z") / 1000;
const CALL_SCRIPT = "./script/c57312333.lua";
const CALL_SHA256 =
  "996fc6f0ca55120575043dabbc4fbd605e908582e8379bede2cb2026ef36ee3c";

const WINDA_SCRIPT = "./script/c94977269.lua";
const WINDA_SHA256 =
  "0f7307ad238dcbcc5fc98e81a0e8d3bd2dc52c093af021fa2c77cc7ffa482a20";

export async function replayScriptReader(
  scripts: ScriptReaderFn,
  header: ReplayHeader | null,
): Promise<ScriptReaderFn> {
  // The codec calls the YRP2 start_time field at offset 20 "hash".
  if (
    header?.id !== REPLAY_ID_YRP2 ||
    header.hash < YRP2_INTRODUCED ||
    header.hash >= BP_CHECK_ADDED
  )
    return scripts;

  return replaceScript(
    scripts,
    CALL_SCRIPT,
    CALL_SHA256,
    "\te2:SetCondition(aux.bpcon)\n",
    "",
  );
}

export async function retryShaddollFusion(
  scripts: ScriptReaderFn,
  header: ReplayHeader | null,
  prompts: YGOProYrp3dRawPacket[],
  responses: Uint8Array[],
): Promise<ScriptReaderFn> {
  if (header?.id !== REPLAY_ID_YRP2) return scripts;
  // MyCard/ygopro-scripts@0858683b uses AddFusionProcMix for 32467459.
  // Keep the card's own filters and confirm its required material first.
  if (hasShiftedMaterialChoice(prompts, responses)) {
    const select = "local g=mg:SelectSubGroup";
    return replaceScript(
      scripts,
      "./script/c32467459.lua",
      "e0917b423ad4706b44d10225772fa8c97147388a0e090efdb5a954b70aeb13b2",
      select,
      "if gc then Duel.SetSelectedCard(gc) end\n\t" + select,
    );
  }
  // MyCard/ygopro-scripts@977058e5 asks for Winda's fixed material
  // before asking for its partner.
  if (!hasWindaSelection(prompts, responses)) return scripts;
  return replaceScript(
    scripts,
    WINDA_SCRIPT,
    WINDA_SHA256,
    "aux.AddFusionProcShaddoll(c,ATTRIBUTE_DARK)",
    "aux.AddFusionProcFun2(c,function(mc) return mc:IsFusionSetCard(0x9d) end," +
      "function(mc) return aux.FShaddollFilter2(mc,ATTRIBUTE_DARK) end,true)",
  );
}

function selectCard(packet: YGOProYrp3dRawPacket) {
  return new YGOProMsgSelectCard().fromPayload(
    Uint8Array.of(packet.type, ...packet.payload),
  );
}

function hasShiftedMaterialChoice(
  prompts: YGOProYrp3dRawPacket[],
  responses: Uint8Array[],
) {
  const rejected = prompts.at(-1);
  const choice = responses.at(-1);
  if (
    prompts.length !== responses.length ||
    rejected?.type !== YGOProMsgSelectCard.identifier ||
    choice?.length !== 2 ||
    choice[0] !== 1
  )
    return false;

  const search = selectCard(rejected);
  const inDeck = (card: { controller: number; location: number }) =>
    card.controller === search.player &&
    card.location === OcgcoreCommonConstants.LOCATION_DECK;
  if (
    search.cancelable ||
    search.min !== 1 ||
    search.max !== 1 ||
    !search.cards.length ||
    choice[1] !== search.cards.length ||
    !search.cards.every(inDeck)
  )
    return false;

  // The wrong material can be returned to the deck many prompts before
  // a search first exposes the missing candidate (see replay-two-hearts.md).
  return prompts.some((prompt, i) => {
    const sort = prompts[i + 4];
    if (
      prompt.type !== YGOProMsgSelectCard.identifier ||
      sort?.type !== YGOProMsgSortCard.identifier ||
      responses[i].length !== 2 ||
      responses[i][0] !== 1
    )
      return false;
    const fusion = selectCard(prompt);
    const target = fusion.cards[responses[i][1]];
    if (
      fusion.player !== search.player ||
      fusion.min !== 1 ||
      fusion.max !== 1 ||
      target?.code !== 32467459 ||
      target.controller !== search.player ||
      target.location !== OcgcoreCommonConstants.LOCATION_EXTRA
    )
      return false;

    const returned = new YGOProMsgSortCard().fromPayload(
      Uint8Array.of(sort.type, ...sort.payload),
    );
    if (
      returned.player !== search.player ||
      returned.cards.length !== 3 ||
      !returned.cards.every(inDeck)
    )
      return false;

    for (let step = 0; step < 3; step++) {
      const { type, payload } = prompts[i + 1 + step];
      const pick = responses[i + 1 + step];
      if (type !== YGOProMsgSelectUnselectCard.identifier) return false;
      const material = new YGOProMsgSelectUnselectCard().fromPayload(
        Uint8Array.of(type, ...payload),
      );
      if (
        material.player !== search.player ||
        material.min !== 3 ||
        material.max !== 3 ||
        material.unselectableCards.length !== step ||
        pick.length !== 2 ||
        pick[0] !== 1 ||
        pick[1] >= material.selectableCards.length ||
        (step === 0 &&
          (pick[1] !== 0 || material.selectableCards.length === 1)) ||
        (step === 2 && material.selectableCards.length !== 1)
      )
        return false;
    }
    return true;
  });
}

function hasWindaSelection(
  prompts: YGOProYrp3dRawPacket[],
  responses: Uint8Array[],
) {
  // A two-byte partner selection can be rejected at sort/place or accepted
  // as a zero-padded place, shifting the sort response onto position.
  const count =
    prompts.at(-1)?.type === YGOProMsgSelectPosition.identifier ? 4 : 3;
  if (prompts.length < count || responses.length < count) return false;
  const [fusion, material, next, position] = prompts.slice(-count);
  const [choice, fixed, partner] = responses.slice(-count);
  if (
    fusion.type !== YGOProMsgSelectCard.identifier ||
    material.type !== YGOProMsgSelectCard.identifier ||
    (next.type !== YGOProMsgSelectPlace.identifier &&
      (position || next.type !== YGOProMsgSortCard.identifier)) ||
    choice.length !== 2 ||
    choice[0] !== 1 ||
    fixed.length !== 2 ||
    fixed[0] !== 1 ||
    fixed[1] !== 0 ||
    partner.length !== 2 ||
    partner[0] !== 1
  )
    return false;
  const selection = selectCard(fusion);
  const card = selection.cards[choice[1]];
  const partnerPrompt = selectCard(material);
  return (
    selection.min === 1 &&
    selection.max === 1 &&
    card?.location === OcgcoreCommonConstants.LOCATION_EXTRA &&
    card.controller === selection.player &&
    (card.code === 94977269 || card.code === 94977270) &&
    partnerPrompt.min === 1 &&
    partnerPrompt.max === 1 &&
    partner[1] < partnerPrompt.cards.length &&
    prompts
      .slice(-count)
      .every(({ payload }) => payload[0] === selection.player) &&
    (!position ||
      new YGOProMsgSelectPosition().fromPayload(
        Uint8Array.of(position.type, ...position.payload),
      ).code === card.code)
  );
}

async function replaceScript(
  scripts: ScriptReaderFn,
  path: string,
  expected: string,
  before: string,
  after: string,
): Promise<ScriptReaderFn> {
  if (!globalThis.crypto?.subtle) return scripts;
  const current = scripts(path);
  if (!current) return scripts;
  const bytes =
    typeof current === "string"
      ? new TextEncoder().encode(current)
      : new Uint8Array(current);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  if (hash !== expected) return scripts;
  const replacement = new TextDecoder().decode(bytes).replace(before, after);
  return (name) => (name === path ? replacement : scripts(name));
}
