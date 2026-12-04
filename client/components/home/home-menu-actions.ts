import type { DirectoryItem } from "@/components/files/files.types";
import type { ItemAction } from "@/components/files/CardActions";

type HomeMenuDialog = "rename" | "move" | "share" | "details" | "preview" | "trash" | "folder-color";

type HomeMenuHandlers = {
  openDialog: (dialog: HomeMenuDialog, item: DirectoryItem) => void;
  navigate: (directoryId: string) => void;
  download: (item: DirectoryItem) => void;
  toggleStar: (item: DirectoryItem) => void;
};

/** Routes the shared CardActions menu to the home page's existing dialogs and operations. */
export function dispatchHomeItemAction(action: ItemAction, item: DirectoryItem, handlers: HomeMenuHandlers) {
  if (action === "color") {
    if (item.kind === "folder") handlers.openDialog("folder-color", item);
    return;
  }

  if (action === "preview") {
    if (item.kind === "folder") handlers.navigate(item.id);
    else handlers.openDialog("preview", item);
    return;
  }

  if (action === "download") {
    handlers.download(item);
    return;
  }

  if (action === "star") {
    handlers.toggleStar(item);
    return;
  }

  handlers.openDialog(action, item);
}
