import express from "express";
import { accessQuerySchema } from "../validators/common.validator.js";
import {
  toggleStar,
  getStarredItems,
  getStarredIds,
} from "../controller/starred.controller.js";
import { validate } from "../middlewares/validate.middleware.js";
import { toggleStarValidator } from "../validators/starred.validator.js";

const router = express.Router();

router.post("/toggle", validate(toggleStarValidator), toggleStar);
router.get("/ids", getStarredIds);
router.get("/", validate({ query: accessQuerySchema }), getStarredItems);

export default router;
