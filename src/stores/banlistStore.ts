import { proxy, subscribe } from "valtio";

import type { Pool1103 } from "@/middleware/sqlite/format1103";

export const deckEnvironments = ["ocg", "tcg", "408", "1103"] as const;
export type DeckEnvironment = (typeof deckEnvironments)[number];
const STORAGE_KEY = "neos-banlist-selection";
interface BanlistPreference {
  environment: DeckEnvironment;
  selected: Record<DeckEnvironment, string>;
}

function loadPreference(): BanlistPreference {
  const defaults: BanlistPreference = {
    environment: "ocg",
    selected: { ocg: "", tcg: "", "408": "", "1103": "" },
  };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (deckEnvironments.includes(saved?.environment))
      defaults.environment = saved.environment;
    for (const env of deckEnvironments)
      if (typeof saved?.selected?.[env] === "string")
        defaults.selected[env] = saved.selected[env];
    // 旧版把 OCG 和 TCG 放在一起，将已有的 TCG 选择移到对应环境。
    if (/\bTCG\b/i.test(defaults.selected.ocg)) {
      defaults.selected.tcg ||= defaults.selected.ocg;
      defaults.selected.ocg = "";
      if (defaults.environment === "ocg") defaults.environment = "tcg";
    }
  } catch {
    // 存储不可用或旧数据损坏时使用默认禁限表。
  }
  return defaults;
}

export const banlistStore = proxy({
  ...loadPreference(),
  revision: 0,
  pool1103: undefined as Pool1103 | undefined,
});
subscribe(banlistStore, (changes) => {
  // A background database load must not overwrite preferences from another tab.
  if (!changes.some(([, [key]]) => key === "environment" || key === "selected"))
    return;
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        environment: banlistStore.environment,
        selected: banlistStore.selected,
      }),
    );
  } catch {
    // 私密模式等环境仍可在本次会话中切换。
  }
});
