import { createBrowserRouter, RouterProvider } from "react-router-dom";

import { supportsAgent } from "@/service/duel/agent/bridge";

import { createAgent } from "./Agent";
import { loadDuelRoute } from "./Duel/route";
import { Component, loader } from "./Layout";
import { RouteError } from "./RouteError";

const router = createBrowserRouter([
  { path: "/for-agent", lazy: () => import("./Agent/Guide") },
  {
    path: "/",
    Component,
    loader,
    ErrorBoundary: RouteError,
    children: [
      {
        path: "/",
        lazy: () => import("./Start"),
      },
      {
        path: "/match/*",
        lazy: () => import("./Match"),
      },
      {
        path: "/replay",
        lazy: () => import("./Replay"),
      },
      {
        path: "/build",
        lazy: () => import("./BuildDeck"),
      },
      {
        path: "/waitroom",
        lazy: () => import("./WaitRoom"),
      },
      {
        path: "/duel",
        lazy: loadDuelRoute,
      },
      {
        path: "/side",
        lazy: () => import("./Side"),
      },
    ],
  },
]);

if (supportsAgent()) window.neosAgent = createAgent(router);

export const NeosRouter = () => <RouterProvider router={router} />;
