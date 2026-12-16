import { sendSelectMultiResponse, sendSelectSingleResponse } from "@/api";
import type { Container } from "@/container";
import { currentUIContainer } from "@/container/compat";

import {
  CardSelectionProcess,
  type SelectionCompletion,
} from "./cardSelectionProcess";
import type {
  CardSelectionOption,
  CardSelectionRequest,
} from "./cardSelectionTypes";
import { notifyDuelAction } from "./duelAction";
import {
  duelPromptVersion,
  markDuelPromptChange,
  registerDuelDialogReset,
} from "./duelDialogs";

// 场上点选和选卡弹窗共用一次请求，保证勾选、校验和完成状态一致。
export const duelSelection = new CardSelectionProcess<CardSelectionOption>(
  notifyDuelAction,
);
registerDuelDialogReset(() => duelSelection.reset());

// A synchronous response can open a different prompt before cleanup runs.
export function selectionHintCleanup(mat: Container["context"]["matStore"]) {
  const owner = duelPromptVersion;
  return () => {
    if (owner !== duelPromptVersion) return;
    mat.hint.esHint = undefined;
    mat.hint.esSelectHint = undefined;
  };
}

export function openCardSelection(
  container: Container,
  options: CardSelectionRequest<CardSelectionOption>,
  field?: { refresh(): void; close(): void },
) {
  markDuelPromptChange();
  const clearHints = selectionHintCleanup(container.context.matStore);
  return duelSelection.open(
    options,
    (result) => respondToCardSelection(container, result),
    {
      preselect: !field,
      eligible: () =>
        currentUIContainer() === container &&
        !container.conn.cancelled &&
        !container.conn.isClosed(),
      refresh: field?.refresh,
      close() {
        clearHints();
        field?.close();
      },
    },
  );
}

function respondToCardSelection(
  container: Container,
  result: SelectionCompletion<CardSelectionOption>,
) {
  // reset 没有协议响应；断线后的完成回调也只清理提示，不再发送数据。
  if (!result.response || container.conn.cancelled || container.conn.isClosed())
    return false;
  if (result.response.kind === "single")
    return sendSelectSingleResponse(container.conn, result.response.value);
  return sendSelectMultiResponse(container.conn, result.response.values);
}
