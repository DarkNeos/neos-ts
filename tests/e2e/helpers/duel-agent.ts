// Runs in the page so both suites exercise the real dispatcher.
export async function prepareMainPhase() {
  const { getUIContainer } = await import("/src/container/compat.ts");
  const { ygopro } = await import("/src/api/index.ts");
  const { connectionStore } = await import(
    "/src/stores/connectionStore.ts"
  );
  window.__stores = await import("/src/stores/index.ts");
  const { RoomStage } = window.__stores;
  const { default: dispatch } = await import(
    "/src/service/duel/gameMsg.ts"
  );
  const c = getUIContainer();
  const { matStore, roomStore } = c.context;
  connectionStore.set("connected");
  matStore.currentPlayer = 0;
  Object.assign(roomStore, {
    requestedAI: true,
    mode: 0,
    joined: true,
    stage: RoomStage.DUEL_START,
    selfType: 1,
    players: [{ name: "local", isMe: true, state: 1 }],
  });
  matStore.phase.currentPhase =
    ygopro.StocGameMessage.MsgNewPhase.PhaseType.MAIN1;
  window.__game = (gameMsg, data) =>
    dispatch(c, {
      msg: "stoc_game_msg",
      stoc_game_msg: { gameMsg, [gameMsg]: data },
    });
  window.__duel = c;
  window.__perspective = (player) => {
    matStore.selfType = player + 1;
    matStore.currentPlayer = player;
  };
  window.__protocol = ygopro;
  window.__card = (zone, sequence, code, controller = 0) => ({
    code,
    uuid: [zone, sequence, controller].join("-"),
    meta: { id: code, data: {}, text: {} },
    location: new ygopro.CardLocation({
      zone, sequence, controller, position: ygopro.CardPosition.FACEUP_ATTACK,
    }),
    counters: {},
    idleInteractivities: [],
    selectInfo: { selectable: false, selected: false },
    status: 0,
    isToken: false,
    targeted: false,
  });
  window.__place = async (zone, count) => {
    const places = Array.from({ length: count + 1 }, (_, sequence) => ({
      controller: 0, zone: ygopro.CardZone[zone], sequence,
    }));
    await window.__game("select_place", { player: 0, places, count });
    return places;
  };
  window.__idle = (player = 0, idle_cmds = [], enable_ep = true) =>
    window.__game("select_idle_cmd", { player, idle_cmds, enable_ep });
  window.__command = (idle_type, location, data = {}, end = false) => {
    const card_info = { controller: 0, location, sequence: 0 };
    const idle_datas = [{ card_info, response: 1, ...data }];
    return window.__idle(0, [{ idle_type, idle_datas }], end);
  };
}
