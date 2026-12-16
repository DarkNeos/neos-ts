import type { ScriptReaderFn } from "koishipro-core.js";
import {
  OcgcoreCommonConstants,
  YGOProMsgSelectCard,
  YGOProMsgSelectPlace,
  YGOProMsgSelectPosition,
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

const APKALLONE_SCRIPT = "./script/c50907446.lua";
const APKALLONE_SHA256 =
  "e83dd5d6ca89c67a676c327ca44d7c5acde51f6726140a004d81cc73d6e01311";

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

// MyCard/ygopro-scripts@977058e5 uses the mixed-material procedure.
// Retry only the Fusion Monster implicated by the rejected prompt sequence.
export async function retryShaddollFusion(
  scripts: ScriptReaderFn,
  header: ReplayHeader | null,
  prompts: YGOProYrp3dRawPacket[],
  responses: Uint8Array[],
): Promise<ScriptReaderFn> {
  if (header?.id !== REPLAY_ID_YRP2) return scripts;
  if (hasApkalloneUndo(prompts, responses))
    return replaceScript(
      scripts,
      APKALLONE_SCRIPT,
      APKALLONE_SHA256,
      /local e1=Effect\.CreateEffect\(c\).*?c:RegisterEffect\(e1\)/s,
      "aux.AddFusionProcFunRep(c,function(mc,fc,sub,mg,sg) " +
        "return mc:IsFusionSetCard(0x9d) and " +
        "(not sg or not sg:IsExists(Card.IsFusionAttribute,1,mc,mc:GetFusionAttribute())) " +
        "end,2,true)",
    );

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

function singleCardPrompt({ type, payload }: YGOProYrp3dRawPacket) {
  if (type !== YGOProMsgSelectCard.identifier) return;
  const prompt = new YGOProMsgSelectCard().fromPayload(
    Uint8Array.of(type, ...payload),
  );
  if (prompt.min === 1 && prompt.max === 1) return prompt;
}

function isSingleChoice(response: Uint8Array) {
  return response.length === 2 && response[0] === 1;
}

function hasApkalloneUndo(
  prompts: YGOProYrp3dRawPacket[],
  responses: Uint8Array[],
) {
  if (prompts.length < 3 || responses.length < 3) return false;
  const choices = responses.slice(-3);
  if (!choices.every(isSingleChoice)) return false;
  const [fusion, first, second] = prompts.slice(-3).map(singleCardPrompt);
  if (!fusion || !first || !second) return false;

  const [choice, material, undo] = choices;
  const card = fusion.cards[choice[1]];
  const selected = first.cards[material[1]];
  // SelectUnselectCard appends the selected material after the partners.
  // The snapshot's second SelectCard only lists the partners.
  return (
    card?.code === 50907446 &&
    card.location === OcgcoreCommonConstants.LOCATION_EXTRA &&
    card.controller === fusion.player &&
    first.player === fusion.player &&
    second.player === fusion.player &&
    selected !== undefined &&
    second.cards.length > 0 &&
    second.cards.length < first.cards.length &&
    undo[1] === second.cards.length &&
    second.cards.every((partner) =>
      first.cards.some(
        (candidate) =>
          candidate !== selected &&
          candidate.code === partner.code &&
          candidate.controller === partner.controller &&
          candidate.location === partner.location &&
          candidate.sequence === partner.sequence,
      ),
    )
  );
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
    (next.type !== YGOProMsgSelectPlace.identifier &&
      (position || next.type !== YGOProMsgSortCard.identifier)) ||
    !isSingleChoice(choice) ||
    !isSingleChoice(fixed) ||
    fixed[1] !== 0 ||
    !isSingleChoice(partner)
  )
    return false;
  const selection = singleCardPrompt(fusion);
  const partnerPrompt = singleCardPrompt(material);
  if (!selection || !partnerPrompt) return false;
  const card = selection.cards[choice[1]];
  return (
    card?.location === OcgcoreCommonConstants.LOCATION_EXTRA &&
    card.controller === selection.player &&
    (card.code === 94977269 || card.code === 94977270) &&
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
  before: string | RegExp,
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
