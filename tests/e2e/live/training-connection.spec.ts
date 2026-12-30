import { writeFile } from "node:fs/promises";

import {
  expect,
  type Page,
  test,
  type WebSocket as Socket,
} from "@playwright/test";
import { YGOProStocJoinGame } from "ygopro-msg-encode";

import { servers } from "../../../neos.config.prod.json";
import { YgoProPacket } from "../../../src/api/ocgcore/ocgAdapter/packet";
import {
  CTOS_RESPONSE,
  MSG_DRAW,
  MSG_MOVE,
  MSG_NEW_TURN,
  MSG_SELECT_IDLE_CMD,
  MSG_WIN,
  STOC_DUEL_END,
  STOC_GAME_MSG,
  STOC_JOIN_GAME,
  STOC_TIME_LIMIT,
} from "../../../src/api/ocgcore/ocgAdapter/protoDecl";
import { returningDeckEditor } from "../helpers/deckTour";
import {
  activateHandCard,
  duelCard,
  expectMyTurn,
  installOnlyLiveDeck,
  LIVE_E2E_ENABLED,
  normalSummonToMainMonsterZone,
  setChainSetting,
} from "../helpers/live";

const elf = 15025844;
const upstart = 70368879;
const long = process.env.LIVE_TRAINING_LONG === "1";

const server = servers.find(({ name }) => name === "pre-release")!;
const origin = new URL(`wss://${server.ip}:${server.port}`).origin;

interface Session {
  socket: Socket;
  room?: YGOProStocJoinGame["info"];
  game: number[];
  responses: number;
  ended: boolean;
}

async function observe(page: Page, mode: string) {
  const events: string[] = [];
  const log = (event: string) => {
    const line = new Date().toISOString() + " " + event;
    events.push(line);
    if (!event.startsWith("receive") || event.includes("game/40"))
      console.log(mode, line);
  };
  await page.exposeFunction("recordTrainingEvent", log);
  await page.addInitScript((origin) => {
    const log = (
      window as unknown as {
        recordTrainingEvent: (event: string) => void;
      }
    ).recordTrainingEvent;
    window.addEventListener("error", () => log("script_error"));
    window.addEventListener("unhandledrejection", () =>
      log("unhandled_rejection"),
    );
    window.WebSocket = class extends WebSocket {
      constructor(...args: ConstructorParameters<typeof WebSocket>) {
        super(...args);
        if (new URL(this.url).origin !== origin) return;
        this.addEventListener("error", () => log("ws_error"));
        this.addEventListener("close", (e) =>
          log(`close ${e.code} clean=${e.wasClean}`),
        );
      }
    };
  }, origin);
  const sessions: Session[] = [];
  page.on("websocket", (socket) => {
    if (new URL(socket.url()).origin !== origin) return;
    const session: Session = { socket, game: [], responses: 0, ended: false };
    sessions.push(session);
    socket.on("framesent", ({ payload }) => {
      if (!Buffer.isBuffer(payload)) return;
      log("send " + payload[2]);
      if (payload[2] === CTOS_RESPONSE) session.responses++;
    });
    socket.on("framereceived", ({ payload }) => {
      if (!Buffer.isBuffer(payload)) return;
      const kinds = [];
      for (const { proto, exData } of YgoProPacket.deserialize(
        Uint8Array.from(payload).buffer,
      )) {
        kinds.push(
          proto === STOC_GAME_MSG ? "game/" + exData[0] : String(proto),
        );
        if (proto === STOC_JOIN_GAME) {
          const { info } = new YGOProStocJoinGame().fromPayload(exData);
          session.room = info;
          log(
            `join limit=${info.time_limit} hand=${
              info.start_hand
            } noShuffle=${!!info.no_shuffle_deck}`,
          );
        }
        if (proto === STOC_GAME_MSG) {
          session.game.push(exData[0]);
          if (exData[0] === MSG_WIN) session.ended = true;
        }
        if (proto === STOC_DUEL_END) session.ended = true;
        if (proto === STOC_TIME_LIMIT) log("time_limit");
      }
      log("receive " + kinds.join(" "));
    });
  });
  return { events, log, sessions };
}

function checkLive(session: Session) {
  expect(session.socket.isClosed()).toBe(false);
  expect(session.ended).toBe(false);
  expect(session.game.filter((kind) => kind === MSG_NEW_TURN)).toHaveLength(1);
}

async function mainPhase(page: Page) {
  await expectMyTurn(page, 60000);
  await expect(page.getByTestId("duel-phase-select")).toHaveAttribute(
    "data-current-phase",
    "main1",
  );
  await expect(page.getByTestId("duel-phase-turn")).toContainText("1");
}

test.describe.configure({ mode: "parallel" });
for (const mode of ["active", "idle"]) {
  test(`editor training can summon after an ${mode} first main phase`, async ({
    page,
  }, info) => {
    test.skip(!LIVE_E2E_ENABLED);
    const interval = long ? 45000 : 3000;
    const rounds = long ? 20 : 2;
    test.setTimeout(interval * rounds + 240000);
    await returningDeckEditor({ page });
    await installOnlyLiveDeck(page, {
      deckName: "Training",
      main: [elf, elf, elf, elf, ...Array<number>(rounds + 2).fill(upstart)],
      extra: [],
      side: [],
    });
    const trace = await observe(page, mode);
    try {
      await page.goto("/build");
      await page.getByTestId("deck-start-training").click({ timeout: 90000 });
      await expect(page.getByTestId("training-first")).toBeChecked();
      await expect(page.getByTestId("training-no-shuffle")).toBeChecked();
      await expect(page.getByTestId("training-hand-size")).toHaveValue("5");
      await page.locator("#training-start").click();

      async function opening(index: number) {
        await expect
          .poll(() => trace.sessions[index]?.room?.time_limit, {
            timeout: 30000,
          })
          .toBe(0);
        await mainPhase(page);
        const session = trace.sessions[index];
        expect(session.room?.start_hand).toBe(5);
        expect(session.room?.no_shuffle_deck).toBeTruthy();
        await expect(duelCard(page, { zone: "HAND", code: elf })).toHaveCount(
          4,
        );
        await expect(
          duelCard(page, { zone: "HAND", code: upstart }),
        ).toHaveCount(1);
        checkLive(session);
        return session;
      }
      const session = await opening(0);
      await setChainSetting(page, "ignore");
      trace.log("main1 ready");
      const start = Date.now();
      const before = session.responses;
      for (let i = 1; i <= rounds; i++) {
        if (mode === "active") {
          const mark = session.game.length;
          await activateHandCard(page, upstart);
          await expect.poll(() => session.game.slice(mark)).toContain(MSG_DRAW);
          await mainPhase(page);
        }
        await page.waitForTimeout(
          Math.max(0, start + i * interval - Date.now()),
        );
        checkLive(session);
      }
      if (mode === "idle") expect(session.responses).toBe(before);
      trace.log("summon");
      const mark = session.game.length;
      await normalSummonToMainMonsterZone(page, { cardCode: elf, sequence: 2 });
      await mainPhase(page);
      expect(session.game.slice(mark)).toEqual(
        expect.arrayContaining([MSG_MOVE, MSG_SELECT_IDLE_CMD]),
      );
      checkLive(session);
      await page.screenshot({ path: info.outputPath(mode + ".png") });
      trace.log("restart requested");
      await page.getByTestId("training-restart").click();
      await opening(1);
      trace.log("restart verified");
    } finally {
      const path = info.outputPath(mode + ".txt");
      await writeFile(path, trace.events.join("\n") + "\n");
      await info.attach("training", {
        path,
        contentType: "text/plain",
      });
    }
  });
}
