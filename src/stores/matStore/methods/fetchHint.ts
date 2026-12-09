import { Region } from "@/api";
import { DESCRIPTION_LIMIT, fetchStrings, getStrings } from "@/api";
import { fetchCard } from "@/api/cards";
import { formatCardName } from "@/api/cardText";

import { matStore } from "../store";

export const fetchCommonHintMeta = (code: number) => {
  matStore.hint.code = code;
  matStore.hint.msg = fetchStrings(Region.System, code);
};

export const fetchSelectHintMeta = ({
  selectHintData,
  esHint,
}: {
  selectHintData: number;
  esHint?: string;
}) => {
  const hint = matStore.hint;
  hint.code = selectHintData;
  // 选择说明由下一次请求显示，不能放进有超时和条数限制的消息队列。
  if (selectHintData > DESCRIPTION_LIMIT) {
    hint.nextPlaceHint = formatCardName(
      fetchStrings(Region.System, 569),
      fetchCard(selectHintData).text.name || "?",
      "[%ls]",
    );
    hint.esSelectHint = undefined;
  } else {
    hint.nextPlaceHint = undefined;
    hint.esSelectHint = getStrings(selectHintData);
  }
  if (esHint !== undefined) hint.esHint = esHint;
};
