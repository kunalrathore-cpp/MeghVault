/** Match a filename's final extension, including dotfiles and extensionless files. */
export function splitFileName(name: string) {
  const index = name.lastIndexOf(".");
  if (index <= 0 || name === "..") return { base: name, extension: "" };
  return { base: name.slice(0, index), extension: name.slice(index) };
}

export function validateRename(item: { kind: "file" | "folder"; name: string }, name: string): string {
  const trimmed = name.trim();
  if (item.kind === "file" && splitFileName(trimmed).extension !== splitFileName(item.name).extension) {
    throw new Error("The file extension cannot be changed. Rename only the file name.");
  }
  return trimmed;
}
