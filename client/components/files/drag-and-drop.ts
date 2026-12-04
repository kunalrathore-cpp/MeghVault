"use client";

import { useEffect, useRef, useState } from "react";

export const INTERNAL_DRAG_MIME = "application/x-meghvault-item";
const EXTERNAL_DROP_HANDLED_EVENT = "meghvault:external-file-drop-handled";
const MAX_EXTERNAL_DROP_ENTRIES = 2000;
const MAX_EXTERNAL_DROP_DEPTH = 32;

export type DriveDragItem = {
  itemId: string;
  kind: "file" | "folder";
  name: string;
};

export type DroppedFile = {
  file: File;
  directorySegments: string[];
};

export type ExternalDropContents = {
  files: DroppedFile[];
  directories: string[][];
};

type LegacyEntry = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath?: string;
  file?: (success: (file: File) => void, failure?: (error: unknown) => void) => void;
  createReader?: () => {
    readEntries: (success: (entries: LegacyEntry[]) => void, failure?: (error: unknown) => void) => void;
  };
};

function transferTypes(transfer: DataTransfer | null) {
  return transfer ? Array.from(transfer.types) : [];
}

export function hasDriveItemTransfer(transfer: DataTransfer | null) {
  const types = transferTypes(transfer);
  return types.includes(INTERNAL_DRAG_MIME) || (types.includes("application/json") && !types.includes("Files"));
}

export function isExternalFilesTransfer(transfer: DataTransfer | null) {
  const types = transferTypes(transfer);
  return types.includes("Files") && !types.includes(INTERNAL_DRAG_MIME);
}

export function writeDriveDragItems(transfer: DataTransfer, items: readonly { id: string; name: string; kind: "file" | "folder" }[]) {
  const payload = JSON.stringify({
    version: 1,
    items: items.map((item) => ({ itemId: item.id, kind: item.kind, name: item.name })),
  });
  transfer.setData(INTERNAL_DRAG_MIME, payload);
  transfer.setData("application/json", payload);
  transfer.effectAllowed = "move";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseDriveItem(value: unknown): DriveDragItem | null {
  if (!isRecord(value) || typeof value.itemId !== "string" || !value.itemId || typeof value.name !== "string" || !value.name) return null;
  const kind = value.kind === "folder" || value.itemType === "directory" ? "folder"
    : value.kind === "file" || value.itemType === "file" ? "file" : null;
  return kind ? { itemId: value.itemId, kind, name: value.name } : null;
}

export function readDriveDragItems(transfer: DataTransfer): DriveDragItem[] | null {
  const raw = transfer.getData(INTERNAL_DRAG_MIME) || transfer.getData("application/json");
  if (!raw) return null;
  try {
    const payload: unknown = JSON.parse(raw);
    if (!isRecord(payload)) return null;
    if (Array.isArray(payload.items)) {
      const items = payload.items.map(parseDriveItem);
      return items.length > 0 && items.every((item): item is DriveDragItem => item !== null) ? items : null;
    }
    const legacy = parseDriveItem(payload);
    return legacy ? [legacy] : null;
  } catch {
    return null;
  }
}

export function signalExternalDropHandled() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EXTERNAL_DROP_HANDLED_EVENT));
}

function cleanPath(path: string) {
  const segments = path.split(/[\\/]+/).filter((segment) => segment && segment !== ".");
  if (segments.includes("..")) throw new Error("The dropped folder contains an invalid path.");
  return segments;
}

function pathFromEntry(entry: LegacyEntry, parentPath: readonly string[]) {
  const fullPath = cleanPath(entry.fullPath ?? "");
  return fullPath.length ? fullPath : [...parentPath, entry.name];
}

function readEntryFile(entry: LegacyEntry) {
  return new Promise<File>((resolve, reject) => {
    if (!entry.file) return reject(new Error("The browser could not read a dropped file."));
    entry.file(resolve, (error) => reject(error instanceof Error ? error : new Error("The browser could not read a dropped file.")));
  });
}

async function readDirectoryEntries(entry: LegacyEntry) {
  if (!entry.createReader) throw new Error("The browser could not read a dropped folder.");
  const reader = entry.createReader();
  const entries: LegacyEntry[] = [];
  while (true) {
    const batch = await new Promise<LegacyEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, (error) => reject(error instanceof Error ? error : new Error("The browser could not read a dropped folder.")));
    });
    if (!batch.length) break;
    entries.push(...batch);
    if (entries.length > MAX_EXTERNAL_DROP_ENTRIES) throw new Error("That folder contains too many items to upload at once.");
  }
  return entries;
}

export async function readExternalDropContents(transfer: DataTransfer): Promise<ExternalDropContents> {
  if (!isExternalFilesTransfer(transfer)) return { files: [], directories: [] };

  const files: DroppedFile[] = [];
  const directories: string[][] = [];
  let visited = 0;
  const directoryKeys = new Set<string>();

  function addDirectory(path: string[]) {
    if (!path.length) return;
    const key = JSON.stringify(path);
    if (!directoryKeys.has(key)) {
      directoryKeys.add(key);
      directories.push(path);
    }
  }

  async function visit(entry: LegacyEntry, parentPath: readonly string[], depth: number): Promise<void> {
    visited += 1;
    if (visited > MAX_EXTERNAL_DROP_ENTRIES) throw new Error("That folder contains too many items to upload at once.");
    if (depth > MAX_EXTERNAL_DROP_DEPTH) throw new Error("That folder is nested too deeply to upload.");
    const path = pathFromEntry(entry, parentPath);
    if (entry.isDirectory) {
      addDirectory(path);
      for (const child of await readDirectoryEntries(entry)) await visit(child, path, depth + 1);
      return;
    }
    if (entry.isFile) {
      const file = await readEntryFile(entry);
      files.push({ file, directorySegments: path.slice(0, -1) });
    }
  }

  const entries: LegacyEntry[] = [];
  for (const item of Array.from(transfer.items)) {
    const getEntry = (item as DataTransferItem & { webkitGetAsEntry?: () => LegacyEntry | null }).webkitGetAsEntry;
    const entry = getEntry?.call(item);
    if (entry) entries.push(entry);
  }

  if (entries.length) {
    for (const entry of entries) await visit(entry, [], 0);
  } else {
    for (const file of Array.from(transfer.files)) {
      const relativePath = cleanPath(file.webkitRelativePath || "");
      const directorySegments = relativePath.slice(0, -1);
      for (let index = 1; index <= directorySegments.length; index += 1) {
        addDirectory(directorySegments.slice(0, index));
      }
      files.push({ file, directorySegments });
    }
  }

  return { files, directories };
}

export function useExternalFileDrop(onDrop: (transfer: DataTransfer) => void) {
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const dragDepth = useRef(0);
  const internalDrag = useRef(false);

  useEffect(() => {
    const reset = () => {
      dragDepth.current = 0;
      internalDrag.current = false;
      setIsDraggingOver(false);
    };
    const isInternal = (event: DragEvent) => internalDrag.current || hasDriveItemTransfer(event.dataTransfer);
    const handleDragStart = (event: DragEvent) => {
      if (event.dataTransfer) internalDrag.current = hasDriveItemTransfer(event.dataTransfer);
    };
    const handleDragEnd = reset;
    const handleDragEnter = (event: DragEvent) => {
      if (isInternal(event) || !isExternalFilesTransfer(event.dataTransfer)) return;
      event.preventDefault();
      dragDepth.current += 1;
      setIsDraggingOver(true);
    };
    const handleDragLeave = (event: DragEvent) => {
      if (isInternal(event) || !isExternalFilesTransfer(event.dataTransfer)) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (!dragDepth.current) setIsDraggingOver(false);
    };
    const handleDragOver = (event: DragEvent) => {
      if (isInternal(event) || !isExternalFilesTransfer(event.dataTransfer)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const handleDrop = (event: DragEvent) => {
      if (isInternal(event) || !isExternalFilesTransfer(event.dataTransfer)) return;
      event.preventDefault();
      event.stopPropagation();
      reset();
      if (event.dataTransfer) onDrop(event.dataTransfer);
    };

    window.addEventListener("dragstart", handleDragStart);
    window.addEventListener("dragend", handleDragEnd);
    window.addEventListener("dragenter", handleDragEnter);
    window.addEventListener("dragleave", handleDragLeave);
    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("drop", handleDrop);
    window.addEventListener(EXTERNAL_DROP_HANDLED_EVENT, reset);
    return () => {
      window.removeEventListener("dragstart", handleDragStart);
      window.removeEventListener("dragend", handleDragEnd);
      window.removeEventListener("dragenter", handleDragEnter);
      window.removeEventListener("dragleave", handleDragLeave);
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("drop", handleDrop);
      window.removeEventListener(EXTERNAL_DROP_HANDLED_EVENT, reset);
    };
  }, [onDrop]);

  return isDraggingOver;
}
