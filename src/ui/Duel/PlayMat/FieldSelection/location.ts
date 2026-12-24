import { fetchStrings, Region, ygopro } from "@/api";
import { matStore } from "@/stores";
import i18next from "@/ui/I18N/resources";

export function describeLocation(
  location?: ygopro.CardLocation,
  compact = false,
) {
  if (!location) return "";
  const side = matStore.isMe(location.controller)
    ? i18next.t("Menu:HistoryOwn")
    : i18next.t("Menu:HistoryOther");
  const label =
    compact && location.zone === ygopro.CardZone.SZONE
      ? i18next.t("Hint:Spell")
      : fetchStrings(Region.System, location.zone + 1000);
  const zone = label === "?" ? ygopro.CardZone[location.zone] : label;
  const slot = `${i18next.t("Menu:HistoryZone", { side, zone })} ${
    location.sequence + 1
  }`;
  return location.is_overlay
    ? `${slot} · ${i18next.t("Duel:Material", {
        index: (location.overlay_sequence ?? 0) + 1,
      })}`
    : slot;
}
