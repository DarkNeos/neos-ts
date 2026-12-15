import { createBrowserRouter, RouterProvider } from "react-router-dom";

import { supportsAgent } from "@/service/duel/agent/bridge";

import { createAgent } from "./Agent";
import { Component, loader } from "./Layout";
import { RouteError } from "./RouteError";

const router = createBrowserRouter([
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
    () => router.navigate("/waitroom"),
    // The match loader clears the previous connection. Card data may be
    // ready before that lazy route finishes initializing.
    () =>
      router.state.initialized &&
      router.state.navigation.state === "idle" &&
      !router.state.errors &&
      router.state.location.pathname === location.pathname,
  );

export const NeosRouter = () => <RouterProvider router={router} />;
