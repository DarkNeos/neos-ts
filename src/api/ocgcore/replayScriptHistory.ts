import type { ScriptReaderFn } from "koishipro-core.js";
import {
  OcgcoreCommonConstants,
  YGOProMsgSelectCard,
  YGOProMsgSelectPlace,
  YGOProMsgSelectPosition,
  YGOProMsgSortCard,
} from "ygopro-msg-encode";
import {
  REPLAY_ID_YRP2,
  type ReplayHeader,
  type YGOProYrp,
} from "ygopro-yrp-encode";
import type { YGOProYrp3dRawPacket } from "ygopro-yrp3d-encode";

// Fluorohydride/ygopro@b3482765e introduced YRP2.
const YRP2_INTRODUCED = Date.parse("2025-06-18T07:47:55Z") / 1000;
// Fluorohydride/ygopro-scripts@cef0812a added a Battle Phase check to
// Amazoness Call. Only reverse that exact revision for earlier recordings.
const BP_CHECK_ADDED = Date.parse("2026-11-28T03:33:24Z") / 1000;
const CALL_SCRIPT = "./script/c57312333.lua";
const CALL_SHA256 =
  "996fc6f0ca55120575043dabbc4fbd605e908582e8379bede2cb2026ef36ee3c";

// MyCard pre-release-database-cdb@dc69d17c made Tamayori's restriction
// conditional on a helper introduced in ygopro-scripts@af184727.
const TAMAYORI_GUARDED = Date.parse("2026-10-24T08:27:17Z") / 1000;
const SYNCHRO_REQUIRE_ADDED = Date.parse("2026-11-26T09:41:45Z") / 1000;
const TAMAYORI_PRERELEASE = 101307018;
const TAMAYORI = 31439641;
const TAMAYORI_SHA256 =
  "380cfd176dab2b0d605e5eac1ddde39f5f758a244ef5e187b7967e271e8c1949";

const WINDA_SCRIPT = "./script/c94977269.lua";
const WINDA_SHA256 =
  "0f7307ad238dcbcc5fc98e81a0e8d3bd2dc52c093af021fa2c77cc7ffa482a20";

export async function replayScriptReader(
  scripts: ScriptReaderFn,
  yrp: YGOProYrp,
  resolveCode: (code: number) => number,
): Promise<ScriptReaderFn> {
  // The codec calls the YRP2 start_time field at offset 20 "hash".
  const { header } = yrp;
  if (header?.id !== REPLAY_ID_YRP2 || header.hash < YRP2_INTRODUCED)
    return scripts;

  let read = scripts;
  if (header.hash < BP_CHECK_ADDED)
    read = await replaceScript(
      read,
      CALL_SCRIPT,
      CALL_SHA256,
      "\te2:SetCondition(aux.bpcon)\n",
      "",
    );

  // Both prints would load the same Lua table. Leave mixed decks alone.
  const decks = [
    yrp.hostDeck,
    yrp.clientDeck,
    yrp.tagHostDeck,
    yrp.tagClientDeck,
  ];
  if (
    header.hash >= TAMAYORI_GUARDED &&
    header.hash < SYNCHRO_REQUIRE_ADDED &&
    decks.some((deck) => deck?.main.includes(TAMAYORI_PRERELEASE)) &&
    !decks.some((deck) => deck?.main.includes(TAMAYORI)) &&
    resolveCode(TAMAYORI_PRERELEASE) === TAMAYORI
  )
    read = await replaceScript(
      read,
      `./script/c${TAMAYORI}.lua`,
      TAMAYORI_SHA256,
      "\taux.RegisterSynchroMaterialRequire(c,tp,s.tlmfilter,RESET_PHASE+PHASE_END)\n",
      "",
    );
  return read;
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
