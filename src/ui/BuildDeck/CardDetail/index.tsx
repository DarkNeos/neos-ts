import { ApartmentOutlined } from "@ant-design/icons";
import classNames from "classnames";
import { useMemo, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { type CardMeta, fetchCard, fetchStrings, Region } from "@/api";
import { splitPendulumDescription } from "@/api/cardText";
import {
  Attribute2StringCodeMap,
  extraCardTypes,
  isLinkMonster,
  isMonster,
  isPendulumMonster,
  Race2StringCodeMap,
  Type2StringCodeMap,
} from "@/common";
import { Button, Descriptions, type DescriptionsProps } from "@/ui/controls";
import { CardEffectText, IconFont, ScrollableArea, YgoCard } from "@/ui/Shared";

import { compactDeckQuery } from "../utils";
import matchStyles from "./index.module.scss";
import { PortraitDetail } from "./PortraitDetail";
import editorStyles from "./workbench.module.scss";

const compactScreen = window.matchMedia(compactDeckQuery);
const subscribe = (listener: () => void) => {
  compactScreen.addEventListener("change", listener);
  return () => compactScreen.removeEventListener("change", listener);
};
const isCompactScreen = () => compactScreen.matches;

export const CardDetail: React.FC<{
  code: number;
  override?: CardMeta;
  notice?: string;
  open: boolean;
  onClose?: () => void;
  onRelated?: (card: CardMeta) => void;
  portraitAction?: React.ReactNode;
  renderFooter?: (card: CardMeta) => React.ReactNode;
}> = ({
  code,
  override,
  notice,
  open,
  onClose,
  onRelated,
  portraitAction,
  renderFooter,
}) => {
  const compact = useSyncExternalStore(subscribe, isCompactScreen) && !!onClose;
  const styles = onClose ? editorStyles : matchStyles;
  const { t: i18n } = useTranslation("CardDetails");
  const card = useMemo(() => override ?? fetchCard(code), [override, code]);
  const text = card.text;
  const cardType = useMemo(
    () =>
      extraCardTypes(card?.data.type ?? 0)
        .map((t) => fetchStrings(Region.System, Type2StringCodeMap.get(t) || 0))
        .join(" / "),
    [card?.data.type],
  );
  const desc = useMemo(
    () =>
      isPendulumMonster(card?.data.type ?? 0)
        ? splitPendulumDescription(text.desc ?? "")
        : [text.desc],
    [text.desc, card?.data.type],
  );

  const items = useMemo(() => {
    const result: DescriptionsProps["items"] = [];
    if (notice) return result;
    if (card?.data.level) {
      result.push({
        key: "Level",
        label: i18n("Level"),
        children: card?.data.level,
      });
    }

    result.push({
      key: "Type",
      label: i18n("Type"),
      children: cardType,
      span: 2,
    });

    if (card?.data.attribute) {
      result.push({
        key: "Attribute",
        label: i18n("Attribute"),
        children: fetchStrings(
          Region.System,
          Attribute2StringCodeMap.get(card?.data.attribute ?? 0) || 0,
        ),
      });
    }

    if (card?.data.race) {
      result.push({
        key: "Race",
        label: i18n("Race"),
        children: fetchStrings(
          Region.System,
          Race2StringCodeMap.get(card?.data.race ?? 0) || 0,
        ),
        span: 2,
      });
    }

    if (isMonster(card?.data.type ?? 0)) {
      result.push({
        key: "Attack",
        label: i18n("Attack"),
        children: card?.data.atk,
      });

      if (!isLinkMonster(card?.data.type ?? 0)) {
        result.push({
          key: "Defence",
          label: i18n("Defence"),
          children: card?.data.def,
        });
      }

      if (card?.data.lscale) {
        result.push({
          key: "PendulumScale",
          label: i18n("PendulumScale"),
          children: (
            <>
              ← {card.data.lscale} - {card.data.rscale} →
            </>
          ),
        });
      }
    }
    return result;
  }, [card, cardType, i18n, notice]);

  // Preserve the paragraph index when a Pendulum card only has a monster effect.
  const paragraphs = desc.flatMap((paragraph, index) =>
    paragraph
      ? [
          {
            key: index,
            label:
              desc.length === 1
                ? i18n("CardEffect")
                : index === 0
                ? i18n("PendulumEffect")
                : i18n("MonsterEffect"),
            span: 3,
            children: <CardEffectText desc={paragraph} />,
          },
        ]
      : [],
  );
  const effects = notice
    ? [
        {
          key: "notice",
          label: null,
          span: 3,
          children: <span role="status">{notice}</span>,
        },
      ]
    : paragraphs;
  const artwork = (
    <a
      href={`https://ygocdb.com/card/${code}`}
      target="_blank"
      aria-label={text.name}
    >
      <YgoCard className={styles.card} code={code} />
    </a>
  );
  const title = <span data-testid="deck-card-detail-name">{text.name}</span>;
  const relatedButton = onRelated && !notice && text.name && (
    <Button
      className={editorStyles.related}
      icon={<ApartmentOutlined />}
      onClick={() => {
        if (compact) onClose?.();
        onRelated(card);
      }}
    >
      {i18n("BuildDeck:RelatedCards")}
    </Button>
  );
  const closeButton = onClose && (
    <Button
      className={styles["btn-close"]}
      icon={<IconFont type="icon-side-bar-fill" size={16} />}
      type="text"
      data-tour={open ? "detailClose" : undefined}
      aria-label={i18n("CloseDetails")}
      onClick={onClose}
    />
  );

  return (
    <div
      className={classNames(styles.detail, {
        [styles.open]: open,
        [editorStyles.compact]: compact,
        [editorStyles.inline]: compact && !!portraitAction,
      })}
      data-testid="deck-card-detail"
      data-card-code={code}
    >
      {compact ? (
        open && (
          <PortraitDetail
            key={code}
            inline={!!portraitAction}
            footer={card?.id === code && renderFooter?.(card)}
            artwork={artwork}
            title={title}
            actions={
              <>
                {relatedButton}
                {portraitAction}
                {closeButton}
              </>
            }
            fields={items}
            effects={effects}
            onClose={onClose}
          />
        )
      ) : (
        <div className={styles.container}>
          {closeButton}
          {artwork}
          <div className={styles.title}>{title}</div>
          {relatedButton}
          <ScrollableArea>
            <Descriptions items={items} />
            <Descriptions items={effects} />
          </ScrollableArea>
        </div>
      )}
    </div>
  );
};
