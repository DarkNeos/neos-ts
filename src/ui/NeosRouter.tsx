import { createBrowserRouter, RouterProvider } from "react-router-dom";

import { supportsAgent } from "@/service/duel/agent/bridge";

import { createAgent } from "./Agent";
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
        path: "/build",
        lazy: () => import("./BuildDeck"),
      },
      {
        path: "/waitroom",
        lazy: () => import("./WaitRoom"),
      },
      {
        path: "/duel",
        lazy: () => import("./Duel/Main"),
      },
      {
        path: "/side",
        lazy: () => import("./Side"),
      },
    ],
  },
]);

if (supportsAgent())
  window.neosAgent = createAgent(
    (path) => router.navigate(path),
    // Match can reset the connection after card data loads.
    () =>
      router.state.initialized &&
      router.state.navigation.state === "idle" &&
      !router.state.errors &&
      router.state.location.pathname === location.pathname,
  );

export const NeosRouter = () => <RouterProvider router={router} />;
