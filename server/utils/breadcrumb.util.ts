import Directory from "../models/directory.model.js";

/** Invoke after authorization; shared paths are clipped at the explicitly granted root. */
export async function buildDirectoryBreadcrumbs(dirId, rootDirId = null, sharedRootId = null): Promise<Array<{ id: string | null; name: string }>> {
  if (!dirId) return sharedRootId ? [] : [{ id: null, name: "My Drive" }];
  const current = await Directory.findById(dirId).select("_id name userId parentDirId ancestors").lean();
  if (!current || !Array.isArray(current.ancestors)) throw new Error("Directory hierarchy is unavailable.");
  const ids = [...current.ancestors, current._id];
  const boundary = sharedRootId || rootDirId;
  const start = boundary ? ids.findIndex((id) => String(id) === String(boundary)) : 0;
  if (start < 0) return [];
  const visible = ids.slice(start);
  const rows = await Directory.find({ _id: { $in: visible }, userId: current.userId }).select("_id name parentDirId").lean();
  const byId = new Map(rows.map((row) => [String(row._id), row]));
  return visible.map((id, index) => {
    const row = byId.get(String(id));
    if (!row || index > 0 && String(row.parentDirId) !== String(visible[index - 1])) throw new Error("Directory path is inconsistent.");
    return index === 0 && !sharedRootId && (!row.parentDirId || String(row._id) === String(rootDirId))
      ? { id: null, name: "My Drive" } : { id: String(row._id), name: row.name };
  });
}
