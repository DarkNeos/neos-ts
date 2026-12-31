import { useConfig } from "@/config";
import { fetchCardResource } from "@/infra/cardResource";
import i18next from "@/infra/i18n";
import { getCardResourceLocale } from "@/infra/language";

import { fetchCard, getCardStr } from "./cards";
import { DESCRIPTION_LIMIT } from "./releasedCardCodeMap";

export { DESCRIPTION_LIMIT };

const { stringsUrl } = useConfig();

// Keep the original Chinese keys. Never reuse another language's missing entries.
const locale = getCardResourceLocale();
const prefix = locale === "zh-CN" ? "" : `${locale}:`;

// Keep the active resource's labels together, including synonyms and translations.
const setNames = new Map<number, string>();

export function getSetNames(): ReadonlyMap<number, string> {
  return setNames;
}

export async function initStrings() {
  const url = stringsUrl.replace("zh-CN", locale);
  const strings = await (await fetchCardResource(url)).text();

  setNames.clear();
  const lineIter = strings.split("\n");
  for (const line of lineIter) {
    const entry = /^(!\S+)\s+(\S+)\s+(.+)$/.exec(line.trim());
    if (entry) {
      const [, region, code, value] = entry;
      if (region === "!setname") setNames.set(Number(code), value);
      try {
        localStorage.setItem(`${prefix}${region}_${code}`, value);
      } catch (error) {
        throw new Error(i18next.t("Errors:Storage"));
      }
    }
  }
}

export enum Region {
  System = "!system",
  Victory = "!victory",
  Counter = "!counter",
}

export function fetchStrings(region: Region, id: string | number): string {
  // UI languages can share a database while localizing its system prompts.
  return (
    i18next.getResource(i18next.language, region, String(id)) ??
    localStorage.getItem(`${prefix}${region}_${id}`) ??
    "?"
  );
}

export function getStrings(description: number): string {
  if (description >>> 0 < DESCRIPTION_LIMIT) {
    return fetchStrings(Region.System, description);
  } else {
    const code = description >>> 4;
    const index = description & 0xf;

    return getCardStr(fetchCard(code), index) ?? "[?]";
  }
}
