import {
  CloudOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  DownOutlined,
  FileAddOutlined,
  FolderOutlined,
  LockOutlined,
  MoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  StarFilled,
  StarOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import type { OverlayScrollbarsComponentRef } from "overlayscrollbars-react";
import React, { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";
import YGOProDeck from "ygopro-deck-encode";

import { uploadDeck } from "@/api";
import { DEFAULT_DECK_CASE } from "@/api/mdproDeck/schema";
import { deckStore, IDeck } from "@/stores";
import { deckLibraryStore } from "@/stores/deckLibraryStore";
import { localDeckSync, setLocalDeckSync } from "@/stores/localDeckSyncStore";
import {
  Button,
  Dropdown,
  Input,
  MenuProps,
  UploadProps,
  useFeedback,
} from "@/ui/controls";
import { Toggle } from "@/ui/Setting/Controls";
import { useRequireLogin } from "@/ui/Shared/useRequireLogin";

import { ScrollableArea, Uploader } from "../../Shared";
import {
  copyDeckToClipboard,
  downloadDeckAsYDK,
  focusAtCurrentZoom,
  genYdkText,
  portraitDeckQuery,
} from "../utils";
import styles from "./index.module.scss";

export const DeckSelect: React.FC<{
  decks: IDeck[];
  selected: string;
  selectedId?: string;
  onSelectCloud: (id: string) => void;
  onSelect: (deckName: string) => any;
  onDelete: (deckName: string) => Promise<any>;
  onDeleteCloud: (id: string) => Promise<void>;
  onDownload: (deckName: string) => any;
  onCopy: (deckName: string) => Promise<any>;
}> = ({
  decks,
  selected,
  selectedId,
  onSelectCloud,
  onSelect,
  onDelete,
  onDeleteCloud,
  onDownload,
  onCopy,
}) => {
  const { modal, message } = useFeedback();
  const requireLogin = useRequireLogin();
  const { t: i18n } = useTranslation("DeckSelect");
  // A controlled input must reflect each IME edit before React restores its value.
  const library = useSnapshot(deckLibraryStore, { sync: true });

  const sync = useSnapshot(localDeckSync.state);
  const list = useRef<OverlayScrollbarsComponentRef<"div">>(null);
  const firstLocal = useRef<HTMLDivElement>(null);
  const revealLocal = useRef(false);
  // Only an explicit expansion should move the list, never search or account restoration.
  useLayoutEffect(() => {
    if (!revealLocal.current) return;
    revealLocal.current = false;
    const row = firstLocal.current;
    if (!row) return;

    // A short phone can show the group button while the list extends below the screen.
    const viewport = list.current?.osInstance()?.elements().viewport;
    const screen = window.visualViewport;
    const screenTop = screen?.offsetTop ?? 0;
    const screenBottom = screenTop + (screen?.height ?? window.innerHeight);
    const bounds = viewport?.getBoundingClientRect();
    const top = Math.max(bounds?.top ?? screenTop, screenTop);
    const bottom = Math.min(bounds?.bottom ?? screenBottom, screenBottom);
    const rect = row.getBoundingClientRect();
    // Only scroll inside the list if it can show the whole row. Round outwards for WebKit.
    if (
      viewport &&
      bottom - top >= Math.ceil(rect.height) &&
      rect.bottom > bottom
    )
      viewport.scrollTop += Math.ceil(rect.bottom) - Math.floor(bottom);

    // The page may also need to move if the list has too little room or scroll range.
    const visible = row.getBoundingClientRect();
    if (visible.top < top || visible.bottom > bottom)
      row.scrollIntoView({ block: "center", inline: "nearest" });
  }, [library.collapsed]);

  const addLocalDeck = async (deck: IDeck) => {
    try {
      if (await deckStore.add(deck)) return true;
    } catch {
      // A failed write must not interrupt other files in the same batch.
    }
    message.error(i18n("LocalSaveFailed", { name: deck.deckName }));
    return false;
  };

  const createNewDeck = async () => {
    const deckName = new Date().toLocaleString();
    const saved = await addLocalDeck({
      deckName,
      main: [],
      extra: [],
      side: [],
    });
    if (saved) onSelect(deckName);
  };

  const showUploadModal = () => {
    const files: File[] = [];
    modal.info({
      width: 600,
      centered: true,

      content: <DeckUploader onFile={(file) => files.push(file)} />,
      okText: i18n("Upload"),
      maskClosable: true,
      onOk: async () => {
        const results = await Promise.all(
          files.map(async (file) => {
            try {
              const deck = YGOProDeck.fromYdkString(await file.text());
              if (deck.main.length + deck.extra.length + deck.side.length) {
                return addLocalDeck({
                  deckName: file.name.replace(/\.ydk$/i, ""),
                  ...deck,
                });
              }
            } catch {
              // Invalid or inaccessible files must not prevent the remaining imports.
            }
            message.error(i18n("InvalidDeckFile", { file: file.name }));
            return false;
          }),
        );

        if (results.length && results.every(Boolean))
          message.success(i18n("UploadSuccessful"));
      },
    });
  };

  const importFromClipboard = async () => {
    if (!navigator.clipboard) {
      message.error(i18n("ClipboardUnsupported"));
      return;
    }
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      message.error(i18n("UnableToReadClipboardContent"));
      return;
    }
    const deck = YGOProDeck.fromYdkString(text);
    if (!deck.main.length && !deck.extra.length && !deck.side.length) {
      message.error(i18n("InvalidDeckFormat"));
      return;
    }
    const deckName = new Date().toLocaleString();
    if (await addLocalDeck({ deckName, ...deck })) {
      message.success(i18n("ImportSuccessful", { name: deckName }));
      onSelect(deckName);
    }
  };

  const items: MenuProps["items"] = [
    {
      label: `${i18n("CreateNewDeck")}`,
      icon: <PlusOutlined />,
      onClick: createNewDeck,
    },
    {
      "data-tour": "file",
      label: `${i18n("ImportFromLocalFile")}`,
      icon: <FileAddOutlined />,
      onClick: showUploadModal,
    },
    {
      label: `${i18n("ImportFromClipboard")}`,
      icon: <CopyOutlined />,
      onClick: importFromClipboard,
    },
  ].map((_, key) => ({ ..._, key }));

  const onUploadMdDeck = async (deck: IDeck) => {
    const user = requireLogin("EditorCloud");
    if (!user) return;
    // TODO: Deck Case
    const resp = await uploadDeck({
      userId: user.id,
      token: user.token,
      deckContributor: user.username,
      deck: {
        deckName: deck.deckName,
        deckCase: DEFAULT_DECK_CASE,
        deckYdk: genYdkText(deck),
      },
    });
    if (resp.code !== 0) {
      message.error(resp.message);
    } else {
      message.success(i18n("PublishSuccess", { name: deck.deckName }));
    }
    if (deckLibraryStore.accountId === user.id)
      await deckLibraryStore.refresh();
  };

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : i18n("ActionFailed"),
      );
    }
  };
  const query = library.query.trim().toLocaleLowerCase();
  const entries = library.entries.filter((entry) =>
    entry.deckName.toLocaleLowerCase().includes(query),
  );

  return (
    <div className={styles["deck-select"]} data-testid="deck-library-sidebar">
      <div className={styles.libraryHeader}>
        <strong>{i18n("MyDecks")}</strong>
        <div className={styles.libraryActions}>
          <Button
            type="text"
            size="small"
            aria-label={i18n("RefreshCloud")}
            title={i18n("RefreshCloud")}
            icon={<ReloadOutlined />}
            loading={library.loading || library.restoring}
            onClick={() => {
              if (!requireLogin("EditorCloud")) return;
              void deckLibraryStore
                .refresh()
                .then(() => localDeckSync.request());
            }}
          />
          <Dropdown
            menu={{ items }}
            placement="bottomRight"
            trigger={["click"]}
          >
            <Button
              icon={<PlusOutlined />}
              type="text"
              size="small"
              aria-label={i18n("AddOrImport")}
              title={i18n("AddOrImport")}
              data-testid="deck-library-add"
            />
          </Dropdown>
        </div>
      </div>
      <Input
        className={styles.search}
        prefix={<SearchOutlined aria-hidden />}
        placeholder={i18n("SearchMyDecks")}
        aria-label={i18n("SearchMyDecks")}
        allowClear
        onMouseDown={focusAtCurrentZoom}
        value={library.query}
        onChange={(event) => deckLibraryStore.search(event.target.value)}
      />
      <div className={styles.libraryList}>
        <ScrollableArea
          ref={list}
          maxHeight="var(--deck-list-max-height, 100%)"
        >
          {(["cloud", "local"] as const).map((source) => {
            const group = entries.filter((entry) => entry.source === source);
            const guestCloud =
              source === "cloud" && library.accountId === undefined;
            const open =
              !guestCloud && (!!query || !library.collapsed.includes(source));
            return (
              <section key={source} data-testid={`deck-library-${source}`}>
                <button
                  type="button"
                  className={styles.groupTitle}
                  aria-expanded={guestCloud ? undefined : open}
                  aria-haspopup={guestCloud ? "dialog" : undefined}
                  title={guestCloud ? i18n("SignInForCloud") : undefined}
                  onClick={() => {
                    if (source === "cloud" && !requireLogin("EditorCloud"))
                      return;
                    revealLocal.current =
                      source === "local" &&
                      !open &&
                      window.matchMedia(portraitDeckQuery).matches;
                    deckLibraryStore.toggleGroup(source);
                  }}
                >
                  {guestCloud ? (
                    <LockOutlined aria-hidden />
                  ) : (
                    <DownOutlined aria-hidden rotate={open ? 0 : -90} />
                  )}
                  {source === "cloud" ? (
                    <CloudOutlined aria-hidden />
                  ) : (
                    <FolderOutlined aria-hidden />
                  )}
                  <span>
                    {source === "cloud"
                      ? i18n("CloudGroup")
                      : i18n("LocalGroup")}
                  </span>
                  {!guestCloud && <small>{group.length}</small>}
                </button>
                {open && (
                  <>
                    {source === "cloud" && !library.error && sync.failed && (
                      <p role="status" className={styles.status}>
                        {i18n("AutoSyncFailed")}
                      </p>
                    )}
                    {source === "cloud" && library.error && (
                      <p role="status" className={styles.status}>
                        {i18n(
                          group.length ? "LibraryCached" : "CloudLoadRetry",
                          { error: library.error },
                        )}
                      </p>
                    )}
                    {!group.length && (
                      <p className={styles.status}>
                        {library.restoring ||
                        (library.loading && source === "cloud")
                          ? i18n("Loading")
                          : query
                          ? i18n("NoMatches")
                          : source === "cloud"
                          ? i18n("NoCloudDecks")
                          : i18n("NoLocalDecks")}
                      </p>
                    )}
                    {group.map((entry, index) => {
                      const isCloud = entry.source === "cloud";
                      const active = selectedId
                        ? selectedId === entry.id
                        : !isCloud && selected === entry.deckName;
                      const pinned = library.pinned.includes(entry.id);
                      const actions: MenuProps["items"] = isCloud
                        ? [
                            {
                              key: "copy-local",
                              label: i18n("SaveLocalCopy"),
                              icon: <DownloadOutlined />,
                              onClick: () =>
                                void run(async () => {
                                  const deck = await deckLibraryStore.resolve(
                                    entry.id,
                                  );
                                  const copy =
                                    await deckLibraryStore.saveLocalCopy(deck);
                                  onSelect(copy.deckName);
                                  message.success(i18n("LocalCopySaved"));
                                }),
                            },
                            {
                              key: "download",
                              label: i18n("ExportYdk"),
                              icon: <DownloadOutlined />,
                              onClick: () =>
                                void run(async () =>
                                  downloadDeckAsYDK(
                                    await deckLibraryStore.resolve(entry.id),
                                  ),
                                ),
                            },
                            {
                              key: "copy",
                              label: i18n("CopyToClipboard"),
                              icon: <CopyOutlined />,
                              onClick: () =>
                                void run(async () => {
                                  const ok = await copyDeckToClipboard(
                                    await deckLibraryStore.resolve(entry.id),
                                  );
                                  message[ok ? "success" : "error"](
                                    ok
                                      ? i18n("CopySuccessful")
                                      : i18n("CopyFailed"),
                                  );
                                }),
                            },
                            {
                              key: "delete-cloud",
                              label: i18n("DeleteCloud"),
                              danger: true,
                              icon: <DeleteOutlined />,
                              onClick: () =>
                                modal.confirm({
                                  title: i18n("DeleteCloud"),
                                  content: (
                                    <>
                                      <p>
                                        {i18n("DeleteCloudNamed", {
                                          name: entry.deckName,
                                        })}
                                      </p>
                                      <p>{i18n("DeleteCloudWarning")}</p>
                                    </>
                                  ),
                                  okText: i18n("ConfirmDeleteCloud"),
                                  cancelText: i18n("Cancel"),
                                  okButtonProps: { danger: true },
                                  onOk: async () => {
                                    try {
                                      await onDeleteCloud(entry.id);
                                      message.success(i18n("CloudDeleted"));
                                    } catch (error) {
                                      message.error(
                                        error instanceof Error
                                          ? error.message
                                          : i18n("DeleteFailed"),
                                      );
                                      throw error;
                                    }
                                  },
                                }),
                            },
                          ]
                        : [
                            {
                              key: "copy",
                              label: i18n("CopyToClipboard"),
                              icon: <CopyOutlined />,
                              onClick: () =>
                                void run(async () => {
                                  const ok = await onCopy(entry.deckName);
                                  message[ok ? "success" : "error"](
                                    ok
                                      ? i18n("CopySuccessful")
                                      : i18n("CopyFailed"),
                                  );
                                }),
                            },
                            {
                              key: "download",
                              label: i18n("ExportYdk"),
                              icon: <DownloadOutlined />,
                              onClick: () => onDownload(entry.deckName),
                            },
                            {
                              key: "upload",
                              "data-tour": "publish",
                              label: i18n("PublishCloud"),
                              icon: <UploadOutlined />,
                              onClick: () =>
                                void run(async () => {
                                  const deck = decks.find(
                                    (item) => item.deckName === entry.deckName,
                                  );
                                  if (deck) await onUploadMdDeck(deck);
                                }),
                            },
                            {
                              key: "delete",
                              label: i18n("DeleteLocal"),
                              danger: true,
                              icon: <DeleteOutlined />,
                              onClick: () =>
                                void run(async () => {
                                  await onDelete(entry.deckName);
                                  if (active && deckStore.decks[0])
                                    onSelect(deckStore.decks[0].deckName);
                                }),
                            },
                          ];
                      return (
                        <div
                          key={entry.id}
                          ref={!isCloud && index === 0 ? firstLocal : undefined}
                          className={styles.item}
                          data-testid="deck-library-entry"
                          data-entry-id={entry.id}
                          data-selected={active}
                          data-pinned={pinned}
                        >
                          <button
                            type="button"
                            className={styles.deckName}
                            title={entry.deckName}
                            aria-label={entry.deckName}
                            aria-pressed={active}
                            onClick={() =>
                              isCloud
                                ? onSelectCloud(entry.id)
                                : onSelect(entry.deckName)
                            }
                          >
                            {library.selectingId === entry.id
                              ? i18n("LoadingDeck")
                              : entry.deckName}
                          </button>
                          <div className={styles.btns}>
                            <Button
                              type="text"
                              size="small"
                              aria-label={
                                pinned ? i18n("UnpinDeck") : i18n("PinDeck")
                              }
                              title={
                                pinned ? i18n("UnpinDeck") : i18n("PinDeck")
                              }
                              className={pinned ? styles.pinned : undefined}
                              icon={pinned ? <StarFilled /> : <StarOutlined />}
                              onClick={() =>
                                deckLibraryStore.togglePin(entry.id)
                              }
                            />
                            <Dropdown
                              menu={{ items: actions }}
                              trigger={["click"]}
                            >
                              <Button
                                type="text"
                                size="small"
                                data-tour={isCloud ? undefined : "actions"}
                                aria-label={i18n("BuildDeck:DeckActions")}
                                icon={<MoreOutlined />}
                              />
                            </Dropdown>
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
              </section>
            );
          })}
        </ScrollableArea>
      </div>
      <div className={styles.sync}>
        <Toggle
          label={i18n("AutoSyncLocal")}
          checked={sync.enabled}
          onChange={setLocalDeckSync}
        />
      </div>
    </div>
  );
};

const DeckUploader: React.FC<{ onFile: (file: File) => void }> = ({
  onFile,
}) => {
  const { t: i18n } = useTranslation("DeckSelect");
  const uploadProps: UploadProps = {
    name: "file",
    multiple: true,
    accept: ".ydk",
    beforeUpload: onFile,
  };
  return (
    <Uploader
      {...uploadProps}
      text={i18n("ClickOrDragFilesHereToUpload")}
      hint={i18n("SupportsYdkExtension")}
    />
  );
};
