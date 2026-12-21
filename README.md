# MeghVault — Cloud Storage & Collaboration Platform

<div align="center">

![MeghVault](https://img.shields.io/badge/MeghVault-v1.0.0%20API%20%7C%20v0.1.0%20Client-3b82f6?style=for-the-badge)
![Node.js](https://img.shields.io/badge/Node.js-20.12+-339933?style=for-the-badge&logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7%20(Server)%20%7C%205%20(Client)-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express-5.2-000000?style=for-the-badge&logo=express&logoColor=white)
![React](https://img.shields.io/badge/React-19.3-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Replica%20Set%20%7C%20Mongoose%209-47A248?style=for-the-badge&logo=mongodb&logoColor=white)
![Cloudflare R2](https://img.shields.io/badge/Storage-Cloudflare%20R2-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)

**A self-hosted, TypeScript full-stack cloud drive powered by Cloudflare R2 direct multipart uploads, optional edge media delivery, read-only document previews, multi-cloud imports, relationship-based access control (ReBAC), and MongoDB-backed multi-instance abuse protection.**

[Preview](#-application-showcase) • [Architecture](#-full-stack-architecture) • [Quick Start](#-getting-started) • [Security Pipeline](#-security--abuse-protection-pipeline) • [Storage & Uploads](#-cloudflare-r2-storage--direct-multipart-uploads) • [Data Model](#-mongodb-schema--index-architecture) • [API Catalog](#-rest-api-catalog) • [Deployment](#-production-deployment)

<br/>

<a href="./screenshots/production/MeghVaultLight.png">
  <img src="./screenshots/production/MeghVaultLight.png" alt="MeghVault Dashboard (Light Mode)" width="100%" />
</a>

*MeghVault workspace featuring light/dark/system themes, 16 accent presets, card radius and glass-intensity controls, cloud imports, and folder tree navigation.*

</div>

---

## 📸 Application Showcase

| Production Dark Theme | Production Light Theme |
| :---: | :---: |
| [![MeghVault Dark Mode](./screenshots/production/MeghVaultDark.png)](./screenshots/production/MeghVaultDark.png)<br/>**Dark Workspace**<br/><sub>High-contrast dark interface with storage meters, status indicators, and quick access.</sub> | [![MeghVault Light Mode](./screenshots/production/MeghVaultLight.png)](./screenshots/production/MeghVaultLight.png)<br/>**Light Workspace**<br/><sub>Clean light mode with customizable glass intensity and folder color palettes.</sub> |

| Custom Themed Workspace | Privacy & Security Settings |
| :---: | :---: |
| [![MeghVault Themed Workspace](./screenshots/production/MeghVaultThemed.png)](./screenshots/production/MeghVaultThemed.png)<br/>**Personalized Workspace**<br/><sub>Accent-colored UI controls, icon tint modes, and configurable card radius styles.</sub> | [![MeghVault Privacy and Security](./screenshots/production/MeghVaultSettings.png)](./screenshots/production/MeghVaultSettings.png)<br/>**Privacy & Security Hub**<br/><sub>Active browser session tracking, device sign-out, dual-OTP email change, and account lifecycle controls.</sub> |

---

## 📖 What is MeghVault?

**MeghVault** (from Sanskrit *Megh*, meaning "Cloud") is a private cloud storage and collaboration platform built as a TypeScript monorepo (`client/`, `server/`, `workers/file-gateway/`, and `infra/`).

### Key Capabilities (Current Version)
- **Direct-to-R2 Multipart Uploads**: Browsers upload 10 MiB parts directly to private **Cloudflare R2** via presigned URLs with signed `Content-Length` headers, atomic `storage_reservations` quota leases, and server-side object verification before publication.
- **Authenticated Media Delivery & Optional Edge Gateway**: Range-capable (HTTP 206) file streaming with `ETag`/`If-Range` validation, either through the Node.js API (`deliverMedia`) or an optional **Cloudflare Worker** (`workers/file-gateway`) that authorizes every request fresh against the origin.
- **Read-Only In-Browser Previews**: Lazily loaded viewers for Text/Code, DOCX (opaque-origin sandboxed iframe with self-hosted controller), PDF (self-hosted `pdfjs-dist` worker/CMaps/standard fonts), plus native Image (Fit image / Fit width), Video, and Audio playback — plus lazy WebP raster thumbnails generated via `sharp`.
- **Multi-Cloud Importer (NDJSON Live Progress)**: Import files and repositories from **Google Drive**, **Google Photos** (official Picker API), and **GitHub** (ZIP or unpacked folder tree), governed by live admin kill switches and a 31-day rolling import bandwidth allowance.
- **Relationship-Based Access Control (ReBAC)**: Owner, collaborator (`viewer` / `collaborator`), inherited folder permissions via materialized `ancestors[]`, and public share links with expiry, download toggle, and `bcrypt` password protection.
- **Hardened Multi-Instance Security**: 6-digit HMAC-hashed Email OTP, Google OAuth 2.0 (OIDC with CSRF state + nonce), GitHub OAuth 2.0, Cloudflare Turnstile replay-protected verification, disposable email domain filtering, per-network daily signup caps, trusted-origin CSRF checks, and MongoDB-backed shared rate limiters & concurrency leases.
- **Workspace Personalization & Governance**: Appearance preferences synced to MongoDB (display mode, 16 accents, sidebar accent, icon mode, card radius, glass intensity), 15 persisted folder colors, Starred, 24-hour TTL Activity feed, two-stage Trash, and an Admin panel with **Cloudflare GraphQL R2 storage analytics** and live import controls.

---

## 🏷️ Project Versions

| Package | Path | Version | Runtime / Key Tooling |
| :--- | :--- | :--- | :--- |
| Backend API | [`server/package.json`](./server/package.json) | `1.0.0` | Node.js ESM, Express `5.2.1`, Mongoose `9.11.4`, TypeScript `7.0.2` |
| Frontend SPA | [`client/package.json`](./client/package.json) | `0.1.0` | React `19.3.0`, Vite `8.4.1`, React Router `7.18.7`, TypeScript `5.x` |
| Edge Media Worker | [`workers/file-gateway/package.json`](./workers/file-gateway/package.json) | private | Cloudflare Workers (`wrangler` `4.170.0`, compat `2026-12-02`) |

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React `19.3.0`, Vite `8.4.1`, TypeScript `5`, React Router DOM `7.18.7`, TanStack Query `5.107.1`, Zustand `5.0.15`, CSS Modules (`*.module.css`), `@fontsource-variable/geist`, Lucide Icons, Iconify, `react-file-icon` |
| **Previews & Client Validation** | `pdfjs-dist` `6.5.438`, `docx-preview` `0.4.1`, `jszip` `3.10.2`, `react-syntax-highlighter` `16.1.2`, DOMPurify `3.5.1`, Zod `4.6.7` |
| **Backend** | Node.js (`20.12+`, `22+` recommended), Express `5.2.1`, Mongoose `9.11.4`, TypeScript `7.0.2` (native Go compiler), `tsx` `4.23.15`, `archiver` `8.0.0`, `unzipper` `0.12.5`, `sharp` `0.35.5`, `mime-types` `3.0.2`, `@dicebear/*` |
| **Database** | MongoDB Replica Set (or Atlas) — required for multi-document ACID transactions, strict `$jsonSchema` validators, TTL cleanup indexes, and shared rate-limit/lease stores |
| **Object Storage & Edge** | Cloudflare R2 via AWS SDK v3 (`@aws-sdk/client-s3`, `@aws-sdk/lib-storage`, `@aws-sdk/s3-request-presigner` `3.1178.0`), optional Cloudflare Worker (`meghvault-file-gateway`), Cloudflare GraphQL Analytics API |
| **Security & Auth** | `helmet` `8.3.0`, `express-rate-limit` `8.7.4` + MongoDB store, `bcrypt` `6.0.0`, Zod `4.6.7`, HMAC-SHA256 OTP/tickets/tokens, AES-256-GCM integration token encryption, Cloudflare Turnstile, Resend `6.37.0`, Google OAuth 2.0 (`google-auth-library` `11.3.3`), GitHub OAuth 2.0 |
| **Production Infra** | AWS S3 + CloudFront (`app.meghvault.cloud`), AWS EC2 `t3.micro` + Nginx + Certbot + PM2 (`api.meghvault.cloud`), Cloudflare DNS/Proxy/R2 |

---

## 🏗️ Full-Stack Architecture

```mermaid
flowchart TD
    Browser["Browser (React 19.3 + Vite 8.4 SPA)"]
    CloudFront["CloudFront + Private S3 (app.meghvault.cloud)"]
    CFProxy["Cloudflare Proxy / DNS (api.meghvault.cloud)"]
    Worker["Optional Cloudflare Worker (workers/file-gateway)"]
    Nginx["Nginx TLS Reverse Proxy (real-IP, unbuffered streaming)"]
    API["Express 5 API (Node.js dist/app.js on 127.0.0.1:4000)"]
    Mongo[("MongoDB Replica Set / Atlas")]
    R2[("Cloudflare R2 Private Bucket")]
    Cleanup["Background Cleanup Worker (60s + backoff)"]
    Providers["External Services (Resend, Turnstile, Google, GitHub, CF Analytics)"]

    Browser -->|Static SPA + PDF/DOCX assets| CloudFront
    Browser -->|HTTPS API + Signed HttpOnly Cookies| CFProxy
    CFProxy --> Nginx --> API
    CFProxy -.->|Optional edge media route| Worker
    Worker -.->|Origin auth + x-meghvault-media-gateway| CFProxy
    Worker -.->|R2 Binding PRIVATE_FILES| R2
    Browser -->|Direct 10 MiB Presigned PUT Parts| R2
    API --> Mongo
    API -->|Presign, Copy, Head, Stream, Delete, Thumbnails| R2
    API --> Providers
    Cleanup --> Mongo
    Cleanup --> R2
```

### Default Free Plan Quotas (`server/config/plans.ts`)
Applied to newly created accounts (existing account allocations are preserved; `setup.ts` backfills legacy accounts without `maxStorageInBytes` to 1 GiB):
- **Storage Quota**: `500 MiB` (`524,288,000` bytes) — includes retained items in Trash until permanently deleted.
- **Max Single Upload Size**: `300 MiB` (`314,572,800` bytes).
- **Cloud Import Bandwidth**: `1 GiB` (`1,073,741,824` bytes) per rolling **31-day cycle** anchored to account creation.

---

## 📁 Repository Structure

```text
MeghVault/
├── client/                          # React 19.3 + Vite 8.4 + TypeScript SPA
│   ├── components/
│   │   ├── account-storage/         # StorageMeter, ImportAllowanceMeter
│   │   ├── admin/                   # AdminDashboard, R2 card, ImportControls, UserManagement
│   │   ├── auth/                    # AuthPage, AuthForm, OAuthCallback, TurnstileChallenge
│   │   ├── brand/                   # MeghVaultLogo
│   │   ├── files/                   # MyFiles, UploadProvider, UploadTray, Folder/File cards, Table
│   │   │   ├── imports/             # Google Drive & GitHub picker modals, ImportSources
│   │   │   └── previews/            # DocumentPreview, MediaPreview, Pdf/Docx/Text viewers & README
│   │   ├── home/                    # HomeDashboard, HeroBanner, StatsGrid, QuickAccess, RecentFiles
│   │   ├── legal/                   # Terms & Privacy pages
│   │   ├── main-layout/             # MainLayout, Sidebar, MobileNavigation, ThemeController
│   │   ├── providers/               # QueryProvider, FilesQueryProvider, PreferencesSync
│   │   ├── recent/                  # RecentActivity feed
│   │   ├── settings/                # appearance, privacy-security, account, subscription tabs
│   │   ├── shared/                  # SharedContent & PublicSharedPage (/share/:token)
│   │   ├── starred/                 # StarredContent
│   │   ├── trash/                   # TrashContent
│   │   └── ui/                      # Button, Icons, ThemeSelect, ToastViewport
│   ├── lib/
│   │   ├── api/                     # Typed REST clients (files, direct-upload, admin, integrations, etc.)
│   │   ├── auth/                    # Session loader, OAuth callback, auth config
│   │   ├── build/                   # Vite plugin bundling versioned pdfjs assets
│   │   ├── files/                   # preview-policy, docx-document, pdf-preview-layout, rename, icons
│   │   ├── folders/                 # Folder color definitions
│   │   ├── hooks/                   # Current user profile, file access URL, home dashboard
│   │   ├── validation/              # Auth & file URL Zod validators
│   │   ├── preferences.ts           # Preference defaults & autosave batching
│   │   └── security-headers.ts      # CSP & security headers for preview/deployment parity
│   ├── public/                      # Static SVG avatars, logo icon, robots.txt
│   ├── src/                         # Entry (main.tsx), router.tsx, workspace-routes.ts, route wrappers
│   ├── stores/                      # Zustand stores (files-ui, listing-view, main-layout, settings, shared-ui, toast)
│   ├── styles/                      # globals.css, startup.css
│   ├── tests/unit/                  # 22 unit test files
│   ├── .env.example                 # Client env template
│   └── vite.config.ts               # Dev/preview /api proxy & security headers
│
├── server/                          # Express 5.2 + Mongoose 9.11 + TypeScript 7 Backend
│   ├── config/                      # db.ts, setup.ts, plans.ts, abuseProtection.ts
│   ├── controller/                  # REST controllers (+ integrations/google-drive, google-photos, github)
│   ├── data/email-policy/           # Disposable email domain snapshot (10,455 lines, CC0)
│   ├── maintenance/                 # database/ (backfill ancestors, encrypt tokens), storage/ (checkR2, r2-cors.json)
│   ├── middlewares/                 # auth, adminVerify, rateLimit, throttler, validate, emailPolicy, securityHeaders, requireTrustedOrigin
│   ├── models/                      # user, directory, file, share, session, otp, starred, activity
│   ├── routes/                      # Express routers (+ uploads.route.ts & integrations/)
│   ├── scripts/                     # build.mjs, checkLocalConfig.ts, setRole.ts, encryptGithubTokens.ts
│   ├── services/                    # directUpload, multipartStorage, objectStorage, storageProvider, storageQuota,
│   │                                # mediaDelivery, thumbnail, cleanupWorker, importBandwidth, importSettings,
│   │                                # cloudflareAnalytics, turnstile, emailPolicy, signupAbuse, rateLimitStore,
│   │                                # throttleLease, accountDeletion, encryption, googleTokenStorage, otp, session, auth, sendOTP
│   ├── tests/                       # unit/ (26 files), integration/ (6 scripts), security/routeInventory.ts
│   ├── types/                       # Express augmentations, record & import settings types
│   ├── utils/                       # authorizeAccess, directoryHierarchy, directorySize, cookie, token,
│   │                                # httpRange, fileContentType, fileRename, folderColor, importEvents, uploadLimit, etc.
│   ├── validators/                  # Zod v4 schemas across all routes
│   ├── .env.example                 # Server env template
│   ├── app.ts                       # Startup (DB, import settings, cleanup worker, HTTP listen)
│   └── httpApp.ts                   # Express app factory, CORS, rate limit, 5xx redaction, routes
│
├── workers/file-gateway/            # Optional Cloudflare Worker for edge R2 media streaming
│   ├── worker.mjs                   # Origin-authorized range streamer
│   ├── wrangler.jsonc               # Worker config & R2 bucket binding
│   └── sync-secret.mjs              # Secret sync helper
│
├── infra/                           # Production deployment configs & runbooks
│   ├── branding/                    # OAuth icons & verification notes
│   ├── cloudfront/app-router.js     # CloudFront viewer-request SPA rewrite function
│   ├── nginx/                       # api.conf, cloudflare-realip.conf, error.html, renew-nginx.sh, ERROR-PAGES.txt
│   ├── DEPLOYMENT.txt               # Production deployment record (S3/CF/EC2/Atlas/R2)
│   └── DRIVE-THEME-FIXES.txt        # Frontend drive/theme notes
│
├── screenshots/production/          # UI showcase screenshots
└── README.md
```

---

## ⚡ Getting Started

### 1. Prerequisites
- **Node.js**: `v20.12+` (`v22+` recommended — `local:check` uses `util.parseEnv`).
- **MongoDB**: Local Replica Set (`?replicaSet=rs0`) or MongoDB Atlas (required for ACID transactions).
- **Cloudflare R2**: Private bucket + bucket-scoped S3 API credentials (`R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`).
- **Resend API key**: For sending Email OTP verification codes and security notices.
- **Optional**: Google Cloud OAuth credentials (SSO + Drive + Photos Picker API), GitHub OAuth App (SSO + Repo Import), Cloudflare Turnstile keys, and Cloudflare Analytics read token.

### 2. Configure Environment Variables

#### Backend (`server/.env`)
```bash
cd server
cp .env.example .env
```

Key settings (see [`server/.env.example`](./server/.env.example) for the complete list including all rate-limit and process-throttler knobs):

```env
# Runtime & Origins
PORT=4000
HOST=127.0.0.1
NODE_ENV=development
CLIENT_URL=http://localhost:3000
CORS_ORIGINS=
TRUST_PROXY_CIDRS=loopback

# Database (Replica Set required)
MONGO_URI=mongodb://localhost:27017/meghvault?replicaSet=rs0

# Cloudflare R2 Object Storage
STORAGE_PROVIDER=r2
R2_ACCOUNT_ID=your_cloudflare_account_id
R2_BUCKET_NAME=meghvault-storage
R2_ENDPOINT=https://your_cloudflare_account_id.r2.cloudflarestorage.com
R2_ACCESS_KEY_ID=your_bucket_scoped_r2_access_key_id
R2_SECRET_ACCESS_KEY=your_r2_secret_access_key

# Optional Cloudflare R2 GraphQL Analytics (Admin Panel)
CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id
CLOUDFLARE_ANALYTICS_API_TOKEN=

# Optional Edge Media Gateway (leave empty locally for Node streaming)
MEDIA_GATEWAY_SECRET=
MEDIA_STREAM_MAX_PER_PROCESS=32
MEDIA_STREAM_MAX_PER_USER=8

# Security Secrets (min 32 chars each; keep stable across deployments)
MY_SECERT_KEY=your_super_secret_cookie_signing_key_min_32_characters
OTP_HASH_SECRET=your_otp_hash_secret_minimum_32_characters
TOKEN_ENCRYPTION_SECRET=your_64_character_hex_encryption_secret_here
SIGNUP_RATE_LIMIT_SECRET=

# Cookies (HTTPS production: COOKIE_SECURE=true)
COOKIE_SECURE=false
COOKIE_SAME_SITE=lax

# Abuse Protection & Imports
IMPORTS_ENABLED=true
EMAIL_DOMAIN_ALLOWLIST=
EMAIL_DOMAIN_BLOCKLIST=
SIGNUPS_PER_NETWORK_PER_DAY=10
TURNSTILE_REQUIRED=false
TURNSTILE_SECRET_KEY=

# Email (Resend)
RESEND_KEY=re_your_resend_api_key_here

# Google OAuth & Integrations
GOOGLE_CLIENT_ID=your_google_client_id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback
GOOGLE_DRIVE_REDIRECT_URI=http://localhost:3000/api/google-drive/callback
GOOGLE_PHOTOS_REDIRECT_URI=http://localhost:3000/api/google-photos/callback

# GitHub OAuth & Repo Integration
GITHUB_CLIENT_ID=your_github_client_id
GITHUB_CLIENT_SECRET=your_github_client_secret
GITHUB_REDIRECT_URI=http://localhost:3000/api/auth/github/callback
```

> **Note**: The exact env var spelling for the cookie/HMAC signing key is `MY_SECERT_KEY`. Never commit `.env` or `.env.production`.

#### Frontend (`client/.env`)
```bash
cd ../client
cp .env.example .env
```

```env
# Same-origin API path: Vite proxies /api -> http://127.0.0.1:4000 in dev & preview
VITE_API_BASE_URL=/api
VITE_TURNSTILE_SITE_KEY=

# Google Picker API browser key & Cloud project number (App ID)
VITE_GOOGLE_API_KEY=your-google-picker-api-key
VITE_GOOGLE_APP_ID=your-google-cloud-project-number
```

### 3. Install Dependencies & Run Locally

**Terminal 1 — Backend API (`http://127.0.0.1:4000`):**
```bash
cd server
npm install
npm run dev
# Automatically runs `predev` -> `npm run db:setup` (syncs validators, migrations & TTL indexes)
```

**Terminal 2 — Frontend SPA (`http://localhost:3000`):**
```bash
cd client
npm install
npm run dev
```

Open `http://localhost:3000`. Vite proxies `/api` to `http://127.0.0.1:4000` so cookies remain same-origin during development.

### 4. Useful Verification & Admin Commands

```bash
# In server/
npm run local:check          # Validate local env parity (supports -- --db --http)
npm run storage:check        # Probe R2 bucket access, CORS, multipart size enforcement & replay protection
npm run db:setup             # Sync MongoDB $jsonSchema validators, indexes & one-time migrations
npm run set-role -- user@example.com Admin   # Promote or demote a user role
npm run typecheck            # Type-check server (TypeScript 7)
npm run build                # Compile server to dist/ (--singleThreaded, GOMEMLIMIT=384MiB) + copy data/
npm test                     # Run 26 server unit test suites (tsx --test)
npm run test:client          # Run client unit test suites via tsx --test

# In client/
npm run typecheck            # Type-check client (tsc --noEmit)
npm run lint                 # Run ESLint
npm run build                # Type-check & build production bundle + versioned PDF assets to dist/

# In workers/file-gateway/
npm run check                # Dry-run Wrangler bundle check
npm run secret:sync          # Sync MEDIA_GATEWAY_SECRET to Worker
npm run deploy               # Deploy Worker (verify routes in wrangler.jsonc first)
```

---

## 🛡️ Security & Abuse Protection Pipeline

Every request flows through layered defenses before touching business logic:

```mermaid
flowchart LR
    Req["Incoming Request"] --> H["1. Security Headers (Helmet + CSP/HSTS/COOP)"]
    H --> CORS["2. Strict Origin CORS + TRUST_PROXY_CIDRS"]
    CORS --> GL["3. Global IP Guard (1200 / 15m per process)"]
    GL --> Redact["4. Centralized 5xx JSON Error Redactor"]
    Redact --> Auth["5. Auth / OptionalAuth + requireTrustedOrigin"]
    Auth --> RL["6. MongoDB Shared Rate Limiters (IP / User / Target)"]
    RL --> Z["7. Zod v4 Schema Validation (Express 5 safe)"]
    Z --> TH["8. Surgical Throttler + MongoDB Lease Semaphore"]
    TH --> Handler["Controller Handler"]
```

1. **Security Headers**:
   - Backend (`securityHeaders.middleware.ts`): Helmet with CSP, HSTS (1 year, subdomains, preload), `nosniff`, `SAMEORIGIN`, `strict-origin-when-cross-origin`, `Permissions-Policy`, `COOP: same-origin-allow-popups` (relaxed to `unsafe-none` on OAuth callback routes so popup openers stay intact), `CORP: cross-origin`, `hidePoweredBy`.
   - Frontend (`client/lib/security-headers.ts`): Production CSP matching Google Picker, Cloudflare Turnstile, `api.meghvault.cloud`, and signed R2 HTTPS uploads.
2. **Trusted Origin & CORS Enforcement**: Exact allowlist built from `CLIENT_URL` and `CORS_ORIGINS` (plus localhost dev origins outside production). `requireTrustedOrigin` guards OTP, sign-in, logout, session revocation, and admin import settings writes against cross-site requests.
3. **Centralized 5xx Error Redaction**: `httpApp.ts` intercepts any JSON response with status `>= 500` and replaces the body with a generic error message (preserving only numeric `retryAfter`), while `safeLogError` scrubs sensitive details in logs.
4. **MongoDB-Backed Shared Rate Limiting (`rateLimitStore.service.ts`)**: Atomic fixed-window counters in `api_rate_limits` using SHA-256 hashed keys (`privateLimitKey`). Default windows include:
   - Global IP guard: `1200` / 15 min (per process, pre-DB)
   - OTP send (IP & target/recipient): `5` / 10 min
   - Auth verification (IP/user & target): `10` / 15 min
   - Share password checks: `10` / 15 min per client, `50` / 15 min per resource
   - Direct upload start: `60` / 15 min; upload control: `600` / 15 min; abort: `120` / 15 min
   - ZIP exports: `20` / 15 min; cloud import start: `30` / 15 min; OAuth: `60` / 15 min
   - Mutations: `120` / min; provider reads: `120` / min; user search: `30` / min; logout: `30` / min
   - Thumbnails: `180` / min; preferences PATCH: `30` / min (plus client 800ms debounce, min 2.5s interval)
5. **Surgical Concurrency Throttlers (`throttler.middleware.ts`)**: Combines per-client in-flight caps, minimum spacing, token buckets, per-process caps (`THROTTLE_PROCESS_*`), and **renewable MongoDB `api_throttle_leases` semaphores** (120s TTL, 30s heartbeat). Slots stay held via `trackThrottledWork` until both the async controller *and* HTTP response stream finish.
6. **Zod v4 Request Validation (`validate.middleware.ts`)**: Strictly parses `params`, `query` (safely overriding Express 5's getter-only `req.query` via `Object.defineProperty`), `body` (2 MiB JSON cap for avatar data URLs; 64 KiB urlencoded), and `headers`. Request data is preserved verbatim; HTML sanitization runs at markup sinks (e.g., DOMPurify on the client) rather than rewriting inputs.
7. **Authentication, Turnstile & Email Policy**:
   - **6-digit Email OTP** hashed with HMAC-SHA256 (`OTP_HASH_SECRET` or `MY_SECERT_KEY`), **3-minute TTL**, **60-second resend cooldown**, and atomic attempt tracking (**5 max attempts** before invalidation).
   - **Disposable Email Blocklist**: Rejects disposable domains against `server/data/email-policy/disposable-domains.txt` (10,455 source lines) with label-boundary subdomain matching. Manual `EMAIL_DOMAIN_ALLOWLIST` overrides both the snapshot and `EMAIL_DOMAIN_BLOCKLIST`.
   - **Cloudflare Turnstile**: Verified server-side (`action === "auth-otp"`, hostname allowlist) with single-use SHA-256 token redemption recorded in `turnstile_redemptions`.
   - **Network Signup Cap**: `SIGNUPS_PER_NETWORK_PER_DAY` (default `10`) tracked via HMAC-hashed IP subnet inside the account-creation transaction (`signup_rate_limits`), so failed signups never consume slots.
   - **Encrypted Integration Tokens**: Google Drive, Google Photos, and GitHub access/refresh tokens are encrypted at rest with **AES-256-GCM** (`iv:authTag:cipherHex` via `TOKEN_ENCRYPTION_SECRET`). Plaintext legacy credentials are rejected or migrated safely.
   - **Sessions**: Signed `HttpOnly` cookie (`sid`, **31-day TTL**, `SameSite=Lax` default, `Secure` in production), **max 2 active sessions per user**, storing device/browser/OS/masked-IP metadata and `lastActiveAt` (throttled writes every 5 min).

---

## ☁️ Cloudflare R2 Storage & Direct Multipart Uploads

Active object storage uses **Cloudflare R2** (`STORAGE_PROVIDER=r2`). Browser file bytes bypass the Node.js server completely:

```mermaid
sequenceDiagram
    autonumber
    actor Client as Browser (UploadProvider)
    participant API as Express API (/api/file/uploads)
    participant DB as MongoDB (Replica Set)
    participant R2 as Cloudflare R2

    Client->>API: POST /initiate { name, size, parentId, purpose, contentType }
    API->>DB: Lock account + rootDir, check quota & reserve bytes (storage_reservations)
    API->>R2: CreateMultipartUpload (or empty PutObject for 0 B)
    API-->>Client: 200 { sessionId, partSize: 10 MiB, parts: [{ number, size, url }], expiresAt }
    loop Each 10 MiB Part
        Client->>R2: PUT presigned URL (signed Content-Length, 300s expiry)
        R2-->>Client: 200 ETag
    end
    Client->>API: POST /:sessionId/complete
    API->>R2: ListParts -> CompleteMultipartUpload -> HeadObject verify -> Copy to finalKey
    API->>DB: Transaction: publish File record, update cached folder size, release reservation
    API-->>Client: 200 { fileId, status: "ready" }
```

- **Pending limits**: Up to **5** concurrent pending file uploads per actor (**1** for profile images); max **10,000** parts; **15-minute** session expiry.
- **Upload integrity**: Every presigned part URL enforces `X-Amz-SignedHeaders` containing `content-length`. Completion verifies exact part count, order, ETags, and byte size, copying from `storage/_pending/<id>/<id>.<ext>` (or `profile/_pending/...`) to the canonical `storage/<id>.<ext>` (or `profile/<id>.webp`) key.
- **Profile images**: Validated PNG/JPEG/WebP up to 1 MB with a 30-second cooldown, stored in R2 (`r2:profile/<id>.webp`), served via `/api/user/profile-image/:imageId`, and cleaned up via `profile_cleanup` queue when replaced or deleted.
- **Thumbnails (`thumbnail.service.ts`)**: Lazy WebP raster thumbnails (PNG/JPEG/GIF/WebP sources ≤ 16 MiB, ≤ 24 MP) encoded by `sharp` (max 480×360, quality 72, metadata stripped) and stored at `thumbnails/v1/<fileId>.webp` with MongoDB `file_thumbnails` leases and HTTP `ETag`/`304` support.
- **Background Cleanup Worker (`cleanupWorker.service.ts`)**: Runs after startup when R2 is configured, executing sequentially every 60s (with exponential jittered backoff up to 15 min on failure and a 20s timeout) to purge expired uploads (`cleanExpiredUploads`), queued account-deletion objects (`cleanAccountDeletionJobs`), and orphaned thumbnails (`cleanOrphanThumbnails`).
- **Legacy Disk Fallback**: Existing `file.controller.ts` read/legacy-upload paths retain disk helpers (`server/storage/`) for records without a `storageKey`, while all new direct uploads target R2.

### Optional Edge Media Gateway (`workers/file-gateway/worker.mjs`)
- Intercepts GET/HEAD requests for `/api/file/*`, `/api/share/public/:token/stream(/*)`, and `/api/user/profile-image/:id` (skipping thumbnails and `?accessUrl=true`).
- Strips untrusted `x-meghvault-media-gateway` and `x-real-ip` client headers; forwards only Cloudflare's `cf-connecting-ip`.
- Calls origin with `MEDIA_GATEWAY_SECRET` to authorize every request fresh (`X-MeghVault-Media: authorized`).
- Reads directly from R2 `PRIVATE_FILES` binding with HTTP 206 byte ranges, `ETag`, `If-Range`, and `private, no-store` headers.

> **Deployment note**: [`workers/file-gateway/wrangler.jsonc`](./workers/file-gateway/wrangler.jsonc) currently holds `app.meghvault.cloud/api/*` routes. Do not deploy it unchanged for the split `api.meghvault.cloud` production architecture without updating its routes.

---

## 📄 In-Browser Document Previews

Read-only preview details (see [`client/components/files/previews/README.md`](./client/components/files/previews/README.md)):
- **Shared UX**: Lazy viewer loading, unified shimmer skeleton (respecting `prefers-reduced-motion`), native fullscreen + viewport expansion fallback, and clean download fallback on errors or password-protected PDFs.
- **Text / Code**: First `1 MiB`, `200` lines/view, UTF-8 & BOM-marked UTF-16, syntax highlighting for views ≤ `50,000` chars.
- **DOCX**: Up to `8 MiB` zip, `2,000` entries, `32 MiB` expanded bytes, `2 MiB` main XML, `100` sections. External relationships & HTML altChunks disabled. Rendered inside an opaque-origin sandboxed iframe with a self-hosted controller communicating via `MessagePort` (cross-run literal search up to 1,000 matches, desktop paper view / mobile reading view).
- **PDF**: Up to `25 MiB`, self-hosted `pdfjs-dist` worker, CMaps & standard fonts bundled under `dist/assets/pdfjs/<version>/`. One page rendered at a time (canvas ≤ 4 MP, images ≤ 16 MP), 25–300% zoom (100% = 96 DPI), Fit page / Fit width, extracted text view; XFA/WASM/scripts disabled.
- **Media**: Native `<img>` (Fit image / Fit width when expanded without magnifying compact thumbnails), `<video>`, and `<audio>` with HTTP 206 Range seeking.

---

## 🔄 Multi-Cloud Integrations & Sharing

### Cloud Imports (Google Drive, Google Photos, GitHub)
- **Google Drive**: OAuth scope `drive.readonly` + `userinfo.email`, Google Picker UI on client, NDJSON progress streaming, AES-256-GCM encrypted access & refresh tokens with automatic legacy token migration (`googleTokenStorage.service.ts`).
- **Google Photos**: Official Google Photos Picker API (`photospicker.mediaitems.readonly` scope), polling picking session status/items, NDJSON import stream.
- **GitHub**: OAuth scopes `repo read:user user:email`, repo & branch browser, import as ZIP or unpacked native folder tree via `unzipper`, AES-256-GCM encrypted tokens.
- **Governance & Metering**:
  - Live toggleable global & per-provider switches (`application_settings` doc `cloud-imports`, optimistic revision locking, `import_settings_audit` trail) editable from Admin Panel, plus `IMPORTS_ENABLED=false` emergency env override.
  - Per-account 31-day rolling import bandwidth allowance (`import_bandwidth_counters`), pre-charging 4 MiB blocks inside MongoDB transactions and refunding unused bytes on clean teardown.

### Sharing & ReBAC
- **Collaborator Roles**: `viewer` (read/download) and `collaborator` (upload/rename/organize). Access inherits down directory hierarchies via materialized `ancestors[]`.
- **Public Share Links**: 12-char URL-safe `shareToken` (sparse index), `restricted`/`public` visibility, `allowDownload` toggle, `bcrypt` password protection, and expiry presets (`1h`, `24h`, `7d`, `30d`, `never`).
- **Ephemeral Share Tickets**: 2-minute HMAC-signed tickets (`x-share-ticket` header or `?ticket=` query) authorize streaming of password-unlocked shared resources.
- **Save to My Drive**: Authenticated users can copy shared items into their root directory (`POST /api/share/:resourceType/:resourceId/import-to-root`), subject to storage quota.

---

## 🗄️ MongoDB Schema & Index Architecture

MeghVault uses a MongoDB Replica Set with strict `$jsonSchema` validation (`config/setup.ts`), `BigInt`/`Long` byte sizes, materialized ancestor arrays, and automated TTL expiry indexes.

### Core Collections

```mermaid
flowchart TD
    Users["users (plan, role, quotas, preferences, authProvider, integrations)"]
    Dirs["directories (parentDirId, ancestors[], size Long, color, trash state)"]
    Files["files (storageKey, storageProvider: r2, size Long, trash state)"]
    Shares["shares (resourceType+resourceId unique, collaborators[], linkSettings)"]
    Sessions["sessions (TTL 31d, device/browser/OS, maskedIp, lastActiveAt)"]
    OTP["otps (TTL 3m, HMAC digest, attempts max 5)"]
    Starred["starreds (unique userId+resourceId)"]
    Activities["activities (TTL 24h, 11 actions incl. color)"]

    Users -->|rootDirId| Dirs
    Sessions -->|userId| Users
    Dirs -->|parentDirId / ancestors| Dirs
    Files -->|parentDirId| Dirs
    Files -->|userId| Users
    Shares -->|ownerId| Users
    Starred -->|userId| Users
    Activities -->|userId| Users
```

| Collection | Key Fields & Notes | Key Indexes |
| :--- | :--- | :--- |
| `users` | `email`, `name`, `profile` (`r2:profile/<id>.webp`, URL, or Dicebear SVG), `profileImageLastChangedAt`, `role` (`User`/`Admin`), `plan` (`free`), `maxStorageInBytes` / `maxUploadSize` / `maxImportBandwidthInBytes` (`Long`), `rootDirId`, `authProvider`, `integrations` (AES-256-GCM encrypted tokens), `preferences` (displayMode, 16 accents, sidebar/icon modes, cardRadiusStyle, glassIntensity) | Unique `{ email: 1 }` |
| `directories` | `name`, `userId`, `parentDirId` (`null` for root), `ancestors[]`, `size` (`Long`, includes retained trash), `source` (`meghvault`/`google-drive`/`google-photos`/`github`/`instagram`), `color` (15 palette keys), `isTrashed`, `trashedAt`, `trashedDirectly`, `originalParentDirId` | `{ parentDirId: 1, isTrashed: 1 }`, `{ userId: 1, isTrashed: 1, trashedDirectly: 1, trashedAt: -1 }`, `{ userId: 1, ancestors: 1 }`, `{ ancestors: 1 }` |
| `files` | `name`, `extension`, `storageKey`, `storageProvider` (`"r2"`), `size` (`Long`), `userId`, `parentDirId`, `source`, trash fields. Pre-delete hook removes R2 object and schedules thumbnail check. | `{ parentDirId: 1, isTrashed: 1 }`, `{ userId: 1, isTrashed: 1, trashedDirectly: 1, trashedAt: -1 }` |
| `shares` | `resourceType`, `resourceId`, `ownerId`, `collaborators[]` (`viewer`/`collaborator`), `linkSettings` (`isEnabled`, `shareToken`, `visibility`, `expiresAt`, `allowDownload`, `isPasswordProtected`, `passwordHash`) | Unique `{ resourceType: 1, resourceId: 1 }`, sparse `{ "linkSettings.shareToken": 1 }`, `{ "collaborators.userId": 1, resourceType: 1 }` |
| `sessions` | `userId`, `authMethod` (`email`/`google`/`github`/`unknown`), `deviceType`, `browserName`, `browserVersion`, `osName`, `maskedIpAddress`, `lastActiveAt`, `expiresAt`, `createdAt` | `{ userId: 1, lastActiveAt: -1, createdAt: -1 }`, **TTL 31d** on `{ createdAt: 1 }` |
| `otps` | `email`, `otp` (HMAC-SHA256 hex), `attempts` (`0..5`), `createdAt` | Unique `{ email: 1 }`, **TTL 3m** on `{ createdAt: 1 }` |
| `starreds` | `userId`, `resourceType`, `resourceId` | Unique `{ userId: 1, resourceId: 1 }`, `{ userId: 1, resourceType: 1 }` |
| `activities` | `userId`, `resourceType`, `resourceId`, `action` (`upload`, `view`, `download`, `rename`, `share`, `star`, `restore`, `trash`, `import`, `move`, `color`), `details` | `{ userId: 1, createdAt: -1 }`, `{ userId: 1, resourceId: 1, action: 1, createdAt: -1 }`, `{ resourceType: 1, resourceId: 1 }`, **TTL 24h** on `{ createdAt: 1 }` |

### Operational & Security Collections
| Collection | Purpose |
| :--- | :--- |
| `upload_sessions` & `storage_reservations` | Direct multipart upload state machine & atomic byte quota leases (TTL cleanup) |
| `storage_write_intents` | In-flight R2 import write tracking |
| `storage_deletion_jobs` | Durable R2/legacy deletion queue written atomically during account deletion |
| `profile_cleanup` | Queued replaced/deleted R2 profile images checked before deletion |
| `file_thumbnails` | Per-file thumbnail state (`working`/`ready`/`skipped`), lease, and ETag |
| `application_settings` & `import_settings_audit` | `cloud-imports` kill switches with optimistic revision lock & audit trail |
| `import_bandwidth_counters` | 31-day rolling import byte usage per user (TTL cleanup) |
| `api_rate_limits`, `preference_rate_limits`, `session_management_limits`, `import_settings_rate_limits`, `signup_rate_limits` | Shared multi-instance MongoDB rate-limit counters (TTL cleanup) |
| `api_throttle_leases` | Distributed renewable concurrency semaphores (TTL cleanup) |
| `turnstile_redemptions` | Single-use SHA-256 Turnstile token replay prevention (TTL cleanup) |
| `security_state` | `admin-membership` lock document serializing role changes & last-admin deletion checks |
| `schema_migrations` | Idempotent migration markers run by `npm run db:setup` |

### ACID Transaction Guarantees
- **Direct Upload Init & Complete**: Locks account + root folder (`__v` increment), validates quota/reservations, publishes file record, and refreshes cached recursive folder sizes.
- **Directory Moves & Subtree Hierarchy**: Updates `parentDirId`, rewrites descendant `ancestors[]` in a single pipeline update, prevents cycles, and recalculates source/destination folder sizes.
- **Permanent Account Deletion**: Atomically verifies last-admin safety, inserts durable `storage_deletion_jobs`, deletes all metadata/shares/activities/sessions/OTPs/user (never deletes object bytes before DB commit).
- **Dual-OTP Email Change & Ownership Transfer**: Atomically updates identity/ownership, detaches obsolete OAuth IDs, and keeps collaborator records consistent.
- **Admin Import Settings Updates**: Optimistic `revision` CAS inside a majority-write transaction with audit logging.

---

## 📡 REST API Catalog

> Auth routes are mounted at both `/api/auth` and `/auth`. Drive and Photos routes are mounted at `/api/google-*` and `/auth/google-*`. Activity routes are mounted at `/api/recent` and `/api/activity`. Delete-account routes are mounted at both `/api/delete-account/*` and `/api/user/delete-account/*`.

### Auth & OTP
| Method | Endpoint | Protection | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/otp` | Trusted origin + Rate limits + Turnstile + Email policy | Generate & email 6-digit OTP (60s cooldown, 3m TTL) |
| `POST` | `/api/auth` | Trusted origin + Rate limits + Zod | Verify OTP, create/link user & issue 31-day session cookie |
| `GET` | `/api/auth/google` | OAuth rate limit | Start Google OAuth 2.0 (OIDC + nonce + state cookie) |
| `GET` | `/api/auth/google/callback` | OAuth rate limit + Zod | Google OAuth callback (popup `postMessage`) |
| `GET` | `/api/auth/github` | OAuth rate limit | Start GitHub OAuth 2.0 |
| `GET` | `/api/auth/github/callback` | OAuth rate limit + Zod | GitHub OAuth callback (popup `postMessage`) |

### User, Sessions, Preferences & Subscription
| Method | Endpoint | Protection | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/user/session-status` | Optional auth | Guest-safe probe (`{ role: null }` or `{ role }`) |
| `GET` | `/api/user/session` | `checkAuth` | Strict session probe (401 for guests) |
| `GET` | `/api/user` | `checkAuth` | Current user profile & storage summary |
| `PATCH` | `/api/user/profile` | `checkAuth` + Upload throttler + Zod | Update display name / avatar |
| `GET` | `/api/user/profile-image/:imageId` | `checkAuth` | Deliver R2-stored WebP profile avatar |
| `GET` | `/api/user/subscription` | `checkAuth` | Current plan, limits & import allowance |
| `GET` | `/api/user/preferences` | `checkAuth` | Fetch synced appearance preferences |
| `PATCH` | `/api/user/preferences` | `checkAuth` + 30/min limiter + Zod | Patch appearance preferences |
| `GET` | `/api/user/sessions` | `checkAuth` | List active sessions (up to 20, device/OS/masked IP) |
| `DELETE` | `/api/user/sessions/:sessionId` | `checkAuth` + Trusted origin + Limiter | Revoke a single session |
| `POST` | `/api/user/sessions/revoke-others` | `checkAuth` + Trusted origin + Limiter | Revoke all other active sessions |
| `POST` | `/api/user/logout` | Trusted origin + Logout limiter | Log out current session |
| `POST` | `/api/user/logout-all` | `checkAuth` + Trusted origin + Logout limiter | Revoke all user sessions |
| `POST` | `/api/user/change-email/request-old-otp` | `checkAuth` + OTP limits + Email policy | Step 1: Send OTP to current email |
| `POST` | `/api/user/change-email/verify-old-otp` | `checkAuth` + Auth limits + Email policy | Step 2: Verify old OTP, issue 10m HMAC token |
| `POST` | `/api/user/change-email/resend-new-otp` | `checkAuth` + OTP limits + Email policy | Step 3: Send OTP to new email |
| `POST` | `/api/user/change-email/confirm-new-otp` | `checkAuth` + Account throttler + Email policy | Step 4: Commit email & detach old OAuth IDs |
| `POST` | `/api/user/transfer-ownership/request-otp` | `checkAuth` + OTP limits | Request ownership transfer OTP |
| `POST` | `/api/user/transfer-ownership/confirm` | `checkAuth` + Account throttler | Atomically transfer account data to recipient |
| `POST` | `/api/delete-account/request-otp` | `checkAuth` + OTP limits | Request permanent account deletion OTP |
| `POST` / `DELETE` | `/api/delete-account/confirm` / `/api/delete-account` | `checkAuth` + Account throttler | Atomic account purge + queued R2 deletion |

### Directories, Files, Direct Uploads & Move
| Method | Endpoint | Protection | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/directory` / `/api/directory/:id` | `checkAuth` | List root or folder contents & breadcrumbs |
| `GET` | `/api/directory/tree` | `checkAuth` + Metadata throttler | Folder hierarchy tree for move picker |
| `POST` | `/api/directory` / `/api/directory/:parentDirId` | `checkAuth` + Zod | Create root folder or subfolder |
| `PATCH` | `/api/directory/:id` | `checkAuth` + Zod | Rename folder |
| `PATCH` | `/api/directory/:id/color` | `checkAuth` + Zod | Update persisted folder color (15 presets) |
| `PATCH` | `/api/directory/:id/move` | `checkAuth` + Heavy mutation throttler | Move folder (cycle check + `ancestors[]` rewrite) |
| `DELETE` | `/api/directory/:id` | `checkAuth` + Heavy mutation throttler | Soft-delete folder |
| `GET` | `/api/directory/:id/download` | `checkAuth` + ZIP limit/throttler | Stream folder tree as ZIP |
| `POST` | `/api/file/uploads/initiate` | `checkAuth` + Upload start limit | Create multipart R2 session & reserve quota |
| `POST` | `/api/file/uploads/:sessionId/parts` | `checkAuth` + Upload control limit | Re-sign presigned 10 MiB part PUT URLs |
| `POST` | `/api/file/uploads/:sessionId/complete` | `checkAuth` + Upload completion throttler | Verify parts, copy to final key & commit File |
| `POST` | `/api/file/uploads/:sessionId/abort` | `checkAuth` + Upload abort limit | Abort multipart upload & release quota |
| `GET` | `/api/file/uploads/:sessionId` | `checkAuth` + Upload control limit | Poll upload session status |
| `POST` | `/api/file` / `/api/file/:parentDirId` | `checkAuth` + Upload throttler | Legacy streamed upload endpoint |
| `GET` | `/api/file/:id/thumbnail` | `checkAuth` + 180/min limit | Lazy WebP thumbnail (`ETag`/`304`) |
| `GET` | `/api/file/:id` / `/:id/:filename` / `/stream/:id/:filename` | `checkAuth` (or ticket) | Stream/download/preview file (HTTP 206) |
| `PATCH` | `/api/file/:id` | `checkAuth` + Zod | Rename file (preserving extension) |
| `PATCH` | `/api/file/:id/move` | `checkAuth` + Heavy mutation throttler | Move file |
| `DELETE` | `/api/file/:id` | `checkAuth` + Heavy mutation throttler | Soft-delete file |
| `POST` | `/api/items/bulk-move` | `checkAuth` + Heavy mutation throttler | Move multiple files/folders |
| `PATCH` | `/api/items/move` | `checkAuth` + Heavy mutation throttler | Unified single-item move |
| `GET` | `/api/items/download-zip` | `checkAuth` + ZIP limit/throttler | Stream selected items as ZIP |
| `GET` | `/api/items/folder-tree` | `checkAuth` + Metadata throttler | Folder hierarchy tree |

### Sharing & Public Links
| Method | Endpoint | Protection | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/share/public/:token` | Optional auth + Provider read limit | Fetch public share info |
| `POST` | `/api/share/public/:token/verify-password` | Password limit + bcrypt throttler | Verify password & issue share ticket |
| `GET` | `/api/share/public/:token/download` | Optional auth + ZIP limit/throttler | Download shared folder as ZIP |
| `GET` | `/api/share/public/:token/stream` / `/:fileId` | Optional auth | Stream shared file (HTTP 206 / edge gateway) |
| `GET` | `/api/share/shared-with-me` | `checkAuth` | List items shared with current user |
| `GET` | `/api/share/users/search` | `checkAuth` + Search limit (30/m) | Search registered users to invite |
| `POST` | `/api/share/:resourceType/:resourceId/unlock` | `checkAuth` + bcrypt throttler | Unlock password-protected shared asset |
| `GET` | `/api/share/:resourceType/:resourceId` | `checkAuth` | Get collaborators & link settings |
| `POST` | `/api/share/:resourceType/:resourceId/import-to-root` | `checkAuth` + Heavy mutation throttler | Copy shared resource into user's root |
| `POST` | `/api/share/:resourceType/:resourceId/collaborators` | `checkAuth` + Zod | Invite collaborator (`viewer`/`collaborator`) |
| `PATCH` | `/api/share/:resourceType/:resourceId/collaborators/:targetUserId` | `checkAuth` + Zod | Change collaborator role |
| `DELETE` | `/api/share/:resourceType/:resourceId/collaborators/:targetUserId` | `checkAuth` | Remove collaborator |
| `PATCH` | `/api/share/:resourceType/:resourceId/link` | `checkAuth` + Zod | Update link enablement, visibility, download, password & expiry |

### Workspace Tools & Cloud Integrations
| Method | Endpoint | Protection | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/dashboard` | `checkAuth` | Dashboard summary (counts & bounded previews) |
| `GET` | `/api/details/:resourceType/:id` | `checkAuth` | Metadata inspector payload |
| `GET` | `/api/starred` / `/api/starred/ids` | `checkAuth` | List starred items or IDs |
| `POST` | `/api/starred/toggle` | `checkAuth` + Zod | Toggle favorite status |
| `GET` | `/api/recent` / `/api/activity` | `checkAuth` | Chronological 24-hour activity feed |
| `DELETE` | `/api/recent` / `/api/recent/clear` | `checkAuth` | Clear recent activities |
| `GET` | `/api/trash` | `checkAuth` | List directly trashed items |
| `POST` | `/api/trash/:resourceType/:id` | `checkAuth` + Heavy mutation throttler | Move item to Trash |
| `POST` | `/api/trash/:resourceType/:id/restore` | `checkAuth` + Heavy mutation throttler | Restore item (fallback to root if parent gone) |
| `DELETE` | `/api/trash/:resourceType/:id` | `checkAuth` + Heavy mutation throttler | Permanently delete single item |
| `DELETE` | `/api/trash/empty` | `checkAuth` + Heavy mutation throttler | Empty Trash permanently |
| `GET` | `/api/imports/availability` | `checkAuth` | Public import availability flags & notice |
| `GET` | `/api/google-drive/{auth-url,status,files,callback}` | `checkAuth` (except callback) | Google Drive OAuth & file browsing |
| `POST` | `/api/google-drive/{import,disconnect}` | `checkAuth` + Import throttler | NDJSON Drive import / disconnect |
| `GET` | `/api/google-photos/{auth-url,status,albums,media-items,callback}` | `checkAuth` (except callback) | Google Photos OAuth & listing |
| `POST` | `/api/google-photos/picker-session` | `checkAuth` + OAuth limit | Create official Photos Picker session |
| `GET` | `/api/google-photos/picker-session/:sessionId/{status,items}` | `checkAuth` + Provider read limit | Poll Picker session & retrieve selected items |
| `POST` | `/api/google-photos/{import,disconnect}` | `checkAuth` + Import throttler | NDJSON Photos import / disconnect |
| `GET` | `/api/github/{auth-url,status,repos,repos/:owner/:repo/branches}` | `checkAuth` | GitHub integration status, repos & branches |
| `POST` | `/api/github/{import,disconnect}` | `checkAuth` + Import throttler | NDJSON GitHub import (ZIP or tree) / disconnect |

### Admin (`checkAuth` + `adminVerify`)
| Method | Endpoint | Protection | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/verify` | Admin | Verify admin session access |
| `GET` | `/api/admin/stats` | Admin | Platform metrics |
| `GET` | `/api/admin/storage-usage` | Admin | Cached Cloudflare GraphQL R2 bucket metrics |
| `GET` / `PATCH` | `/api/admin/import-settings` | Admin (+ Trusted origin + limiter on PATCH) | View/update live cloud import kill switches |
| `GET` | `/api/admin/users` / `/api/admin/users/page` | Admin | List or paginate users |
| `GET` | `/api/admin/users/:userId` | Admin | Inspect user profile |
| `GET` | `/api/admin/users/:userId/storage` | Admin + Storage throttler | Read-only user storage browser |
| `POST` | `/api/admin/users/:userId/storage/{folder,file}` | Admin | Create folder or upload file for user |
| `PATCH` | `/api/admin/users/:userId/role` | Admin | Update user role (`User`/`Admin`) |
| `POST` | `/api/admin/users/:userId/logout` | Admin | Force logout all sessions for user |
| `DELETE` | `/api/admin/users/:userId` | Admin + Account throttler | Atomic user deletion (protects last admin) |

---

## 🌐 Production Deployment

Detailed infrastructure notes and runbooks live in [`infra/DEPLOYMENT.txt`](./infra/DEPLOYMENT.txt) and [`infra/nginx/ERROR-PAGES.txt`](./infra/nginx/ERROR-PAGES.txt).

- **Frontend (`app.meghvault.cloud`)**: Vite build (`client/dist`) hosted in a private AWS S3 bucket behind CloudFront with Origin Access Control and [`infra/cloudfront/app-router.js`](./infra/cloudfront/app-router.js) viewer-request rewrites. Upload `assets/` (including `assets/pdfjs/<version>/`) with immutable cache headers **before** uploading `index.html`, retaining previous hashed assets for open tabs, then invalidate `/*`.
- **Backend (`api.meghvault.cloud`)**: Compiled `server/dist/app.js` running under PM2 on `127.0.0.1:4000` behind Cloudflare proxy and Nginx (`infra/nginx/api.conf`, Cloudflare real-IP snippet, Certbot DNS-01 TLS renewal hook `renew-nginx.sh`, custom `error.html`).
  - `server/scripts/build.mjs` invokes TypeScript 7's native Go compiler with `--singleThreaded`, `GOMEMLIMIT=384MiB`, and `GOGC=50` to fit safely on `t3.micro` instances, and copies `server/data/` into `dist/data/`.
  - Keep `CLIENT_URL=https://app.meghvault.cloud` and set `CORS_ORIGINS=https://app.meghvault.cloud,https://meghvault.cloud` when serving the landing site's guest-safe `/api/user/session-status` CTA.
- **Database & Storage**: MongoDB Atlas replica set (`ap-south-1`, runtime user `readWrite` only after running `npm run db:setup`) and private Cloudflare R2 bucket (`meghvault`).
- **Maintenance Utilities**:
  - `server/maintenance/database/backfillDirectoryAncestors.ts` — Backfill materialized `ancestors[]`
  - `server/maintenance/database/encryptGoogleAccessTokens.ts` — Dry-run / `--apply` encryption for legacy Google tokens
  - `server/scripts/encryptGithubTokens.ts` — Dry-run / `--run` encryption for legacy GitHub tokens
  - `server/maintenance/storage/checkR2.ts` & `r2-cors.json` — R2 bucket & CORS verification
