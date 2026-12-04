
import type { ReactNode } from "react";
import { QueryProvider } from "./QueryProvider";
import { UploadProvider } from "@/components/files/UploadProvider";
import { UploadTray } from "@/components/files/UploadTray";
import { PreferencesSync } from "./PreferencesSync";

export function FilesQueryProvider({ children }: { children: ReactNode }) {
  return <QueryProvider>
    <PreferencesSync />
    <UploadProvider>
      {children}
      <UploadTray />
    </UploadProvider>
  </QueryProvider>;
}

