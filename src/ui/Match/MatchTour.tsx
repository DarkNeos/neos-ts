import { QuestionCircleOutlined } from "@ant-design/icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/ui/controls";
import { Tour } from "@/ui/Shared/Tour";
import { createTourPreference } from "@/ui/Shared/Tour/firstVisit";

import styles from "./index.module.scss";

const preference = createTourPreference("neos.matchTour.seen");
const controls = {
  Edit: "deck-edit",
  Solo: "match-mode-single-player",
  Tag: "match-mode-custom-room",
  Classic: "match-mode-classic",
  Rules: "match-mode-custom-room",
  Ranked: "match-mode-competitive",
  Casual: "match-mode-casual",
  Replay: "match-mode-replay",
  Watch: "match-mode-watch",
  Settings: "system-settings",
  Appearance: "match-mode-appearance",
};
type Step = keyof typeof controls;
const steps = Object.keys(controls) as Step[];

function isMenuOpen() {
  return !!document.querySelector(
    ".neos-select-dropdown:not(.neos-select-dropdown-hidden), .neos-dropdown:not(.neos-dropdown-hidden)",
  );
}

const control = (id: string) =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

function resolveStep(step: Step) {
  return () => {
    const target = control(controls[step]);
    if (step === "Settings" && !target?.getClientRects().length)
      return { target: control("account-menu"), hint: "SettingsViaAvatar" };
    return {
      target,
      // Keep deck selection available next to the editor shortcut.
      avoid: step === "Edit" ? control("match-deck-select") : undefined,
    };
  };
}

export function MatchTour({ ready }: { ready: boolean }) {
  const { t } = useTranslation("MatchTour");
  const button = useRef<HTMLButtonElement>(null);
  const [tour, setTour] = useState<{ step: Step; automatic: boolean }>();
  const visit = useCallback((step?: Step, automatic = false) => {
    if (!step && !automatic) {
      // Escape can leave focus on the launcher after the player scrolls away.
      button.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
      button.current?.focus({ preventScroll: true });
    }
    setTour(step ? { step, automatic } : undefined);
  }, []);

  useEffect(() => {
    if (ready && !preference.hasSeen()) visit(steps[0], true);
  }, [ready, visit]);

  return (
    <>
      <Button
        className={styles.tour}
        ref={button}
        aria-expanded={!!tour}
        data-tour-step={tour?.step}
        icon={<QuestionCircleOutlined />}
        onClick={() => visit(tour ? undefined : steps[0])}
      >
        {t("Start")}
      </Button>
      {tour && (
        <Tour
          {...tour}
          steps={steps}
          namespace="MatchTour"
          preservePageFocus
          isMenuOpen={isMenuOpen}
          preference={preference}
          resolveStep={resolveStep}
          onVisit={visit}
        />
      )}
    </>
  );
}
