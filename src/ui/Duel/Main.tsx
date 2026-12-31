import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { LoaderFunction, useNavigate, useSearchParams } from "react-router-dom";
import { useSnapshot } from "valtio";

import { ygopro } from "@/api";
import { useEnv } from "@/hook";
import { AudioActionType, changeScene } from "@/infra/audio";
import {
  matStore,
  resetUniverse,
  SideStage,
  sideStore,
  trainingStore,
} from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import {
  customRoomResult,
  disconnectSession,
  type RoomResult,
} from "@/ui/Match/util";

import {
  ActionHistory,
  Alert,
  AnnounceModal,
  CardListModal,
  CardModal,
  CheckCounterModal,
  ConfirmCardsModal,
  EndModal,
  HintNotification,
  OptionModal,
  PositionModal,
  SelectActionsModal,
  SimpleSelectCardsModal,
  SortCardModal,
  YesNoModal,
} from "./Message";
import { ChatBox, LifeBar, Mat, Menu, Underlying } from "./PlayMat";
import { ChainCards } from "./PlayMat/ChainCards";
import { FieldSelection } from "./PlayMat/FieldSelection";
import { LifeChange } from "./PlayMat/LifeChange";
import { PhaseBanner } from "./PlayMat/PhaseBanner";
import { RematchDialog } from "./RematchDialog";

export const loader: LoaderFunction = async ({ request }) => {
  // An interrupted lazy navigation can still run its loader after leaving.
  if (!request.signal.aborted) changeScene(AudioActionType.BGM_DUEL);
  return null;
};

export const Component: React.FC = () => {
  const [room, setRoom] = useState<RoomResult>();
  const { generation } = useSnapshot(connectionStore);
  const { stage } = useSnapshot(sideStore);
  const { duelEnd } = useSnapshot(matStore);
  const { savingReplay } = useSnapshot(trainingStore);
  const navigate = useNavigate();

  // 如果处于开发时的本地文件回放模式，则重新跳回Match且保持record参数，从而开始下一轮播放
  const [searchParams] = useSearchParams();
  const { DEV } = useEnv();
  const RECORD = "record";

  useEffect(() => {
    if (!DEV) return;
    const recordName = searchParams.get(RECORD);
    if (
      recordName &&
      matStore.selfType === ygopro.StocTypeChange.SelfType.UNKNOWN
    ) {
      navigate(`/match?${new URLSearchParams({ [RECORD]: recordName })}`);
    }
  }, []);

  useEffect(() => {
    if (stage === SideStage.SIDE_CHANGING) {
      // 跳转更换Side
      navigate("/side");
    }
  }, [stage]);

  useEffect(() => {
    // 保存退出需等待服务器录像；保存流程负责下载和离开，避免提前清空对局记录。
    if (duelEnd && !savingReplay) {
      // 训练结束后回到原编辑内容，替换历史记录以免返回已经结束的对局。
      if (trainingStore.session) {
        disconnectSession();
        resetUniverse();
        navigate("/build", { replace: true });
        return;
      }
      const result = customRoomResult();
      if (result) {
        disconnectSession();
        setRoom(result);
        return;
      }
      // 决斗结束，返回匹配页
      navigate("/match");
    }
  }, [duelEnd, savingReplay]);

  if (room) return <RematchDialog room={room} />;
  return (
    <>
      {createPortal(
        <div className="duel-right-rail">
          <FieldSelection />
          <CheckCounterModal />
          <HintNotification />
          <ChainCards />
          <Menu key={generation} />
        </div>,
        document.body,
      )}
      <DuelBoard key={generation} />
      <ChatBox />
      <ActionHistory />
    </>
  );
};
Component.displayName = "NeosDuel";

// Rebind interactive controls without dropping the ongoing conversation.
const DuelBoard: React.FC = () => {
  return (
    <>
      <Underlying />
      <SelectActionsModal />
      <Alert />
      <LifeBar />
      <Mat />
      <LifeChange />
      <PhaseBanner />
      <CardModal />
      <CardListModal />
      <ConfirmCardsModal />
      <YesNoModal />
      <PositionModal />
      <OptionModal />
      <SortCardModal />
      <SimpleSelectCardsModal />
      <AnnounceModal />
      <EndModal />
    </>
  );
};
