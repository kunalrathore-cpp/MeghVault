import express from "express";
import { getResourceDetails } from "../controller/details.controller.js";
import { validate } from "../middlewares/validate.middleware.js";
import { resourceDetailsParamValidator } from "../validators/details.validator.js";

const router = express.Router();

router.get(
  "/:resourceType/:id",
  validate(resourceDetailsParamValidator),
  getResourceDetails
);

export default router;
