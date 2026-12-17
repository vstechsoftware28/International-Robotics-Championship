# Firebase Backend Setup & Deployment Guide (Competition Website)

This document describes the independent production Firebase configuration for the **International Robotics Competition Website** and Registration Portal.

> **Important Deployment & Project Isolation Status**
> This website must connect **only to its own dedicated Firebase project** (not shared with any other application).
> No Firebase project has been created, linked, or deployed automatically. Complete the steps below once your dedicated Competition Firebase project is created and approved for deployment.

---

## 1. Architecture Overview

| Layer | Implementation | Notes |
| --- | --- | --- |
| Frontend SDK | Modular Firebase SDK (`firebase/app`, `auth`, `firestore`, `storage`, `functions`) in [firebase.js](file:///c:/VS%20TECH/International%20Robotics%20Competition/src/services/firebase.js) | Configured exclusively via `VITE_FIREBASE_*` in `.env.local` (never commit `.env*` secrets) |
| Portal Mode | `PORTAL_MODE` in [registrationConfig.js](file:///c:/VS%20TECH/International%20Robotics%20Competition/src/portal/registrationConfig.js) | Defaults to `"firebase"`; set `VITE_PORTAL_MODE=demo` only for offline UI testing |
| Backend Logic | Cloud Functions v2 in [index.js](file:///c:/VS%20TECH/International%20Robotics%20Competition/functions/index.js) & [handlers.js](file:///c:/VS%20TECH/International%20Robotics%20Competition/functions/handlers.js) | Atomic registration, unique ID generation (`VSH-2026-XXXXXX`), hashed Email OTP, custom claims |
| Security Rules | [firestore.rules](file:///c:/VS%20TECH/International%20Robotics%20Competition/firestore.rules), [storage.rules](file:///c:/VS%20TECH/International%20Robotics%20Competition/storage.rules) | Strict team UID + `teamRegId` claim ownership isolation; client writes to team/payment/OTP records blocked |

---

## 2. Connecting Your Dedicated Firebase Project

1. **Create a dedicated Firebase project** in Firebase Console specifically for the International Robotics Competition Website (e.g., `vsh-irc-2026`).
2. **Register a Web App** in that project (`Project Settings -> General -> Your apps -> Web app`) and copy its SDK values into `.env.local`:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_MEASUREMENT_ID` (optional)
   - `VITE_FIREBASE_FUNCTIONS_REGION` (default `us-central1`)
3. **Update `.firebaserc`** with your new Competition Project ID:
   ```json
   {
     "projects": {
       "default": "YOUR_COMPETITION_FIREBASE_PROJECT_ID"
     }
   }
   ```
4. **Enable Firebase Services in the new project:**
   - **Authentication:** Enable Firebase Authentication (used for Custom Token auth and UID-scoped team identity).
   - **Cloud Firestore:** Create the `(default)` database.
   - **Firebase Storage:** Initialize the default Storage bucket.
   - **Blaze Billing Plan:** Required for Cloud Functions v2, Artifact Registry / Cloud Build, and Cloud Secret Manager for SMTP secrets.

---

## 3. Firestore Data Model

- **`teams/{uid}`** (readable only by authenticated owner matching `uid`, `ownerUid`, email, and `teamRegId` claim; client writes/list queries denied)
  - `uid`, `ownerUid`, `registrationId` (`VSH-2026-XXXXXX`), `teamName`, `schoolName`, `schoolBoard`
  - `leaderEmail`, `leaderEmailLower`, `category`, `gradeCategory`
  - `registrationStatus` (`"Submitted"`), `paymentStatus` (`"Pending"`), `paymentAmount`, `paymentCurrency`, `transactionReferenceId`, `paymentDate`, `paymentHistory`
  - `verificationToken` (random 32-char hex token for non-PII QR verification)
  - `students[0..3]` (Student 1 mandatory + Students 2–4 optional; contains private Storage metadata paths in `passportPhotoDocument` and `schoolIdDocument`)
  - **`teams/{uid}/payments/{paymentId}`**: Subcollection for verified payment gateway receipts (owner read-only; admin/backend write-only).
- **`registrationIds/{registrationId}`**: Maps `VSH-2026-XXXXXX -> { uid, registrationId }` (`allow read, write: if false` for clients).
- **`draftRegistrations/{uid}`**: Short-lived staging record during photo upload before atomic finalization (`allow read, write: if false`).
- **`otpChallenges/{uid}`**: Stores `scrypt` salted `otpHash`, `salt`, `expiresAtMs`, `attemptsLeft` (max 5), `cooldownUntilMs` (60s), `hourlyCount` (max 5/hr). **Plaintext OTPs are never stored.** (`allow read, write: if false`).
- **`passVerifications/{token}`**: Minimal verification record (`{ ownerUid, registrationId, teamName, schoolName, registrationStatus, valid }`) read via `verifyEntryPassPublic` without exposing student PII.

---

## 4. Private Storage Structure

Uploaded files use strict UID-scoped private paths:
- Passport Photo (JPG/JPEG/PNG, `<= 5 MB`):
  `team-assets/{uid}/student-{1..4}/passport/{timestamp}-{filename}`
- School ID Photo (JPG/JPEG/PNG/PDF, `<= 5 MB`):
  `team-assets/{uid}/student-{1..4}/school-id/{timestamp}-{filename}`

Both paths are locked by [storage.rules](file:///c:/VS%20TECH/International%20Robotics%20Competition/storage.rules) so only the owning authenticated `uid` (or admin claim) can upload during registration or fetch authenticated Blob previews for their own dashboard. Public URLs are never generated.

---

## 5. Email OTP Secrets Setup (Transactional SMTP)

Configure these Firebase Function Secrets on your Competition Firebase project before deploying Functions (e.g., Brevo, SendGrid, Postmark, AWS SES, Resend SMTP, or Google Workspace SMTP relay):

```bash
npm --prefix functions install

firebase functions:secrets:set SMTP_HOST --project YOUR_COMPETITION_FIREBASE_PROJECT_ID
firebase functions:secrets:set SMTP_PORT --project YOUR_COMPETITION_FIREBASE_PROJECT_ID
firebase functions:secrets:set SMTP_USER --project YOUR_COMPETITION_FIREBASE_PROJECT_ID
firebase functions:secrets:set SMTP_PASS --project YOUR_COMPETITION_FIREBASE_PROJECT_ID
firebase functions:secrets:set SMTP_FROM --project YOUR_COMPETITION_FIREBASE_PROJECT_ID
```

Example values:
- `SMTP_HOST`: `smtp-relay.brevo.com` (or your transactional provider's SMTP host)
- `SMTP_PORT`: `587` (`465` uses TLS `secure: true`)
- `SMTP_USER`: provider SMTP username
- `SMTP_PASS`: provider SMTP API/password
- `SMTP_FROM`: `VS Tech Horizon IRC <noreply@yourdomain.com>`

> If SMTP secrets are not configured, `requestLoginOtp` rejects OTP requests cleanly (`failed-precondition`) and never fakes email delivery.

---

## 6. Deployment Commands (Run After Project Setup & Approval)

```bash
npm --prefix functions install
firebase deploy --only firestore,storage,functions --project YOUR_COMPETITION_FIREBASE_PROJECT_ID
npm run build
```
