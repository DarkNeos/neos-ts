import { getLanguage, type Language } from "@/infra/language";

// Define the structure for the messages (I18N)
const messages: Record<
  Language,
  {
    drawPhase: string;
    standbyPhase: string;
    mainPhase1: string;
    battlePhase: string;
    battleStart: string;
    battleStep: string;
    damage: string;
    damageCalc: string;
    mainPhase2: string;
    endPhase: string;
    allChain?: string;
    ignoreChain?: string;
    smartChain?: string;
    availableChain?: string;
    unknown: string;
  }
> = {
  en: {
    drawPhase: "Draw",
    standbyPhase: "Standby Phase",
    mainPhase1: "Main Phase 1",
    battlePhase: "Battle Phase",
    battleStart: "Battle Start",
    battleStep: "Battle Step",
    damage: "Damage Step",
    damageCalc: "Damage Step (Damage Calculation)",
    mainPhase2: "Main Phase 2",
    endPhase: "End Phase",
    allChain: "All Chain",
    ignoreChain: "Ignore Chain",
    smartChain: "Smart Chain",
    availableChain: "Available Chain",
    unknown: "Unknown",
  },
  br: {
    drawPhase: "Compra",
    standbyPhase: "Fase de Espera",
    mainPhase1: "Fase Principal 1",
    battlePhase: "Fase de Batalha",
    battleStart: "Início da Batalha",
    battleStep: "Fase da Batalha",
    damage: "Fase de Dano",
    damageCalc: "Fase de Dano (Cálculo de Dano)",
    mainPhase2: "Fase Principal 2",
    endPhase: "Fase Final",
    unknown: "Desconhecido",
  },
  cn: {
    drawPhase: "抽卡阶段",
    standbyPhase: "准备阶段",
    mainPhase1: "主要阶段 1",
    battlePhase: "战斗阶段",
    battleStart: "战斗开始",
    battleStep: "战斗步骤",
    damage: "伤害步骤",
    damageCalc: "伤害步骤（伤害计算）",
    mainPhase2: "主要阶段 2",
    endPhase: "结束阶段",
    allChain: "全部连锁",
    ignoreChain: "忽略连锁",
    smartChain: "智能连锁",
    availableChain: "可用连锁",
    unknown: "未知阶段",
  },
};

const language = getLanguage();
export const drawPhase = messages[language].drawPhase;
export const standbyPhase = messages[language].standbyPhase;
export const mainPhase1 = messages[language].mainPhase1;
export const battlePhase = messages[language].battlePhase;
export const battleStart = messages[language].battleStart;
export const battleStep = messages[language].battleStep;
export const damage = messages[language].damage;
export const damageCalc = messages[language].damageCalc;
export const mainPhase2 = messages[language].mainPhase2;
export const endPhase = messages[language].endPhase;
export const allChain = messages[language].allChain ?? "All Chain";
export const ignoreChain = messages[language].ignoreChain ?? "Ignore Chain";
export const smartChain = messages[language].smartChain ?? "Smart Chain";
export const unknown = messages[language].unknown;
/* End of definition (I18N) */

export const availableChain =
  messages[language].availableChain ?? "Available Chain";
