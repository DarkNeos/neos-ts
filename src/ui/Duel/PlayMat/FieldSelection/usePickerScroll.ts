import { useLayoutEffect, useRef } from "react";

// Keep the thumb visible even with hundreds of options. Safari can report
// positions outside the scroll range during an elastic swipe.
export function pickerThumb(view: number, total: number, left: number) {
  if (view <= 0 || total <= view) return;
  const width = Math.max(0.08, view / total);
  const progress = Math.min(1, Math.max(0, left / (total - view)));
  return { width, offset: progress * (1 - width) };
}

export function usePickerScroll(
  requestId: number | undefined,
  singlePick: number | undefined,
  fieldTapVersion: number,
) {
  const choices = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const picked = useRef<HTMLButtonElement>(null);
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
    };
  }, [requestId, singlePick, fieldTapVersion]);
  return { choices, picked, track };
}
