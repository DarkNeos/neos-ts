import {
  ApartmentOutlined,
  PlayCircleOutlined,
  SoundOutlined,
  TranslationOutlined,
} from "@ant-design/icons";
import { useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { useTranslation } from "react-i18next";

import { Tabs } from "@/ui/controls";
import { LobbyDialog } from "@/ui/Shared/LobbyDialog";

import { I18NProvider, I18NSelector } from "../I18N";
import { NeosConfigProvider } from "../NeosConfigProvider";
import { AnimationSetting } from "./Animation";
import { AudioSetting } from "./Audio";
import { DuelSetting } from "./Duel";
import styles from "./index.module.scss";

export interface SettingProps {
  defaultKey?: "audio" | "other" | "language" | "animation" | "duel";
}

const wide = window.matchMedia("(min-width: 576px)");
const subscribe = (notify: () => void) => {
  wide.addEventListener("change", notify);
  return () => wide.removeEventListener("change", notify);
};
export const Setting = ({ defaultKey = "audio" }: SettingProps) => {
  const { t } = useTranslation("SystemSettings");
  const sm = useSyncExternalStore(subscribe, () => wide.matches);
  const items = [
    {
      key: "duel",
      label: t("DuelSettings"),
      icon: <ApartmentOutlined />,
      children: <DuelSetting />,
    },
    {
      key: "audio",
      label: t("AudioSettings"),
      icon: <SoundOutlined />,
      children: <AudioSetting />,
    },
    {
      key: "language",
      label: t("LanguageSettings"),
      icon: <TranslationOutlined />,
      children: <I18NSelector />,
    },
    {
      key: "animation",
      label: t("AnimationSettings"),
      icon: <PlayCircleOutlined />,
      children: <AnimationSetting />,
    },
  ];
  return (
    <Tabs
      className={styles.tabs}
      tabPosition={sm ? "left" : "top"}
      defaultActiveKey={defaultKey === "other" ? "audio" : defaultKey}
      items={items.map(({ icon, label, ...item }) => ({
        ...item,
        label: (
          <>
            <span aria-hidden="true">{icon}</span>
            {label}
          </>
        ),
      }))}
    />
  );
};

type DialogProps = SettingProps & {
  open: boolean;
  onClose: () => void;
  afterClose?: () => void;
};

export function SettingDialog({
  open,
  onClose,
  afterClose,
  defaultKey,
}: DialogProps) {
  const { t } = useTranslation("Header");
  return (
    <LobbyDialog
      open={open}
      onCancel={onClose}
      afterClose={afterClose}
      destroyOnClose
      width={700}
      flush
      footer={null}
      title={t("SystemSettings")}
    >
      <Setting defaultKey={defaultKey} />
    </LobbyDialog>
  );
}

/** Used by callers outside of the application tree. */
export function openSettingPanel(props: SettingProps) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const StandaloneDialog = () => {
    const [open, setOpen] = useState(true);
    return (
      <SettingDialog
        {...props}
        open={open}
        onClose={() => setOpen(false)}
        afterClose={() => {
          queueMicrotask(() => {
            root.unmount();
            host.remove();
          });
        }}
      />
    );
  };
  root.render(
    <I18NProvider>
      <NeosConfigProvider>
        <StandaloneDialog />
      </NeosConfigProvider>
    </I18NProvider>,
  );
}
