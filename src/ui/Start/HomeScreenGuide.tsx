import { ArrowRightOutlined } from "@ant-design/icons";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { isMobileSafari, isStandalone } from "@/infra/browser";
import { Button } from "@/ui/controls";
import { LobbyDialog } from "@/ui/Shared/LobbyDialog";

import styles from "./HomeScreenGuide.module.scss";

function SafariIcon({ share }: { share: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="27"
      height="27"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {share ? (
        <path d="M8 9H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-2M12 15V2m-4 4 4-4 4 4" />
      ) : (
        <>
          <rect x="3" y="3" width="18" height="18" rx="4" />
          <path d="M12 7v10M7 12h10" />
        </>
      )}
    </svg>
  );
}

export function HomeScreenGuide() {
  const { t } = useTranslation("HomeScreenGuide");
  const [open, setOpen] = useState(
    () => isMobileSafari(navigator) && !isStandalone(),
  );
  const dismiss = () => setOpen(false);
  if (!open) return null;

  // The native share sheet covers the page. Keep later steps readable up front.
  return (
    <LobbyDialog
      open
      title={t("Title")}
      width={720}
      zIndex={3100}
      className={styles.guide}
      maskStyle={{ background: "#02091eb8" }}
      onCancel={dismiss}
      footer={
        <Button type="primary" onClick={dismiss}>
          {t("Dismiss")}
        </Button>
      }
    >
      <ol className={styles.steps} role="list">
        {(["Share", "Home", "Confirm"] as const).map((step, index) => (
          <li key={step}>
            <span className={styles.number} aria-hidden="true">
              {index + 1}
            </span>
            <div className={styles.instruction}>
              <strong>{t(step)}</strong>
              <p>{t(`${step}Hint`)}</p>
            </div>
            <div className={styles.example} aria-hidden="true">
              <ArrowRightOutlined />
              <span>
                {step === "Confirm" ? (
                  t("Add")
                ) : (
                  <SafariIcon share={step === "Share"} />
                )}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </LobbyDialog>
  );
}
