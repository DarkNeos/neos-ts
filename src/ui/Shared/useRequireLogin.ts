import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { getSSOSignInUrl } from "@/api";
import { accountStore } from "@/stores";
import { useFeedback } from "@/ui/controls";

export const signIn = () =>
  location.replace(getSSOSignInUrl(`${location.origin}/match/`));

/** Check the account at activation time. A dismissed prompt has no pending action. */
export function useRequireLogin() {
  const { modal } = useFeedback();
  const { t } = useTranslation("LoginPrompt");

  // The lobby uses the app-wide provider. Drop its prompt on browser navigation.
  const dismiss = useRef<() => void>();
  useEffect(() => () => dismiss.current?.(), []);

  return (reason: "Cloud" | "EditorCloud" | "Matchmaking") => {
    const user = accountStore.user;
    if (!user) {
      dismiss.current?.();
      dismiss.current = modal.confirm({
        title: t("Title"),
        content: t(reason),
        okText: t("SignIn"),
        cancelText: t("Later"),
        maskClosable: true,
        onOk: signIn,
      }).destroy;
    }
    return user;
  };
}
