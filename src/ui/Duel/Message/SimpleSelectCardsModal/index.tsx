import { selection } from "@/service/duel/pickers";

import { SelectCardsModal } from "../SelectCardsModal";
export { displaySimpleSelectCardsModal } from "@/service/duel/pickers";

export const SimpleSelectCardsModal: React.FC = () => (
  <SelectCardsModal process={selection} />
);
