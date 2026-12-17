# Complete Project Guide

**Review date:** 2026-12-15
**Project:** International Robotics Championship (IRC) website and registration portal

This guide documents the project structure, the current application flows, how to run it, and the gaps found during the repository review.

## Review scope and current status

- The repository contains **141 tracked files**: application source, deployment/configuration files, tests, documentation, and static assets.
- `node_modules/`, generated `dist/`, `.vercel/`, and other ignored build/dependency folders are not part of that count.
- The ignored local `.env.local` was not opened or copied into this guide because it may contain private credentials.
- At the time of this review, the organizer admin-panel changes were pending local changes; check the Git/deployment history for their later publication status.
- The latest validation for the current code was `node --test tests/*.test.mjs` (**61 passed**) and `npm run build` (**passed**). The tests are automated local tests; they are not proof of a live Razorpay transaction or a browser-based production smoke test.

## What this project does

The application combines:

1. A public robotics competition website with responsive layouts and interactive 3D scenes.
2. A participant portal for individual/team registration, login, profile and document access.
3. A server-backed registration pipeline using Firebase Authentication and Firestore, with private registration documents stored through Cloudinary.
4. Razorpay checkout, server-side payment verification, admin reconciliation/refunds, and entry-pass unlocking.
5. An organizer admin dashboard for registration operations, email retry, payment operations, analytics/exports, settings, admin access, and audit history.

## Architecture

```text
Browser
  ├─ Static site: Vite build from index.html + src/
  ├─ Firebase Web SDK: sign-in/session and participant identity
  ├─ Razorpay Checkout: payment UI
  └─ /api/<endpoint>
       ├─ Vercel: api/[endpoint].js dispatches to endpoint handlers
       └─ Netlify: /api/* redirects to Netlify Functions
              └─ netlify/functions/_lib/portalHandlers.js
                   ├─ Firebase Admin Auth + Firestore
                   ├─ Cloudinary private uploads/downloads
                   ├─ Brevo transactional email and outbox
                   └─ Razorpay orders, verification, reconciliation, refunds
```

The current API dispatcher and Netlify handlers are the current backend path. The separate `functions/` directory is an older Firebase Cloud Functions implementation and is not the same implementation as `netlify/functions/`.

## Main participant and payment flows

### Registration

1. The participant opens the registration portal and submits team/school details and one to four student profiles. Student 1 is the required team leader; additional students are optional.
2. The browser validates required fields and file formats/sizes, then calls `prepare-registration`.
3. The backend validates registration availability, creates a temporary registration identity/draft, and returns signed Cloudinary upload grants.
4. Student documents are uploaded privately to Cloudinary. The backend checks that expected assets exist before finalization.
5. `finalize-registration` completes the registration transaction, assigns the grade-prefixed Registration ID, creates/updates Firestore records and pass-verification metadata, and queues/sends confirmation email.
6. IDs are generated on the backend at finalization, not trusted from the browser. Grade prefixes are A/B/C and the current sequence starts at 10071.

### Participant login and dashboard

- Firebase Authentication authenticates the participant; the API verifies credentials and returns a custom-token login flow.
- The dashboard fetches the authenticated team record from the backend. It does not use a URL-provided UID to select another team.
- Dashboard functions include profile/status display, private document previews, full registration-form PDF download, and entry-pass PDF/QR display.
- In demo mode, the browser-only demo adapter stores demo records in localStorage. Demo mode is for previews only and is not production authentication or storage.

### Payment and pass unlocking

1. An authenticated team requests a Razorpay order from the server.
2. The server calculates the current configured amount and saves that amount/currency against the order.
3. Razorpay Checkout collects payment in the browser.
4. The backend verifies the Razorpay signature and confirms the captured payment against the stored order before changing payment status to Paid.
5. The entry pass is unlocked only after the backend confirms capture. If the browser does not complete verification, an admin can reconcile the order directly with Razorpay.
6. The fee model is base registration fee + 2% gateway fee + 18% GST on the gateway fee. The complete fee breakdown is stored with the team when registration is finalized; confirmation emails, queued email retries, and later checkout orders use that same quote. Admin fee changes apply to registrations finalized afterward. With the default ₹5,000 base fee, the expected checkout total is ₹5,118.
7. Admin refunds currently support **full refunds only**. A successful refund changes payment state and revokes pass validity.

### Admin access and operations

- Admin roles are `mainAdmin` and `superAdmin`; both carry `admin === true` plus `adminRole`.
- Main Admins can manage registrations, payments/refunds, settings, exports, and audit history. Only Superadmins can list, grant, change, or revoke administrator roles.
- Legacy accounts with `admin === true` and no `adminRole` are treated as Main Admins.
- Admin API calls require a verified Firebase bearer token and server-side role checks; frontend visibility is not the security boundary.
- Admin functions include registrations, payment listing, refund/reconciliation, CSV/XLSX exports, manual registrations, confirmation-email retry, analytics, competition/registration settings, admin-account listing/grant/revoke, and audit history.
- The backend rejects participant-linked accounts, blocks self-demotion/revocation, and protects the last Superadmin.

## Data and external services

| Service | Purpose | Important notes |
| --- | --- | --- |
| Firebase Authentication | Participant/admin accounts and custom claims | Admin service credentials are server-only. |
| Cloud Firestore | Team records, IDs, payments, drafts, settings, outbox, counters, audit data | Client rules deny writes; backend uses Firebase Admin SDK. |
| Cloudinary | Private student passport photos and school-ID documents | Uploads use signed grants; private assets are served through authenticated backend routes. |
| Brevo | Registration confirmation and password-reset email delivery | Email queue/ledger code tracks delivery attempts and quotas. |
| Razorpay | Registration checkout and refunds | Server verifies payments; `VITE_RAZORPAY_KEY_ID` is the browser key ID, while `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are server variables. |
| Vercel / Netlify | Static hosting and API/function hosting | Both deployment adapters are present; confirm which provider is authoritative for each environment. |

Important Firestore records include `teams/{uid}`, `teams/{uid}/payments/{paymentId}`, `registrationIds/{registrationId}`, `counters/{grade_*}`, `passVerifications/{token}`, draft records, payment-order records, `systemConfig/portalStatus`, email outbox/ledgers, and admin audit records.

## Environment configuration

Use `.env.example` as the variable-name reference. Do not commit `.env.local`, Firebase service-account JSON, Cloudinary API secrets, Razorpay secrets, or backup keys.

### Browser/build variables

- `VITE_PORTAL_MODE`: `firebase` for the real portal; `demo` for isolated browser demo mode.
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`: Firebase web-app configuration. The project ID is checked against the project allow-list in the frontend.
- `VITE_RAZORPAY_KEY_ID`: Razorpay public checkout key ID; must match the intended Razorpay environment.
- `VITE_PORTAL_API_BASE`: optional API base override; defaults to `/api`.

Firebase web-app configuration is delivered to browsers and is not a service-account secret. Access control must come from Firebase rules and server-side authorization.

### Server-only variables

- Firebase Admin: `FIREBASE_SERVICE_ACCOUNT_JSON`, or `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`.
- Cloudinary: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
- Brevo: `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, optional `BREVO_SENDER_NAME` and `PORTAL_LOGIN_URL`.
- Firebase password verification: `FIREBASE_WEB_API_KEY` (or the public Firebase web key as a fallback).
- Razorpay: `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
- Protected maintenance routes: `CRON_SECRET`.

Never put server credentials in a `VITE_` variable. Vite variables are bundled into client code.

## File-by-file repository map

### Root files

| File | Purpose |
| --- | --- |
| `index.html` | Browser document shell; loads `src/main.js`. |
| `package.json`, `package-lock.json` | Root JavaScript dependencies and Vite scripts/lockfile. |
| `vite.config.js` | Vite build and local `/api` bridge for running backend handlers during development. |
| `vercel.json` | Includes Netlify function files in the Vercel API function bundle. |
| `netlify.toml` | Netlify build/publish settings and `/api/*` to Netlify Functions routing. |
| `api/[endpoint].js` | Vercel/local API dispatcher; resolves `/api/<endpoint>` to a Netlify handler. |
| `api/package.json` | CommonJS mode for the Vercel API dispatcher. |
| `.env.example` | Safe template for environment variable names and public Firebase web configuration. |
| `.firebaserc` | Default Firebase project alias. |
| `.gitignore` | Excludes local env files, dependency/build output, service-account keys, and backups. |
| `firebase.json` | Firebase rules/index deployment plus the legacy `functions/` deployment target. |
| `firestore.rules` | Current Firestore client access rules; denies client writes and protects team records. |
| `firestore.rules.proposed` | Older/proposed rules copy; do not deploy without reconciling it with `firestore.rules`. |
| `firestore.indexes.json` | Firestore index definitions. |
| `storage.rules` | Firebase Storage access rules; the current registration path uses Cloudinary instead. |
| `netlify/functions/package.json` | Netlify functions package metadata; backend dependencies come from the project/deployment install. |
| `ADMIN_CREDENTIAL_MANAGEMENT.md` | Admin claim and account handover procedures; some links reference an old local machine path. |
| `BACKUP_RECOVERY.md` | Encrypted Firestore backup/restore and maintenance procedure. |
| `FIREBASE_SETUP.md` | Firebase setup notes; currently contains outdated architecture instructions (see findings below). |
| `comple-giode.md` | This project guide and review. |

### Frontend source: `src/`

| File/group | Purpose |
| --- | --- |
| `src/main.js` | Composes the public home page, navigation, competition detail routing, lazy portal/admin loading, and visual-scene initialization. |
| `src/style.css` | Global/homepage layout, typography, theme, responsive behavior, and accessibility styling. |
| `src/portal/portal.css` | Registration, participant dashboard, admin dashboard, tables, dialogs, mobile styles, and payment badges. |
| `src/services/firebase.js` | Firebase Web SDK setup, participant/admin auth, API client, dashboard access, registration, payment, and admin service calls. |
| `src/portal/portalView.js` | Registration/login/reset UI, participant dashboard, Razorpay Checkout, dynamic portal status/fees, and downloads. |
| `src/portal/adminDashboardView.js` | Admin dashboard UI, filters/tables/analytics/exports, registration settings, admins, audit log, reconciliation, and refund actions. |
| `src/portal/registrationConfig.js` | Registration schema, supported grades/schools, file validation, progress calculation, and portal mode. |
| `src/portal/teamSession.js` | In-memory participant session and team identity checks; clears active state on logout/switch. |
| `src/portal/demoStore.js` | Browser-only demo registrations and demo authentication. |
| `src/portal/imageOptimizer.js` | Browser-side student image resizing/compression before upload. |
| `src/portal/entryPassPdf.js` | Entry pass PDF generation/download. |
| `src/portal/registrationFormPdf.js` | Full registration form PDF generation/download, including student sections and loaded private assets. |
| `src/portal/qrCode.js` | QR payload/matrix rendering for pass verification. |
| `src/competitions/competitionDetails.js` | Competition catalog and detail-page content, including grade/category, event details, awards, and rulebook status. |
| `src/competitions/schoolOpportunities.js` | School recognition/opportunity content and component initializer. |
| `src/scenes/activitiesVisuals.js` | Activity/feature visual data. |
| `src/scenes/competitionJourneysData.js` | Metadata and teaser content for the 3D journeys. |
| `src/scenes/competitionJourneys.js` | Journey interactions and controller. |
| `src/scenes/mazeIsroJourney.js` | Maze/ISRO educational journey 3D scene. |
| `src/scenes/philippinesJourney.js` | Philippines journey scenes used by the relevant competitions. |
| `src/scenes/competitionsArena.js` | Competition arena 3D initialization. |
| `src/scenes/globeExperience.js` | Interactive globe and location-focus experience. |
| `src/scenes/heroRobot.js` | Homepage hero robot scene. |
| `src/utils/webgl.js` | WebGL and reduced-motion/browser capability helpers. |
| `src/counter.js` | Vite starter counter utility; not part of the main portal flow. |

### Frontend assets

- `src/assets/hero.png` and `src/assets/vs-tech-horizon-logo.png`: main-site visual assets.
- `src/assets/about/1.jpeg` through `18.jpeg`: numbered gallery assets.
- `src/assets/about/bionic-hand.{jpg,webp}`, `master-humanoid.{jpg,webp}`, `roborush-students.{png,webp}`, `roborush-winners.{jpg,webp}`, `service-bot-award.{jpg,webp}`, and `vs-robotics-lab.{jpg,webp}`: about/robotics gallery imagery and alternate formats.
- `src/assets/javascript.svg`, `src/assets/vite.svg`, `public/favicon.svg`, and `public/icons.svg`: icon/template assets.

### Current backend: `netlify/functions/`

#### Shared libraries: `netlify/functions/_lib/`

| File | Purpose |
| --- | --- |
| `portalHandlers.js` | Main business logic for registration, authentication, payment, refunds, admin operations, settings, exports, pass data, and validation. |
| `runtime.js` | Builds the Firebase/Cloudinary/Brevo/Razorpay runtime context from server environment variables. |
| `firebaseAdmin.js` | Initializes Firebase Admin Auth/Firestore with project isolation checks. |
| `env.js` | Reads and validates server environment configuration. |
| `http.js` | HTTP response helpers, JSON parsing, Firebase bearer-token verification, and error mapping. |
| `cloudinary.js` | Signs uploads, verifies private uploaded assets, fetches private files, and cleans up assets. |
| `emailQueue.js` | Email content, daily/monthly quota reservation, retry/backoff, queue, and drain operations. |
| `mailer.js` | Brevo HTTP email sender and quota response handling. |
| `xlsxBuilder.js` | XLSX workbook generation and safe cell/sheet formatting. |

#### Endpoint wrappers

- **Registration:** `prepare-registration.js`, `finalize-registration.js`, `rollback-registration.js`.
- **Participant identity/data:** `team-login.js`, `team-dashboard.js`, `student-asset.js`, `verify-pass.js`.
- **Password reset:** `password-reset-request-otp.js`, `password-reset-verify-otp.js`, `password-reset-complete.js`.
- **Payments:** `payment-create-order.js`, `payment-verify.js`, `payment-failed.js`, `admin-refund-payment.js`, `admin-payment-reconcile.js`.
- **Admin data/access:** `admin-registrations.js`, `admin-settings.js`, `admin-users.js`, `admin-audit.js`, `admin-manual-register.js`.
- **Admin exports/email:** `admin-export-csv.js`, `admin-export-xlsx.js`, `admin-retry-email.js`.
- **Maintenance/public status:** `portal-status.js`, `drain-email-queue.js`, `cleanup-stale-drafts.js`.

Each wrapper translates HTTP input into a shared handler call and applies endpoint-level method/auth checks where required. `api/[endpoint].js` maps the same handlers for Vercel and local Vite development.

### Legacy Firebase Functions: `functions/`

| File | Purpose |
| --- | --- |
| `functions/index.js` | Firebase Cloud Functions v2 exports. |
| `functions/handlers.js` | Separate, older implementation of portal business logic. |
| `functions/package.json` | Dependencies/runtime metadata for that Firebase Functions codebase. |

These are not merely wrappers around `netlify/functions/_lib/portalHandlers.js`; they contain a separate implementation and use Firebase Storage/SMTP conventions. Treat them as legacy until the project owner chooses and documents a single canonical backend.

### Scripts: `scripts/`

- `scripts/admin/set-admin-claim.mjs`: guarded dry-run/confirm assignment or revocation of Main Admin/Superadmin claims.
- `scripts/admin/retry-confirmation-emails.mjs`: operator script for retrying queued confirmation emails.
- `scripts/backup/backupLib.mjs`: project-guarded encrypted backup snapshot, encryption/decryption, and restore logic.
- `scripts/backup/export-backup.mjs`, `restore-backup.mjs`: backup export/restore CLIs.
- `scripts/backup/sync-cloudinary.mjs`: private asset backup/synchronization.
- `scripts/migration/authMigrationLib.mjs`, `migrate-auth.mjs`: Auth migration preparation and execution.
- `scripts/migration/firestoreMigrationLib.mjs`, `migrate-firestore.mjs`: Firestore migration preparation and execution.

Migration, restore, claim, and live maintenance scripts should be run only after checking their target project, selected credentials, dry-run output, and explicit confirmation options.

### Tests: `tests/`

- `adminDataset.test.mjs`: admin dataset access, filtering, exports, and CSV safety.
- `authMigration.test.mjs`: auth migration validation and claim preservation.
- `brevoTeamLogin.test.mjs`: team login, duplicate names, email/OTP workflows.
- `competitionDetails.test.mjs`, `competitionJourneys.test.mjs`, `schoolOpportunities.test.mjs`: public competition content and visual journeys.
- `firebaseIntegration.test.mjs`: portal/backend integration scenarios.
- `firestoreMigration.test.mjs`: Firestore migration behavior.
- `heroTypography.test.mjs`, `mobileResponsive.test.mjs`: homepage structure and responsive checks.
- `netlifyBackend.test.mjs`: backend flows, settings, deadlines, payments, admin operations, and API error behavior.
- `portalDemo.test.mjs`: demo mode.
- `portalPassportPhoto.test.mjs`: registration document schema/validation.
- `portalSecurity.test.mjs`: project isolation and frontend/backend security invariants.
- `reliabilityImprovements.test.mjs`: registration finalization, counters, queue, backups, and recovery.
- `singleStudentAndCleanSubmit.test.mjs`: single/team registration and API routing.

## Running and validating locally

```powershell
npm install
npm run dev
```

`npm run dev` starts Vite and the local API bridge. Use `.env.local` for local settings and keep it out of Git.

```powershell
node --test tests/*.test.mjs
npm run build
npm run preview
```

There is currently no `npm test` script; use `node --test tests/*.test.mjs` directly.

## Findings: what is missing or needs attention

### High priority before the next deployment

1. **Choose and document one canonical backend.** The current Vercel/Netlify path uses `netlify/functions/`; `firebase.json` also enables deployment of the separate legacy `functions/` implementation. Deploying the wrong stack can deploy outdated flows or create two competing sources of truth.
2. **Update the setup documentation.** `FIREBASE_SETUP.md` describes Firebase callable functions, Firebase Storage, SMTP secrets, and older Registration ID formats. The current backend described by the source uses Netlify/Vercel API handlers, Cloudinary, Brevo, and grade-prefixed numeric IDs. It also contains links to an old absolute Windows path. Review `ADMIN_CREDENTIAL_MANAGEMENT.md` for the same old-path links.
3. **Verify production environment values in the hosting provider.** Source review cannot verify whether server-only Firebase, Cloudinary, Brevo, and Razorpay values are present or correct. In particular, confirm that `VITE_RAZORPAY_KEY_ID` matches the server-side Razorpay environment. Do not paste credentials into chat or source.
4. **Rotate the test Razorpay secret before any live-mode use.** Prior task context records that a test secret was passed through command/chat context. Rotate it in Razorpay before using production credentials, then update server environment variables securely.
5. **Add privacy/guardian-consent and data-retention information.** Registration collects information about minors, parent/guardian names, contact details, school IDs, and photos. The repository has no clearly identified privacy policy, guardian consent text, retention/deletion policy, or public refund/terms document. Resolve the appropriate legal and operational requirements before collecting real registrations.

### Product and operations gaps

- **Competition settings are only partly propagated.** The admin-managed competition title/details/dates feed the participant dashboard, while homepage and competition detail content are separately hard-coded in `src/competitions/competitionDetails.js`. Updating admin settings will not automatically update those marketing pages.
- **No Razorpay webhook endpoint is present.** The current flow verifies on the checkout callback and offers admin reconciliation. Automated webhook-driven recovery/reconciliation is not implemented in the repository.
- **No scheduler configuration is in the repository.** Email queue drain and stale-draft cleanup have protected endpoints, but an external scheduler/cron must be configured and monitored. `CRON_SECRET` alone does not schedule those jobs.
- **Refunds are full-only.** Partial refunds and refund-policy handling are not implemented.
- **No CI workflow or end-to-end browser test suite is present.** The Node tests and Vite build pass, but production browser checkout, provider environment, email delivery, and visual behavior still need a controlled smoke test.
- **No root README exists.** This guide fills the overview gap but does not replace a deployment runbook or an environment-specific release checklist.
- **Node runtime pinning is incomplete at the root/deployment level.** Pin the supported Node version for local builds and hosting to make deployment behavior reproducible.

### Lower-priority cleanup

- `src/portal/registrationConfig.js` contains stale comments claiming the student schema is still pending and admin-managed schools may be a future feature; the schema already exists and school configuration is static.
- `firestore.rules.proposed` is a second rules file. It is not referenced by `firebase.json`; keep it clearly marked as historical or remove it only after confirming it is no longer needed.
- `storage.rules` and Firebase Storage setup documentation remain, although the active registration upload path is Cloudinary.
- `src/counter.js`, `src/assets/javascript.svg`, and `src/assets/vite.svg` appear to be Vite starter leftovers and are not part of the main page flow.

## Deployment checklist

1. Confirm the canonical provider/backend (Vercel API dispatcher and/or Netlify Functions) and ensure the deployed version includes the current admin changes.
2. Set and verify server variables in the provider without exposing values: Firebase Admin, Cloudinary, Brevo, Firebase web API key for server-side password verification, Razorpay server pair, and `CRON_SECRET`.
3. Set the browser-facing Firebase configuration and matching `VITE_RAZORPAY_KEY_ID` as build-time variables.
4. Confirm Firestore rules and required indexes are deployed to the intended Firebase project.
5. Ensure at least one separate organizer account has `admin === true` and `adminRole === "superAdmin"`; test Main Admin restrictions and participant denial.
6. Configure/monitor the external schedule for email queue draining and stale-draft cleanup.
7. Run tests/build, deploy to a preview environment, then smoke-test registration, login, private documents, payment success/failure, reconciliation, refund, pass invalidation, admin controls, and email delivery.
8. Confirm support, privacy/guardian consent, refund policy, and data-retention procedures before accepting real student information.
