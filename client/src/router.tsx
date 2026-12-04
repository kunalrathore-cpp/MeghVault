import { lazy, Suspense, useEffect, type ReactNode } from "react";
import {
  createBrowserRouter,
  Outlet,
  useMatches,
  useRouteError,
  useRevalidator,
  Link,
} from "react-router-dom";
import { Loading } from "./Loading";
import { workspaceRoute } from "./workspace-routes";
const Auth = lazy(() => import("./routes/auth"));
const PublicShare = lazy(() =>
  import("../components/shared/PublicSharedPage").then((m) => ({
    default: m.PublicSharedPage,
  })),
);
const Legal = lazy(() => import("./routes/legal"));
const OAuth = lazy(() => import("./routes/oauth"));
function Page({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}
function Frame() {
  const matches = useMatches();
  const title = (matches.at(-1)?.handle as { title?: string })?.title;
  useEffect(() => {
    document.title = title ? `${title} | MeghVault` : "MeghVault";
  }, [title]);
  return <Outlet />;
}
export function NotFound() {
  return (
    <main>
      <h1>Page not found</h1>
      <Link to="/">Return to workspace</Link>
    </main>
  );
}
function Failure() {
  const error = useRouteError();
  const revalidator = useRevalidator();
  return (
    <main role="alert">
      <h1>Unable to open this page</h1>
      <p>{error instanceof Error ? error.message : "Please try again."}</p>
      <button onClick={() => void revalidator.revalidate()}>Try again</button>
      <p>
        <Link to="/auth">Sign in</Link>
      </p>
    </main>
  );
}

export const router = createBrowserRouter([
  {
    element: <Frame />,
    hydrateFallbackElement: <Loading />,
    errorElement: <Failure />,
    children: [
      {
        path: "auth",
        element: (
          <Page>
            <Auth />
          </Page>
        ),
        handle: { title: "Sign in" },
      },
      {
        path: "oauth-callback",
        element: (
          <Page>
            <OAuth />
          </Page>
        ),
      },
      {
        path: "terms",
        element: (
          <Page>
            <Legal active="terms" />
          </Page>
        ),
        handle: { title: "Terms of Service" },
      },
      {
        path: "privacy",
        element: (
          <Page>
            <Legal active="privacy" />
          </Page>
        ),
        handle: { title: "Privacy Policy" },
      },
      {
        path: "share/:token",
        element: (
          <Page>
            <PublicShare />
          </Page>
        ),
        handle: { title: "Shared files" },
      },
      workspaceRoute,
      { path: "*", element: <NotFound /> },
    ],
  },
]);
