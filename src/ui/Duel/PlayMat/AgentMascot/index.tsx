import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSnapshot } from "valtio";

import { agentMascot, finishGesture } from "@/service/duel/agent/mascot";
import type { DuelAction } from "@/stores/duelAction";

import sheet from "./companions.webp";
import styles from "./index.module.scss";

const ART_TIMEOUT_MS = 2000;

export function AgentMascot() {
  const { idleModel, gestures } = useSnapshot(agentMascot);
  const beat = gestures[0];
  const model = beat?.model ?? idleModel;
  const [art, setArt] = useState<"loading" | "ready" | "failed">("loading");

  // Load only for a granted controller. A cold cache must not eat the first pose.
  useEffect(() => {
    const image = new Image();
    // A stalled request must also release later robot gestures. Keep the
    // fallback for this grant so a late load cannot restart a pose.
    const timeout = window.setTimeout(() => finish("failed"), ART_TIMEOUT_MS);
    function cleanup() {
      window.clearTimeout(timeout);
      image.onload = image.onerror = null;
    }
    function finish(result: "ready" | "failed") {
      cleanup();
      setArt(result);
    }
    image.onload = () => finish("ready");
    image.onerror = () => finish("failed");
    image.src = sheet;
    return cleanup;
  }, []);

  // Do not hold a queued robot behind a sprite download. Use the fallback
  // through the end of this gesture even if the sheet arrives mid-animation.
  const [fallbackId, setFallbackId] = useState<number>();
  const robot =
    model === "Robot" ||
    art === "failed" ||
    (beat !== undefined && fallbackId === beat.id);
  const waiting = !robot && art === "loading";
  const robotQueued =
    waiting && gestures.some((item) => item.model === "Robot");
  useEffect(() => {
    if (robotQueued && beat) setFallbackId(beat.id);
  }, [robotQueued, beat]);

  useEffect(() => {
    if (!beat || waiting) return;
    const timer = window.setTimeout(() => finishGesture(beat.id), 340);
    return () => window.clearTimeout(timer);
  }, [beat, waiting]);

  if (!model || waiting) return null;
  return createPortal(
    <div
      className={styles.companion}
      data-testid="agent-mascot"
      data-model={model}
      data-stage={beat?.stage ?? "idle"}
    >
      {robot ? (
        <Robot key={beat?.id} stage={beat?.stage} />
      ) : (
        <div
          key={beat?.id}
          className={styles.sprite}
          style={{ backgroundImage: `url("${sheet}")` }}
          aria-hidden="true"
        />
      )}
      <span>{model === "Robot" ? "AI" : model}</span>
    </div>,
    document.body,
  );
}

function Robot({ stage }: { stage?: DuelAction["stage"] }) {
  return (
    <svg
      viewBox="0 0 120 108"
      aria-hidden="true"
      fill="var(--suit)"
      stroke="#17223d"
      strokeWidth="2.6"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <ellipse cx="59" cy="99" rx="47" ry="5" stroke="none" fill="#08102380" />
      <g className={styles.pilot}>
        <path d="M28 70Q17 76 17 89L31 94H63L71 76Q63 66 28 70Z" />
        <path d="M29 73L44 92L62 73" fill="#f1f8ff" />
        <path d="M39 81L45 77L51 81L45 89Z" fill="var(--light)" />
        <RobotHead />
      </g>
      <path d="M10 94L15 87H102L109 94V99H10Z" fill="#3a5074" />
      <path d="M16 94H64" stroke="var(--light)" />
      <path
        className={styles.key}
        d="M74 92V85Q74 82 78 82H97Q101 82 101 85V92Z"
        fill="var(--light)"
      />
      <rect x="20" y="80" width="17" height="12" rx="6" fill="white" />
      {stage === "edit" && (
        <g className={styles.card}>
          <rect x="82" y="38" width="24" height="34" rx="3" fill="#fff" />
          <path d="M86 42H102V61H86Z" />
          <path
            d="M93 45L99 51L93 58L89 51Z"
            fill="var(--light)"
            stroke="none"
          />
          <path d="M87 66H100" strokeWidth="2" />
        </g>
      )}
      <g className={styles.arm}>
        <path d="M58 80Q59 68 72 69L82 71L80 83L64 86Q58 86 58 80Z" />
        <rect x="74" y="66" width="18" height="15" rx="7" fill="white" />
        <path d="M77 71L81 68" stroke="white" strokeWidth="4" />
      </g>
      {stage && (
        <path
          className={styles.spark}
          d="M94 57L96 48M101 62L110 55M104 69L114 70"
          stroke="#fff6a6"
          strokeWidth="4"
        />
      )}
    </svg>
  );
}

function RobotHead() {
  return (
    <>
      <path d="M45 28V13" strokeWidth="4" />
      <circle cx="45" cy="12" r="6" fill="var(--light)" />
      <rect x="9" y="38" width="75" height="22" rx="8" />
      <rect x="15" y="22" width="63" height="51" rx="18" fill="#f4f8ff" />
      <rect x="22" y="33" width="50" height="32" rx="12" fill="#283559" />
      <path
        className={styles.eyes}
        d="M37 45V54M59 45V54"
        stroke="var(--light)"
        strokeWidth="6"
      />
    </>
  );
}
