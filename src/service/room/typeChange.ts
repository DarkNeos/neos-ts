import { sendHsReady, sendUpdateDeck, ygopro } from "@/api";
import SelfType = ygopro.StocTypeChange.SelfType;
import { Container } from "@/container";

export default function handleTypeChange(
  container: Container,
  message: Extract<ygopro.YgoStocMsg, { msg: "stoc_type_change" }>,
) {
  const selfType = message.stoc_type_change.self_type;
  const assertHost = message.stoc_type_change.is_host;
  const context = container.context;

  context.roomStore.isHost = assertHost;
  context.roomStore.selfType = selfType;

  const room = context.roomStore;
  const seat = room.localSeat;
  room.players.forEach((player, index) => {
    if (player) player.isMe = index === seat;
  });
  if (seat !== undefined && !room.players[seat]) {
    room.players[seat] = {
      name: "",
      state: ygopro.StocHsPlayerChange.State.NO_READY,
      isMe: true,
    };
  }

  // 确认入房且取得玩家席位后，只上传一次编辑中卡组并自动准备。
  const training = context.trainingStore;
  if (
    training.session &&
    !training.manualSetup &&
    !training.readySent &&
    context.roomStore.joined &&
    (selfType === SelfType.PLAYER1 || selfType === SelfType.PLAYER2)
  ) {
    training.readySent = true;
    const deck = training.session.deck;
    context.sideStore.setSideDeck(deck);
    if (!sendUpdateDeck(container.conn, deck) || !sendHsReady(container.conn))
      training.manualSetup = true;
  }
}
