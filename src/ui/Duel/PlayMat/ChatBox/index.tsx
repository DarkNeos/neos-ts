import { DownOutlined } from "@ant-design/icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { proxy, useSnapshot } from "valtio";

import { Button, ChatInput, Drawer } from "@/ui/controls";
import { IconFont, ScrollableArea, useChat } from "@/ui/Shared";

import { cancelOnRightClick } from "../../cancelOnRightClick";
import { focusReader, isTouchDuel } from "../../useDecisionPriority";
import styles from "./index.module.scss";

const store = proxy({ open: false });

interface ChatItem {
  name: string;
  content: string;
}

export const ChatBox: React.FC = () => {
  const { open } = useSnapshot(store);
  const { dialogs, input, setInput, ref, onSend } = useChat(true);
  const { t: i18n } = useTranslation("Chat");
  const onClose = () => (store.open = false);

  return (
    <Drawer
      open={open}
      placement="bottom"
      title={i18n("ChatRoom", { ns: "Menu" })}
      rootClassName="duel-translucent-drawer duel-chat"
      mask={false}
      className={styles.chatbox}
      onClose={onClose}
      drawerRender={(node) => (
        <div
          style={{ display: "contents" }}
          onContextMenu={cancelOnRightClick(onClose)}
        >
          {node}
        </div>
      )}
      maskClosable
      closeIcon={<DownOutlined />}
    >
      <div className={styles.container}>
        <ScrollableArea className={styles.dialogs} ref={ref}>
          {dialogs.map((item, idx) => (
            <DialogItem key={idx} {...item} />
          ))}
        </ScrollableArea>
        <div className={styles.input}>
          <ChatInput
            value={input}
            onChange={(event) => setInput(event.target.value)}
            autoSize
            placeholder={i18n("PleaseEnterChatContent")}
            onPressEnter={(e) => {
              e.preventDefault();
              onSend();
            }}
          />
          <Button
            type="text"
            aria-label={i18n("WaitRoom:Send")}
            icon={<IconFont type="icon-send" size={14} />}
            onClick={onSend}
          />
        </div>
      </div>
    </Drawer>
  );
};

const DialogItem: React.FC<ChatItem> = ({ name, content }) => (
  <div className={styles.item}>
    <div className={styles.name}>{name}</div>
    <span>{` > `}</span>
    <div className={styles.content}>{content}</div>
  </div>
);

function isChatCovered() {
  if (!isTouchDuel()) return false;
  // A question can reset the preferred reader while two drawers stay open.
  // Check which one actually covers the draft before changing their order.
  const input = document.querySelector(".duel-chat textarea");
  if (!input) return false;
  if (getComputedStyle(input).visibility === "hidden") return true;
  const { left, top, width, height } = input.getBoundingClientRect();
  const drawer = document
    .elementsFromPoint(left + width / 2, top + height / 2)
    .find((element) =>
      element.closest(".duel-translucent-drawer.neos-drawer-open"),
    );
  return !!drawer?.closest(".duel-history, .duel-inspection-list");
}

export const openChatBox = () => {
  store.open = !store.open || isChatCovered();
  if (store.open) focusReader("chat");
};
