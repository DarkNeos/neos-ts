import { proxy } from "valtio";

// Context of a Duel, containing datas and states
// that we need to interact with server and player
import {
  CardStore,
  type ChainSetting,
  ChatStore,
  HistoryStore,
  MatStore,
  PlaceStore,
  RoomStore,
  SideStore,
  TrainingStore,
} from "@/stores";
import { DuelScope, uiScope } from "@/stores/duelDialogs";

interface ContextInitInfo {
  scope?: DuelScope;
  matStore?: MatStore;
  cardStore?: CardStore;
  placeStore?: PlaceStore;
  roomStore?: RoomStore;
  chatStore?: ChatStore;
  sideStore?: SideStore;
  historyStore?: HistoryStore;
  /** UI 连接传入共享状态；独立容器未传入时创建自己的训练状态。 */
  trainingStore?: TrainingStore;
}

export class Context {
  readonly scope: DuelScope;
  // A temporary play grant can request prompts without changing the user's saved setting.
  chainOverride?: { setting: ChainSetting };
  get headless() {
    return this.scope !== uiScope;
  }
  public matStore: MatStore;
  public cardStore: CardStore;
  public placeStore: PlaceStore;
  public roomStore: RoomStore;
  public chatStore: ChatStore;
  public sideStore: SideStore;
  public historyStore: HistoryStore;
  /** 服务端消息处理所使用的训练会话和准备状态。 */
  public trainingStore: TrainingStore;

  constructor();
  constructor(initInfo: ContextInitInfo);
  constructor(initInfo?: ContextInitInfo) {
    const {
      matStore,
      cardStore,
      placeStore,
      roomStore,
      chatStore,
      sideStore,
      historyStore,
      trainingStore,
    } = initInfo ?? {};
    this.scope = initInfo?.scope ?? new DuelScope();
    this.matStore = matStore ?? proxy(new MatStore());
    this.cardStore = cardStore ?? proxy(new CardStore());
    this.placeStore = placeStore ?? proxy(new PlaceStore());
    this.roomStore = roomStore ?? proxy(new RoomStore());
    this.chatStore = chatStore ?? proxy(new ChatStore());
    this.sideStore = sideStore ?? proxy(new SideStore());
    this.historyStore = historyStore ?? proxy(new HistoryStore());
    this.trainingStore = trainingStore ?? proxy(new TrainingStore());
  }
}
