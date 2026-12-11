import { useConfig } from "@/config";
import { getCardResourceLocale } from "@/infra/language";
import { pfetch } from "@/infra/pfetch";

import { fetchCard, getCardStr } from "./cards";
import { DESCRIPTION_LIMIT } from "./releasedCardCodeMap";

export { DESCRIPTION_LIMIT };

const { stringsUrl } = useConfig();

export async function initStrings() {
  const url = stringsUrl.replace("zh-CN", getCardResourceLocale());
  const strings = await (await pfetch(url)).text();

  const lineIter = strings.split("\n");
  for (const line of lineIter) {
    if (!line.startsWith("#") && line !== "") {
      let [region, code, value] = line.split(" ", 3);
      try {
        localStorage.setItem(`${region}_${code}`, value);
      } catch (error) {
        throw new Error("无法保存卡片文案，请检查浏览器存储空间后重试");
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
  return localStorage.getItem(`${region}_${id}`) ?? "?";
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
