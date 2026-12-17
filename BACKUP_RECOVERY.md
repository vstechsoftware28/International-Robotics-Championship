# Backup & Disaster Recovery Procedure (`international-robotics-c-39d9c`)

Because Firebase Spark does not include automated Firestore backups or Point-in-Time Recovery (PITR), the Competition Website includes independent, non-destructive backup and recovery tooling targeting **exclusively `international-robotics-c-39d9c`**.

> **Strict Privacy & Repository Hygiene Rules**
> - **NEVER commit** `backups/`, `*.backup.enc`, `.env*`, service account JSONs, Cloudinary secrets, or student documents to any public or private GitHub repository (`backups/` and `*.backup.enc` are excluded in `.gitignore`).
> - Store encrypted backups on a private encrypted volume, password-protected vault, or private access-controlled bucket (not in Git history).
> - Never connect these scripts to `inventorymanage-19139` (`backupLib.mjs` blocks any project ID other than `international-robotics-c-39d9c`).

---

## 1. Automated Encrypted Export (Firestore + Auth Mapping)

Exports `teams`, `teams/*/payments`, `counters`, `registrationIds`, `passVerifications`, `emailOutbox`, `dailyEmailLedger`, `monthlyEmailLedger`, `systemConfig`, and Firebase Auth user UID/email mappings (without exporting plaintext passwords) into an `AES-256-GCM` encrypted file:

```bash
# Required env vars in local shell or private encrypted runner (NOT committed):
# FIREBASE_SERVICE_ACCOUNT_JSON=...
# BACKUP_ENCRYPTION_KEY=<minimum 16-character secret passphrase>

node scripts/backup/export-backup.mjs
```

Output: `backups/irc-firestore-<TIMESTAMP>.backup.enc`

*(For full Firebase Auth password hash recovery as well, run separately using Firebase CLI and store alongside the encrypted archive:)*
```bash
firebase auth:export backups/auth-users.json --format=JSON --project international-robotics-c-39d9c
```

---

## 2. Incremental Cloudinary Private Asset Sync

Incrementally downloads `authenticated` images and raw PDFs under `irc-2026/teams/` using your Cloudinary API credentials, skipping already downloaded files so Cloudinary delivery credits are spent only once per new asset:

```bash
# Required env vars:
# CLOUDINARY_CLOUD_NAME=...
# CLOUDINARY_API_KEY=...
# CLOUDINARY_API_SECRET=...

node scripts/backup/sync-cloudinary.mjs
```

---

## 3. Safe Restore Testing & Recovery Procedure

Restore scripts **default to Dry-Run mode** and will not write any Firestore documents unless `--confirm-restore` is passed explicitly:

### Step A — Verify Integrity Safely (Dry Run — Recommended First!)
```bash
node scripts/backup/restore-backup.mjs backups/irc-firestore-<TIMESTAMP>.backup.enc
```
Checks decryption key validity, `projectId === "international-robotics-c-39d9c"`, and prints exact planned document counts (`dryRun: true`) without touching live data.

### Step B — Test Restoration Against Firebase Local Emulator (Zero Live Impact)
1. Start the local Firestore emulator (`firebase emulators:start --only firestore`).
2. Point `FIRESTORE_EMULATOR_HOST=localhost:8080` cleanly in your terminal.
3. Run restore with `--confirm-restore` against the emulator and inspect restored `teams`, `counters`, `registrationIds`, and `passVerifications`.
4. Confirm sequential `counters/grade_{A|B|C}.nextSeq` preserves the maximum sequence number (`Math.max(liveNextSeq, backupNextSeq)`) so restored backups never cause duplicate `A1001+`/`B1001+`/`C1001+` collisions.

### Step C — Live Production Recovery (Only After Incident Review)
```bash
node scripts/backup/restore-backup.mjs backups/irc-firestore-<TIMESTAMP>.backup.enc --confirm-restore
```
If Auth accounts must also be restored after accidental deletion, run:
```bash
firebase auth:import backups/auth-users.json --project international-robotics-c-39d9c
```

---

## 4. Safe Maintenance Endpoints (Registration Pause & Queue Drain)

Set `CRON_SECRET` in Netlify Environment Variables to trigger maintenance tasks securely via HTTP header `x-cron-secret`:
- **Check Portal Open/Cap Status:** `GET /api/portal-status`
- **Pause/Resume or Adjust 1,000-Team Cap:** `POST /api/portal-status` with `{"registrationOpen": false, "pauseReason": "Scheduled maintenance"}`
- **Drain Queued Confirmation Emails:** `POST /api/drain-email-queue` (safe to schedule every 30–60 minutes; stops cleanly at `80/day` to preserve the `20/day` Forgot Password OTP reserve)
- **Clean Up Stale Unfinished Drafts (>24h):** `POST /api/cleanup-stale-drafts` (never removes finalized teams)
