import { useEffect, useState } from "react";

import { remainingTime } from "@/stores/matStore/clock";

/** 只在可见的活动倒计时中，按服务端基准的下一秒更新。 */
export function useClockNow(
  seconds: number,
  receivedAt: number,
  running: boolean,
) {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    let timer: number | undefined;
    const update = () => {
      window.clearTimeout(timer);
      if (document.hidden || !running || seconds <= 0) return;

      const current = Date.now();
      setNow(current);
      if (remainingTime(seconds, receivedAt, current) === 0) return;

      // 后台和暂停期间不累计 tick；恢复时直接从服务端基准校准。
      const elapsed = Math.max(0, current - receivedAt);
      timer = window.setTimeout(update, 1000 - (elapsed % 1000));
    };

    update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    window.addEventListener("pageshow", update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
      window.removeEventListener("pageshow", update);
    };
  }, [seconds, receivedAt, running]);

  return now;
}
