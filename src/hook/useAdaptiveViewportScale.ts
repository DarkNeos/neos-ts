import { useLayoutEffect } from "react";

import { fitViewport, needsDuelRail } from "./viewportScale";

export interface AdaptiveViewportScaleOptions {
  designWidth?: number;
  designHeight?: number;
  minScale?: number;
  duel?: boolean;
  toolbar?: HTMLElement | null;
  selectionBar?: HTMLElement | null;
}

export function useAdaptiveViewportScale(
  options: AdaptiveViewportScaleOptions | null = {},
) {
  const enabled = options !== null;
  const {
    designWidth = 1000,
    designHeight = 620,
    minScale = 0.3,
    duel = false,
    toolbar,
    selectionBar,
  } = options ?? {};

  useLayoutEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    const visual = window.visualViewport;
    const update = () => {
      let width = Math.max(1, window.innerWidth);
      let height = Math.max(1, window.innerHeight);
      let boardHeight = height;
      let rail = false;
      if (duel) {
        const visibleWidth = visual?.width ?? width;
        const visibleHeight = visual?.height ?? height;
        root.style.setProperty("--duel-visible-width", `${visibleWidth}px`);
        root.style.setProperty("--duel-visible-height", `${visibleHeight}px`);
        root.style.setProperty(
          "--duel-offset-x",
          `${visual?.offsetLeft ?? 0}px`,
        );
        root.style.setProperty(
          "--duel-offset-y",
          `${visual?.offsetTop ?? 0}px`,
        );
        // 测量同一个桌面布局，再决定是否切换。否则窄栏里的按钮换行会反过来改变判断。
        root.removeAttribute("data-duel-landscape");
        const desktopScale = fitViewport(
          width,
          height,
          designWidth,
          designHeight,
          minScale,
          false,
        ).scale;
        root.style.setProperty("--duel-desktop-scale", `${desktopScale}`);
        const toolbarTop = toolbar?.getBoundingClientRect().top ?? height - 72;
        root.style.setProperty("--duel-toolbar-top", `${toolbarTop}px`);
        // 未开始选卡时按一行提示预留；显示后使用实际换行高度。
        const footer = selectionBar
          ? height - selectionBar.getBoundingClientRect().top
          : Math.max(64, height - toolbarTop + 12) + 54;
        const space = visibleHeight - footer - 8;
        if (needsDuelRail(visibleWidth, visibleHeight, space, designWidth)) {
          root.setAttribute("data-duel-landscape", "");
          // 异形屏的安全边距可能占掉原本留给侧栏的位置。
          rail = needsDuelRail(
            document.body.clientWidth,
            document.body.clientHeight,
            space,
            designWidth,
          );
          if (!rail) root.removeAttribute("data-duel-landscape");
        }
        if (rail) {
          width = document.body.clientWidth;
          height = document.body.clientHeight;
          boardHeight = height;
        } else if (selectionBar) {
          boardHeight = Math.max(1, space);
        }
      }
      const { scale, rail: railWidth } = fitViewport(
        width,
        boardHeight,
        designWidth,
        designHeight,
        selectionBar ? 0 : minScale,
        rail,
      );
      if (duel) {
        root.style.setProperty("--duel-rail", `${railWidth}px`);
        if (rail && toolbar)
          root.style.setProperty(
            "--duel-toolbar-top",
            `${toolbar.getBoundingClientRect().top}px`,
          );
        // 只在手卡会碰到选卡条时上移牌面；整场的卡片坐标保持不变。
        const shift =
          selectionBar && !rail
            ? Math.min(0, boardHeight - (designHeight * scale + height) / 2)
            : 0;
        root.style.setProperty("--duel-board-offset", `${shift / scale}px`);
      }
      root.style.setProperty("--neos-adaptive-scale", `${scale}`);
      root.style.setProperty("--neos-adaptive-width", `${width / scale}px`);
      root.style.setProperty("--neos-adaptive-height", `${height / scale}px`);
    };
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    const observer = new ResizeObserver(schedule);
    if (toolbar) observer.observe(toolbar);
    if (selectionBar) observer.observe(selectionBar);
    if (duel) observer.observe(document.body);
    window.addEventListener("resize", schedule);
    visual?.addEventListener("resize", schedule);
    visual?.addEventListener("scroll", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      visual?.removeEventListener("resize", schedule);
      visual?.removeEventListener("scroll", schedule);
      if (duel) {
        root.removeAttribute("data-duel-landscape");
        root.style.removeProperty("--duel-board-offset");
        root.style.removeProperty("--duel-desktop-scale");
        root.style.removeProperty("--duel-toolbar-top");
      }
    };
  }, [
    enabled,
    designWidth,
    designHeight,
    minScale,
    duel,
    toolbar,
    selectionBar,
  ]);
}
