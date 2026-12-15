import { fetchStrings, Region, ygopro } from "@/api";
import { liveProgress } from "@/infra/diagnostics";
import { connectionStore } from "@/stores/connectionStore";
import { resetDuelDialogs } from "@/stores/duelDialogs";
import { displayEndModal } from "@/ui/Duel/Message";
import MsgWin = ygopro.StocGameMessage.MsgWin;
import { Container } from "@/container";
import { AudioActionType, changeScene } from "@/infra/audio";
import { replayStore } from "@/stores/replayStore";

export default async (container: Container, win: MsgWin) => {
  const context = container.context;
  liveProgress(container.conn, "game_ended");
  context.matStore.deckReserved = false;
  context.matStore.chainCards = [];
  context.matStore.stopClock();
  const { win_player, reason } = win;

  const isWin = win_player === 2 ? null : context.matStore.isMe(win_player);
  if (isWin !== null)
    changeScene(isWin ? AudioActionType.BGM_WIN : AudioActionType.BGM_LOSE);
  resetDuelDialogs();
  if (context.trainingStore.savingReplay || connectionStore.catchingUp) return;
  if (replayStore.isReplay) {
    if (!replayStore.seeking)
      void displayEndModal(
        isWin,
        fetchStrings(Region.Victory, `0x${reason.toString(16)}`),
      );
    return;
  }
  await displayEndModal(
    isWin,
    fetchStrings(Region.Victory, `0x${reason.toString(16)}`),
  );
};
