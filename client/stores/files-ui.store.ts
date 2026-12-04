import { create } from "zustand";
import type { DirectoryItem } from "@/components/files/files.types";

type Dialog = "create" | "rename" | "move" | "share" | "details" | "preview" | "trash" | "folder-color" | null;
type FilesUiState = {
  selectedIds: ReadonlySet<string>;
  activeItem: DirectoryItem | null;
  dialog: Dialog;
  menuId: string | null;
  toggleSelected: (id: string) => void;
  removeSelected: (ids: readonly string[]) => void;
  replaceSelected: (ids: readonly string[]) => void;
  clearSelected: () => void;
  openDialog: (dialog: Exclude<Dialog, null>, item?: DirectoryItem | null) => void;
  closeDialog: () => void;
  setMenuId: (id: string | null) => void;
};

export const useFilesUi = create<FilesUiState>((set) => ({
  selectedIds: new Set(),
  activeItem: null,
  dialog: null,
  menuId: null,
  toggleSelected: (id) => set((state) => {
    const selectedIds = new Set(state.selectedIds);
    if (selectedIds.has(id)) selectedIds.delete(id);
    else selectedIds.add(id);
    return { selectedIds };
  }),
  removeSelected: (ids) => set((state) => {
    const selectedIds = new Set(state.selectedIds);
    let changed = false;
    for (const id of ids) {
      if (selectedIds.delete(id)) {
        changed = true;
      }
    }
    return changed ? { selectedIds } : state;
  }),
  replaceSelected: (ids) => set((state) => {
    const selectedIds = new Set(ids);
    if (selectedIds.size === state.selectedIds.size && [...selectedIds].every((id) => state.selectedIds.has(id))) return state;
    return { selectedIds };
  }),
  clearSelected: () => set((state) => state.selectedIds.size ? { selectedIds: new Set() } : state),
  openDialog: (dialog, item = null) => set({ dialog, activeItem: item, menuId: null }),
  closeDialog: () => set({ dialog: null, activeItem: null }),
  setMenuId: (menuId) => set({ menuId }),
}));
