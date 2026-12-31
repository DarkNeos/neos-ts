import {
  ArrowLeftOutlined,
  CheckOutlined,
  DeleteOutlined,
  EditOutlined,
  PlayCircleOutlined,
  QuestionCircleOutlined,
  RetweetOutlined,
  SwapOutlined,
  UndoOutlined,
} from "@ant-design/icons";
import { HTML5toTouch } from "rdndmb-html5-to-touch";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDragDropManager } from "react-dnd";
import { DndProvider } from "react-dnd-multi-backend";
import { useTranslation } from "react-i18next";
import {
  LoaderFunction,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router-dom";
import {
  type INTERNAL_Snapshot as Snapshot,
  proxy,
  ref,
  useSnapshot,
} from "valtio";
import { subscribeKey } from "valtio/utils";

import { type CardMeta, fetchCard, forbiddenFor } from "@/api";
import { deckPoolIssue, inDeckPool } from "@/api/deckPool";
import { AudioActionType, changeScene } from "@/infra/audio";
import { load1103 } from "@/middleware/sqlite/format1103";
import {
  accountStore,
  deckStore,
  type IDeck,
  initStore,
  resetUniverse,
  trainingStore,
} from "@/stores";
import {
  banlistStore,
  type DeckEnvironment,
  deckEnvironments,
  restoreDeckEnvironment,
  selectDeckEnvironment,
} from "@/stores/banlistStore";
import { deckDraftStore } from "@/stores/deckDraftStore";
import { deckLibraryStore, localDeckId } from "@/stores/deckLibraryStore";
import { LobbyDecoration } from "@/themes";
import {
  Button,
  FeedbackProvider,
  Input,
  Tooltip,
  useFeedback,
} from "@/ui/controls";
import { initializeApp } from "@/ui/Layout/utils";
import { disconnectSession } from "@/ui/Match/util";
import {
  DeckCardMouseUpEvent,
  DeckZone,
  Loading,
  ScrollableArea,
  Select,
} from "@/ui/Shared";
import { Type } from "@/ui/Shared/DeckZone";
import { SaveReplayButton } from "@/ui/Shared/SaveReplayButton";
import { useRequireLogin } from "@/ui/Shared/useRequireLogin";
import { TrainingModal } from "@/ui/Training/TrainingModal";

import { CardDetail } from "./CardDetail";
import { DeckDatabase, type RelatedRequest } from "./DeckDatabase";
import { DeckSelect } from "./DeckSelect";
import styles from "./index.module.scss";
import { editDeckStore, hasDeckEdits } from "./store";
import { DeckTour, deckTourPreference, type Step, steps } from "./Tour";
import { useAddCard } from "./useAddCard";
import {
  copyDeckToClipboard,
  downloadDeckAsYDK,
  editingDeckToIDeck,
  primaryZone,
} from "./utils";

export const loader: LoaderFunction = async () => {
  // Clear old training before a new session can start during the transition.
  if (trainingStore.session) {
    disconnectSession();
    resetUniverse();
  }
  // 必须先加载卡组，不然页面会崩溃
  if (!initStore.decks) {
    await new Promise<void>((rs) => {
      subscribeKey(initStore, "decks", (done) => done && rs());
    });
  }

  // 同时，等待禁卡表的加载
  if (!initStore.forbidden) {
    await new Promise<void>((rs) => {
      subscribeKey(initStore, "forbidden", (done) => done && rs());
    });
  }

  // 最后，等待I18N文案的加载
  if (!initStore.i18n) {
    await new Promise<void>((rs) => {
      subscribeKey(initStore, "i18n", (done) => done && rs());
    });
  }

  // 更新场景
  changeScene(AudioActionType.BGM_DECK);

  return null;
};

const zoneHeadings = { main: "MainZone", extra: "ExtraZone", side: "SideZone" };

export const selectedCard = proxy({
  id: 23995346,
  open: false,
  zone: "main" as Type,
});

export function showSelectedCard(
  card: CardMeta,
  zone: Type = primaryZone(card),
) {
  selectedCard.id = card.id;
  selectedCard.zone = zone;
  selectedCard.open = true;
}

export const Component: React.FC = () => (
  <DndProvider options={HTML5toTouch}>
    <FeedbackProvider>
      <Workbench />
    </FeedbackProvider>
  </DndProvider>
);
Component.displayName = "Build";

const Workbench = () => {
  const dragDrop = useDragDropManager();
  const [tour, setTour] = useState<{ step: Step; automatic: boolean }>();
  const step = tour?.step;
  const [showDecks, setShowDecks] = useState(false);
  const [related, setRelated] = useState<RelatedRequest>();
  const startButton = useRef<HTMLButtonElement>(null);
  const visit = useCallback((next?: Step, automatic = false) => {
    if (next) {
      setRelated(undefined);
      selectedCard.open = false;
      if (next === "Search" || next === "Add" || next === "Filter")
        setShowDecks(false);
      if (next === "Find" || next === "Use") setShowDecks(true);
    } else if (!automatic) {
      startButton.current?.focus({ preventScroll: true });
    }
    setTour(next ? { step: next, automatic } : undefined);
  }, []);
  const snapDecks = useSnapshot(deckStore);
  const { progress } = useSnapshot(initStore.sqlite);
  const {
    deck: snapSelectedDeck,
    entryId,
    saving,
    loading,
    error: saveError,
  } = useSnapshot(deckDraftStore.state);
  const { message, modal } = useFeedback();
  const { t: i18n } = useTranslation("BuildDeck");
  useEffect(() => {
    deckDraftStore.resume();
    if (progress === 1) void deckDraftStore.sync();
  }, [progress]);

  useEffect(() => {
    if (progress === 1 && !deckTourPreference.hasSeen()) visit(steps[0], true);
  }, [progress, visit]);

  const selectEntry = async (id: string) => {
    const select = async (discard = false) => {
      try {
        if (initStore.sqlite.progress !== 1) await initializeApp();
        const result = await deckDraftStore.select(id, discard);
        if (result === "confirm")
          modal.confirm({
            title: i18n("UnsavedDeck"),
            content: i18n("SwitchDiscardsEdits"),
            okText: i18n("DiscardAndSwitch"),
            cancelText: i18n("KeepEditing"),
            onOk: () => select(true),
          });
      } catch (error) {
        message.error(
          error instanceof Error ? error.message : i18n("LoadDeckRetry"),
        );
      }
    };
    await select();
  };

  // Only a fresh lobby link requests a switch. History traversal resumes the draft.
  const { state } = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const returnToRoom = state?.returnTo === "/waitroom";
  const requestedDeck = useRef<string | undefined>(
    navigationType === "PUSH" ? state?.editDeckId : undefined,
  );
  useEffect(() => {
    const id = requestedDeck.current;
    if (!id || progress !== 1 || saving || loading) return;
    requestedDeck.current = undefined;
    if (deckLibraryStore.selectedEntry?.id === id && id !== entryId)
      void selectEntry(id);
  }, [progress, saving, loading, entryId]);

  const handleDeckEditorReset = async () => {
    if (await deckDraftStore.reset()) message.info(i18n("ResetSuccessful"));
  };
  const handleDeckEditorSave = async () => {
    try {
      const saved = await deckDraftStore.save();
      if (saved)
        message.success(
          saved.id.startsWith("cloud:")
            ? i18n("SavedToCloud")
            : i18n("SaveSuccessful"),
        );
    } catch (error) {
      message.error(error instanceof Error ? error.message : i18n("SaveRetry"));
    }
  };
  const saveLocalCopy = async () => {
    try {
      if (await deckDraftStore.saveLocalCopy())
        message.success(i18n("DeckSelect:LocalCopySaved"));
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : i18n("SaveLocalRetry"),
      );
    }
  };

  const handleDeckEditorShuffle = () => {
    editDeckStore.shuffle(editDeckStore);
  };

  const handleDeckEditorSort = () => {
    editDeckStore.sort(editDeckStore);
  };

  return (
    <section
      className={styles.studio}
      data-native-pinch-zoom
      data-tour-step={step}
      onTouchMoveCapture={(event) => {
        if (event.touches.length < 2) return;
        // Two fingers on different cards each look like one target touch to
        // the drag backend. Let the browser handle the entire pinch.
        event.stopPropagation();
        if (dragDrop.getMonitor().isDragging()) dragDrop.getActions().endDrag();
      }}
    >
      <header className={styles.masthead}>
        <h1>{i18n("StudioTitle")}</h1>
        <LobbyDecoration slot="build" />
        {progress === 1 && <DeckPageSettings />}
        <Button
          ref={startButton}
          disabled={progress !== 1}
          aria-expanded={!!step}
          icon={<QuestionCircleOutlined />}
          onClick={() => visit(step ? undefined : steps[0])}
        >
          {i18n("DeckTour:Start")}
        </Button>
      </header>
      <div className={styles.layout}>
        <div className={styles.sider}>
          <DeckSelect
            decks={snapDecks.decks as IDeck[]}
            selected={snapSelectedDeck.deckName}
            selectedId={entryId}
            onSelect={(name) => void selectEntry(localDeckId(name))}
            onSelectCloud={(id) => void selectEntry(id)}
            onDeleteCloud={async (id) => {
              if (deckDraftStore.state.saving)
                throw new Error(i18n("WaitForSaveToDelete"));
              await deckLibraryStore.deleteCloud(id);
            }}
            onDelete={async (name) => {
              if (deckDraftStore.state.saving)
                throw new Error(i18n("WaitForSaveToDelete"));
              await deckStore.delete(name);
              await deckDraftStore.sync();
            }}
            onDownload={(name) => {
              const deck = deckStore.get(name);
              if (deck) downloadDeckAsYDK(deck);
            }}
            onCopy={async (name) => {
              const deck = deckStore.get(name);
              if (deck) return await copyDeckToClipboard(deck);
              else return false;
            }}
          />
          <HigherCardDetail
            onRelated={
              step
                ? undefined
                : (card) => {
                    setShowDecks(false);
                    setRelated({ id: card.id, name: card.text.name });
                  }
            }
          />
        </div>
        <div className={styles.content}>
          {progress === 1 ? (
            <>
              <div className={styles.deck}>
                <DeckEditor
                  cloud={
                    entryId.startsWith("cloud:") ? snapSelectedDeck : undefined
                  }
                  saving={saving}
                  loading={loading}
                  saveError={saveError}
                  onSaveLocal={saveLocalCopy}
                  onClear={editDeckStore.clear}
                  onReset={handleDeckEditorReset}
                  onSave={handleDeckEditorSave}
                  onShuffle={handleDeckEditorShuffle}
                  onSort={handleDeckEditorSort}
                  returnToRoom={returnToRoom}
                  onReturnToRoom={() => navigate(-1)}
                />
              </div>
              <div className={styles.select}>
                <DeckDatabase
                  showMdproDecks={showDecks}
                  setShowMdproDecks={setShowDecks}
                  guideAdd={step === "Add"}
                  related={related}
                  onReturn={() => setRelated(undefined)}
                />
              </div>
            </>
          ) : (
            <div className={styles.container}>
              <Loading progress={progress * 100} />
            </div>
          )}
        </div>
      </div>
      {tour && <DeckTour {...tour} onVisit={visit} />}
    </section>
  );
};

const DeckPageSettings = () => {
  const { t: i18n } = useTranslation("BuildDeck");
  const { message } = useFeedback();
  const {
    environment: env,
    selected,
    revision,
    pool408,
    pool1103,
  } = useSnapshot(banlistStore);
  const selectedBanlist = forbiddenFor(env);
  const banlistOptions = useMemo(
    () =>
      selectedBanlist.itemsFor(banlistStore.environment).map((item) => ({
        value: selectedBanlist.key(item),
        label: item.name,
      })),
    [selectedBanlist, env, revision],
  );
  const preferredBanlistKey = selected[env];
  const selectedBanlistKey =
    banlistOptions.find((option) => option.value === preferredBanlistKey)
      ?.value ?? banlistOptions[0]?.value;
  const previousEnvironment = useRef<DeckEnvironment>("ocg");
  const loading1103 = env === "1103" && !pool1103;
  useEffect(() => {
    if (env !== "1103") previousEnvironment.current = env;
    if (!loading1103) return;
    let active = true;
    load1103().then(
      (pool) => {
        if (active) banlistStore.pool1103 = ref(pool);
      },
      () => {
        if (!active || banlistStore.environment !== "1103") return;
        restoreDeckEnvironment(previousEnvironment.current);
        message.error(i18n("Load1103Failed"));
      },
    );
    return () => {
      active = false;
    };
  }, [env, loading1103, message, i18n]);

  return (
    <div className={styles.pageFilters}>
      <Select
        title={i18n("Environment")}
        aria-label={i18n("Environment")}
        data-testid="deck-environment-select"
        size="small"
        value={env}
        loading={loading1103 || (env === "408" && pool408 === undefined)}
        options={deckEnvironments.map((value) => ({
          value,
          label: value.toUpperCase(),
        }))}
        onChange={(value) => {
          const next = deckEnvironments.find((item) => item === value);
          if (next) selectDeckEnvironment(next);
        }}
      />
      <Select
        title={i18n("Banlist")}
        aria-label={i18n("Banlist")}
        data-testid="banlist-select"
        size="small"
        showSearch
        optionFilterProp="label"
        placeholder={i18n("NoBanlist")}
        disabled={!banlistOptions.length}
        value={selectedBanlistKey}
        options={banlistOptions}
        onChange={(value) => {
          if (typeof value === "string") selectedBanlist.select(value, env);
        }}
      />
    </div>
  );
};

/** 正在编辑的卡组 */
export const DeckEditor: React.FC<{
  cloud?: Snapshot<IDeck>;
  saving?: boolean;
  loading?: boolean;
  saveError?: string;
  onSaveLocal?: () => void;
  onShuffle: () => void;
  onSort: () => void;
  onClear: () => void;
  onReset: () => void;
  onSave: () => void;
  returnToRoom?: boolean;
  onReturnToRoom?: () => void;
}> = ({
  cloud,
  saving,
  loading,
  saveError,
  onSaveLocal,
  onClear,
  onReset,
  onSave,
  onShuffle,
  onSort,
  returnToRoom,
  onReturnToRoom,
}) => {
  const { message } = useFeedback();
  const { user } = useSnapshot(accountStore);
  const requireLogin = useRequireLogin();
  // 同步回写受控输入框，避免旧值打断中文输入法的组合输入。
  const snapEditDeck = useSnapshot(editDeckStore, { sync: true });
  const edited = hasDeckEdits(snapEditDeck, cloud);
  const saveDisabled = loading || (!!cloud && !edited);
  const showSaveError = !!saveError && (!cloud || edited);
  const [trainingOpen, setTrainingOpen] = useState(false);

  const { t: i18n } = useTranslation("BuildDeck");
  // 中键换区域与右键删除都携带索引，保证操作用户选中的同名卡副本。
  const handleSwitchCard = (type: Type, card: CardMeta, index?: number) => {
    const targetType = type === "side" ? primaryZone(card) : "side";
    const { result, reason } = editDeckStore.canAdd(card, targetType, type);
    if (result) {
      editDeckStore.remove(type, card, index);
      editDeckStore.add(targetType, card);
    } else {
      message.error(reason);
    }
  };

  const handleMouseUp = (
    type: "main" | "extra" | "side",
    payload: DeckCardMouseUpEvent,
  ) => {
    const { event, card, index } = payload;
    switch (event.button) {
      // 左键
      case 0:
        showSelectedCard(card, type);
        break;
      // 中键
      case 1:
        handleSwitchCard(type, card, index);
        break;
      // 右键
      case 2:
        editDeckStore.remove(type, card, index);
        break;
      default:
        break;
    }
    event.preventDefault();
  };
  const saveLabel = cloud ? i18n("SaveChanges") : i18n("SaveLocally");
  return (
    <div className={styles.container}>
      <header className={styles.editorHeader} data-testid="deck-editor-header">
        <div className={styles.draftBar}>
          <div className={styles.draftIdentity}>
            <Input
              className={styles.deckName}
              placeholder={i18n("EnterTheDeckName")}
              aria-label={i18n("EnterTheDeckName")}
              variant="borderless"
              size="small"
              disabled={loading}
              prefix={<EditOutlined aria-hidden />}
              onChange={(e) => {
                editDeckStore.deckName = e.target.value;
                editDeckStore.edited = true;
              }}
              value={snapEditDeck.deckName}
            />
            <div
              className={styles.saveStatus}
              role="status"
              data-testid="deck-save-status"
              data-error={showSaveError}
            >
              {saving
                ? i18n("Saving")
                : showSaveError
                ? i18n("SaveErrorWithRetry", { error: saveError })
                : edited
                ? i18n("UnsavedChanges")
                : cloud
                ? i18n("CloudDeckSaved")
                : i18n("LocalDeck")}
            </div>
          </div>
          <div className={styles.saveActions}>
            {returnToRoom && onReturnToRoom && (
              <Button
                data-testid="deck-return-room"
                icon={<ArrowLeftOutlined />}
                onClick={onReturnToRoom}
              >
                {i18n("ReturnToRoom")}
              </Button>
            )}
            <Button
              className={styles.editorSave}
              type="primary"
              size="small"
              icon={<CheckOutlined />}
              loading={saving}
              disabled={saveDisabled}
              data-testid="deck-save"
              aria-label={saveLabel}
              onClick={() => {
                if (!cloud || requireLogin("EditorCloud")) onSave();
              }}
            >
              {saveLabel}
            </Button>
            {!cloud && !user && (
              <Button
                type="text"
                size="small"
                disabled={saving || loading}
                aria-haspopup="dialog"
                onClick={() => requireLogin("EditorCloud")}
              >
                {i18n("DeckSelect:PublishCloud")}
              </Button>
            )}
            {cloud && (
              <Button
                type="text"
                size="small"
                disabled={saving || loading}
                onClick={onSaveLocal}
              >
                {i18n("DeckSelect:SaveLocalCopy")}
              </Button>
            )}
          </div>
        </div>
        <div className={styles.editorActions}>
          {[
            {
              label: i18n("Shuffle"),
              icon: <SwapOutlined />,
              onClick: onShuffle,
            },
            {
              label: i18n("Sort"),
              icon: <RetweetOutlined />,
              onClick: onSort,
            },
            {
              label: i18n("Clear"),
              icon: <DeleteOutlined />,
              onClick: onClear,
            },
            {
              label: i18n("Reset"),
              icon: <UndoOutlined />,
              onClick: onReset,
            },
          ].map(({ label, ...props }) => (
            <Tooltip key={label} title={label}>
              <Button
                type="text"
                size="small"
                disabled={loading}
                aria-label={label}
                {...props}
              >
                {label}
              </Button>
            </Tooltip>
          ))}
          <Tooltip title={i18n("QuestionCircleTooltip")}>
            <Button
              type="text"
              size="small"
              aria-label={i18n("QuestionCircleTooltip")}
              icon={<QuestionCircleOutlined />}
            />
          </Tooltip>
          {/* 训练使用当前编辑内容，完整说明仍在训练设置中展示。 */}
          <div className={styles.editorTraining}>
            <Tooltip title={i18n("TrainingCurrentDeck")}>
              <Button
                type="primary"
                size="small"
                icon={<PlayCircleOutlined />}
                data-testid="deck-start-training"
                disabled={loading || !snapEditDeck.main.length}
                onClick={() => setTrainingOpen(true)}
              >
                {i18n("StartTraining")}
              </Button>
            </Tooltip>
            <SaveReplayButton previous alwaysVisible size="small" type="text" />
          </div>
        </div>
      </header>
      <ScrollableArea className={styles["deck-zone"]}>
        {(["main", "extra", "side"] as const).map((type) => (
          <DeckZone
            key={type}
            type={type}
            heading={i18n(zoneHeadings[type])}
            cards={[...snapEditDeck[type]]}
            canAdd={editDeckStore.canAdd}
            onChange={(card, source, destination, sourceIndex) => {
              editDeckStore.add(destination, card);
              if (source !== "search") {
                editDeckStore.remove(source, card, sourceIndex);
              }
            }}
            onReorder={(from, before) =>
              editDeckStore.reorder(type, from, before)
            }
            onElementMouseUp={(event) => handleMouseUp(type, event)}
            onDoubleClick={(card) => {
              if (editDeckStore.canAdd(card, type, "search").result) {
                editDeckStore.add(type, card);
              }
            }}
          />
        ))}
      </ScrollableArea>
      {/* 点击开始时再转换卡组，包含尚未保存的修改和拖动后的顺序。 */}
      <TrainingModal
        open={trainingOpen}
        onClose={() => setTrainingOpen(false)}
        getDeck={() => editingDeckToIDeck(editDeckStore)}
      />
    </div>
  );
};

const CardQuantities = ({
  card,
  loading,
}: {
  card: CardMeta;
  loading: boolean;
}) => {
  const deck = useSnapshot(editDeckStore);
  const { zone: selectedZone } = useSnapshot(selectedCard);
  const { t } = useTranslation("BuildDeck");
  const add = useAddCard();
  return ([primaryZone(card), "side"] as const).map((type) => {
    const zone = t(zoneHeadings[type]);
    const count = deck[type].filter((copy) => copy.id === card.id).length;
    return (
      <div key={type} role="group" aria-label={zone} data-tour-zone={type}>
        <span>{zone}</span>
        <Button
          data-tour={type === selectedZone ? "minus" : undefined}
          aria-label={t("RemoveFromZone", { zone })}
          disabled={!count}
          onClick={() => {
            // Undo the newest copy first, preserving the order of earlier copies.
            const index = editDeckStore[type]
              .map((copy) => copy.id)
              .lastIndexOf(card.id);
            editDeckStore.remove(type, card, index);
          }}
        >
          −
        </Button>
        <output aria-label={zone}>{count}</output>
        <Button
          type="primary"
          data-tour={
            type !== "side"
              ? editDeckStore.canAdd(card, type, "search").result
                ? "plus"
                : "limit"
              : undefined
          }
          aria-label={t("AddToZone", { zone })}
          disabled={loading}
          onClick={() => add(card, type)}
        >
          +
        </Button>
      </div>
    );
  });
};

const HigherCardDetail: React.FC<{
  onRelated?: (card: CardMeta) => void;
}> = ({ onRelated }) => {
  const { id, open } = useSnapshot(selectedCard);
  const selection = useSnapshot(banlistStore);
  const { environment, pool1103 } = selection;
  const issue = deckPoolIssue(selection);
  const { t } = useTranslation("BuildDeck");
  const historical = environment === "1103";
  const current = useMemo(
    () => (selectedCard.open ? fetchCard(selectedCard.id) : undefined),
    [open, id],
  );
  const card = historical ? pool1103?.cards.get(id) ?? current : current;
  const notice = issue
    ? t(issue)
    : card && !inDeckPool(card, selection)
    ? t("OutsidePool", { environment: environment.toUpperCase() })
    : undefined;
  return (
    <CardDetail
      open={open}
      code={id}
      onRelated={onRelated}
      override={card}
      notice={notice}
      onClose={() => (selectedCard.open = false)}
      renderFooter={(card) => <CardQuantities card={card} loading={!!issue} />}
    />
  );
};
