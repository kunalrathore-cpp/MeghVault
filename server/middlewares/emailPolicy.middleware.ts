import type { RequestHandler } from "express";
import { assertAllowedEmail, EmailPolicyError } from "../services/emailPolicy.service.js";

export const requireAllowedNewEmail: RequestHandler = (req, res, next) => {
  try { assertAllowedEmail(req.body.newEmail); next(); }
  catch (error) {
    if (error instanceof EmailPolicyError) { res.status(error.status).json({ error: error.message, code: error.code }); return; }
    next(error);
  }
};
