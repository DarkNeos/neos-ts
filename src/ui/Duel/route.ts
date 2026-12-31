// Share the entire import with the router. Vite marks stylesheet URLs as
// seen before they finish, so reissuing an import can skip a failed style.
// Returning from the error page loads a fresh document and module graph.
let duel: Promise<typeof import("./Main")> | undefined;

export function loadDuelRoute() {
  return (duel ??= import("./Main"));
}
