import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { queryClient } from "./lib/query";
import { router } from "./router";
import { ToastProvider } from "./lib/toast";
import { DroppedProvider } from "./lib/dropped";
import "./styles.css";
import { applyTheme, getTheme } from "./lib/theme";
applyTheme(getTheme());

// Old links used #/path; they open the same page by path.
if (location.hash.startsWith("#/")) history.replaceState(null, "", location.hash.slice(1));

createRoot(document.getElementById("root")!).render(<StrictMode><QueryClientProvider client={queryClient}><ToastProvider><DroppedProvider><RouterProvider router={router} /></DroppedProvider></ToastProvider></QueryClientProvider></StrictMode>);
