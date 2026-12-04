import type { UserRecord } from "./records.js";

declare global {
  namespace Express {
    interface Request {
      foundUser: UserRecord;
      sessionId?: string;
      rateLimit?: { resetTime?: Date | null };
    }
  }
}

export {};
