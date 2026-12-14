import type { ScriptReaderFn } from "koishipro-core.js";
import { REPLAY_ID_YRP2, type ReplayHeader } from "ygopro-yrp-encode";

// Upstream c57312333.lua revisions c710468a and cef0812a.
const previousRevisionStart = Date.parse("2025-02-07T12:45:38Z") / 1000;
const battleCheckAdded = Date.parse("2026-11-28T03:33:24Z") / 1000;

export function withReplayScriptHistory(
  read: ScriptReaderFn,
  header: ReplayHeader | null,
): ScriptReaderFn {
  // The codec names the YRP2 start_time field at byte 20 "hash".
  if (
    header?.id !== REPLAY_ID_YRP2 ||
    header.headerVersion !== 1 ||
    header.hash < previousRevisionStart ||
    header.hash >= battleCheckAdded
  )
    return read;

  return (path) => {
    const script = read(path);
    if (!script || path !== "./script/c57312333.lua") return script;

    // Amazoness Call used to be offered even on turn one. Removing that
    // candidate shifts the recorded indices of other main phase effects.
    const source =
      typeof script === "string" ? script : new TextDecoder().decode(script);
    const previous = source.replace(
      /^\te2:SetCondition\(aux\.bpcon\)\r?\n(?=\te2:SetCost\(c57312333\.atkcost\)$)/m,
      "",
    );
    return previous === source ? script : previous;
  };
}
