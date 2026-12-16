import { useSnapshot } from "valtio";

import { duelSelection } from "@/stores/duelSelection";
import { fieldInteraction } from "@/stores/fieldCards";

import { SelectCardsModal } from "../SelectCardsModal";
export { displaySelectActionsModal } from "@/service/duel/pickers";

export const SelectActionsModal: React.FC = () => {
  const { active: onField } = useSnapshot(fieldInteraction);
  // 同一请求只用一种呈现方式，场上点选期间不再同时打开共享流程的弹窗。
  return onField ? null : <SelectCardsModal process={duelSelection} />;
};
