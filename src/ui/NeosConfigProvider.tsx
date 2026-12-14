import { Provider as MotionProvider } from "rc-motion";
import type { PropsWithChildren } from "react";
import { useSnapshot } from "valtio";

import { settingStore } from "@/stores/settingStore";

export const NeosConfigProvider = ({ children }: PropsWithChildren) => {
  const { enabled } = useSnapshot(settingStore.animation);
  return <MotionProvider motion={enabled}>{children}</MotionProvider>;
};
