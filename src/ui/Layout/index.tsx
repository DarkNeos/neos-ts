import {
  DatabaseFilled,
  FullscreenOutlined,
  LoginOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuOutlined,
  MenuUnfoldOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
  SettingFilled,
  TeamOutlined,
  UserOutlined,
} from "@ant-design/icons";
import classNames from "classnames";
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type LoaderFunction,
  NavLink,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { useSnapshot } from "valtio";

import {
  CookieKeys,
  getSSOSignInUrl,
  getSSOSignOutUrl,
  removeCookie,
} from "@/api";
import { useConfig } from "@/config";
import { useAdaptiveViewportScale } from "@/hook";
import { useLobbyMotion } from "@/hook/useLobbyMotion";
import { DUEL_DESIGN_HEIGHT } from "@/hook/viewportScale";
import { routeCategory } from "@/infra/diagnostics/cases";
import { accountStore, initStore } from "@/stores";
import { deckLibraryStore } from "@/stores/deckLibraryStore";
import { mdproDeckStore } from "@/stores/mdproDeckStore";
import { Avatar, Button, Dropdown } from "@/ui/controls";
import { PageDiagnostics, RecentDiagnostics } from "@/ui/Shared/Diagnostics";

import { setCssProperties } from "../Duel/PlayMat/css";
import { SettingDialog } from "../Setting";
import { ConnectionStatus } from "../Shared/ConnectionStatus";
import { HomeScreenGuide, useHomeScreenGuide } from "./HomeScreenGuide";
import styles from "./index.module.scss";
import { RailGlyph } from "./RailGlyph";
import { ENTRANCE_HOLD_MS, isLobbyPage, useRouteVeil } from "./routeVeil";
import { getLoginStatus, handleSSOLogin, initializeApp } from "./utils";

const NeosConfig = useConfig();
const DEFAULT_VIEWPORT_SCALE = { designWidth: 1000, designHeight: 620 };
const DUEL_VIEWPORT_SCALE = {
  designWidth: 1000,
  designHeight: DUEL_DESIGN_HEIGHT,
  duel: true,
};

export const loader: LoaderFunction = async () => {
  getLoginStatus();
  void initializeApp().catch(() => undefined);
  mdproDeckStore.setAccount(accountStore.user);
  void mdproDeckStore.load();

  // set some styles
  setCssProperties();

  return null;
};

const HeaderBtn: React.FC<
  React.PropsWithChildren<{ to: string; disabled?: boolean }>
> = ({ to, children, disabled = false }) => {
  const Element = disabled ? "div" : NavLink;
  return (
    <Element
      to={disabled ? "/" : to}
      className={classNames(styles.link, { [styles.disabled]: disabled })}
    >
      {children}
    </Element>
  );
};

const ShutterEmblem = () => (
  <>
    <i className={styles.veilTrace} />
    <div className={styles.veilMark}>
      <img src={`${NeosConfig.assetsPath}/neos-emblem.svg`} alt="" />
    </div>
  </>
);

let entranceShown = false;

export const Component = () => {
  const { t: i18n } = useTranslation("Header");

  // 捕获SSO登录
  const routerLocation = useLocation();
  useEffect(() => {
    routerLocation.search && handleSSOLogin(routerLocation.search);
  }, [routerLocation.search]);

  // 根据是否登录，显示内容
  const { user } = useSnapshot(accountStore);
  const logined = Boolean(user);
  useEffect(() => {
    void deckLibraryStore.setAccount(user);
  }, [user]);

  const { pathname } = routerLocation;
  const navigate = useNavigate();
  const [compact, setCompact] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  useEffect(() => setAccountOpen(false), [pathname]);
  const routes = [
    {
      to: "/",
      label: i18n("HomePage"),
      icon: <RailGlyph route="/" />,
      disabled: false,
    },
    {
      to: "/match",
      label: i18n("Match"),
      icon: <RailGlyph route="/match" />,
      disabled: !logined,
    },
    {
      to: "/build",
      label: i18n("DeckBuilding"),
      icon: <RailGlyph route="/build" />,
      disabled: !logined,
    },
  ];
  const lobbyPage = isLobbyPage(pathname);
  const motion = useLobbyMotion();
  const [entrance, setEntrance] = useState(
    () => !entranceShown && lobbyPage && motion,
  );
  const entranceVisible = entrance && lobbyPage && motion;

  const {
    outlet,
    outletSection,
    locationKey,
    phase,
    onTransitionEnd,
    revealBase,
    closeMs,
    openMs,
  } = useRouteVeil(pathname, routerLocation.key, entranceVisible, motion);
  const transitioning = phase !== "idle";
  useEffect(() => {
    entranceShown = true;
    if (!entranceVisible || transitioning) {
      setEntrance(false);
      return;
    }
    const timeout = window.setTimeout(
      () => setEntrance(false),
      ENTRANCE_HOLD_MS + openMs,
    );
    return () => window.clearTimeout(timeout);
  }, [entranceVisible, transitioning, openMs]);
  useAdaptiveViewportScale(
    /^\/duel\/?$/.test(pathname) ? DUEL_VIEWPORT_SCALE : DEFAULT_VIEWPORT_SCALE,
  );
  const pathnamesHideHeader = ["/waitroom", "/duel", "/duel/", "/side"];
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const callbackUrl = `${location.origin}/match/`;
  const onLogin = () => location.replace(getSSOSignInUrl(callbackUrl));
  const onLogout = () => {
    removeCookie(CookieKeys.USER);
    accountStore.logout();
    // 跳转SSO登出
    location.replace(getSSOSignOutUrl(callbackUrl));
  };

  const showSettings = () => {
    setAccountOpen(false);
    setSettingsOpen(true);
  };
  const guide = useHomeScreenGuide(pathname);
  const toggleFullscreen = () => {
    if (guide.available) {
      guide.setOpen(true);
    } else if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void document.documentElement.requestFullscreen?.();
    }
  };
  const { errorDismissed } = useSnapshot(initStore);
  const accountItems = [
    ...(errorDismissed
      ? [
          {
            key: "reload-resources",
            icon: <ReloadOutlined />,
            label: i18n("Match:ReloadResources"),
            onClick: () => void initializeApp().catch(() => undefined),
          },
        ]
      : []),
    {
      key: "feedback",
      icon: <QuestionCircleOutlined />,
      label: i18n("Diagnostics:Help"),
      children: [
        {
          key: "recent-diagnostics",
          label: i18n("Diagnostics:Recent"),
          onClick: () => setFeedbackOpen(true),
        },
      ],
    },
    {
      key: "profile",
      icon: <UserOutlined />,
      label: (
        <a href={NeosConfig.profileUrl} target="_blank" rel="noreferrer">
          {i18n("PersonalCenter")}
        </a>
      ),
    },
    {
      key: "community",
      icon: <TeamOutlined />,
      label: (
        <a href="https://ygobbs.com" target="_blank" rel="noreferrer">
          {i18n("MyCardCommunity")}
        </a>
      ),
    },
    {
      key: "database",
      icon: <DatabaseFilled />,
      label: (
        <a
          href="https://mycard.moe/ygopro/arena/#/"
          target="_blank"
          rel="noreferrer"
        >
          {i18n("DuelDatabase")}
        </a>
      ),
    },
    {
      key: "settings",
      icon: <SettingFilled />,
      label: i18n("SystemSettings"),
      onClick: showSettings,
    },
    {
      key: "fullscreen",
      icon: <FullscreenOutlined />,
      label: i18n("Fullscreen"),
      onClick: toggleFullscreen,
    },
    {
      key: "session",
      icon: logined ? <LogoutOutlined /> : <LoginOutlined />,
      label: i18n(logined ? "LogOut" : "Login"),
      danger: logined,
      onClick: logined ? onLogout : onLogin,
    },
  ];

  return (
    <>
      {entranceVisible && !transitioning && (
        <div
          className={styles.entrance}
          aria-hidden="true"
          data-testid="site-entrance"
          style={
            {
              "--entrance-hold": `${ENTRANCE_HOLD_MS}ms`,
              "--veil-open": `${openMs}ms`,
            } as React.CSSProperties
          }
        >
          <ShutterEmblem />
        </div>
      )}
      {!pathnamesHideHeader.includes(pathname) && (
        <nav
          className={styles.lobbyNav}
          data-compact={compact}
          onPointerLeave={() => setCompact(false)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setCompact(false);
          }}
          data-account-open={accountOpen}
        >
          <a
            href="https://github.com/DarkNeos/neos-ts"
            title={i18n("Brand")}
            className={styles.brand}
          >
            <picture>
              <source
                media="(max-width: 767px)"
                srcSet={`${NeosConfig.assetsPath}/neos-logo.svg`}
              />
              <img
                src={`${NeosConfig.assetsPath}/neos-emblem.svg`}
                alt={i18n("Brand")}
              />
            </picture>
          </a>
          <div className={styles.routes}>
            {routes.map(({ to, label, icon, disabled }) => (
              <HeaderBtn key={to} to={to} disabled={disabled}>
                <span className={styles.routeIcon} aria-hidden="true">
                  {icon}
                </span>
                <span className={styles.routeName}>{label}</span>
              </HeaderBtn>
            ))}
          </div>
          <div className={styles.spacer} />
          {guide.available && (
            <button
              type="button"
              className={styles.mobileFullscreen}
              onClick={toggleFullscreen}
              aria-haspopup="dialog"
            >
              <FullscreenOutlined aria-hidden />
              {i18n("Fullscreen")}
            </button>
          )}
          <div className={styles.utilities}>
            <Dropdown
              trigger={["hover", "click"]}
              open={accountOpen && !settingsOpen}
              onOpenChange={(open) => setAccountOpen(open && !settingsOpen)}
              overlayClassName={styles.menuPopup}
              overlayStyle={{ zIndex: 20 }}
              menu={{
                items: accountItems,
                onClick: () => setAccountOpen(false),
              }}
            >
              <button
                type="button"
                className={styles.utility}
                aria-label={i18n("AccountMenu")}
                aria-haspopup="menu"
                aria-expanded={accountOpen}
              >
                <NeosAvatar />
                <span className={styles.routeName}>
                  {user?.username || i18n("AccountMenu")}
                </span>
              </button>
            </Dropdown>
            <button
              type="button"
              className={styles.utility}
              onClick={showSettings}
              aria-label={i18n("SystemSettings")}
            >
              <SettingFilled aria-hidden />
              <span className={styles.routeName}>{i18n("SystemSettings")}</span>
            </button>
            <button
              type="button"
              className={styles.utility}
              onClick={toggleFullscreen}
              aria-label={i18n("Fullscreen")}
              aria-haspopup={guide.available ? "dialog" : undefined}
            >
              <FullscreenOutlined aria-hidden />
              <span className={styles.routeName}>{i18n("Fullscreen")}</span>
            </button>
          </div>
          <button
            className={styles.switcher}
            type="button"
            aria-pressed={compact}
            aria-label={i18n("CompactNavigation")}
            title={i18n("CompactNavigation")}
            onClick={() => setCompact((v) => !v)}
          >
            {compact ? (
              <MenuUnfoldOutlined aria-hidden />
            ) : (
              <MenuFoldOutlined aria-hidden />
            )}
          </button>
          <Dropdown
            trigger={["click"]}
            overlayClassName={styles.navigationPopup}
            overlayStyle={{ zIndex: 20 }}
            menu={{
              items: routes.map(({ to, label, icon, disabled }) => ({
                key: to,
                label,
                icon,
                disabled,
              })),
              onClick: ({ key }) => navigate(key),
            }}
          >
            <Button
              type="text"
              className={styles.mobileMenu}
              aria-label={i18n("Navigation")}
              icon={<MenuOutlined />}
            />
          </Dropdown>
        </nav>
      )}
      <div
        className={styles.veil}
        data-phase={phase}
        onTransitionEnd={onTransitionEnd}
        style={
          {
            "--veil-close": `${closeMs}ms`,
            "--veil-open": `${openMs}ms`,
          } as React.CSSProperties
        }
        aria-hidden="true"
        data-testid={transitioning ? "route-veil" : undefined}
      >
        <ShutterEmblem />
      </div>
      {lobbyPage && <div className={styles.lobbyBackdrop} aria-hidden="true" />}
      {guide.open && <HomeScreenGuide onClose={() => guide.setOpen(false)} />}
      <RecentDiagnostics
        open={feedbackOpen}
        close={() => setFeedbackOpen(false)}
      />
      <SettingDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
      <main
        ref={(main) => {
          if (main) main.inert = transitioning;
        }}
        className={styles.main}
        style={
          {
            "--reveal-base": `${revealBase}s`,
          } as React.CSSProperties
        }
      >
        <ConnectionStatus />
        <PageDiagnostics
          key={outletSection}
          locationKey={locationKey}
          route={routeCategory("/" + outletSection)}
        >
          {outlet}
        </PageDiagnostics>
      </main>
    </>
  );
};

const NeosAvatar = () => {
  const { user } = useSnapshot(accountStore);
  return (
    <Avatar
      aria-hidden
      size="small"
      src={user?.avatar_url}
      icon={<UserOutlined />}
    />
  );
};
