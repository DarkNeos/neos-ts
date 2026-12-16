import { getUIContainer } from "@/container/compat";
import { matStore } from "@/stores";
import { CardSelectionProcess } from "@/stores/cardSelectionProcess";
import type {
  CardSelectionOption,
  CardSelectionRequest,
} from "@/stores/cardSelectionTypes";
import {
  markDuelPromptChange,
  registerDuelDialogReset,
} from "@/stores/duelDialogs";
import {
  openCardSelection,
  selectionHintCleanup,
} from "@/stores/duelSelection";

// 这类弹窗只返回卡片给调用方，不发送协议响应，因此使用独立的选卡实例。
export const selection = new CardSelectionProcess<CardSelectionOption>();
registerDuelDialogReset(() => selection.reset());

export const displaySimpleSelectCardsModal = async (args: {
  selectables: CardSelectionOption[];
  signal?: AbortSignal;
}) => {
  if (args.signal?.aborted) return [];
  markDuelPromptChange();
  const pending = selection.open(
    {
      selectionKind: "count",
      min: 1,
      max: 1,
      single: false,
      selecteds: [],
      mustSelects: [],
      selectables: args.selectables,
      cancelable: true,
      finishable: false,
      totalLevels: 0,
      overflow: false,
    },
    selectionHintCleanup(matStore),
    { preselect: true },
  );

  const id = selection.state.id;
  const abort = () => {
    if (selection.state.id === id) selection.reset();
  };
  args.signal?.addEventListener("abort", abort, { once: true });
  try {
    return await pending;
  } finally {
    args.signal?.removeEventListener("abort", abort);
  }
};

export const displaySelectActionsModal = (
  args: Partial<CardSelectionRequest<CardSelectionOption>>,
) => {
  const container = getUIContainer();
  return openCardSelection(container, {
    selectionKind: "count",
    min: 0,
    max: 0,
    single: false,
    selecteds: [],
    selectables: [],
    mustSelects: [],
    cancelable: false,
    finishable: false,
    totalLevels: 0,
    overflow: false,
    ...args,
  });
};
