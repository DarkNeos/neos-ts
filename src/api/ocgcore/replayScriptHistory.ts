import type { ScriptReaderFn } from "koishipro-core.js";
import {
  OcgcoreCommonConstants,
  YGOProMsgSelectCard,
  YGOProMsgSelectDisField,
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

// MyCard/pre-release-database-cdb@37bd077c asked for one opposing
// monster zone at a time until c65098e8 grouped the choices.
const RA_INTRODUCED = Date.parse("2026-08-14T07:52:00Z") / 1000;
const RA_ZONES_GROUPED = Date.parse("2026-11-11T15:25:57Z") / 1000;
const RA_SCRIPT = "./script/c10000100.lua";
const RA_SHA256 =
  "6cee42965d421ee92eb0519867e6bb543b1c0ffaa75af65d95cb6d4318e347b2";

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

export async function retryReplayScripts(
  scripts: ScriptReaderFn,
  header: ReplayHeader | null,
  prompts: YGOProYrp3dRawPacket[],
  responses: Uint8Array[],
  chainSource?: number,
): Promise<ScriptReaderFn> {
  if (header?.id !== REPLAY_ID_YRP2) return scripts;
  const prompt = prompts.at(-1);
  if (prompt?.type !== YGOProMsgSelectDisField.identifier)
    return retryWindaFusion(scripts, prompts, responses);

  if (
    header.hash < RA_INTRODUCED ||
    header.hash >= RA_ZONES_GROUPED ||
    chainSource !== 101307030 ||
    responses.at(-1)?.length !== 3
  )
    return scripts;

  const selection = new YGOProMsgSelectDisField().fromPayload(
    Uint8Array.of(prompt.type, ...prompt.payload),
  );
  if (selection.count <= 1) return scripts;

  // Let the core validate each triple and return the bit to exclude next.
  return replaceScript(
    scripts,
    RA_SCRIPT,
    RA_SHA256,
    "local dis=Duel.SelectField(tp,e:GetLabel(),0,LOCATION_MZONE,(~fdzone|0x60)<<16)",
    [
      "local dis=0",
      "for i=1,e:GetLabel() do",
      "\tdis=dis|Duel.SelectField(tp,1,0,LOCATION_MZONE,((~fdzone|0x60)<<16)|dis)",
      "end",
    ].join("\n\t"),
  );
}

// MyCard/ygopro-scripts@977058e5 uses the mixed-material procedure for
// Winda. It asks for the fixed material before asking for its partner.
async function retryWindaFusion(
  scripts: ScriptReaderFn,
  prompts: YGOProYrp3dRawPacket[],
  responses: Uint8Array[],
): Promise<ScriptReaderFn> {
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
  const selection = new YGOProMsgSelectCard().fromPayload(
    Uint8Array.of(fusion.type, ...fusion.payload),
  );
  const card = selection.cards[choice[1]];
  const partnerPrompt = new YGOProMsgSelectCard().fromPayload(
    Uint8Array.of(material.type, ...material.payload),
  );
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
