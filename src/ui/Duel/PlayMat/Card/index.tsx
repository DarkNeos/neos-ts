import { animated, to, useSpring } from "@react-spring/web";
import classnames from "classnames";
import React, {
  type CSSProperties,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { proxy, useSnapshot } from "valtio";

import { getCardImgUrl, ygopro } from "@/api";
import { isExtraDeckCard } from "@/common";
import { getUIContainer } from "@/container/compat";
import { eventbus, Task } from "@/infra";
import { duelAnimation, presentationDuration } from "@/infra/duelAnimation";
import { isRebuilding } from "@/infra/replayPresentation";
import {
  cardStore,
  CardType,
  InteractType,
  isCardDisabled,
  matStore,
} from "@/stores";
import { appearanceStore, sleeveUrl } from "@/stores/appearanceStore";
import { fieldInteraction } from "@/stores/fieldCards";
import { fieldInspection } from "@/stores/fieldInspection";
import { settingStore } from "@/stores/settingStore";
import { Dropdown, type MenuProps } from "@/ui/controls";
import { showCardModal as displayCardModal } from "@/ui/Duel/Message/CardModal";
import i18next from "@/ui/I18N/resources";
import { YgoCard } from "@/ui/Shared";

import { displayCardListModal } from "../../Message";
import { interactTypeToIcon, interactTypeToString } from "../../utils";
import { CardChainMarkers } from "../ChainCards";
import { matConfig } from "../css";
import { fieldPoint } from "../fieldGeometry";
import { describeLocation } from "../FieldSelection/location";
import { useDestructionEffect } from "./DestructionEffect";
import { FieldCardInfo } from "./FieldCardInfo";
import { LinkArrows } from "./FieldSigns";
import styles from "./index.module.scss";
import {
  attack,
  type AttackOptions,
  confirm,
  type ConfirmOptions,
  focus,
  type FocusOptions,
  hit,
  type HitOptions,
  move,
  type MoveOptions,
  shuffle,
  type ShuffleOptions,
} from "./springs";
import { deckShuffleX } from "./springs/deckShuffle";
import type { SpringApiProps } from "./springs/types";

const { DECK, HAND, GRAVE, REMOVED, EXTRA, MZONE, SZONE, TZONE } =
  ygopro.CardZone;
const CARD_HEIGHT = matConfig.DECK_CARD_HEIGHT;
const mountedCards = new Set<string>();
// Covered pile surfaces have no click target until exposed or animated.
const inactiveField = proxy({ click: undefined });

interface CardProps {
  card: CardType;
  placeImmediately: boolean;
  extraStackIndex?: number;
  relationActive: boolean;
  visible: boolean;
}

export const Card: React.FC<CardProps> = React.memo((props) => {
  const { card, extraStackIndex, relationActive, visible } = props;
  const container = getUIContainer();
  // 清空场地后，组件卸载前仍可能重绘，使用传入的卡片引用完成订阅清理。
  const snap = useSnapshot(card);
  const appearance = useSnapshot(appearanceStore);
  useSnapshot(settingStore.animation);
  const mat = useSnapshot(matStore);
  mat.selfType;
  const sleeveSide = matStore.isMe(snap.sleeveOwner ?? snap.location.controller)
    ? "me"
    : "op";
  const sleeveDeck =
    snap.sleeveType === "extra" || isExtraDeckCard(snap.meta.data.type ?? 0)
      ? "Extra"
      : "Main";
  const backSrc = sleeveUrl(appearance[`${sleeveSide}${sleeveDeck}`]);
  const backSrcRef = useRef(backSrc);
  backSrcRef.current = backSrc;
  const destruction = useDestructionEffect();
  const [presenting, setPresenting] = useState(false);
  const showDetails = visible || presenting;
  const fieldClick = useSnapshot(
    showDetails ? fieldInteraction : inactiveField,
  ).click;
  const selecting = !!fieldClick;
  const [attacking, setAttacking] = useState(false);

  const [spring, api] = useSpring<SpringApiProps>(
    () =>
      ({
        x: 0,
        y: 0,
        z: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        zIndex: 0,
        height: 0,
        focusScale: 1,
        focusDisplay: "none",
        focusOpacity: 1,
        deckCut: 0,
        subZ: 0,
        opacity: 1,
      }) satisfies SpringApiProps,
  );

  const [hitSpring, hitApi] = useSpring(() => ({ x: 0, y: 0 }));

  // 每张卡都需要移动到初始位置
  useLayoutEffect(() => {
    addToAnimation(
      () => move({ card, api, options: { immediate: props.placeImmediately } }),
      false,
    );
  }, []);

  const [classFocus, setClassFocus] = useState(false);
  const outsideSequence =
    [GRAVE, REMOVED].includes(snap.location.zone) && !snap.location.is_overlay
      ? snap.location.sequence
      : undefined;
  // 其他卡进出时只更新叠放层级，发动展示结束后再恢复正常顺序。
  useEffect(() => {
    if (outsideSequence !== undefined && !classFocus)
      api.set({ zIndex: outsideSequence });
  }, [api, outsideSequence, classFocus]);

  const [glowing, setGrowing] = useState(false);
  const [confirmation, setConfirmation] = useState<ConfirmOptions>();
  const confirming = !!confirmation;
  const [shuffling, setShuffling] = useState(false);
  const [overlayAnimation, setOverlayAnimation] =
    useState<MoveOptions["overlayAnimation"]>();

  const stackIndex =
    snap.location.zone === DECK && !snap.location.is_overlay
      ? snap.location.sequence
      : extraStackIndex;
  // 卡片进出牌堆后直接同步剩余卡的层级，正在演出的卡片在结束后恢复。
  useEffect(() => {
    if (
      stackIndex !== undefined &&
      !presenting &&
      !classFocus &&
      !confirming &&
      !shuffling
    )
      api.set({ z: stackIndex, zIndex: stackIndex });
  }, [api, stackIndex, presenting, classFocus, confirming, shuffling]);

  // >>> 动画 >>>
  /** 动画序列的promise */
  const animationQueue = useRef(new Promise<void>((rs) => rs()));

  const addToAnimation = (p: () => Promise<void>, present = true) => {
    const animation = animationQueue.current.then(async () => {
      if (present) setPresenting(true);
      try {
        await p();
      } finally {
        if (present) setPresenting(false);
      }
    });
    animationQueue.current = animation;
    return animation;
  };

  const register = <T extends any[]>(
    task: Task,
    fn: (...args: T) => Promise<unknown>,
  ) => {
    return eventbus.register(task, async (uuid, ...rest: T) => {
      if (uuid === card.uuid) {
        await fn(...rest);
        return true;
      } else return false;
    });
  };

  useLayoutEffect(() => {
    mountedCards.add(card.uuid);
    const activeAnimations = new Set<AbortController>();
    const unregister = [
      register(Task.Move, async (options?: MoveOptions) => {
        await addToAnimation(async () => {
          setOverlayAnimation(options?.overlayAnimation);
          try {
            await destruction.play(card, api, options, backSrcRef.current, () =>
              move({ card, api, options }),
            );
          } finally {
            setOverlayAnimation(undefined);
          }
        });
      }),
      register(Task.Focus, async (options?: FocusOptions) => {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        activeAnimations.add(controller);
        options?.signal?.addEventListener("abort", cancel, { once: true });
        if (options?.signal?.aborted) cancel();
        // 发动展示进入公共动画队列；结束或中断后释放临时置顶状态。
        try {
          await addToAnimation(async () => {
            if (controller.signal.aborted) return;
            setClassFocus(true);
            try {
              await focus({
                card,
                api,
                options: { ...options, signal: controller.signal },
              });
            } finally {
              setClassFocus(false);
            }
          });
        } finally {
          options?.signal?.removeEventListener("abort", cancel);
          activeAnimations.delete(controller);
        }
      }),
      register(Task.Confirm, async (options?: ConfirmOptions) => {
        await addToAnimation(async () => {
          if (options?.signal?.aborted) return;
          setConfirmation(options ?? {});
          try {
            await confirm({ card, api, options });
          } finally {
            setConfirmation(undefined);
          }
        });
      }),
      register(Task.Attack, async (options: AttackOptions) => {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        activeAnimations.add(controller);
        options.signal?.addEventListener("abort", cancel, { once: true });
        if (options.signal?.aborted) cancel();
        try {
          await addToAnimation(async () => {
            if (controller.signal.aborted) return;
            setAttacking(true);
            try {
              await attack({
                card,
                api,
                options: { ...options, signal: controller.signal },
              });
            } finally {
              setAttacking(false);
            }
          });
        } finally {
          options.signal?.removeEventListener("abort", cancel);
          activeAnimations.delete(controller);
        }
      }),
      register(Task.Hit, async (options: HitOptions) => {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        activeAnimations.add(controller);
        options.signal?.addEventListener("abort", cancel, { once: true });
        if (options.signal?.aborted) cancel();
        try {
          await addToAnimation(
            () =>
              hit({
                card,
                api: hitApi,
                options: { ...options, signal: controller.signal },
              }),
            false,
          );
        } finally {
          options.signal?.removeEventListener("abort", cancel);
          activeAnimations.delete(controller);
        }
      }),
      register(Task.Shuffle, async (options?: ShuffleOptions) => {
        await addToAnimation(async () => {
          if (options?.signal?.aborted) return;
          setShuffling(true);
          try {
            await shuffle({ card, api, options });
          } finally {
            setShuffling(false);
          }
        });
      }),
    ];
    return () => {
      mountedCards.delete(card.uuid);
      activeAnimations.forEach((controller) => controller.abort());
      unregister.forEach((remove) => remove());
    };
  }, []);

  // <<< 动画 <<<

  // >>> 效果 >>>
  const idleInteractivities = snap.idleInteractivities;
  useEffect(() => {
    setGrowing(
      !!idleInteractivities.length &&
        [MZONE, SZONE, HAND, TZONE].includes(card.location.zone),
    );
  }, [idleInteractivities]);

  const [dropdownMenu, setDropdownMenu] = useState({
    items: [] as DropdownItem[],
  });

  // 是否禁用下拉菜单
  const [dropdownMenuDisabled, setDropdownMenuDisabled] = useState(false);

  // 发动效果
  // 1. 下拉菜单里面选择[召唤 / 特殊召唤 /.../效果发动]
  // 2. 如果是非效果发动，那么直接选择哪张卡(单张卡直接选择那张)
  // 3. 如果是效果发动，那么选择哪张卡，然后选择效果
  const handleDropdownMenu = (cards: CardType[]) => {
    const choices = container.context.matStore.activeActions.options(cards);
    setDropdownMenuDisabled(!choices.length);
    setDropdownMenu({
      items: choices.map((choice, key) => ({
        key,
        "data-testid": `duel-action-${InteractType[
          choice.interactType
        ].toLowerCase()}`,
        "data-action-type": InteractType[choice.interactType],
        "data-action-card-count": choice.cards.length,
        "data-action-response": choice.response,
        "data-action-response-source": choice.responseSource,
        label: interactTypeToString(choice.interactType),
        icon: interactTypeToIcon(choice.interactType),
        onClick: () => {
          void choice.choose();
        },
      })),
    });
  };

  const onClick = () => {
    // A new question may own this same slot before React renders it.
    if (fieldClick !== fieldInteraction.click) return;
    fieldInspection.pinned = card.uuid;
    const { zone, controller } = card.location;
    const inspectZone = () =>
      displayCardListModal({ isZone: true, zone, controller });
    if (fieldClick) {
      // The Extra Deck is a pile, never an individual field target.
      if (
        zone === EXTRA &&
        matStore.isMe(controller) &&
        document.documentElement.hasAttribute("data-duel-desktop")
      )
        return inspectZone();
      return fieldClick(card, displayCardModal);
    }
    const onCardClick = (card: CardType) => {
      // 中央弹窗展示选中卡牌信息
      // TODO: 同一张卡片，是否重复点击会关闭CardModal？
      displayCardModal(card);
      handleDropdownMenu([card]);

      // 侧边栏展示超量素材信息
      const overlayMaterials = cardStore.findOverlay(
        card.location.zone,
        card.location.controller,
        card.location.sequence,
      );
      if (overlayMaterials.length > 0) {
        displayCardListModal({
          isZone: false,
          monster: card,
        });
      }
    };

    if ([MZONE, SZONE, HAND].includes(zone)) {
      onCardClick(card);
    } else if ([EXTRA, GRAVE, REMOVED].includes(zone)) {
      inspectZone();
      handleDropdownMenu(cardStore.at(zone, controller));
    }
  };
  // <<< 效果 <<<

  const location = snap.location;
  const knownHand = location.zone === HAND && snap.code > 0;
  // 静止手牌的朝向由卡号决定。抽牌前后层级可能相同，不能依赖弹簧刷新。
  const restingHand =
    location.zone === HAND && !confirming && !classFocus && !shuffling;
  const previewSetCard =
    location.zone === SZONE &&
    !location.is_overlay &&
    [
      ygopro.CardPosition.FACEDOWN,
      ygopro.CardPosition.FACEDOWN_ATTACK,
      ygopro.CardPosition.FACEDOWN_DEFENSE,
    ].includes(location.position!) &&
    snap.code > 0 &&
    !confirming &&
    !classFocus &&
    !shuffling;
  const disabled = isCardDisabled(snap as CardType);
  const idleActions = snap.idleInteractivities
    .map(({ interactType }) => InteractType[interactType])
    .join(" ");
  const idleActionResponses = snap.idleInteractivities
    .map(
      ({ interactType, response }) =>
        `${InteractType[interactType]}:${response}`,
    )
    .join(" ");
  const idleActionSources = snap.idleInteractivities
    .map(
      ({ interactType, responseSource }) =>
        `${InteractType[interactType]}:${responseSource ?? "idle"}`,
    )
    .join(" ");
  const attackInteractivity = snap.idleInteractivities.find(
    ({ interactType }) => interactType === InteractType.ATTACK,
  );
  const fieldButton =
    selecting && (snap.selectInfo.selectable || snap.selectInfo.selected);
  const showStack =
    !showDetails &&
    !location.is_overlay &&
    [DECK, EXTRA, GRAVE, REMOVED].includes(location.zone);
  const stackCode = snap.code === 0 ? snap.meta.id : snap.code;
  const stackShowsBack =
    stackCode === 0 ||
    (![
      ygopro.CardPosition.FACEUP,
      ygopro.CardPosition.FACEUP_ATTACK,
      ygopro.CardPosition.FACEUP_DEFENSE,
    ].includes(location.position) &&
      !(showStack && location.zone === DECK && mat.deckReserved));

  return (
    <>
      <animated.div
        data-testid="duel-card"
        role={fieldButton ? "button" : undefined}
        tabIndex={fieldButton ? 0 : undefined}
        aria-label={
          fieldButton
            ? [
                describeLocation(location),
                snap.meta.text.name || i18next.t("Duel:UnknownCard"),
              ].join(" · ")
            : undefined
        }
        aria-pressed={fieldButton ? snap.selectInfo.selected : undefined}
        onKeyDown={(event) => {
          if (fieldButton && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            onClick();
          }
        }}
        data-card-uuid={snap.uuid}
        data-card-code={snap.code}
        data-card-controller={location.controller}
        data-card-zone={ygopro.CardZone[location.zone]}
        data-card-zone-value={location.zone}
        data-card-sequence={location.sequence}
        data-card-position={ygopro.CardPosition[location.position]}
        data-card-position-value={location.position}
        data-card-is-overlay={location.is_overlay}
        data-card-overlay-animation={overlayAnimation ?? "none"}
        data-card-confirming={confirming}
        data-card-focusing={classFocus}
        data-card-shuffling={shuffling}
        data-card-attacking={attacking}
        data-card-details-visible={showDetails}
        data-card-overlay-sequence={location.overlay_sequence}
        data-card-is-token={snap.isToken}
        data-card-status={snap.status}
        data-card-selectable={snap.selectInfo.selectable}
        data-card-selected={snap.selectInfo.selected}
        data-card-undoable={
          selecting &&
          snap.selectInfo.selected &&
          snap.selectInfo.response !== undefined
        }
        data-card-targeted={snap.targeted}
        data-card-disabled={disabled}
        data-relation-active={relationActive}
        data-card-idle-actions={idleActions}
        data-card-idle-responses={idleActionResponses}
        data-card-idle-response-sources={idleActionSources}
        data-card-attack-directable={attackInteractivity?.directAttackAble}
        className={classnames(styles["mat-card"], {
          /* 有可操作选项或者已被选中*/
          [styles.glowing]: glowing || snap.selectInfo.selected,
          [styles.shining]: snap.selectInfo.selectable, // 可以被选中
          [styles["confirm-opponent"]]:
            !container.context.matStore.isMe(location.controller) &&
            ((location.zone === HAND &&
              (confirming || classFocus || knownHand)) ||
              !!confirmation?.spread),
        })}
        style={
          {
            transform: to(
              [
                spring.x,
                spring.y,
                spring.rx,
                spring.rz,
                spring.height,
                hitSpring.x,
                hitSpring.y,
                spring.deckCut,
              ],
              (x, y, rx, rz, height, hitX, hitY, cut) => {
                if (cut > 0 && cut < 1) {
                  x += deckShuffleX(cut, location.sequence, y, height);
                }
                return `translate(${x + hitX}px, ${
                  y + hitY
                }px) rotateX(${rx}deg) rotateZ(${rz}deg) scale(${
                  height / CARD_HEIGHT
                })`;
              },
            ),
            zIndex: spring.zIndex,
            opacity: spring.opacity,
            visibility:
              destruction.hidden ||
              (!showDetails && !showStack) ||
              (location.is_overlay && !overlayAnimation)
                ? "hidden"
                : "visible",
            pointerEvents:
              showStack || location.is_overlay ? "none" : undefined,
          } as any as CSSProperties
        }
        onClick={onClick}
        onMouseEnter={() => {
          fieldInspection.hovered = card.uuid;
        }}
        onMouseLeave={() => {
          if (fieldInspection.hovered === card.uuid)
            fieldInspection.hovered = null;
        }}
      >
        {showStack && (
          <animated.img
            data-testid="duel-stack-surface"
            className={styles["stack-surface"]}
            src={stackShowsBack ? backSrc : getCardImgUrl(stackCode)}
            alt=""
            aria-hidden
            draggable={false}
            decoding="async"
            style={{
              transform: to(
                [spring.z, spring.subZ],
                (z, subZ) =>
                  `translateZ(${z + Math.min(subZ, 100 - subZ) * 4 + 0.1}px)`,
              ),
              objectFit: stackShowsBack ? "fill" : "contain",
            }}
            onError={(event) => {
              const defaultBack = getCardImgUrl(0, true);
              if (
                backSrc !== defaultBack &&
                event.currentTarget.getAttribute("src") === backSrc
              )
                event.currentTarget.src = defaultBack;
            }}
          />
        )}
        {showDetails && (
          <>
            <animated.div
              className={styles.focus}
              style={{
                transform: spring.focusScale.to((scale) => `scale(${scale})`),
                display: spring.focusDisplay,
                opacity: spring.focusOpacity,
              }}
            />
            <Dropdown
              disabled={selecting}
              menu={dropdownMenu}
              placement="top"
              overlayClassName={classnames(styles.dropdown, {
                [styles["dropdown-disabled"]]: dropdownMenuDisabled,
              })}
              arrow
              trigger={["click"]}
            >
              <animated.div
                className={classnames(styles["img-wrap"], {
                  [styles.focusing]: classFocus,
                })}
                style={
                  {
                    "--card-depth": to(
                      [spring.z, spring.subZ],
                      (z, subZ) =>
                        `${z + Math.min(subZ, 100 - subZ) * 4 + 0.1}px`,
                    ),
                    "--card-rotation": spring.ry.to(
                      (ry) => `rotateY(${ry}deg)`,
                    ),
                    "--hand-rotation": restingHand
                      ? knownHand
                        ? "rotateY(0deg)"
                        : "rotateY(180deg)"
                      : undefined,
                    "--focus-duration": `${presentationDuration(
                      duelAnimation.reveal.enter +
                        duelAnimation.reveal.hold +
                        duelAnimation.reveal.leave,
                    )}ms`,
                  } as CSSProperties
                }
              >
                <YgoCard
                  className={styles.cover}
                  code={snap.code === 0 ? snap.meta.id : snap.code}
                  disabled={disabled}
                  backSrc={backSrc}
                />
                <YgoCard className={styles.back} isBack backSrc={backSrc} />
                {previewSetCard && (
                  <div
                    className={styles["set-preview"]}
                    data-testid="duel-set-card-preview"
                    data-card-code={snap.code}
                    aria-hidden
                  >
                    <YgoCard code={snap.code} />
                  </div>
                )}
              </animated.div>
            </Dropdown>
            <animated.div
              className={styles["chain-markers"]}
              style={{
                transform: to(
                  [spring.rz, spring.z, spring.subZ],
                  (rz, z, subZ) =>
                    `translate(-50%, -50%) translateZ(${
                      z + Math.min(subZ, 100 - subZ) * 4 + 4
                    }px) rotateZ(${-rz}deg)`,
                ),
              }}
            >
              <CardChainMarkers card={snap as CardType} focusing={classFocus} />
            </animated.div>
            <LinkArrows card={snap as CardType} />
            <animated.div
              className={styles["field-info-anchor"]}
              style={{
                transform: to(
                  [spring.rz, spring.height],
                  (rz, height) =>
                    `translate(-50%, -50%) rotateZ(${-rz}deg) scale(${
                      CARD_HEIGHT / Math.max(height, 1)
                    }) translateZ(2px)`,
                ),
              }}
            >
              <FieldCardInfo card={snap as CardType} />
            </animated.div>
            {snap.targeted ? <div className={styles.streamer} /> : <></>}
          </>
        )}
      </animated.div>
      {destruction.effect}
    </>
  );
});

// >>> 下拉菜单：点击动作 >>>
type DropdownItem = NonNullable<MenuProps["items"]>[number] & {
  onClick: () => void;
  "data-testid"?: string;
  "data-action-type"?: string;
};

// <<< 下拉菜单 <<<

const call =
  <Options,>(task: Task) =>
  (uuid: string, options?: Options extends undefined ? never : Options) =>
    // 未挂载时没有监听者能发出结束事件。挂载时会按最新位置摆牌。
    mountedCards.has(uuid)
      ? eventbus.call(task, uuid, options)
      : Promise.resolve();

export const callCardMove = call<MoveOptions>(Task.Move);
export const callCardFocus = call<FocusOptions>(Task.Focus);
export const callCardConfirm = call<ConfirmOptions>(Task.Confirm);
export const callCardShuffle = (uuid: string, options: ShuffleOptions = {}) => {
  if (options.signal?.aborted) return Promise.resolve();
  if (isRebuilding() || !mountedCards.has(uuid)) {
    options.onCovered?.();
    return Promise.resolve();
  }
  return eventbus.callWithSignal(Task.Shuffle, options.signal, uuid, options);
};
export const callSetCardShuffle = (hosts: CardType[], signal: AbortSignal) => {
  const slots = hosts.map(({ location }) => fieldPoint(location));
  return Promise.all(
    hosts.map(({ uuid }, index) =>
      hosts.length < 2
        ? callCardMove(uuid)
        : callCardShuffle(uuid, { signal, setCard: { slots, index } }),
    ),
  );
};
export const callCardAttack = (uuid: string, options: AttackOptions) =>
  mountedCards.has(uuid)
    ? eventbus.callWithSignal(Task.Attack, options.signal, uuid, options)
    : Promise.resolve();
export const callCardHit = (uuid: string, options: HitOptions) =>
  mountedCards.has(uuid)
    ? eventbus.callWithSignal(Task.Hit, options.signal, uuid, options)
    : Promise.resolve();
