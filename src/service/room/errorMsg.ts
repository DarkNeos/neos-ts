import { fetchCard, fetchStrings, Region, ygopro } from "@/api";
import i18next from "@/infra/i18n";
import ErrorType = ygopro.StocErrorMsg.ErrorType;
import { Container } from "@/container";
import { AudioActionType, playEffect } from "@/infra/audio";

import { acknowledgeRoom } from "./actions";

const DECKERROR_LFLIST = 0x1;
const DECKERROR_OCGONLY = 0x2;
const DECKERROR_TCGONLY = 0x3;
const DECKERROR_UNKNOWNCARD = 0x4;
const DECKERROR_CARDCOUNT = 0x5;
const DECKERROR_MAINCOUNT = 0x6;
const DECKERROR_EXTRACOUNT = 0x7;
const DECKERROR_SIDECOUNT = 0x8;
const DECKERROR_NOTAVAIL = 0x9;

export default async function handleErrorMsg(
  container: Container,
  errorMsg: ygopro.StocErrorMsg,
) {
  const { error_type, error_code } = errorMsg;
  if (!container.context.headless) playEffect(AudioActionType.SOUND_INFO);

  const roomStore = container.context.roomStore;

  acknowledgeRoom(container);
  switch (error_type) {
    case ErrorType.JOINERROR: {
      roomStore.errorMsg = fetchStrings(Region.System, 1403 + error_code);
      break;
    }
    case ErrorType.DECKERROR: {
      const flag = error_code >>> 28;
      const code = error_code & 0xfffffff;
      const card = fetchCard(code);
      const baseMsg = i18next.t("WaitRoom:Invalid", {
        name: card.text.name || code,
      });
      acknowledgeRoom(container);
      switch (flag) {
        case DECKERROR_LFLIST: {
          roomStore.errorMsg = baseMsg + i18next.t("WaitRoom:Banlist");
          break;
        }
        case DECKERROR_OCGONLY: {
          roomStore.errorMsg = baseMsg + i18next.t("WaitRoom:OnlyOCG");
          break;
        }
        case DECKERROR_TCGONLY: {
          roomStore.errorMsg = baseMsg + i18next.t("WaitRoom:OnlyTCG");
          break;
        }
        case DECKERROR_UNKNOWNCARD: {
          if (code < 100000000) {
            roomStore.errorMsg = baseMsg + i18next.t("WaitRoom:Unknown");
          } else {
            roomStore.errorMsg = baseMsg + i18next.t("WaitRoom:UnknownPre");
          }
          break;
        }
        case DECKERROR_CARDCOUNT: {
          roomStore.errorMsg = baseMsg + i18next.t("WaitRoom:Copies");
          break;
        }
        case DECKERROR_MAINCOUNT: {
          roomStore.errorMsg = i18next.t("WaitRoom:MainSize");
          break;
        }
        case DECKERROR_EXTRACOUNT: {
          roomStore.errorMsg = i18next.t("WaitRoom:ExtraSize");
          break;
        }
        case DECKERROR_SIDECOUNT: {
          roomStore.errorMsg = i18next.t("WaitRoom:SideSize");
          break;
        }
        case DECKERROR_NOTAVAIL: {
          roomStore.errorMsg = i18next.t("WaitRoom:Unavailable", {
            name: card.text.name || code,
          });
          break;
        }
        default: {
          roomStore.errorMsg = fetchStrings(Region.System, 1406);
          break;
        }
      }
      break;
    }
    case ErrorType.SIDEERROR: {
      roomStore.errorMsg = i18next.t("WaitRoom:SideFailed");
      break;
    }
    case ErrorType.VERSIONERROR: {
      roomStore.errorMsg = i18next.t("WaitRoom:Version");
      break;
    }
    default:
      break;
  }
  // 自动准备没有手动修正步骤；训练卡组被服务器拒绝时结束消息处理。
  if (container.context.trainingStore.session && roomStore.errorMsg) {
    container.context.trainingStore.error = roomStore.errorMsg;
    throw new Error(roomStore.errorMsg);
  }
}
