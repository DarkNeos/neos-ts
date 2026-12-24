import {
  CloseOutlined,
  LeftOutlined,
  ReadOutlined,
  RightOutlined,
  StarOutlined,
} from "@ant-design/icons";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { isMobileSafari, isStandalone } from "@/infra/browser";
import { Modal } from "@/ui/controls";

import styles from "./HomeScreenGuide.module.scss";

const steps = ["Share", "Home", "Confirm"] as const;
const seenKey = "neos.homeScreenGuide.seen";

export function useHomeScreenGuide(pathname: string) {
  const available = isMobileSafari(navigator) && !isStandalone();
  const [open, setOpen] = useState(false);
  const seen = useRef(false);

  useEffect(() => {
    if (available && pathname === "/" && !seen.current) {
      try {
        seen.current = localStorage.getItem(seenKey) === "1";
      } catch {
        // A blocked read leaves the in-memory flag in charge.
      }
    }
    setOpen(available && pathname === "/" && !seen.current);
  }, [available, pathname]);

  useEffect(() => {
    if (!open || seen.current) return;
    seen.current = true;
    try {
      localStorage.setItem(seenKey, "1");
    } catch {
      // The dialog still works if Safari refuses the write.
    }
  }, [open]);

  return { available, open, setOpen };
}

function SafariIcon({ share }: { share: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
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

interface HomeScreenGuideProps {
  onClose: () => void;
}

export function HomeScreenGuide({ onClose }: HomeScreenGuideProps) {
  const { t } = useTranslation("HomeScreenGuide");
  const [index, setIndex] = useState(0);
  const next = useRef<HTMLButtonElement>(null);
  const step = steps[index];
  const advance = () => {
    if (step === "Confirm") onClose();
    else setIndex(index + 1);
  };
  const action = t(step === "Confirm" ? "Dismiss" : "Next");

  return (
    <Modal
      open
      title={t("Title")}
      width={336}
      zIndex={3100}
      className={styles.guide}
      wrapClassName={styles[step]}
      maskStyle={{ background: "rgba(3, 9, 21, 0.68)" }}
      onCancel={onClose}
      closable={false}
      footer={null}
    >
      <div className={styles.callout}>
        <span
          className={styles.pointer}
          data-testid="guide-pointer"
          aria-hidden="true"
        />
        <button
          type="button"
          className={styles.close}
          aria-label={t("Controls:Close")}
          onClick={onClose}
        >
          <CloseOutlined aria-hidden="true" />
        </button>
        <div aria-live="polite" aria-atomic="true">
          <h2>{t(step === "Share" ? "Title" : step)}</h2>
          <p>{t(`${step}Hint`)}</p>
        </div>
        <div className={styles.actions}>
          <span className={styles.progress}>
            {t("Demo", { step: index + 1, total: steps.length })}
          </span>
          {index > 0 && (
            <button
              type="button"
              onClick={() => {
                if (index === 1) next.current?.focus({ preventScroll: true });
                setIndex(index - 1);
              }}
            >
              {t("Back")}
            </button>
          )}
          <button
            type="button"
            ref={next}
            className={styles.next}
            onClick={advance}
          >
            {action}
          </button>
        </div>
      </div>

      {/* Safari owns the real toolbar and sheets. Only the example advances. */}
      <div className={styles.example}>
        {step === "Share" && (
          <>
            <LeftOutlined aria-hidden="true" />
            <RightOutlined aria-hidden="true" />
          </>
        )}
        {step === "Home" && (
          <span aria-hidden="true">
            <StarOutlined /> {t("Favorite")}
          </span>
        )}
        {step === "Confirm" && (
          <span aria-hidden="true">
            <CloseOutlined /> {t("Home")}
          </span>
        )}
        <button
          type="button"
          className={styles.target}
          aria-label={t("Example", {
            target: t(step === "Confirm" ? "Add" : step),
            action,
          })}
          onClick={advance}
        >
          {step === "Confirm" ? (
            t("Add")
          ) : (
            <SafariIcon share={step === "Share"} />
          )}
          {step === "Home" && t("Home")}
        </button>
        {step === "Share" && (
          <>
            <ReadOutlined aria-hidden="true" />
            <span className={styles.tabs} aria-hidden="true" />
          </>
        )}
      </div>
    </Modal>
  );
}
