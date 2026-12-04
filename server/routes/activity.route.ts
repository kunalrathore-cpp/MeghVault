import express from "express";
import {
  getRecentActivities,
  clearRecentActivities,
} from "../controller/activity.controller.js";
import { validate } from "../middlewares/validate.middleware.js";
import { recentActivitiesQueryValidator } from "../validators/activity.validator.js";

const router = express.Router();

router.get("/", validate(recentActivitiesQueryValidator), getRecentActivities);
router.delete("/clear", clearRecentActivities);
router.delete("/", clearRecentActivities);

export default router;
