import { fetchStrings, Region, ygopro } from "@/api";
import { matStore } from "@/stores";

export function describeLocation(location?: ygopro.CardLocation) {
  if (!location) return "";
  const side = matStore.isMe(location.controller) ? "我方" : "对方";
  const label = fetchStrings(Region.System, location.zone + 1000);
  const zone = label === "?" ? ygopro.CardZone[location.zone] : label;
  const slot = `${side}${zone} ${location.sequence + 1}`;
  return location.is_overlay
    ? `${slot} · 素材 ${(location.overlay_sequence ?? 0) + 1}`
    : slot;
}
