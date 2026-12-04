import type { ygopro } from "../protocol";

/** 扩展消息也保留录像的动作名称，正式战斗与攻击宣言使用同一推进标记。 */
export function duelMessageName(
  message: ygopro.StocGameMessage,
): string | undefined {
  return message.duelEvent?.kind === "battle" ? "battle" : message.gameMsg;
}
