import "./validation-bootstrap";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import "@fontsource-variable/geist";
import "../styles/globals.css";
import { initializeTheme } from "./theme-bootstrap";
import { ThemeController } from "@/components/main-layout/ThemeController";
import { ToastViewport } from "@/components/ui/ToastViewport";
import { router } from "./router";

initializeTheme();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeController />
    <ToastViewport />
    <RouterProvider router={router} />
  </StrictMode>,
);
