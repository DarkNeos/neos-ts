// 聊天框的通用Hook

import { OverlayScrollbarsComponentRef } from "overlayscrollbars-react";
import { useEffect, useRef, useState } from "react";
import { subscribe } from "valtio";

import { sendChat } from "@/api";
import { getUIContainer } from "@/container/compat";
// TODO: access store via `Container`
import { chatStore, isMe, roomStore } from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import i18next from "@/ui/I18N/resources";

interface ChatItem {
  name: string;
  time: string;
  content: string;
}

export const useChat = (isDuel: boolean = false) => {
  const [chatList, setChatList] = useState<ChatItem[]>([]);
  const [input, setInput] = useState<string | undefined>(undefined);
  /** 滚动条的ref */
  const ref = useRef<OverlayScrollbarsComponentRef<"div">>(null);

  /** dialogs 滚动到最底下 */
  const scrollToBottom = () => {
    const viewport = ref.current?.osInstance()?.elements().viewport;
    if (viewport) {
      viewport.scrollTop = viewport.scrollHeight;
    }
  };

  /** 发信息 */
  const onSend = () => {
    if (isDuel && connectionStore.phase === "resuming") return;
    if (input !== undefined && sendChat(getUIContainer().conn, input))
      setInput("");
  };

  useEffect(() => {
    // 获取消息发送者的名字
    const getSenderName = (sender: number) => {
      if (sender < roomStore.players.length) {
        if (isDuel && roomStore.tagSeats && sender < 4) {
          // Chat uses post-choice wire seats, including the inactive partner.
          return roomStore.getTagChatPlayer(sender)?.name;
        }
        if (isDuel) {
          // 决斗内和决斗外场景sender是不一样的
          if (isMe(sender)) {
            return roomStore.getMePlayer()?.name;
          } else {
            return roomStore.getOpPlayer()?.name;
          }
        } else {
          return roomStore.players[sender]?.name;
        }
      } else if (sender <= 8 || (sender >= 11 && sender <= 19)) {
        return i18next.t("Chat:System");
      }
    };

    // Each dispatched chat can arrive in the same render batch as the next.
    const receive = () => {
      if (chatStore.sender >= 0 && chatStore.message.length !== 0) {
        const { sender, message } = chatStore;
        const name = getSenderName(sender) ?? "?";
        setChatList((prev) => [
          ...prev,
          {
            name: name,
            time: formatTimeToHHMMSS(),
            content: message,
          },
        ]);
        scrollToBottom();
      }
    };
    receive();
    return subscribe(chatStore, receive);
  }, [isDuel]);

  return {
    dialogs: chatList,
    input,
    setInput,
    ref,
    onSend,
  };
};

function formatTimeToHHMMSS() {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  const seconds = String(now.getSeconds()).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}
