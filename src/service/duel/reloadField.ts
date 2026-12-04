import { v4 as v4uuid } from "uuid";

import { ygopro } from "@/api";
import { numberToCardZone } from "@/api/ocgcore/ocgAdapter/util";
import { Container } from "@/container";

import { genCard } from "../utils";
type MsgReloadField = ygopro.StocGameMessage.MsgReloadField;

export default (container: Container, field: MsgReloadField) => {
  const context = container.context;
  context.matStore.clearAttack();
  context.matStore.deckReserved = false;
  context.matStore.chainCards = [];
  for (const loc of context.matStore.chains) {
    const block = context.placeStore.of(context, loc);
    if (block) block.chainIndex = [];
  }
  context.matStore.chains = [];
  context.matStore.playerHints = {};
  context.matStore.hint.zones = [];
  // 重置
  context.cardStore.reset();

  const actions = field.actions;
  actions.forEach((action) => {
    const controller = action.player;
    // 更新生命值
    context.matStore.initInfo.of(controller).life = action.lp;
    // 更新卡片集合
    const cards = action.zone_actions
      .map((zoneAction) =>
        Array.from({ length: zoneAction.overlay_count + 1 }).map(
          (_, overlaySequence) =>
            genCard({
              uuid: v4uuid(),
              code: 0,
              location: new ygopro.CardLocation({
                controller,
                zone: zoneAction.zone,
                sequence: zoneAction.sequence,
                is_overlay: overlaySequence > 0,
                overlay_sequence: Math.max(overlaySequence - 1, 0),
                position: zoneAction.position,
              }),
              counters: {},
              idleInteractivities: [],
              meta: { id: 0, data: {}, text: {} },
              isToken: false,
              targeted: false,
              selectInfo: {
                selectable: false,
                selected: false,
              },
              status: 0,
            }),
        ),
      )
      .flat();
    context.cardStore.inner.push(...cards);
  });
  for (const chain of actions
    .flatMap((a) => a.chain_actions)
    .sort((a, b) => a.index - b.index)) {
    const trigger = new ygopro.CardLocation({
      controller: chain.triggering_controller,
      zone: numberToCardZone(chain.triggering_location),
      sequence: chain.triggering_sequence,
    });
    context.matStore.chains.push(trigger);
    const card = context.cardStore.find(chain.location);
    context.matStore.chainCards.push({
      code: chain.chain_code,
      controller: chain.triggering_controller,
      solved: false,
      cardUuid: card?.uuid,
      targets: [],
    });
    context.placeStore.of(context, trigger)?.chainIndex.push(chain.index);
  }
};
