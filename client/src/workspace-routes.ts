import { redirect, type RouteObject } from "react-router-dom";
import { requireSession } from "@/lib/auth/session";
import { deferredPage } from "./deferred-page";

const files = deferredPage(() => import("./routes/files"));

// Private bundles load only after the session loader allows rendering.
export const workspaceRoute: RouteObject = {
  loader: requireSession,
  shouldRevalidate: () => true,
  element: deferredPage(() => import("./routes/workspace").then((m) => ({ default: m.default }))),
  children: [
    {
      index: true,
      element: deferredPage(() => import("../components/home/HomeDashboard").then((m) => ({ default: m.HomeDashboard }))),
      handle: { title: "Home" },
    },
    { path: "directory", element: files, handle: { title: "My Drive" } },
    { path: "directory/:id", element: files, handle: { title: "Folder" } },
    { path: "shared", element: deferredPage(() => import("./routes/shared").then((m) => ({ default: m.default }))), handle: { title: "Shared" } },
    { path: "recent", element: deferredPage(() => import("./routes/recent").then((m) => ({ default: m.default }))), handle: { title: "Recent" } },
    { path: "starred", element: deferredPage(() => import("./routes/starred").then((m) => ({ default: m.default }))), handle: { title: "Starred" } },
    { path: "trash", element: deferredPage(() => import("./routes/trash").then((m) => ({ default: m.default }))), handle: { title: "Trash" } },
    {
      path: "settings",
      element: deferredPage(() => import("../components/settings/shared/SettingsPageContent").then((m) => ({ default: m.SettingsPageContent }))),
      handle: { title: "Settings" },
    },
    { path: "admin", element: deferredPage(() => import("./routes/admin").then((m) => ({ default: m.default }))), handle: { title: "Admin Panel" } },
    { path: "admin/users/:id", element: deferredPage(() => import("./routes/admin-user").then((m) => ({ default: m.default }))), handle: { title: "User storage" } },
    { path: "root-directory", loader: () => redirect("/directory") },
    { path: "user/:id", loader: ({ params }) => redirect(`/admin/users/${encodeURIComponent(params.id || "")}`) },
  ],
};
