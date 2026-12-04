import { integrationRateLimiter, mutationProtection, oauthRateLimiter, providerReadRateLimiter } from "../../../middlewares/rateLimit.middleware.js";
import { bulkImportThrottler, trackThrottledWork } from "../../../middlewares/throttler.middleware.js";
import { requireImportsEnabled } from "../../../middlewares/importAvailability.middleware.js";
import express from "express";
import checkAuth from "../../../middlewares/auth.middleware.js";
import {
  getGithubIntegrationAuthUrlHandler,
  getGithubIntegrationStatusHandler,
  disconnectGithubHandler,
  listRepositoriesHandler,
  listBranchesHandler,
  importRepositoriesHandler,
} from "../../../controller/integrations/github/githubIntegration.controller.js";
import { validate } from "../../../middlewares/validate.middleware.js";
import { githubImportValidator, githubBranchParamValidator, githubRepositoryListValidator } from "../../../validators/integrations/integration.validator.js";

const router = express.Router();

// All GitHub repository integration endpoints require an active MeghVault user session
router.use(checkAuth);
router.use(mutationProtection);

router.get("/auth-url", oauthRateLimiter, requireImportsEnabled("github"), getGithubIntegrationAuthUrlHandler);
router.get("/status", providerReadRateLimiter, getGithubIntegrationStatusHandler);
router.post("/disconnect", disconnectGithubHandler);
router.get("/repos", providerReadRateLimiter, requireImportsEnabled("github"), validate(githubRepositoryListValidator), listRepositoriesHandler);
router.get(
  "/repos/:owner/:repo/branches", providerReadRateLimiter,
  requireImportsEnabled("github"),
  validate(githubBranchParamValidator),
  listBranchesHandler
);
router.post(
  "/import",
  requireImportsEnabled("github"),
  integrationRateLimiter,
  bulkImportThrottler,
  validate(githubImportValidator),
  trackThrottledWork(importRepositoriesHandler)
);

export default router;
