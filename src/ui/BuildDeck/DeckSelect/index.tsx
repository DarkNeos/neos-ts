import {
  CloudOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  DownOutlined,
  FileAddOutlined,
  FolderOutlined,
  MoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  StarFilled,
  StarOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { App, Button, Dropdown, Input, MenuProps, UploadProps } from "antd";
import type { OverlayScrollbarsComponentRef } from "overlayscrollbars-react";
import React, { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";
import YGOProDeck from "ygopro-deck-encode";

import { uploadDeck } from "@/api";
import { accountStore, deckStore, IDeck } from "@/stores";
import { deckLibraryStore } from "@/stores/deckLibraryStore";

import { ScrollableArea, Uploader } from "../../Shared";
import {
  copyDeckToClipboard,
  downloadDeckAsYDK,
  focusAtCurrentZoom,
  genYdkText,
  portraitDeckQuery,
} from "../utils";
import styles from "./index.module.scss";

const DEFAULT_DECK_CASE = 1082012;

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
  const newDeck = useRef<IDeck[]>([]);
  const { modal, message } = App.useApp();
  const { t: i18n } = useTranslation("DeckSelect");
  // A controlled input must reflect each IME edit before React restores its value.
  const library = useSnapshot(deckLibraryStore, { sync: true });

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
      row.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [library.collapsed]);

  /** 创建卡组，直接给一个命名，用户可以手动修改，无需modal打断流程 */
  const createNewDeck = async () => {
    const deckName = new Date().toLocaleString();
    await deckStore.add({
      deckName,
      main: [],
      extra: [],
      side: [],
    });
    onSelect(deckName);
  };

  const showUploadModal = () =>
    modal.info({
      width: 600,
      centered: true,
      icon: null,
      content: (
        <DeckUploader
          onLoaded={(deck) => {
            newDeck.current.push(deck);
          }}
        />
      ),
      okText: i18n("Upload"),
      maskClosable: true,
      onOk: async () => {
        const results = await Promise.all(
          newDeck.current.map((deck) => deckStore.add(deck)),
        );
        newDeck.current = [];
        if (results.length)
          results.every(Boolean)
            ? message.success(i18n("UploadSuccessful"))
            : message.error(i18n("SomeUploadsFailed"));
      },
    });

  /** 从剪贴板导入。为什么错误处理这么丑陋... */
  const importFromClipboard = () => {
    // 检查浏览器是否支持 Clipboard API
    if (navigator.clipboard) {
      // 获取剪贴板内容
      navigator.clipboard
        .readText()
        .then((text) => {
          const deck = YGOProDeck.fromYdkString(text);
          if (
            !(deck.main.length + deck.extra.length + deck.side.length === 0)
          ) {
            // YDK解析成功
            const deckName = new Date().toLocaleString();
            deckStore
              .add({
                deckName,
                ...deck,
              })
              .then((result) => {
                if (result) {
                  message.success(i18n("ImportSuccessful", { name: deckName }));
                  onSelect(deckName);
                } else {
                  message.error(i18n("InvalidDeckFormat"));
                }
              });
          } else {
            message.error(i18n("InvalidDeckFormat"));
          }
        })
        .catch(() => {
          message.error(i18n("UnableToReadClipboardContent"));
        });
    } else {
      message.error(i18n("ClipboardUnsupported"));
    }
  };

  const items: MenuProps["items"] = [
    {
      label: `${i18n("CreateNewDeck")}`,
      icon: <PlusOutlined />,
      onClick: createNewDeck,
    },
    {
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
    const user = accountStore.user;
    if (user) {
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
    } else {
      message.error(i18n("SignInToPublish"));
    }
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
            disabled={library.accountId === undefined}
            onClick={() => void deckLibraryStore.refresh()}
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
        prefix={<SearchOutlined />}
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
            const open = !!query || !library.collapsed.includes(source);
            return (
              <section key={source} data-testid={`deck-library-${source}`}>
                <button
                  type="button"
                  className={styles.groupTitle}
                  aria-expanded={open}
                  onClick={() => {
                    revealLocal.current =
                      source === "local" &&
                      !open &&
                      window.matchMedia(portraitDeckQuery).matches;
                    deckLibraryStore.toggleGroup(source);
                  }}
                >
                  <DownOutlined rotate={open ? 0 : -90} />
                  {source === "cloud" ? <CloudOutlined /> : <FolderOutlined />}
                  <span>
                    {source === "cloud"
                      ? i18n("CloudGroup")
                      : i18n("LocalGroup")}
                  </span>
                  <small>{group.length}</small>
                </button>
                {open && (
                  <>
                    {source === "cloud" && library.accountId === undefined && (
                      <p className={styles.status}>{i18n("SignInForCloud")}</p>
                    )}
                    {source === "cloud" && library.error && (
                      <p role="status" className={styles.status}>
                        {i18n(
                          group.length ? "LibraryCached" : "CloudLoadRetry",
                          { error: library.error },
                        )}
                      </p>
                    )}
                    {!group.length &&
                      (source === "local" ||
                        library.accountId !== undefined) && (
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
                              label: i18n("PublishCloud"),
                              icon: <UploadOutlined />,
                              onClick: () =>
                                void run(async () => {
                                  const deck = decks.find(
                                    (item) => item.deckName === entry.deckName,
                                  );
                                  if (deck) {
                                    await onUploadMdDeck(deck);
                                    await deckLibraryStore.refresh();
                                  }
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
    </div>
  );
};

const DeckUploader: React.FC<{ onLoaded: (deck: IDeck) => void }> = ({
  onLoaded,
}) => {
  const [uploadState, setUploadState] = useState("");
  const { message } = App.useApp();
  const { t: i18n } = useTranslation("DeckSelect");
  const uploadProps: UploadProps = {
    name: "file",
    multiple: true,
    onChange(info) {
      if (uploadState !== "ERROR") {
        info.file.status = "done";
      }
    },
    accept: ".ydk",
    beforeUpload(file, _) {
      console.log({ file });
      const reader = new FileReader();
      reader.readAsText(file);
      reader.onload = (e) => {
        const ydk = e.target?.result as string;
        const deck = YGOProDeck.fromYdkString(ydk);

        if (!(deck.main.length + deck.extra.length + deck.side.length === 0)) {
          // YDK解析成功
          onLoaded({ deckName: file.name.replace(/\.ydk/g, ""), ...deck });
        } else {
          message.error(i18n("InvalidDeckFile", { file: file.name }));
          setUploadState("ERROR");
        }
      };
    },
  };

  return (
    <Uploader
      {...uploadProps}
      text={i18n("ClickOrDragFilesHereToUpload")}
      hint={i18n("SupportsYdkExtension")}
    />
  );
};
