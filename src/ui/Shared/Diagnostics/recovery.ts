import type { DiagnosticRoute } from "../../../infra/diagnostics/cases.ts";

export function errorRecovery(
  route: DiagnosticRoute,
  caseId: string,
  activeId: string | undefined,
) {
  if (route === "home") return "reload";
  if (route === "duel" && caseId === activeId) return "lobby";
  return "redirect";
}
