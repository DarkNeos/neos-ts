/** The room limit sets the scale. Each player needs their own server reading. */
export function playerTimer(seconds: number, total: number) {
  if (seconds < 0 || total <= 0) return null;

  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const remainder = String(seconds % 60).padStart(2, "0");
  return {
    text: `${minutes}:${remainder}`,
    width: `${Math.min(100, (seconds / total) * 100)}%`,
  };
}
