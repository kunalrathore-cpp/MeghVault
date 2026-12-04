import type { RequestHandler } from "express";
import { subscriptionForUser } from "../services/subscription.service.js";

export const getSubscription: RequestHandler = (req, res) => {
  res.set("Cache-Control", "private, no-store");
  try { res.json({ subscription: subscriptionForUser(req.foundUser) }); }
  catch { res.status(503).json({ error: "Your subscription information could not be loaded. Please try again." }); }
};
