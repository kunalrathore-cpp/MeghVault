import path from "node:path";

export function hasUnchangedExtension(originalName: string, newName: string, storedExtension?: string): boolean {
  const expected = storedExtension === undefined ? path.extname(originalName) : storedExtension && !storedExtension.startsWith(".") ? "." + storedExtension : storedExtension;
  return path.extname(newName.trim()) === expected;
}
