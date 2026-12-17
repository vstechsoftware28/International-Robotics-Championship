import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import {
  MAX_STUDENT_IMAGE_DIMENSION,
  STUDENT_IMAGE_JPEG_QUALITY,
  computeScaledDimensions,
  isCompressibleStudentImage,
  optimizeStudentDocumentFile
} from "../src/portal/imageOptimizer.js";
import {
  assertBackupProjectAllowed,
  decryptBackupBuffer,
  encryptBackupBuffer,
  restoreBackupSnapshot,
  serializeBackupSnapshot
} from "../scripts/backup/backupLib.mjs";
import {
  assertRetryProjectAllowed,
  parseRetryCliArgs
} from "../scripts/admin/retry-confirmation-emails.mjs";

const require = createRequire(import.meta.url);
const cloudinary = require("../netlify/functions/_lib/cloudinary.js");
const {
  createNetlifyPortalHandlers,
  PortalError
} = require("../netlify/functions/_lib/portalHandlers.js");
const {
  BREVO_DAILY_HARD_LIMIT,
  OTP_DAILY_RESERVE,
  CONFIRMATION_DAILY_SOFT_LIMIT,
  dispatchOrQueueConfirmationEmail
} = require("../netlify/functions/_lib/emailQueue.js");

function createMockDb() {
  const cols = new Map();
  function col(name) {
    if (!cols.has(name)) cols.set(name, new Map());
    return cols.get(name);
  }
  function snap(id, data) {
    return {
      id,
      exists: data !== undefined,
      data: () => (data !== undefined ? structuredClone(data) : undefined)
    };
  }
  function docRef(c, id) {
    return {
      async get() {
        return snap(id, col(c).get(id));
      },
      async set(d) {
        col(c).set(id, structuredClone(d));
      },
      async update(p) {
        if (!col(c).has(id)) throw new Error(`Missing ${c}/${id}`);
        col(c).set(id, { ...col(c).get(id), ...structuredClone(p) });
      },
      async delete() {
        col(c).delete(id);
      }
    };
  }
  return {
    collection(c) {
      return {
        doc: (id) => docRef(c, id),
        async get() {
          const docs = [];
          for (const [id, data] of col(c).entries()) {
            docs.push(snap(id, data));
          }
          return { empty: docs.length === 0, docs };
        },
        where(field, op, val) {
          let lim = Infinity;
          return {
            limit(n) {
              lim = n;
              return this;
            },
            async get() {
              const out = [];
              for (const [id, data] of col(c).entries()) {
                const matched =
                  (op === "==" && data?.[field] === val) ||
                  (op === "<" && Number(data?.[field]) < Number(val));
                if (matched) {
                  out.push(snap(id, data));
                  if (out.length >= lim) break;
                }
              }
              return { empty: out.length === 0, docs: out };
            }
          };
        }
      };
    },
    async runTransaction(fn) {
      const ops = [];
      const tx = {
        get: (r) => r.get(),
        set: (r, d) => ops.push({ t: "set", r, d }),
        update: (r, p) => ops.push({ t: "update", r, p }),
        delete: (r) => ops.push({ t: "delete", r })
      };
      const res = await fn(tx);
      for (const op of ops) {
        if (op.t === "set") await op.r.set(op.d);
        if (op.t === "update") await op.r.update(op.p);
        if (op.t === "delete") await op.r.delete();
      }
      return res;
    },
    _dump: col
  };
}

function createMockAuth() {
  const byUid = new Map();
  const byEmail = new Map();
  let seq = 1;
  return {
    async getUserByEmail(email) {
      const uid = byEmail.get(email.toLowerCase());
      if (!uid) {
        const err = new Error("User not found");
        err.code = "auth/user-not-found";
        throw err;
      }
      return structuredClone(byUid.get(uid));
    },
    async createUser({ email, password, displayName }) {
      const uid = `rel-uid-${seq++}`;
      const rec = { uid, email, password, displayName, customClaims: {} };
      byUid.set(uid, rec);
      byEmail.set(email.toLowerCase(), uid);
      return structuredClone(rec);
    },
    async updateUser(uid, patch) {
      if (byUid.has(uid)) byUid.set(uid, { ...byUid.get(uid), ...patch });
    },
    async deleteUser(uid) {
      const cur = byUid.get(uid);
      if (cur) byEmail.delete(cur.email.toLowerCase());
      byUid.delete(uid);
    },
    async setCustomUserClaims(uid, claims) {
      if (byUid.has(uid)) byUid.set(uid, { ...byUid.get(uid), customClaims: claims });
    },
    async createCustomToken(uid, claims) {
      return JSON.stringify({ uid, claims });
    },
    _hasUid: (uid) => byUid.has(uid)
  };
}

function studentFixture(n, grade = "Grade A (1–3 Standard)") {
  return {
    fullName: `Student ${n}`,
    grade,
    contactNumber: `+91 981111000${n}`,
    parentName: `Parent ${n}`,
    emailId: `stu${n}@school.test`,
    passportPhoto: { fileName: `p${n}.jpg`, fileType: "image/jpeg", fileSize: 45000 },
    schoolIdPhoto: { fileName: `id${n}.pdf`, fileType: "application/pdf", fileSize: 80000 }
  };
}

test("Step 2 Student Document Optimization: scales images <=1200px JPEG 0.82, preserves PDFs untouched, never drops files", async () => {
  assert.equal(MAX_STUDENT_IMAGE_DIMENSION, 1200);
  assert.equal(STUDENT_IMAGE_JPEG_QUALITY, 0.82);

  assert.deepEqual(computeScaledDimensions(2400, 1600, 1200), {
    width: 1200,
    height: 800,
    resized: true
  });
  assert.deepEqual(computeScaledDimensions(900, 600, 1200), {
    width: 900,
    height: 600,
    resized: false
  });

  const pdfFile = new Blob(["%PDF-1.4 sample content"], { type: "application/pdf" });
  Object.defineProperty(pdfFile, "name", { value: "school-id.pdf" });
  assert.equal(isCompressibleStudentImage(pdfFile), false);
  const pdfResult = await optimizeStudentDocumentFile(pdfFile);
  assert.equal(pdfResult.compressed, false);
  assert.equal(pdfResult.reason, "preserved-non-image");
  assert.equal(pdfResult.file, pdfFile);

  const bigRawImage = new Blob([new Uint8Array(2_400_000)], { type: "image/png" });
  Object.defineProperty(bigRawImage, "name", { value: "passport-raw.png" });
  let observedArgs = null;
  const imgResult = await optimizeStudentDocumentFile(bigRawImage, {
    imageLoader: async () => ({ naturalWidth: 3000, naturalHeight: 4000 }),
    blobEncoder: async (_img, w, h, q) => {
      observedArgs = { w, h, q };
      return new Blob([new Uint8Array(140_000)], { type: "image/jpeg" });
    }
  });

  assert.deepEqual(observedArgs, { w: 900, h: 1200, q: 0.82 });
  assert.equal(imgResult.compressed, true);
  assert.equal(imgResult.optimizedBytes, 140_000);
  assert.equal(imgResult.file.type, "image/jpeg");

  const fallbackResult = await optimizeStudentDocumentFile(bigRawImage, {
    imageLoader: async () => ({ naturalWidth: 2000, naturalHeight: 2000 }),
    blobEncoder: async () => null
  });
  assert.equal(fallbackResult.compressed, false);
  assert.equal(fallbackResult.file, bigRawImage);
});

test("Step 3 Brevo Email Queue & Daily Ledger: 40/day OTP reserve out of 300/day, queued pending confirmations, idempotent retry & zero passwords", async () => {
  assert.equal(BREVO_DAILY_HARD_LIMIT, 300);
  assert.equal(OTP_DAILY_RESERVE, 40);
  assert.equal(CONFIRMATION_DAILY_SOFT_LIMIT, 260);

  const db = createMockDb();
  const auth = createMockAuth();
  const assets = new Map();
  const sentEmails = [];
  let clockMs = Date.UTC(2026, 11, 20, 10, 0, 0); // 2026-12-20

  const mockCloudinary = {
    createSignedUploadGrant: cloudinary.createSignedUploadGrant,
    async verifyUploadedAsset(_cfg, { fullPublicId, resourceType }) {
      const f = assets.get(fullPublicId);
      return f ? { exists: true, publicId: fullPublicId, resourceType, ...f } : { exists: false };
    },
    async deleteAssetsByPrefix() {}
  };

  const handlers = createNetlifyPortalHandlers({
    db,
    auth,
    FieldValue: { serverTimestamp: () => clockMs },
    cloudinary: mockCloudinary,
    cloudinaryConfig: { configured: true, cloudName: "c", apiKey: "k", apiSecret: "s" },
    brevoConfig: { configured: true, apiKey: "xkeysib_k", senderEmail: "noreply@vstech.test", senderName: "IRC" },
    sendEmail: async (_cfg, msg) => {
      sentEmails.push(msg);
      return { sent: true, id: `em_${sentEmails.length}` };
    },
    now: () => clockMs
  });

  // Seed daily ledger at 260/300 confirmations sent (40 slots strictly reserved for Forgot Password OTPs)
  await db.collection("dailyEmailLedger").doc("2026-12-20").set({
    dateKey: "2026-12-20",
    confirmationsSent: 260,
    otpSent: 0,
    totalSent: 260
  });

  // Confirmation #261 must queue cleanly without sending immediately or failing registration
  const qRes = await dispatchOrQueueConfirmationEmail({
    db,
    sendEmail: async () => ({ sent: true, id: "should-not-fire" }),
    brevoConfig: { configured: true, apiKey: "xkeysib_k", senderEmail: "noreply@vstech.test", senderName: "IRC" },
    FieldValue: { serverTimestamp: () => clockMs },
    registrationId: "A1099",
    toEmail: "team261@school.test",
    teamName: "Team 261",
    schoolName: "Apex High",
    grade: "Grade A (1–3 Standard)",
    paymentAmountPaise: 273000,
    nowMs: clockMs
  });
  assert.equal(qRes.emailSent, false);
  assert.equal(qRes.emailQueued, true);
  assert.equal(qRes.emailQuotaExceeded, true);
  const queuedDoc = db._dump("emailOutbox").get("confirm_A1099");
  assert.equal(queuedDoc.status, "pending");
  assert.equal(queuedDoc.paymentAmountPaise, 273000);
  assert.equal("password" in queuedDoc, false);

  // Even when confirmations hit 260/day soft cap, Forgot Password OTP STILL sends using the 40/day reserve!
  await db.collection("teams").doc("u-otp-test").set({
    ownerUid: "u-otp-test",
    leaderEmail: "team261@school.test",
    leaderEmailLower: "team261@school.test",
    teamName: "Team 261",
    registrationId: "A1099",
    registrationStatus: "Submitted"
  });
  const otpRes = await handlers.requestPasswordResetOtp({ email: "team261@school.test" });
  assert.equal(otpRes.ok, true);
  assert.equal(sentEmails.length, 1);
  assert.equal(db._dump("dailyEmailLedger").get("2026-12-20").totalSent, 261);
  assert.equal(db._dump("dailyEmailLedger").get("2026-12-20").otpSent, 1);

  // Advance clock to next UTC day (2026-12-21) -> drainEmailQueue sends queued confirmation once & marks sent!
  clockMs = Date.UTC(2026, 11, 21, 0, 10, 0);
  const drain1 = await handlers.drainEmailQueue({ batchSize: 10 });
  assert.equal(drain1.processed, 1);
  assert.equal(drain1.sent, 1);
  assert.equal(db._dump("emailOutbox").get("confirm_A1099").status, "sent");
  assert.equal(db._dump("emailOutbox").get("confirm_A1099").paymentAmountPaise, 273000);
  assert.ok(sentEmails.at(-1).text.includes("₹2,730"));
  assert.equal(sentEmails.at(-1).text.includes("₹5,118"), false);

  // Running drain again sends zero duplicates (strict idempotency)
  const drain2 = await handlers.drainEmailQueue({ batchSize: 10 });
  assert.equal(drain2.processed, 0);
  assert.equal(drain2.sent, 0);

  // Targeted safe retry: unconfigured pending job queued with 15-min backoff can be previewed (dryRun)
  // and retried immediately once Brevo is configured, without ever double-sending
  await dispatchOrQueueConfirmationEmail({
    db,
    sendEmail: async () => ({ sent: true, id: "should-not-fire" }),
    brevoConfig: { configured: false },
    FieldValue: { serverTimestamp: () => clockMs },
    registrationId: "A1001",
    toEmail: "leader.a1001@school.test",
    teamName: "Team Alpha",
    schoolName: "Alpha High",
    grade: "Grade A (1–3 Standard)",
    nowMs: clockMs
  });
  assert.equal(db._dump("emailOutbox").get("confirm_A1001").status, "pending");

  const dryPreview = await handlers.drainEmailQueue({
    registrationId: "A1001",
    ignoreBackoff: true,
    dryRun: true
  });
  assert.equal(dryPreview.dryRun, true);
  assert.equal(dryPreview.eligibleCount, 1);
  assert.equal(dryPreview.eligibleJobs[0].registrationId, "A1001");
  assert.equal(sentEmails.length, 2); // Unchanged during dryRun

  const targetedRetry = await handlers.drainEmailQueue({
    registrationId: "A1001",
    ignoreBackoff: true
  });
  assert.equal(targetedRetry.sent, 1);
  assert.equal(db._dump("emailOutbox").get("confirm_A1001").status, "sent");
  assert.equal(sentEmails.at(-1).to, "leader.a1001@school.test");

  // Re-running retry or dispatch on an already-sent confirmation sends ZERO duplicates
  const repeatRetry = await handlers.drainEmailQueue({
    registrationId: "A1001",
    ignoreBackoff: true,
    includeFailedPermanent: true
  });
  assert.equal(repeatRetry.processed, 0);
  assert.equal(repeatRetry.sent, 0);
  assert.equal(repeatRetry.skippedAlreadySent, 1);
  assert.equal(sentEmails.length, 3);

  const repeatDispatch = await dispatchOrQueueConfirmationEmail({
    db,
    sendEmail: async () => {
      throw new Error("Must never send duplicate");
    },
    brevoConfig: { configured: true, apiKey: "xkeysib_k", senderEmail: "noreply@vstech.test" },
    FieldValue: { serverTimestamp: () => clockMs },
    registrationId: "A1001",
    toEmail: "leader.a1001@school.test",
    teamName: "Team Alpha",
    schoolName: "Alpha High",
    grade: "Grade A (1–3 Standard)",
    nowMs: clockMs
  });
  assert.equal(repeatDispatch.emailSent, true);
  assert.equal(sentEmails.length, 3);

  // CLI argument & project-isolation guards
  assert.throws(() => assertRetryProjectAllowed("inventorymanage-19139"), /Security block/);
  assert.throws(() => assertRetryProjectAllowed("international-robotics-comp"), /Security block/);
  assert.doesNotThrow(() => assertRetryProjectAllowed("international-robotics-c-39d9c"));
  assert.deepEqual(
    parseRetryCliArgs(["--reg-id", "a1001", "--ignore-backoff", "--include-failed"]),
    { regId: "A1001", confirm: false, ignoreBackoff: true, includeFailedPermanent: true, limit: 10 }
  );
});

test("Step 4 Registration Reliability: finalize-time ID allocation, double-click lock, idempotent retry, stale draft cleanup & max-team cap", async () => {
  const db = createMockDb();
  const auth = createMockAuth();
  const assets = new Map();
  let clockMs = 1_770_000_000_000;

  const mockCloudinary = {
    createSignedUploadGrant: cloudinary.createSignedUploadGrant,
    async verifyUploadedAsset(_cfg, { fullPublicId, resourceType }) {
      const f = assets.get(fullPublicId);
      return f
        ? { exists: true, publicId: fullPublicId, resourceType, deliveryType: "authenticated", format: f.format, bytes: f.bytes, version: 1 }
        : { exists: false };
    },
    async deleteAssetsByPrefix(_cfg, prefix) {
      for (const k of Array.from(assets.keys())) {
        if (k.startsWith(prefix)) assets.delete(k);
      }
    }
  };

  const handlers = createNetlifyPortalHandlers({
    db,
    auth,
    FieldValue: { serverTimestamp: () => clockMs },
    cloudinary: mockCloudinary,
    cloudinaryConfig: { configured: true, cloudName: "c", apiKey: "k", apiSecret: "s" },
    resendConfig: { configured: false },
    sendEmail: async () => ({ sent: false }),
    now: () => clockMs
  });

  // 1. Preparing + aborting does NOT consume or skip A10071 sequence!
  const abandonedPrep = await handlers.prepareTeamRegistration({
    schoolName: "Abandoned High",
    schoolBoardSelection: "CBSE",
    schoolBoard: "CBSE",
    teamLoginEmail: "abandoned@school.test",
    password: "Password#123",
    confirmPassword: "Password#123",
    teamName: "Ghost Team",
    students: [
      studentFixture(1, "Grade A (1–3 Standard)"),
      studentFixture(2, "Grade A (1–3 Standard)")
    ]
  });
  assert.equal(db._dump("counters").has("grade_A"), false, "Counter must stay untouched until finalization");

  // Double-click concurrent prepare within 20s lock window is safely blocked
  await assert.rejects(
    () =>
      handlers.prepareTeamRegistration({
        schoolName: "Abandoned High",
        schoolBoardSelection: "CBSE",
        schoolBoard: "CBSE",
        teamLoginEmail: "abandoned@school.test",
        password: "Password#123",
        confirmPassword: "Password#123",
        teamName: "Ghost Team",
        students: [
          studentFixture(1, "Grade A (1–3 Standard)"),
          studentFixture(2, "Grade A (1–3 Standard)")
        ]
      }),
    (err) => err instanceof PortalError && err.code === "already-exists"
  );

  // Stale draft older than 24h gets cleaned up (Auth + draft deleted)
  clockMs += 25 * 60 * 60 * 1000;
  const staleRes = await handlers.cleanupStaleDrafts({ maxAgeMs: 24 * 60 * 60 * 1000 });
  assert.equal(staleRes.cleaned, 1);
  assert.equal(auth._hasUid(abandonedPrep.uid), false);

  // 2. Real team still gets exact A10071 (zero wasted counter gaps!) + Promise.all verifies all 4 students concurrently
  const validPrep = await handlers.prepareTeamRegistration({
    schoolName: "Real Academy",
    schoolBoardSelection: "CBSE",
    schoolBoard: "CBSE",
    teamLoginEmail: "real.team@school.test",
    password: "Password#123",
    confirmPassword: "Password#123",
    teamName: "Quad Core",
    students: [
      studentFixture(1, "Grade A (1–3 Standard)"),
      studentFixture(2, "Grade A (1–3 Standard)"),
      studentFixture(3, "Grade A (1–3 Standard)"),
      studentFixture(4, "Grade A (1–3 Standard)")
    ]
  });

  const uploadedFiles = [];
  for (let slot = 1; slot <= 4; slot += 1) {
    const pGrant = validPrep.uploadGrants.find((g) => g.slot === slot && g.kind === "passport");
    const iGrant = validPrep.uploadGrants.find((g) => g.slot === slot && g.kind === "school-id");
    assets.set(pGrant.fullPublicId, { format: "jpg", bytes: 45000 });
    assets.set(iGrant.fullPublicId, { format: "pdf", bytes: 80000 });
    uploadedFiles.push({
      slot,
      passport: { publicId: pGrant.fullPublicId, resourceType: "image" },
      schoolId: { publicId: iGrant.fullPublicId, resourceType: "raw" }
    });
  }

  const fin1 = await handlers.finalizeTeamRegistration(
    { attemptId: validPrep.attemptId, uploadedFiles },
    { uid: validPrep.uid }
  );
  assert.equal(fin1.ok, true);
  assert.equal(fin1.registrationId, "A10071", "First finalized Grade A team must receive A10071 even after abandoned drafts");
  assert.equal(fin1.emailSent, false);
  assert.equal(fin1.emailQueued, true);

  // 3. Idempotent retry with same attemptId returns A10071 cleanly without double-incrementing counters
  const finRetry = await handlers.finalizeTeamRegistration(
    { attemptId: validPrep.attemptId, uploadedFiles },
    { uid: validPrep.uid }
  );
  assert.equal(finRetry.ok, true);
  assert.equal(finRetry.idempotentRetry, true);
  assert.equal(finRetry.registrationId, "A10071");
  assert.equal(db._dump("counters").get("grade_A").nextSeq, 10072);

  // 4. Stale cleanup NEVER deletes a UID that has a finalized team
  await db.collection("draftRegistrations").doc(validPrep.uid).set({
    uid: validPrep.uid,
    createdNewAuthUser: true,
    updatedAtMs: 0
  });
  const safeCleanup = await handlers.cleanupStaleDrafts({ maxAgeMs: 1000 });
  assert.equal(safeCleanup.skippedFinalized, 1);
  assert.equal(auth._hasUid(validPrep.uid), true);

  // 5. Pause control & maxTeamsCap enforcement
  await handlers.setPortalStatus({ registrationOpen: false, pauseReason: "Scheduled maintenance window" });
  const pausedStatus = await handlers.getPortalStatus();
  assert.equal(pausedStatus.registrationOpen, false);

  await assert.rejects(
    () =>
      handlers.prepareTeamRegistration({
        schoolName: "Blocked School",
        schoolBoardSelection: "CBSE",
        schoolBoard: "CBSE",
        teamLoginEmail: "blocked@school.test",
        password: "Password#123",
        confirmPassword: "Password#123",
        teamName: "Paused Bots",
        students: [
          studentFixture(1, "Grade B (4–6 Standard)"),
          studentFixture(2, "Grade B (4–6 Standard)")
        ]
      }),
    (err) => err instanceof PortalError && err.code === "unavailable"
  );

  // Resume with maxTeamsCap = 1 (already 1 team finalized -> hits capacity cleanly!)
  await handlers.setPortalStatus({ registrationOpen: true, maxTeamsCap: 1 });
  await assert.rejects(
    () =>
      handlers.prepareTeamRegistration({
        schoolName: "Cap School",
        schoolBoardSelection: "CBSE",
        schoolBoard: "CBSE",
        teamLoginEmail: "cap@school.test",
        password: "Password#123",
        confirmPassword: "Password#123",
        teamName: "Overflow Bots",
        students: [
          studentFixture(1, "Grade B (4–6 Standard)"),
          studentFixture(2, "Grade B (4–6 Standard)")
        ]
      }),
    (err) => err instanceof PortalError && err.code === "resource-exhausted"
  );
});

test("Step 5 Backup & Recovery: project guard, encrypted export, dry-run & monotonic counter restore", async () => {
  // 1. Project isolation: strictly forbid inventorymanage-19139 and old project
  assert.throws(() => assertBackupProjectAllowed("inventorymanage-19139"), /Security block/);
  assert.throws(() => assertBackupProjectAllowed("international-robotics-comp"), /Security block/);
  assert.throws(() => assertBackupProjectAllowed(""), /Security block/);
  assert.doesNotThrow(() => assertBackupProjectAllowed("international-robotics-c-39d9c"));

  // 2. Populate mock DB with teams, subcollection payments, counters, registrationIds, passVerifications, emailOutbox
  const db = createMockDb();
  await db.collection("teams").doc("uid-team-1").set({
    uid: "uid-team-1",
    registrationId: "A1001",
    teamName: "Alpha Bots",
    teamLoginEmail: "alpha@school.test"
  });
  await db.collection("teams/uid-team-1/payments").doc("pay-1").set({
    status: "Pending",
    amount: 0
  });
  await db.collection("counters").doc("grade_A").set({ gradePrefix: "A", nextSeq: 1002 });
  await db.collection("registrationIds").doc("A1001").set({ uid: "uid-team-1", registrationId: "A1001" });
  await db.collection("passVerifications").doc("A1001").set({ registrationId: "A1001", status: "Registered" });
  await db.collection("emailOutbox").doc("confirm_A1001").set({ status: "sent", registrationId: "A1001" });

  const snapshot = await serializeBackupSnapshot({
    projectId: "international-robotics-c-39d9c",
    db,
    listAuthUsers: async () => [
      { uid: "uid-team-1", email: "alpha@school.test", displayName: "Alpha Bots", emailVerified: true }
    ],
    exportedAtIso: "2026-12-10T00:00:00.000Z"
  });

  assert.equal(snapshot.projectId, "international-robotics-c-39d9c");
  assert.equal(snapshot.collections.teams["uid-team-1"].registrationId, "A1001");
  assert.equal(snapshot.paymentsByTeam["uid-team-1"]["pay-1"].status, "Pending");
  assert.equal(snapshot.authUsers.length, 1);
  assert.equal("password" in snapshot.authUsers[0], false);

  // 3. Encrypt & decrypt archive via AES-256-GCM; reject wrong passphrase or short key
  assert.throws(() => encryptBackupBuffer(Buffer.from("hi"), "short"), /at least 16/);
  const passphrase = "super-secret-backup-key-2026";
  const plainBuf = Buffer.from(JSON.stringify(snapshot), "utf8");
  const encryptedBuf = encryptBackupBuffer(plainBuf, passphrase);
  assert.equal(encryptedBuf.subarray(0, 7).toString("utf8"), "VSHBAK1");
  assert.throws(() => decryptBackupBuffer(encryptedBuf, "wrong-passphrase-2026"));

  const decryptedSnapshot = JSON.parse(decryptBackupBuffer(encryptedBuf, passphrase).toString("utf8"));
  assert.equal(decryptedSnapshot.collections.registrationIds.A1001.uid, "uid-team-1");

  // 4. Simulate team deletion + newer live counter (nextSeq = 1005)
  await db.collection("teams").doc("uid-team-1").delete();
  await db.collection("teams/uid-team-1/payments").doc("pay-1").delete();
  await db.collection("counters").doc("grade_A").set({ gradePrefix: "A", nextSeq: 1005 });

  // Dry run (default): must NOT write anything
  const dryRun = await restoreBackupSnapshot({
    projectId: "international-robotics-c-39d9c",
    db,
    snapshot: decryptedSnapshot
  });
  assert.equal(dryRun.dryRun, true);
  assert.equal((await db.collection("teams").doc("uid-team-1").get()).exists, false);

  // Confirmed restore: restores missing team & payment, keeps live nextSeq >= backup nextSeq (Math.max(1005, 1002) = 1005)
  const confirmed = await restoreBackupSnapshot({
    projectId: "international-robotics-c-39d9c",
    db,
    snapshot: decryptedSnapshot,
    confirmRestore: true
  });
  assert.equal(confirmed.dryRun, false);
  assert.equal(confirmed.written, confirmed.plannedWrites);
  assert.equal((await db.collection("teams").doc("uid-team-1").get()).data().teamName, "Alpha Bots");
  assert.equal((await db.collection("teams/uid-team-1/payments").doc("pay-1").get()).data().status, "Pending");
  assert.equal((await db.collection("counters").doc("grade_A").get()).data().nextSeq, 1005);

  // 5. Verify .gitignore excludes local backup archives
  const gitignore = fs.readFileSync(path.resolve(".gitignore"), "utf8");
  assert.match(gitignore, /^backups\/$/m);
  assert.match(gitignore, /^\*\.backup\.enc$/m);
});
