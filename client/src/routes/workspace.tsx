import { Outlet } from "react-router-dom";
import { MainLayout } from "@/components/main-layout/MainLayout";
import { FilesQueryProvider } from "@/components/providers/FilesQueryProvider";
export default function Workspace() {
  return (
    <FilesQueryProvider>
      <MainLayout>
        <Outlet />
      </MainLayout>
    </FilesQueryProvider>
  );
}
