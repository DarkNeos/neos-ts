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

  return (reason: "Cloud" | "EditorCloud" | "Matchmaking") => {
    const user = accountStore.user;
    if (!user)
      modal.confirm({
        title: t("Title"),
        content: t(reason),
        okText: t("SignIn"),
        cancelText: t("Later"),
        maskClosable: true,
        onOk: signIn,
      });
    return user;
  };
}
