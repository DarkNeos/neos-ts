import { proxy } from "valtio";

// Share the entire import with the router. Vite marks stylesheet URLs as
// seen before they finish, so reissuing an import can skip a failed style.
// A fresh document resets both the module graph and the stylesheet cache.
let duel: Promise<typeof import("./Main")> | undefined;
type FieldNotice = "WaitRoom:LoadingField" | "Diagnostics:FieldFailed";
export const duelRouteState = proxy({
  notice: undefined as FieldNotice | undefined,
});

export function loadDuelRoute() {
  if (!duel) {
    duelRouteState.notice = "WaitRoom:LoadingField";
    duel = import("./Main");
    void duel.then(
      () => {
        duelRouteState.notice = undefined;
      },
      () => {
        duelRouteState.notice = "Diagnostics:FieldFailed";
      },
    );
  }
  return duel;
}
