import { useLayoutEffect, useState } from "react";

import { ygopro } from "@/api";
import { fitTargetRows, FULL_HAND_DESIGN_HEIGHT } from "@/hook/viewportScale";
import { isMe } from "@/stores";

import { isTouchDuel } from "../../useDecisionPriority";
import { matConfig } from "../css";
import { fieldPoint } from "../fieldGeometry";

type Slot = Pick<ygopro.CardLocation, "zone" | "controller" | "sequence">;

// Include every bound slot, even while its choice is temporarily disabled.
// Toggling a card must not move the next tap target.
function targetRow(slot: Slot) {
  if (slot.zone === ygopro.CardZone.HAND) {
    const edge = FULL_HAND_DESIGN_HEIGHT / 2;
    // The center card is the closest point on the hand arc to the field.
    const inner =
      matConfig.BLOCK_HEIGHT_M +
      matConfig.BLOCK_HEIGHT_S +
      2 * matConfig.ROW_GAP +
      matConfig.HAND_MAT_OFFSET_Y -
      matConfig.HAND_CARD_HEIGHT / 2;
    return isMe(slot.controller) ? [inner, edge] : [-edge, -inner];
  }
  const { y } = fieldPoint(slot);
  const radius = matConfig.BLOCK_HEIGHT_M / 2;
  return [y - radius, y + radius];
}

export function usePickerBoard(
  picker: HTMLDivElement | null,
  slots: readonly Slot[],
  folded: boolean,
) {
  const [touch, setTouch] = useState(isTouchDuel);
  const [crowded, setCrowded] = useState(false);
  // Moving the opponent's back row or hand below the picker would push
  // our hand behind the toolbar. Let those rows flank the picker instead.
  const centered = slots.some(
    ({ controller, zone }) =>
      !isMe(controller) &&
      (zone === ygopro.CardZone.SZONE || zone === ygopro.CardZone.HAND),
  );
  const rows = slots.flatMap(targetRow);
  const first = Math.min(...rows);
  const last = Math.max(...rows);
  useLayoutEffect(() => {
    const rail = picker?.parentElement;
    if (!picker || !rail || first >= last) return;
    const root = document.documentElement;
    const clear = () => {
      root.style.removeProperty("--picker-offset");
      root.style.removeProperty("--picker-zoom");
    };
    const resize = () => {
      const mobile = isTouchDuel();
      setTouch(mobile);
      if (!mobile || folded || centered) return clear();
      const surface = document.body.getBoundingClientRect();
      const center = surface.top + surface.height / 2;
      const bottom = root.hasAttribute("data-duel-portrait")
        ? rail.getBoundingClientRect().top
        : surface.bottom;
      const fit = fitTargetRows(
        first,
        last,
        picker.getBoundingClientRect().bottom - center + 4,
        bottom - center - 4,
        Number(root.style.getPropertyValue("--neos-adaptive-scale")) || 1,
      );
      setCrowded(!fit);
      if (!fit) return clear();
      const { zoom, offset } = fit;
      root.style.setProperty("--picker-offset", offset + "px");
      root.style.setProperty("--picker-zoom", String(zoom));
    };
    // An orientation change can update the board scale after the body resizes.
    const observer = new ResizeObserver(resize);
    observer.observe(picker);
    observer.observe(rail);
    observer.observe(document.body);
    const board = document.getElementById("root");
    if (board) observer.observe(board);
    resize();
    return () => {
      observer.disconnect();
      clear();
    };
  }, [picker, first, last, folded, centered]);
  return { touch, crowded: crowded || centered, centered };
}
