import {
  ArrowRightOutlined,
  CopyOutlined,
  KeyOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { proxy, useSnapshot } from "valtio";

import { defaultOptions, getPrivateRoomID, type Options } from "@/api";
import { accountStore } from "@/stores";
import {
  Button,
  Checkbox,
  Input,
  Select,
  Tabs,
  useFeedback,
} from "@/ui/controls";

import styles from "./index.module.scss";

const room = proxy({ options: { ...defaultOptions }, friendCode: "" });
interface Props {
  onCreateRoom: (options: Options) => Promise<void>;
  onJoinRoom: (code: string) => Promise<void>;
  busy: boolean;
}

export function CustomRoomContent({ onCreateRoom, onJoinRoom, busy }: Props) {
  const { user } = useSnapshot(accountStore);
  const { options, friendCode } = useSnapshot(room);
  const { message } = useFeedback();
  const { t } = useTranslation("CustomRoomContent");
  const { t: tDeck } = useTranslation("DeckSelect");
  const roomCode = String(getPrivateRoomID(user?.external_id ?? 0));

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      message.success(tDeck("CopySuccessful"));
    } catch {
      message.error(tDeck("CopyFailed"));
    }
  };
  const parameters = [
    {
      key: options.mode === 2 ? "start_lp_tag" : "start_lp",
      value: options.mode === 2 ? options.start_lp_tag : options.start_lp,
      label: t("Initial"),
    },
    {
      key: "start_hand",
      value: options.start_hand,
      label: t("InitialHandSize"),
    },
    { key: "draw_count", value: options.draw_count, label: t("DrawPerTurn") },
  ] as const;
  const flags = [
    {
      key: "no_check_deck",
      checked: options.no_check_deck,
      label: "NoDeckCheck",
    },
    {
      key: "no_shuffle_deck",
      checked: options.no_shuffle_deck,
      label: "NoShuffleDeck",
    },
    {
      key: "auto_death",
      checked: options.auto_death,
      label: "40MinutesAutomaticOvertime",
    },
  ] as const;
  const selects = [
    {
      key: "rule",
      value: options.rule,
      label: t("CardsAllowed"),
      choices: [
        "OCG",
        "TCG",
        t("SimplifiedChinese"),
        t("CustomCards"),
        t("ExclusiveCardsProhibited"),
        t("AllCards"),
      ],
      start: 0,
    },
    {
      key: "mode",
      value: options.mode,
      label: t("DuelMode"),
      choices: [t("SingleMatchMode"), t("TournamentMode"), t("TagMode")],
      start: 0,
    },
    {
      key: "duel_rule",
      value: options.duel_rule,
      label: t("DuelRules"),
      choices: [
        t("MasterRule1"),
        t("MasterRule2"),
        t("MasterRule3"),
        t("NewMasterRule"),
        t("MasterRule2020"),
      ],
      start: 1,
    },
  ] as const;
  return (
    <Tabs
      className={styles.tabs}
      items={[
        {
          key: "host",
          label: t("CreatePrivateRoom"),
          children: (
            <form
              className={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                void onCreateRoom({ ...room.options });
              }}
            >
              <div className={styles.pass}>
                <span className={styles.passLabel}>
                  <KeyOutlined aria-hidden />
                  {t("RoomPassword")}
                </span>
                <output className={styles.code}>{roomCode}</output>
                <Button
                  htmlType="button"
                  icon={<CopyOutlined />}
                  aria-label={t("CopyRoomCode")}
                  title={t("CopyRoomCode")}
                  onClick={copyCode}
                />
              </div>
              <div className={styles.parameters}>
                {parameters.map(({ key, value, label }) => (
                  <label key={key}>
                    {label}
                    <Input
                      type="number"
                      value={value}
                      onChange={(e) => {
                        room.options[key] = Number(e.target.value);
                      }}
                    />
                  </label>
                ))}
                {selects.map(({ key, label, choices, start, value }) => (
                  <div key={key}>
                    <label htmlFor={"mc-room-" + key}>{label}</label>
                    <Select
                      id={"mc-room-" + key}
                      value={value}
                      options={choices.map((text, i) => ({
                        value: start + i,
                        label: text,
                      }))}
                      onChange={(v) => {
                        room.options[key] = v;
                      }}
                    />
                  </div>
                ))}
              </div>
              <div className={styles.flags}>
                {flags.map(({ key, checked, label }) => (
                  <Checkbox
                    key={key}
                    checked={checked}
                    onChange={(e) => {
                      room.options[key] = e.target.checked;
                    }}
                  >
                    {t(label)}
                  </Checkbox>
                ))}
              </div>
              <div className={styles.actions}>
                <Button
                  type="primary"
                  htmlType="submit"
                  icon={<PlusOutlined />}
                  loading={busy}
                >
                  {t("CreatePrivateRoom")}
                </Button>
              </div>
            </form>
          ),
        },
        {
          key: "join",
          label: t("JoinPrivateRoom"),
          children: (
            <form
              className={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                void onJoinRoom(room.friendCode.trim());
              }}
            >
              <label className={styles.joinField}>
                {t("RoomPassword")}
                <Input
                  value={friendCode}
                  inputMode="numeric"
                  placeholder={t("EnterYourFriendsPrivateRoomPassword")}
                  required
                  pattern="-?[0-9]+"
                  onChange={(e) => {
                    room.friendCode = e.target.value;
                  }}
                />
              </label>
              <div className={styles.actions}>
                <Button
                  htmlType="submit"
                  type="primary"
                  icon={<ArrowRightOutlined />}
                  loading={busy}
                >
                  {t("JoinPrivateRoom")}
                </Button>
              </div>
            </form>
          ),
        },
      ]}
    />
  );
}
