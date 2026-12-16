import type { ScriptReaderFn } from "koishipro-core.js";
import {
  BattleCmdType,
  OcgcoreCommonConstants,
  OcgcoreScriptConstants,
  YGOProMsgChainEnd,
  YGOProMsgChaining,
  YGOProMsgSelectCard,
  YGOProMsgSelectChain,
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

// MyCard prerelease c101307052.lua, c7370862 through the change in cb0a3a93.
const RA_START = Date.parse("2026-10-30T16:04:26Z") / 1000;
const RA_TYPE_CHANGED = Date.parse("2026-11-28T05:28:54Z") / 1000;
const RA_SCRIPT = "./script/c85804398.lua";
const RA_SHA256 =
  "8d11be072f6a831507891e393c1bbcf1f0fd2c7e11be213ad54a80f470f54f0b";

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

  return replaceScript(scripts, CALL_SCRIPT, CALL_SHA256, [
    "\te2:SetCondition(aux.bpcon)\n",
    "",
  ]);
}

// A destroyed Trap Monster is a Trap again in the Graveyard. The released
// trigger inserts a chain before the next recorded attack (see replay-ra-battle.md).
export async function retryRaBattle(
  scripts: ScriptReaderFn,
  header: ReplayHeader | null,
  records: YGOProYrp3dRawPacket[],
  response: Uint8Array | undefined,
): Promise<ScriptReaderFn> {
  const last = records.at(-1);
  if (
    header?.id !== REPLAY_ID_YRP2 ||
    header.hash < RA_START ||
    header.hash >= RA_TYPE_CHANGED ||
    last?.type !== YGOProMsgSelectChain.identifier ||
    records.at(-2)?.type !== YGOProMsgChainEnd.identifier ||
    response?.length !== 4 ||
    new DataView(response.buffer, response.byteOffset, 4).getUint16(0, true) !==
      BattleCmdType.ATTACK
  )
    return scripts;

  const prompt = new YGOProMsgSelectChain().fromPayload(
    Uint8Array.of(last.type, ...last.payload),
  );
  const { TIMING_CHAIN_END, TIMING_RECOVER } = OcgcoreScriptConstants;
  if (
    prompt.count !== 0 ||
    prompt.hint0 !== TIMING_CHAIN_END ||
    prompt.hint1 !== (TIMING_CHAIN_END | TIMING_RECOVER)
  )
    return scripts;

  const source = records
    .filter(({ type }) => type === YGOProMsgChaining.identifier)
    .at(-1);
  if (!source) return scripts;
  const link = new YGOProMsgChaining().fromPayload(
    Uint8Array.of(source.type, ...source.payload),
  );
  if (
    link.code !== 101307052 ||
    link.location !== OcgcoreCommonConstants.LOCATION_SZONE ||
    link.controller === prompt.player ||
    link.desc !== 85804398 * 16 + 1 ||
    link.chainCount !== 1
  )
    return scripts;

  return replaceScript(
    scripts,
    RA_SCRIPT,
    RA_SHA256,
    ["c:GetPreviousTypeOnField()&TYPE_MONSTER~=0", "c:IsType(TYPE_MONSTER)"],
    ["aux.covcheck(c)", "c:IsType(TYPE_MONSTER)"],
  );
}

// MyCard/ygopro-scripts@977058e5 uses the mixed-material procedure for
// Winda. It asks for the fixed material before asking for its partner.
export async function retryWindaFusion(
  scripts: ScriptReaderFn,
  header: ReplayHeader | null,
  prompts: YGOProYrp3dRawPacket[],
  responses: Uint8Array[],
): Promise<ScriptReaderFn> {
  if (header?.id !== REPLAY_ID_YRP2 || !hasWindaSelection(prompts, responses))
    return scripts;
  return replaceScript(scripts, WINDA_SCRIPT, WINDA_SHA256, [
    "aux.AddFusionProcShaddoll(c,ATTRIBUTE_DARK)",
    "aux.AddFusionProcFun2(c,function(mc) return mc:IsFusionSetCard(0x9d) end," +
      "function(mc) return aux.FShaddollFilter2(mc,ATTRIBUTE_DARK) end,true)",
  ]);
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
  ...edits: [string, string][]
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
  let replacement = new TextDecoder().decode(bytes);
  for (const [before, after] of edits)
    replacement = replacement.replace(before, after);
  return (name) => (name === path ? replacement : scripts(name));
}
