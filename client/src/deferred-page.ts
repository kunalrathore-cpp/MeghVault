import { createElement, lazy, Suspense, type ComponentType } from "react";
import { Loading } from "./Loading";

// Unlike route.lazy, this import starts only after loaders allow rendering.
export function deferredPage(load: () => Promise<{ default: ComponentType }>) {
  const Component = lazy(load);
  return createElement(Suspense, { fallback: createElement(Loading) }, createElement(Component));
}
