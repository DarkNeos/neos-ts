import { ConfigProvider } from "antd";
import enUS from "antd/locale/en_US";
import ptBR from "antd/locale/pt_BR";
import zhCN from "antd/locale/zh_CN";
import { Provider as MotionProvider } from "rc-motion";
import type { PropsWithChildren } from "react";
import { useSnapshot } from "valtio";

import { settingStore } from "@/stores/settingStore";

import { useI18N } from "./I18N/I18NContext";
import { themeConfig } from "./theme";

const locales = { cn: zhCN, en: enUS, br: ptBR };

export const NeosConfigProvider = ({ children }: PropsWithChildren) => {
  const { language } = useI18N();
  const { enabled } = useSnapshot(settingStore.animation);
  return (
    <ConfigProvider
      theme={themeConfig}
      locale={locales[language]}
      wave={{ disabled: !enabled }}
    >
      <MotionProvider motion={enabled}>{children}</MotionProvider>
    </ConfigProvider>
  );
};
