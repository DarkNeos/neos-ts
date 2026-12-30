import {
  fetchStrings,
  getStrings,
  Region,
  sendSelectBattleCmdResponse,
  sendSelectIdleCmdResponse,
  ygopro,
} from "@/api";
import type { Container } from "@/container";
import { isCurrent } from "@/container/compat";
import { receivedDuelEnd } from "@/middleware/socket";
import { type CardType, InteractType, replayStore } from "@/stores";
import type { ActiveAction } from "@/stores/activeActionProcess";
import { connectionStore } from "@/stores/connectionStore";
import { runDuelCleanup } from "@/stores/duelDialogs";
import { getField } from "@/stores/fieldCards";
import { phaseIds } from "@/stores/phaseIds";

import { chooseOption } from "./decisions";
import { displaySimpleSelectCardsModal } from "./pickers";

type Idle = ygopro.StocGameMessage.MsgSelectIdleCmd;
type Battle = ygopro.StocGameMessage.MsgSelectBattleCmd;

export function openActiveActions(
  container: Container,
  input:
    | { source: "idle"; message: Idle }
    | { source: "battle"; message: Battle },
) {
  const { matStore, cardStore } = container.context;
  const { conn } = container;
  const { player } = input.message;
  runDuelCleanup(() => matStore.clearPhaseCommands());
  for (const card of cardStore.inner) card.idleInteractivities = [];
  const actions: ActiveAction<CardType>[] = [];
  const add = (
    interactType: InteractType | undefined,
    data: {
      card_info: {
        controller: number;
        location: number;
        sequence: number;
        code?: number;
      };
      response: number;
      effect_description?: number;
      direct_attackable?: boolean;
    },
  ) => {
    if (!interactType) return;
    const card = cardStore.at(
      data.card_info.location,
      data.card_info.controller,
      data.card_info.sequence,
    );
    if (!card) return;
    actions.push({
      card,
      interactType,
      response: data.response,
      activateIndex: data.effect_description,
      offeredCode: data.card_info.code,
      directAttackAble: data.direct_attackable,
    });
  };
  const phases: Partial<Record<string, number>> = {};
  if (input.source === "idle") {
    const types: Partial<Record<number, InteractType>> = {
      [ygopro.StocGameMessage.MsgSelectIdleCmd.IdleCmd.IdleType.SUMMON]:
        InteractType.SUMMON,
      [ygopro.StocGameMessage.MsgSelectIdleCmd.IdleCmd.IdleType.SPSUMMON]:
        InteractType.SP_SUMMON,
      [ygopro.StocGameMessage.MsgSelectIdleCmd.IdleCmd.IdleType.POS_CHANGE]:
        InteractType.POS_CHANGE,
      [ygopro.StocGameMessage.MsgSelectIdleCmd.IdleCmd.IdleType.MSET]:
        InteractType.MSET,
      [ygopro.StocGameMessage.MsgSelectIdleCmd.IdleCmd.IdleType.SSET]:
        InteractType.SSET,
      [ygopro.StocGameMessage.MsgSelectIdleCmd.IdleCmd.IdleType.ACTIVATE]:
        InteractType.ACTIVATE,
    };
    for (const cmd of input.message.idle_cmds)
      for (const data of cmd.idle_datas) add(types[cmd.idle_type], data);
    if (input.message.enable_bp) phases.battle = 6;
    if (input.message.enable_ep) phases.end = 7;
    if (input.message.enable_shuffle) phases.shuffle = 8;
  } else {
    for (const cmd of input.message.battle_cmds)
      for (const data of cmd.battle_datas)
        add(
          cmd.battle_type ===
            ygopro.StocGameMessage.MsgSelectBattleCmd.BattleCmd.BattleType
              .ATTACK
            ? InteractType.ATTACK
            : cmd.battle_type ===
              ygopro.StocGameMessage.MsgSelectBattleCmd.BattleCmd.BattleType
                .ACTIVATE
            ? InteractType.ACTIVATE
            : undefined,
          data,
        );
    if (input.message.enable_m2) phases.main2 = 2;
    if (input.message.enable_ep) phases.end = 3;
  }
  const id = matStore.activeActions.open(
    { source: input.source, actions, phases },
    {
      currentPhase: () => phaseIds[matStore.phase.currentPhase],
      finish: container.context.scope.events.finishDuelAction,
      eligible: () =>
        isCurrent(container) &&
        [1, 2].includes(matStore.selfType) &&
        matStore.isMe(player) &&
        matStore.isMe(matStore.currentPlayer) &&
        !matStore.duelEnd &&
        !receivedDuelEnd(conn) &&
        !replayStore.isReplay &&
        !getField(container).active &&
        (container.context.headless || !connectionStore.offline) &&
        !conn.cancelled &&
        !conn.isClosed(),
      send: (source, response) =>
        source === "battle"
          ? sendSelectBattleCmdResponse(conn, response)
          : sendSelectIdleCmdResponse(conn, response),
      chooseCard: async (cards, signal) => {
        const selected = await displaySimpleSelectCardsModal({
          selectables: cards.map((card) => ({
            meta: card.meta,
            location: card.location,
            card,
          })),
          signal,
        });
        return selected[0]?.card as CardType | undefined;
      },
      // 牌堆操作菜单没有指定具体卡片，唯一候选也需展示身份与效果。
      confirmSingleAction: ({ card, interactType }) =>
        (interactType === InteractType.SP_SUMMON &&
          card.location.zone === ygopro.CardZone.EXTRA) ||
        (interactType === InteractType.ACTIVATE &&
          [ygopro.CardZone.GRAVE, ygopro.CardZone.REMOVED].includes(
            card.location.zone,
          )),
      chooseEffect: async (choices, signal) => {
        if (choices.length === 1) {
          const { card, activateIndex, response } = choices[0];
          const selected = await displaySimpleSelectCardsModal({
            selectables: [
              {
                meta: card.meta,
                location: card.location,
                card,
                effectDesc: activateIndex
                  ? getStrings(activateIndex)
                  : undefined,
              },
            ],
            signal,
          });
          return selected.length ? response : undefined;
        }
        return chooseOption(
          fetchStrings(Region.System, 556),
          choices.map((choice) => ({
            info: choice.activateIndex
              ? getStrings(choice.activateIndex)
              : "[:?]",
            response: choice.response,
          })),
          signal,
        );
      },
      clear: () => {
        if (matStore.phase.command?.id === id) matStore.phase.command = null;
        for (const card of cardStore.inner) card.idleInteractivities = [];
      },
    },
  );
  for (const { card, ...action } of actions)
    card.idleInteractivities.push({ ...action, responseSource: input.source });
  matStore.phase.command = { id, type: input.source, player };
  matStore.phase.enableBp = phases.battle !== undefined;
  matStore.phase.enableM2 = phases.main2 !== undefined;
  matStore.phase.enableEp = phases.end !== undefined;
}
