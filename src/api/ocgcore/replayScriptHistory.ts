import type { ScriptReaderFn } from "koishipro-core.js";
import {
  OcgcoreCommonConstants,
  YGOProMsgSelectCard,
  YGOProMsgSelectChain,
  YGOProMsgSelectOption,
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

const WINDA_SCRIPT = "./script/c94977269.lua";
const WINDA_SHA256 =
  "0f7307ad238dcbcc5fc98e81a0e8d3bd2dc52c093af021fa2c77cc7ffa482a20";

const SUPER_POLY_SCRIPT = "./script/c48130397.lua";
const SUPER_POLY_SHA256 =
  "049688b28f18eee0381c1fff4eb12be2585bc0240a81789012a222c8c747dce0";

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

export async function retryFusionScripts(
  scripts: ScriptReaderFn,
  header: ReplayHeader | null,
  prompts: YGOProYrp3dRawPacket[],
  responses: Uint8Array[],
): Promise<ScriptReaderFn> {
  if (header?.id !== REPLAY_ID_YRP2) return scripts;
  if (hasShiftedRaChoice(prompts, responses)) {
    // MyCard excludes immune materials at activation. Reuse this revision's
    // resolution filter for the player's own monsters, including Ra.
    return replaceScript(
      scripts,
      SUPER_POLY_SCRIPT,
      SUPER_POLY_SHA256,
      "Duel.GetFusionMaterial(tp):Filter(Card.IsOnField,nil)",
      "Duel.GetFusionMaterial(tp):Filter(c48130397.filter3,nil,e)",
    );
  }
  // MyCard/ygopro-scripts@977058e5 uses the mixed-material procedure for
  // Winda. It asks for the fixed material before asking for its partner.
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

function hasShiftedRaChoice(
  prompts: YGOProYrp3dRawPacket[],
  responses: Uint8Array[],
) {
  if (prompts.length < 3 || responses.length < 3) return false;
  const [chain, reply, option] = prompts.slice(-3);
  const [choice, discard, zone] = responses.slice(-3);
  const { LOCATION_MZONE } = OcgcoreCommonConstants;
  // Ra asks for a discard and an opposing zone. The short discard can
  // instead be accepted as a chain index, leaving the zone for SelectOption.
  if (
    chain.type !== YGOProMsgSelectChain.identifier ||
    reply.type !== YGOProMsgSelectChain.identifier ||
    option.type !== YGOProMsgSelectOption.identifier ||
    choice.length !== 4 ||
    discard.length !== 2 ||
    discard[0] !== 1 ||
    zone.length !== 3 ||
    zone[1] !== LOCATION_MZONE ||
    zone[2] >= 5
  )
    return false;
  const { player, chains } = new YGOProMsgSelectChain().fromPayload(
    Uint8Array.of(chain.type, ...chain.payload),
  );
  const index = new DataView(choice.buffer, choice.byteOffset, 4).getUint32(
    0,
    true,
  );
  const ra = chains[index + 1];
  return (
    zone[0] === 1 - player &&
    reply.payload[0] === zone[0] &&
    option.payload[0] === zone[0] &&
    ra?.controller === player &&
    ra.location === LOCATION_MZONE &&
    [101307030, 10000100, 10000101].includes(ra.code) &&
    chains
      .slice(0, index)
      .some(
        (card) =>
          card.controller === player &&
          (card.code === 48130397 || card.code === 48130398),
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
