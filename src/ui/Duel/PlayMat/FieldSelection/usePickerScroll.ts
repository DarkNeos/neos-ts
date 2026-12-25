import {
  type PointerEvent as ReactPointerEvent,
  useLayoutEffect,
  useRef,
} from "react";

// Keep the thumb visible even with hundreds of options. Safari can report
// positions outside the scroll range during an elastic swipe.
export function pickerThumb(view: number, total: number, left: number) {
  if (view <= 0 || total <= view) return;
  const width = Math.max(0.08, view / total);
  const progress = Math.min(1, Math.max(0, left / (total - view)));
  return { width, offset: progress * (1 - width) };
}

// A pointer drag across the bar moves its thumb by the same distance. The
// scroll range is distributed over the part of the track the thumb can use.
export function pickerDragScroll(
  scrollLeft: number,
  deltaX: number,
  view: number,
  total: number,
  trackWidth: number,
) {
  const thumb = pickerThumb(view, total, scrollLeft);
  if (!thumb) return scrollLeft;
  const travel = trackWidth * (1 - thumb.width);
  if (travel <= 0) return scrollLeft;
  const range = total - view;
  return Math.min(range, Math.max(0, scrollLeft + (deltaX * range) / travel));
}

export function usePickerScroll(
  requestId: number | undefined,
  singlePick: number | undefined,
  fieldTapVersion: number,
) {
  const choices = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const picked = useRef<HTMLButtonElement>(null);
  const drag = useRef<{
    pointerId: number;
    x: number;
    left: number;
  } | null>(null);
  useLayoutEffect(() => {
    const list = choices.current;
    const bar = track.current;
    if (!list || !bar || requestId === undefined) return;

    const indicate = () => {
      const thumb = pickerThumb(
        list.clientWidth,
        list.scrollWidth,
        list.scrollLeft,
      );
      bar.hidden = !thumb;
      if (!thumb) return;
      bar.style.setProperty("--thumb-width", thumb.width * 100 + "%");
      bar.style.setProperty("--thumb-left", thumb.offset * 100 + "%");
    };

    // Move only on a new choice, a direct field tap or a layout change.
    // Scrolling by hand must leave the current selection alone.
    const effects = list.querySelectorAll<HTMLButtonElement>(
      "[data-active-effect]",
    );
    const reveal = () => {
      const button = picked.current;
      if (button) {
        let first = button;
        let last = button;
        const start = effects[0];
        const end = effects[effects.length - 1];
        if (
          start &&
          end.offsetLeft + end.offsetWidth - start.offsetLeft <=
            list.clientWidth
        ) {
          first = start;
          last = end;
        }
        if (
          first.offsetLeft < list.scrollLeft ||
          last.offsetLeft + last.offsetWidth >
            list.scrollLeft + list.clientWidth
        ) {
          list.scrollLeft = first.offsetLeft - 2;
        }
        // Long effect captions may have scrolled the artwork out of sight.
        list.scrollTop = 0;
      }
      indicate();
    };
    // Keep horizontal trackpad gestures native. A vertical mouse wheel can
    // browse a single row when there is no long caption to read vertically.
    const wheel = (event: WheelEvent) => {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.deltaX ||
        !event.deltaY ||
        list.scrollHeight > list.clientHeight ||
        list.scrollWidth <= list.clientWidth
      )
        return;
      const unit =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? list.clientWidth
          : 1;
      list.scrollLeft += event.deltaY * unit;
      event.preventDefault();
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    if (list.firstElementChild) observer.observe(list.firstElementChild);
    list.addEventListener("scroll", indicate);
    list.addEventListener("wheel", wheel, { passive: false });
    reveal();
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", indicate);
      list.removeEventListener("wheel", wheel);
      drag.current = null;
    };
  }, [requestId, singlePick, fieldTapVersion]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const list = choices.current;
    const bar = track.current;
    if (!list || !bar) return;
    const total = list.scrollWidth;
    const view = list.clientWidth;
    const thumb = pickerThumb(view, total, list.scrollLeft);
    if (!thumb) return;
    const travel = bar.clientWidth * (1 - thumb.width);
    if (travel <= 0) return;
    drag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      left: list.scrollLeft,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    const list = choices.current;
    const bar = track.current;
    if (!state || !list || !bar || state.pointerId !== event.pointerId) return;
    list.scrollLeft = pickerDragScroll(
      state.left,
      event.clientX - state.x,
      list.clientWidth,
      list.scrollWidth,
      bar.clientWidth,
    );
  };
  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return {
    choices,
    picked,
    track,
    trackHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      onLostPointerCapture: () => {
        drag.current = null;
      },
    },
  };
}
