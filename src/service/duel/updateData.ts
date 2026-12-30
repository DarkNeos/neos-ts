import { v4 as uuid } from "uuid";

import { fetchCard, ygopro } from "@/api";
import { callCardMove } from "@/ui/Duel/PlayMat/Card";

import { genCard } from "../utils";
import MsgUpdateData = ygopro.StocGameMessage.MsgUpdateData;
import {
  QUERY_ATTACK,
  QUERY_BASE_ATTACK,
  QUERY_BASE_DEFENSE,
  QUERY_COUNTERS,
  QUERY_DEFENSE,
  QUERY_EQUIP_CARD,
  QUERY_OVERLAY_CARD,
  QUERY_TARGET_CARD,
  TYPE_TOKEN,
} from "@/common";
import { Container } from "@/container";

const facedownPositions = [
  ygopro.CardPosition.FACEDOWN,
  ygopro.CardPosition.FACEDOWN_ATTACK,
  ygopro.CardPosition.FACEDOWN_DEFENSE,
];

export default async (container: Container, updateData: MsgUpdateData) => {
  const { player: controller, zone, actions } = updateData;
  if (controller !== undefined && zone !== undefined && actions !== undefined) {
    const field = container.context.cardStore.at(zone, controller);
    for (const action of actions) {
      const sequence = action.location?.sequence;
      if (typeof sequence !== "undefined") {
        const target = field
          .filter((card) => card.location.sequence === sequence)
          .at(0);
        if (target) {
          const store = container.context.cardStore;
          if (action.relationUpdate) {
            const { kind, target: location } = action.relationUpdate;
            const related = location ? store.find(location)?.uuid : undefined;
            if (kind === "equip" || kind === "unequip")
              target.equipTarget = related;
            else if (related) {
              const previous = target.effectTargets ?? [];
              target.effectTargets =
                kind === "target"
                  ? [...new Set([...previous, related])]
                  : previous.filter((uuid) => uuid !== related);
            }
            continue;
          }
          // ClientCard::ClearData clears query attributes but keeps the card in its slot.
          // Only an explicit QUERY_CODE=0 also hides the identity.
          if (
            !action.clear &&
            zone === ygopro.CardZone.HAND &&
            action.code >= 0
          )
            target.handCode = action.code;
          if (action.clear || action.code === 0) {
            if (!action.clear && action.code === 0) {
              target.code = 0;
              target.meta = { id: 0, data: {}, text: {} };
              target.originalData = undefined;
            }
            target.meta.data = {};
            target.counters = {};
            target.status = 0;
            target.isToken = false;
            if (action.clear) continue;
          }
          if ((action.queryFlags ?? 0) & QUERY_OVERLAY_CARD) {
            action.overlay_cards.forEach((code, i) => {
              const material = store.at(zone, controller, sequence, i);
              if (material) material.code = code;
              else
                store.inner.push(
                  genCard({
                    uuid: uuid(),
                    code,
                    meta: fetchCard(code),
                    location: new ygopro.CardLocation({
                      controller,
                      zone,
                      sequence,
                      is_overlay: true,
                      overlay_sequence: i,
                    }),
                    counters: {},
                    idleInteractivities: [],
                    isToken: false,
                    targeted: false,
                    selectInfo: { selectable: false, selected: false },
                    status: 0,
                  }),
                );
            });
          }
          if (
            action?.code > 0 &&
            (target.code !== action.code || target.meta.id === 0)
          ) {
            const newMeta = fetchCard(action.code);
            target.code = action.code;
            target.meta = newMeta;
            target.originalData = { ...newMeta.data };
          }

          if (action.updatesPosition && action.location !== undefined) {
            if (target.location.position !== action.location.position) {
              const hiddenDeckUpdate =
                zone === ygopro.CardZone.DECK &&
                facedownPositions.includes(target.location.position) &&
                facedownPositions.includes(action.location.position);
              target.location.position = action.location.position;
              if (
                ![
                  ygopro.CardPosition.FACEUP,
                  ygopro.CardPosition.FACEUP_ATTACK,
                  ygopro.CardPosition.FACEUP_DEFENSE,
                ].includes(action.location.position)
              )
                store.resetFieldState(target);
              // 卡组中的里侧攻守不改变画面，层级由卡片组件随序号同步。
              if (!hiddenDeckUpdate)
                if (!container.context.headless)
                  await callCardMove(target.uuid);
            }
          }
          const meta = target.meta;
          target.originalData ??= { ...meta.data };
          // 保留原始数据后再同步实时 alias，使详情能区分异画别名和效果改名。
          if (action?.alias >= 0) meta.data.alias = action.alias;
          if (action?.type_ >= 0) {
            meta.data.type = action.type_;
            if (action.type_ & TYPE_TOKEN) {
              target.isToken = true;
            }
          }
          if (action?.level >= 0) {
            meta.data.level = action.level;
          }
          if (action?.rank >= 0) meta.data.rank = action.rank;
          if (action?.link >= 0) meta.data.link = action.link;
          if (action.linkMarkers !== undefined)
            meta.data.linkMarkers = action.linkMarkers;
          if (action?.lscale >= 0) meta.data.lscale = action.lscale;
          if (action?.rscale >= 0) meta.data.rscale = action.rscale;
          // 查询标志区分未提供该字段与明确清空关系，空数组也要覆盖旧对象。
          if ((action.queryFlags ?? 0) & QUERY_EQUIP_CARD)
            target.equipTarget = action.equip_card
              ? store.find(action.equip_card)?.uuid
              : undefined;
          if ((action.queryFlags ?? 0) & QUERY_TARGET_CARD)
            target.effectTargets = (action.target_cards ?? []).flatMap(
              (location) => {
                const found = store.find(location);
                return found ? [found.uuid] : [];
              },
            );
          if (
            action.base_attack >= 0 ||
            (action.queryFlags ?? 0) & QUERY_BASE_ATTACK
          )
            target.originalData.atk = action.base_attack;
          if (
            action.base_defense >= 0 ||
            (action.queryFlags ?? 0) & QUERY_BASE_DEFENSE
          )
            target.originalData.def = action.base_defense;
          if (action?.attribute >= 0) {
            meta.data.attribute = action.attribute;
          }
          if (action?.race >= 0) {
            meta.data.race = action.race;
          }
          // 攻守数值可以为负；字段存在性应由查询标志判断，不能只检查非负值。
          if (action?.attack >= 0 || (action.queryFlags ?? 0) & QUERY_ATTACK) {
            meta.data.atk = action.attack;
          }
          if (
            action?.defense >= 0 ||
            (action.queryFlags ?? 0) & QUERY_DEFENSE
          ) {
            meta.data.def = action.defense;
          }
          if (action?.status >= 0) {
            target.status = action.status;
          }
          if ((action.queryFlags ?? 0) & QUERY_COUNTERS) {
            target.counters = Object.fromEntries(action.counters ?? []);
          }
        } else {
          console.warn(
            `<UpdateData>target from zone=${zone}, controller=${controller}, sequence=${sequence} is null`,
          );
          console.info(field);
        }
      }
    }
  }
};
