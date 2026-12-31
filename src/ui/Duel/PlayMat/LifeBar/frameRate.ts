export function createFrameRateSampler() {
  let start: number | undefined;
  let intervals = 0;

  return (timestamp: number) => {
    if (start === undefined) {
      start = timestamp;
      return;
    }

    intervals++;
    const elapsed = timestamp - start;
    if (elapsed < 500) return;

    const fps = Math.round((intervals * 1000) / elapsed);
    start = timestamp;
    intervals = 0;
    return fps;
  };
}
