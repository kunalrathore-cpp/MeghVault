import express from "express";
import { getDashboardSummary } from "../controller/dashboard.controller.js";

const router = express.Router();

router.get("/", getDashboardSummary);

export default router;
