import { redirect, type RouteObject } from "react-router-dom";
import { requireSession } from "@/lib/auth/session";

const files = () => import("./routes/files").then((m) => ({ Component: m.default }));

// React Router starts matched lazy modules and the static session loader together.
// Private UI still renders only after the loader has authorized the navigation.
export const workspaceRoute: RouteObject = {
  loader: requireSession,
  shouldRevalidate: () => true,
  lazy: () => import("./routes/workspace").then((m) => ({ Component: m.default })),
  children: [
    {
      index: true,
      lazy: () => import("../components/home/HomeDashboard").then((m) => ({ Component: m.HomeDashboard })),
      handle: { title: "Home" },
    },
    { path: "directory", lazy: files, handle: { title: "My Drive" } },
    { path: "directory/:id", lazy: files, handle: { title: "Folder" } },
    { path: "shared", lazy: () => import("./routes/shared").then((m) => ({ Component: m.default })), handle: { title: "Shared" } },
    { path: "recent", lazy: () => import("./routes/recent").then((m) => ({ Component: m.default })), handle: { title: "Recent" } },
    { path: "starred", lazy: () => import("./routes/starred").then((m) => ({ Component: m.default })), handle: { title: "Starred" } },
    { path: "trash", lazy: () => import("./routes/trash").then((m) => ({ Component: m.default })), handle: { title: "Trash" } },
    {
      path: "settings",
      lazy: () => import("../components/settings/shared/SettingsPageContent").then((m) => ({ Component: m.SettingsPageContent })),
      handle: { title: "Settings" },
    },
    { path: "admin", lazy: () => import("./routes/admin").then((m) => ({ Component: m.default })), handle: { title: "Admin Panel" } },
    { path: "admin/users/:id", lazy: () => import("./routes/admin-user").then((m) => ({ Component: m.default })), handle: { title: "User storage" } },
    { path: "root-directory", loader: () => redirect("/directory") },
    { path: "user/:id", loader: ({ params }) => redirect(`/admin/users/${encodeURIComponent(params.id || "")}`) },
  ],
};
