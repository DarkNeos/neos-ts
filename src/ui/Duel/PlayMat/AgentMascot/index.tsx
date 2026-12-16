import { useEffect } from "react";
import { createPortal } from "react-dom";
import { useSnapshot } from "valtio";

import {
  agentMascot,
  finishGesture,
  type Mascot,
} from "@/service/duel/agent/mascot";

import styles from "./index.module.scss";

export function AgentMascot() {
  const { idleModel, gestures } = useSnapshot(agentMascot);
  const beat = gestures[0];
  const model = beat?.model ?? idleModel;
  useEffect(() => {
    if (!beat) return;
    const timer = window.setTimeout(() => finishGesture(beat.id), 340);
    return () => window.clearTimeout(timer);
  }, [beat]);

  if (!model) return null;
  return createPortal(
    <div
      className={styles.companion}
      data-testid="agent-mascot"
      data-model={model}
      data-stage={beat?.stage ?? "idle"}
    >
      <svg
        key={beat?.id}
        viewBox="0 0 120 108"
        aria-hidden="true"
        fill="var(--suit)"
        stroke="#17223d"
        strokeWidth="2.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <ellipse
          cx="59"
          cy="99"
          rx="47"
          ry="5"
          stroke="none"
          fill="#08102380"
        />
        <g className={styles.pilot}>
          <path d="M28 70Q17 76 17 89L31 94H63L71 76Q63 66 28 70Z" />
          <path d="M29 73L44 92L62 73" fill="#f1f8ff" />
          <path d="M39 81L45 77L51 81L45 89Z" fill="var(--light)" />
          <g className={styles.head}>
            {model === "Robot" ? <Robot /> : <Pilot model={model} />}
          </g>
        </g>
        <path d="M10 94L15 87H102L109 94V99H10Z" fill="#3a5074" />
        <path d="M16 94H64" stroke="var(--light)" />
        <path
          className={styles.key}
          d="M74 92V85Q74 82 78 82H97Q101 82 101 85V92Z"
          fill="var(--light)"
        />
        <rect x="20" y="80" width="17" height="12" rx="6" fill="white" />
        {beat?.stage === "edit" && (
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
        {beat && (
          <path
            className={styles.spark}
            d="M94 57L96 48M101 62L110 55M104 69L114 70"
            stroke="#fff6a6"
            strokeWidth="4"
          />
        )}
      </svg>
      <span>{model === "Robot" ? "AI" : model}</span>
    </div>,
    document.body,
  );
}

function Pilot({ model }: { model: Mascot }) {
  return (
    <>
      {model === "GPT" && (
        <>
          <circle cx="20" cy="32" r="15" />
          <circle cx="73" cy="32" r="15" />
          <ellipse
            cx="47"
            cy="14"
            rx="24"
            ry="7"
            fill="none"
            stroke="var(--light)"
            strokeWidth="4"
          />
        </>
      )}
      {model === "DeepSeek" && (
        <>
          <path d="M30 46Q3 48 12 65Q16 76 4 75Q22 91 36 69Z" />
          <path
            d="M48 28Q43 7 24 7Q25 19 42 20Q46 3 62 4Q61 17 48 28Z"
            fill="var(--light)"
          />
        </>
      )}
      <path d="M16 47C16 7 77 5 79 45L82 66L67 73L24 72L12 66Z" />
      <path
        d="M22 50Q22 25 48 25Q76 25 75 51C75 82 22 82 22 50Z"
        fill="#ffe5cd"
      />
      <path d="M17 47Q22 17 47 18Q74 17 78 47Q61 46 54 32L54 45Q46 44 41 36Q33 48 17 47Z" />
      <path
        d="M27 33Q32 27 39 26M46 25H48"
        stroke="var(--light)"
        strokeWidth="4"
      />
      {model === "Claude" && (
        <>
          <path
            d="M12 34Q4 15 35 10L41 4L46 10Q70 11 72 25Q41 16 12 34Z"
            fill="#923946"
          />
          <path
            d="M25 13L28 21L37 23L29 27L28 35L22 29L14 31L18 23L14 17L22 18Z"
            fill="#ffdb74"
            strokeWidth="2"
          />
        </>
      )}
      {model === "DeepSeek" && (
        <path d="M13 45Q8 31 22 27L29 44L22 57Q12 58 13 45Z" fill="#e9faff" />
      )}
      <g className={styles.eyes} fill="#182442" stroke="none">
        {[37, 62].map((x) => (
          <g key={x}>
            <ellipse cx={x} cy="54" rx="4.4" ry="7" />
            <circle cx={x + 1} cy="51" r="2" fill="white" />
            <path d={`M${x - 2} 58h4`} stroke="var(--light)" strokeWidth="2" />
          </g>
        ))}
      </g>
      <path d="M46 63Q50 67 54 63" fill="none" strokeWidth="2" />
      <path d="M29 61H32M67 61H70" stroke="#f79b92" strokeWidth="4" />
    </>
  );
}

function Robot() {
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
