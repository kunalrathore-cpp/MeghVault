import type { RequestHandler } from "express";
import User from "../models/user.model.js";
import { normalizePreferences, preferencesPatchSchema } from "../validators/preferences.validator.js";

export const getPreferences: RequestHandler = (req, res) => {
  res.set("Cache-Control", "private, no-store").json({ preferences: normalizePreferences(req.foundUser.preferences) });
};

export const updatePreferences: RequestHandler = async (req, res, next) => {
  try {
    const patch = preferencesPatchSchema.parse(req.body);
    const fields = Object.entries(patch).map(([key, value]) => [`preferences.${key}`, value] as const);
    // Atomic field patches preserve unrelated changes from other devices. The
    // predicate skips physical writes and timestamp changes for unchanged values.
    // Use the collection directly: avatar cleanup hooks are unrelated to preferences.
    const updated = await User.collection.findOneAndUpdate({
      _id: req.foundUser._id,
      $or: fields.map(([key, value]) => ({ [key]: { $ne: value } })),
    }, { $set: { ...Object.fromEntries(fields), updatedAt: new Date() } }, {
      returnDocument: "after", projection: { preferences: 1 },
    });
    const current = updated ?? await User.collection.findOne({ _id: req.foundUser._id }, { projection: { preferences: 1 } });
    if (!current) { res.status(404).json({ error: "Account not found." }); return; }
    res.set("Cache-Control", "private, no-store").json({ preferences: normalizePreferences(current.preferences) });
  } catch (error) { next(error); }
};
