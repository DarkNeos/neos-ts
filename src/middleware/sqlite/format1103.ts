import { getCardResourceLocale } from "@/infra/language";
import { pfetch } from "@/infra/pfetch";

import { loadSql } from ".";
import { emptySearchConditions, type FtsParams, invokeFts } from "./fts";

// A literal URL lets Vite emit each file without requesting the databases
// as modules when the editor opens.
const databases: Record<string, URL> = {
  "zh-CN": new URL("../../assets/1103/zh-CN.cdb", import.meta.url),
  "en-US": new URL("../../assets/1103/en-US.cdb", import.meta.url),
  "ja-JP": new URL("../../assets/1103/ja-JP.cdb", import.meta.url),
};

// Keep the historical database out of live, training and replay CardSources.
async function open1103() {
  const locale = getCardResourceLocale();
  const url = databases[locale];
  if (!url) throw new Error(`Missing 1103 card database for ${locale}`);
  const [SQL, bytes] = await Promise.all([
    loadSql(),
    pfetch(url.href).then((response) => response.arrayBuffer()),
  ]);
  const db = new SQL.Database(new Uint8Array(bytes));
  try {
    const all = invokeFts(db, { query: "", conditions: emptySearchConditions });
    const cards = new Map(all.map((card) => [card.id, card]));
    if (cards.size !== 5392) throw new Error("Invalid 1103 card pool");
    return {
      cards,
      search: (params: FtsParams) =>
        !params.query && params.conditions === emptySearchConditions
          ? all
          : invokeFts(db, params),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

export type Pool1103 = Awaited<ReturnType<typeof open1103>>;
let pending: Promise<Pool1103> | undefined;

export function load1103() {
  return (pending ??= open1103().catch((error) => {
    pending = undefined;
    throw error;
  }));
}
