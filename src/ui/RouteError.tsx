import { useLayoutEffect, useState } from "react";
import { useRouteError } from "react-router-dom";

import { caseFor, pageError } from "@/infra/diagnostics";
import { createCase, routeCategory } from "@/infra/diagnostics/cases";

import { DiagnosticErrorPage } from "./Shared/Diagnostics";

export function RouteError() {
  const error = useRouteError();
  const route = routeCategory(window.location.pathname);
  const [record] = useState(() => caseFor(route, createCase()));
  // Capture the live phase before the fallback retires the connection.
  useLayoutEffect(() => {
    pageError(record, route, "route_error", error);
  }, [record, route, error]);
  return <DiagnosticErrorPage id={record.id} route={route} />;
}
