import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  readFirebaseAdminConfig,
  readCloudinaryConfig,
  readBrevoConfig,
  readFirebaseWebApiKey
} = require("../netlify/functions/_lib/env.js");
const cloudinary = require("../netlify/functions/_lib/cloudinary.js");
const { sendEmailViaBrevo } = require("../netlify/functions/_lib/mailer.js");
const {
  createNetlifyPortalHandlers,
  PortalError
} = require("../netlify/functions/_lib/portalHandlers.js");
const {
  jsonResponse,
  parseJsonBody,
  verifyBearerToken,
  handleError
} = require("../netlify/functions/_lib/http.js");

function createMockFirestore() {
  const collections = new Map();
  function ensureCollection(name) {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name);
  }
  function makeSnap(id, data) {
    return {
      id,
      exists: data !== undefined,
      data: () => (data !== undefined ? structuredClone(data) : undefined)
    };
  }
  function docRef(colName, docId) {
    return {
      async get() {
        return makeSnap(docId, ensureCollection(colName).get(docId));
      },
      async set(data, options = {}) {
        const collection = ensureCollection(colName);
        const current = collection.get(docId);
        collection.set(
          docId,
          options.merge && current !== undefined
            ? { ...structuredClone(current), ...structuredClone(data) }
            : structuredClone(data)
        );
      },
      async update(patch) {
        const col = ensureCollection(colName);
        if (!col.has(docId)) throw new Error(`Missing ${colName}/${docId}`);
        col.set(docId, { ...col.get(docId), ...structuredClone(patch) });
      },
      async delete() {
        ensureCollection(colName).delete(docId);
      }
    };
  }
  return {
    collection(colName) {
      return {
        doc(docId) {
          return docRef(colName, docId);
        },
        where(field, op, value) {
          let lim = Infinity;
          return {
            limit(n) {
              lim = n;
              return this;
            },
            async get() {
              const matched = [];
              for (const [id, data] of ensureCollection(colName).entries()) {
                const match =
                  (op === "==" && data?.[field] === value) ||
                  (op === "<" && Number(data?.[field]) < Number(value));
                if (match) {
                  matched.push(makeSnap(id, data));
                  if (matched.length >= lim) break;
                }
              }
              return { empty: matched.length === 0, docs: matched };
            }
          };
        },
        orderBy(field, direction = "asc") {
          let lim = Infinity;
          return {
            limit(n) {
              lim = n;
              return this;
            },
            async get() {
              const entries = Array.from(ensureCollection(colName).entries())
                .sort((a, b) => {
                  const delta = Number(a[1]?.[field] || 0) - Number(b[1]?.[field] || 0);
                  return direction === "desc" ? -delta : delta;
                })
                .slice(0, lim);
              return {
                docs: entries.map(([id, data]) => makeSnap(id, data))
              };
            }
          };
        },
        async get() {
          const docs = [];
          for (const [id, data] of ensureCollection(colName).entries()) {
            docs.push(makeSnap(id, data));
          }
          return { empty: docs.length === 0, docs };
        }
      };
    },
    async runTransaction(fn) {
      const ops = [];
      const tx = {
        get: (r) => r.get(),
        set: (r, d, options) => ops.push({ t: "set", r, d, options }),
        update: (r, p) => ops.push({ t: "update", r, p }),
        delete: (r) => ops.push({ t: "delete", r })
      };
      const out = await fn(tx);
      for (const op of ops) {
        if (op.t === "set") await op.r.set(op.d, op.options);
        if (op.t === "update") await op.r.update(op.p);
        if (op.t === "delete") await op.r.delete();
      }
      return out;
    },
    _dump(name) {
      return ensureCollection(name);
    }
  };
}

function createMockAuth() {
  const byUid = new Map();
  const uidByEmail = new Map();
  let seq = 1;
  return {
    async getUserByEmail(email) {
      const uid = uidByEmail.get(email.toLowerCase());
      if (!uid) {
        const err = new Error("User not found");
        err.code = "auth/user-not-found";
        throw err;
      }
      return structuredClone(byUid.get(uid));
    },
    async getUser(uid) {
      const user = byUid.get(uid);
      if (!user) {
        const err = new Error("User not found");
        err.code = "auth/user-not-found";
        throw err;
      }
      return structuredClone(user);
    },
    async listUsers(maxResults = 1000) {
      return { users: Array.from(byUid.values()).slice(0, maxResults).map((user) => structuredClone(user)) };
    },
    async revokeRefreshTokens() {},
    async createUser({ email, password, displayName, emailVerified }) {
      const uid = `nf-uid-${seq++}`;
      const rec = {
        uid,
        email,
        password: password || null,
        displayName,
        emailVerified: Boolean(emailVerified),
        customClaims: {}
      };
      byUid.set(uid, rec);
      uidByEmail.set(email.toLowerCase(), uid);
      return structuredClone(rec);
    },
    async updateUser(uid, patch) {
      const cur = byUid.get(uid);
      if (!cur) throw new Error("User not found");
      byUid.set(uid, { ...cur, ...patch });
    },
    async deleteUser(uid) {
      const cur = byUid.get(uid);
      if (cur) uidByEmail.delete(cur.email.toLowerCase());
      byUid.delete(uid);
    },
    async setCustomUserClaims(uid, claims) {
      const cur = byUid.get(uid);
      if (cur) byUid.set(uid, { ...cur, customClaims: { ...claims } });
    },
    async createCustomToken(uid, claims = {}) {
      return JSON.stringify({ uid, claims });
    },
    async verifyIdToken(token) {
      if (!token.startsWith("valid:")) throw new Error("Invalid token");
      return { uid: token.slice("valid:".length) };
    },
    _hasUid(uid) {
      return byUid.has(uid);
    },
    _getUid(uid) {
      return byUid.get(uid);
    }
  };
}

function makeStudent(name, email, phone, grade = "Grade A (1–3 Standard)") {
  return {
    fullName: name,
    grade,
    contactNumber: phone,
    parentName: `Parent of ${name}`,
    emailId: email,
    passportPhoto: { fileName: "pass.jpg", fileType: "image/jpeg", fileSize: 38000 },
    schoolIdPhoto: { fileName: "school.pdf", fileType: "application/pdf", fileSize: 92000 }
  };
}

test("Env & Project Isolation Guard: blocks inventorymanage-19139 and old project, accepts international-robotics-c-39d9c only", () => {
  assert.throws(
    () =>
      readFirebaseAdminConfig({
        FIREBASE_PROJECT_ID: "inventorymanage-19139",
        FIREBASE_CLIENT_EMAIL: "x@y.iam.gserviceaccount.com",
        FIREBASE_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----"
      }),
    /Security block/
  );
  assert.throws(
    () =>
      readFirebaseAdminConfig({
        FIREBASE_PROJECT_ID: "international-robotics-comp",
        FIREBASE_CLIENT_EMAIL: "x@y.iam.gserviceaccount.com",
        FIREBASE_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----"
      }),
    /Security block/
  );

  const ok = readFirebaseAdminConfig({
    FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      project_id: "international-robotics-c-39d9c",
      client_email: "svc@international-robotics-c-39d9c.iam.gserviceaccount.com",
      private_key: "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----"
    })
  });
  assert.equal(ok.configured, true);
  assert.equal(ok.projectId, "international-robotics-c-39d9c");
  assert.ok(ok.privateKey.includes("\n"));

  assert.equal(
    readCloudinaryConfig({ CLOUDINARY_CLOUD_NAME: "c", CLOUDINARY_API_KEY: "k", CLOUDINARY_API_SECRET: "s" }).configured,
    true
  );
  assert.equal(
    readBrevoConfig({ BREVO_API_KEY: "xkeysib_123", BREVO_SENDER_EMAIL: "irc@vstech.test" }).configured,
    true
  );
  assert.equal(
    readFirebaseWebApiKey({ VITE_FIREBASE_API_KEY: "web-key-123" }),
    "web-key-123"
  );
});

test("Brevo & Cloudinary Free Quota Guards: stop safely on HTTP 429 without billing or faking success", async () => {
  const unconfigured = await sendEmailViaBrevo({ configured: false }, { to: "a@b.test" });
  assert.equal(unconfigured.sent, false);
  assert.equal(unconfigured.reason, "BREVO_UNCONFIGURED");

  const quotaHit = await sendEmailViaBrevo(
    { configured: true, apiKey: "xkeysib_test", senderEmail: "irc@vstech.test", senderName: "IRC" },
    { to: "a@b.test", subject: "Test", text: "Hi", html: "<p>Hi</p>" },
    async () => ({
      status: 429,
      ok: false,
      async json() {
        return { code: "too_many_requests", message: "Daily email limit reached" };
      }
    })
  );
  assert.equal(quotaHit.sent, false);
  assert.equal(quotaHit.quotaExceeded, true);
  assert.match(quotaHit.message, /300 emails\/day/);

  await assert.rejects(
    () =>
      cloudinary.verifyUploadedAsset(
        { cloudName: "demo", apiKey: "k", apiSecret: "s" },
        { fullPublicId: "irc-2026/teams/u1/student-1/passport/p1", resourceType: "image" },
        async () => ({
          status: 420,
          ok: false,
          async text() {
            return "Monthly credit limit exceeded";
          }
        })
      ),
    (err) => err.code === "CLOUDINARY_QUOTA_EXCEEDED"
  );
});

test("Netlify Backend Full Flow: Grade IDs, Cloudinary authenticated uploads & rollback, Resend Confirmation & Forgot Password OTP, Asset Isolation", async () => {
  const db = createMockFirestore();
  const auth = createMockAuth();
  const sentEmails = [];
  const cloudinaryAssets = new Map();
  let simulateResend429 = false;
  let clockMs = 1_770_000_000_000;

  const mockCloudinary = {
    createSignedUploadGrant: cloudinary.createSignedUploadGrant,
    async verifyUploadedAsset(_cfg, { fullPublicId, resourceType }) {
      const found = cloudinaryAssets.get(fullPublicId);
      if (!found) return { exists: false, status: 404 };
      return {
        exists: true,
        publicId: fullPublicId,
        resourceType,
        deliveryType: found.deliveryType,
        format: found.format,
        bytes: found.bytes,
        version: 12345
      };
    },
    async fetchAuthenticatedAssetBytes(_cfg, { fullPublicId }) {
      const found = cloudinaryAssets.get(fullPublicId);
      if (!found) throw new Error("Missing");
      return { contentType: found.contentType, buffer: Buffer.from(found.bytesData) };
    },
    async deleteAssetsByPrefix(_cfg, prefix) {
      for (const k of Array.from(cloudinaryAssets.keys())) {
        if (k.startsWith(prefix)) cloudinaryAssets.delete(k);
      }
    }
  };

  const handlers = createNetlifyPortalHandlers({
    db,
    auth,
    FieldValue: { serverTimestamp: () => new Date(clockMs).toISOString() },
    cloudinary: mockCloudinary,
    cloudinaryConfig: {
      configured: true,
      cloudName: "irc-cloud",
      apiKey: "ckey",
      apiSecret: "csecret"
    },
    brevoConfig: {
      configured: true,
      apiKey: "xkeysib_test_key",
      senderEmail: "noreply@vstech.test",
      senderName: "IRC 2026"
    },
    verifyFirebasePassword: async (email, pw) => {
      const u = await auth.getUserByEmail(email).catch(() => null);
      if (!u || u.password !== pw) return { ok: false };
      return { ok: true, uid: u.uid };
    },
    sendEmail: async (_cfg, msg) => {
      if (simulateResend429) {
        return {
          sent: false,
          quotaExceeded: true,
          message: "Brevo Free daily limit reached (300 emails/day)."
        };
      }
      sentEmails.push(msg);
      return { sent: true, id: `email_${sentEmails.length}` };
    },
    now: () => clockMs
  });

  await db.collection("systemConfig").doc("portalStatus").set({
    registrationOpen: true,
    registrationClosesAtMs: clockMs - 1,
    maxTeamsCap: 1000,
    totalTeams: 0,
    registrationFeePaise: 250000
  });
  await assert.rejects(
    () => handlers.prepareTeamRegistration({
      schoolName: "Deadline School",
      schoolBoardSelection: "CBSE",
      schoolBoard: "CBSE",
      teamLoginEmail: "deadline@school.test",
      password: "DeadlinePassword#1",
      confirmPassword: "DeadlinePassword#1",
      teamName: "Deadline Team",
      students: [makeStudent("Deadline Student", "deadline-student@school.test", "+91 9800000000")]
    }),
    (err) => err instanceof PortalError && /deadline has passed/i.test(err.message)
  );
  await db.collection("systemConfig").doc("portalStatus").set({
    registrationOpen: true,
    maxTeamsCap: 1000,
    totalTeams: 0,
    registrationFeePaise: 250000
  });

  // 1. Rollback test: prepare Team R -> fail finalize (missing upload) -> rollback cleans Auth & partial Cloudinary upload
  const prepRollback = await handlers.prepareTeamRegistration({
    schoolName: "Rollback School",
    schoolBoardSelection: "CBSE",
    schoolBoard: "CBSE",
    teamLoginEmail: "rollback@school.test",
    password: "RollbackPassword#1",
    confirmPassword: "RollbackPassword#1",
    teamName: "Rollback Team",
    students: [
      makeStudent("Ravi Kumar", "ravi@school.test", "+91 9800000001", "Grade A (1–3 Standard)"),
      makeStudent("Rohan Kumar", "rohan@school.test", "+91 9800000002", "Grade A (1–3 Standard)")
    ]
  });
  assert.ok(prepRollback.attemptId);
  assert.equal("registrationId" in prepRollback, false, "ID allocated only on finalization");
  const partialGrant = prepRollback.uploadGrants[0];
  cloudinaryAssets.set(partialGrant.fullPublicId, {
    deliveryType: "authenticated",
    format: "jpg",
    bytes: 38000,
    contentType: "image/jpeg",
    bytesData: "partial-jpg-bytes"
  });

  await assert.rejects(
    () =>
      handlers.finalizeTeamRegistration(
        {
          attemptId: prepRollback.attemptId,
          uploadedFiles: [
            {
              slot: 1,
              passport: { publicId: partialGrant.fullPublicId, resourceType: "image" },
              schoolId: { publicId: prepRollback.uploadGrants[1].fullPublicId, resourceType: "raw" }
            }
          ]
        },
        { uid: prepRollback.uid }
      ),
    (err) => err instanceof PortalError && err.code === "failed-precondition"
  );

  await handlers.rollbackRegistration({ attemptId: prepRollback.attemptId }, { uid: prepRollback.uid });
  assert.equal(auth._hasUid(prepRollback.uid), false, "Temporary Auth user must be deleted on rollback");
  assert.equal(cloudinaryAssets.has(partialGrant.fullPublicId), false, "Partial Cloudinary asset cleaned up");

  // 2. Register Team A (Grade B -> B10071) with Cloudinary authenticated passport (image) & school ID (raw PDF)
  const prepA = await handlers.prepareTeamRegistration({
    schoolName: "Delhi Robotics Academy",
    schoolBoardSelection: "CBSE",
    schoolBoard: "CBSE",
    teamLoginEmail: "team.b@delhi.test",
    password: "TeamBPassword#1",
    confirmPassword: "TeamBPassword#1",
    teamName: "Bravo Bots",
    students: [
      makeStudent("Diya Verma", "diya@delhi.test", "+91 9811110001", "Grade B (4–6 Standard)"),
      makeStudent("Aryan Verma", "aryan@delhi.test", "+91 9811110002", "Grade B (4–6 Standard)")
    ]
  });
  assert.ok(prepA.attemptId);
  assert.equal(prepA.uploadGrants.length, 4);
  assert.equal(prepA.uploadGrants[0].type, "authenticated");
  assert.equal(prepA.uploadGrants[0].resourceType, "image");
  assert.equal(prepA.uploadGrants[1].type, "authenticated");
  assert.equal(prepA.uploadGrants[1].resourceType, "raw");

  const grantAPass = prepA.uploadGrants[0];
  const grantAId = prepA.uploadGrants[1];
  const grantAPass2 = prepA.uploadGrants[2];
  const grantAId2 = prepA.uploadGrants[3];
  cloudinaryAssets.set(grantAPass.fullPublicId, {
    deliveryType: "authenticated",
    format: "jpg",
    bytes: 38000,
    contentType: "image/jpeg",
    bytesData: "TEAM_A_PASSPORT_BYTES"
  });
  cloudinaryAssets.set(grantAId.fullPublicId, {
    deliveryType: "authenticated",
    format: "pdf",
    bytes: 92000,
    contentType: "application/pdf",
    bytesData: "%PDF-1.4-TEAM_A_SCHOOL_ID"
  });
  cloudinaryAssets.set(grantAPass2.fullPublicId, {
    deliveryType: "authenticated",
    format: "jpg",
    bytes: 38000,
    contentType: "image/jpeg",
    bytesData: "TEAM_A_PASSPORT_BYTES_2"
  });
  cloudinaryAssets.set(grantAId2.fullPublicId, {
    deliveryType: "authenticated",
    format: "pdf",
    bytes: 92000,
    contentType: "application/pdf",
    bytesData: "%PDF-1.4-TEAM_A_SCHOOL_ID_2"
  });

  const finA = await handlers.finalizeTeamRegistration(
    {
      attemptId: prepA.attemptId,
      uploadedFiles: [
        {
          slot: 1,
          passport: { publicId: grantAPass.fullPublicId, resourceType: "image" },
          schoolId: { publicId: grantAId.fullPublicId, resourceType: "raw" }
        },
        {
          slot: 2,
          passport: { publicId: grantAPass2.fullPublicId, resourceType: "image" },
          schoolId: { publicId: grantAId2.fullPublicId, resourceType: "raw" }
        }
      ]
    },
    { uid: prepA.uid }
  );
  assert.equal(finA.ok, true);
  assert.equal(finA.registrationId, "B10071");
  assert.equal(finA.paymentStatus, "Pending");
  assert.equal(finA.emailSent, true);
  const teamA = db._dump("teams").get(prepA.uid);
  assert.equal(teamA.registrationFeePaise, 250000);
  assert.equal(teamA.gatewayFeePaise, 5000);
  assert.equal(teamA.gstPaise, 900);
  assert.equal(teamA.totalPayablePaise, 255900);

  // Verify Confirmation Email goes strictly to Team Leader & omits password
  const mailA = sentEmails.at(-1);
  assert.equal(mailA.to, "diya@delhi.test");
  assert.ok(mailA.subject.includes("Vishawayantar - IRC"));
  assert.ok(mailA.html.includes("Vishawayantar - IRC"));
  assert.ok(mailA.text.includes("B10071"));
  assert.ok(mailA.text.includes("Bravo Bots"));
  assert.ok(mailA.text.includes("₹2,559"));
  assert.equal(mailA.text.includes("₹5,118"), false);
  assert.equal(mailA.text.includes("TeamBPassword#1"), false);

  // 3. Register Team C (Grade C -> C10071) & test Resend quota exhaustion queues confirmation without losing registration
  simulateResend429 = true;
  const prepC = await handlers.prepareTeamRegistration({
    schoolName: "Manila Science",
    schoolBoardSelection: "OTHER",
    schoolBoard: "DepEd",
    teamLoginEmail: "team.c@manila.test",
    password: "TeamCPassword#2",
    confirmPassword: "TeamCPassword#2",
    teamName: "Charlie Rovers",
    students: [
      makeStudent("Mateo Cruz", "mateo@manila.test", "+63 9170001122", "Grade C (7–10 Standard)"),
      makeStudent("Sofia Cruz", "sofia@manila.test", "+63 9170001123", "Grade C (7–10 Standard)")
    ]
  });
  const grantCPass = prepC.uploadGrants[0];
  const grantCId = prepC.uploadGrants[1];
  const grantCPass2 = prepC.uploadGrants[2];
  const grantCId2 = prepC.uploadGrants[3];
  cloudinaryAssets.set(grantCPass.fullPublicId, {
    deliveryType: "authenticated",
    format: "jpg",
    bytes: 38000,
    contentType: "image/jpeg",
    bytesData: "TEAM_C_PASSPORT_BYTES"
  });
  cloudinaryAssets.set(grantCId.fullPublicId, {
    deliveryType: "authenticated",
    format: "pdf",
    bytes: 92000,
    contentType: "application/pdf",
    bytesData: "%PDF-TEAM_C_ID"
  });
  cloudinaryAssets.set(grantCPass2.fullPublicId, {
    deliveryType: "authenticated",
    format: "jpg",
    bytes: 38000,
    contentType: "image/jpeg",
    bytesData: "TEAM_C_PASSPORT_BYTES_2"
  });
  cloudinaryAssets.set(grantCId2.fullPublicId, {
    deliveryType: "authenticated",
    format: "pdf",
    bytes: 92000,
    contentType: "application/pdf",
    bytesData: "%PDF-TEAM_C_ID_2"
  });
  const finC = await handlers.finalizeTeamRegistration(
    {
      attemptId: prepC.attemptId,
      uploadedFiles: [
        {
          slot: 1,
          passport: { publicId: grantCPass.fullPublicId, resourceType: "image" },
          schoolId: { publicId: grantCId.fullPublicId, resourceType: "raw" }
        },
        {
          slot: 2,
          passport: { publicId: grantCPass2.fullPublicId, resourceType: "image" },
          schoolId: { publicId: grantCId2.fullPublicId, resourceType: "raw" }
        }
      ]
    },
    { uid: prepC.uid }
  );
  assert.equal(finC.ok, true);
  assert.equal(finC.registrationId, "C10071");
  assert.equal(finC.emailSent, false);
  assert.equal(finC.emailQueued, true);
  assert.equal(finC.emailQuotaExceeded, true);
  simulateResend429 = false;

  // 4. Private asset endpoint isolation: Team A reads its own photo/PDF, blocked from Team C's photo
  const ownAsset = await handlers.getStudentAsset(
    { publicId: grantAPass.fullPublicId },
    { uid: prepA.uid }
  );
  assert.equal(ownAsset.buffer.toString(), "TEAM_A_PASSPORT_BYTES");

  await assert.rejects(
    () => handlers.getStudentAsset({ publicId: grantCPass.fullPublicId }, { uid: prepA.uid }),
    (err) => err instanceof PortalError && err.code === "permission-denied"
  );

  // 5. Forgot Password OTP with Resend quota protection + single-use reset
  await assert.rejects(
    async () => {
      simulateResend429 = true;
      await handlers.requestPasswordResetOtp({ email: "team.b@delhi.test" });
    },
    (err) => err instanceof PortalError && err.code === "resource-exhausted"
  );
  simulateResend429 = false;
  clockMs += 24 * 60 * 60 * 1000;

  await handlers.requestPasswordResetOtp({ email: "team.b@delhi.test" });
  const fpOtp = sentEmails.at(-1).text.match(/\b(\d{6})\b/)[1];
  const verified = await handlers.verifyPasswordResetOtp({
    email: "team.b@delhi.test",
    otpCode: fpOtp
  });
  await handlers.completePasswordResetWithOtp({
    email: "team.b@delhi.test",
    resetToken: verified.resetToken,
    newPassword: "TeamBNewPassword#9",
    confirmNewPassword: "TeamBNewPassword#9"
  });
  assert.equal(auth._getUid(prepA.uid).password, "TeamBNewPassword#9");

  // 6. Public Entry Pass Verification returns non-PII only
  const tokenA = db._dump("teams").get(prepA.uid).verificationToken;
  const lockedPassCheck = await handlers.verifyEntryPassPublic({
    registrationId: "B10071",
    token: tokenA
  });
  assert.equal(lockedPassCheck.valid, false);

  await db.collection("passVerifications").doc(tokenA).update({
    paymentStatus: "Paid"
  });
  const passCheck = await handlers.verifyEntryPassPublic({
    registrationId: "B10071",
    token: tokenA
  });
  assert.equal(passCheck.valid, true);
  assert.equal(passCheck.teamName, "Bravo Bots");
  assert.equal("students" in passCheck, false);
});

test("Netlify HTTP utilities handle Bearer verification, JSON errors, and status codes cleanly", async () => {
  await assert.rejects(
    () => verifyBearerToken({ headers: {} }, { verifyIdToken: async () => ({}) }),
    (err) => err.code === "unauthenticated"
  );

  assert.throws(() => parseJsonBody({ body: "{bad-json" }), PortalError);
  const res403 = handleError(new PortalError("permission-denied", "Forbidden"));
  assert.equal(res403.statusCode, 403);
  const res200 = jsonResponse(200, { ok: true });
  assert.equal(res200.statusCode, 200);
});

test("Razorpay payment verifies captured payment and unlocks the entry pass only after payment", async () => {
  const db = createMockFirestore();
  const teamUid = "uid-payment-team";
  const registrationId = "A10080";
  const verificationToken = "payment-pass-token";
  db._dump("teams").set(teamUid, {
    uid: teamUid,
    ownerUid: teamUid,
    registrationId,
    teamName: "Payment Team",
    paymentStatus: "Pending",
    verificationToken,
    registrationFeePaise: 250000,
    gatewayFeePaise: 5000,
    gstPaise: 900,
    totalPayablePaise: 255900
  });
  db._dump("systemConfig").set("portalStatus", {
    registrationFeePaise: 800000
  });
  db._dump("passVerifications").set(verificationToken, {
    valid: true,
    registrationId,
    teamName: "Payment Team",
    paymentStatus: "Pending"
  });

  const keyId = "rzp_test_key";
  const keySecret = "rzp_test_secret";
  const fetchCalls = [];
  const handlers = createNetlifyPortalHandlers({
    db,
    auth: {},
    FieldValue: { serverTimestamp: () => "server-time" },
    cloudinary: {},
    cloudinaryConfig: { configured: false },
    sendEmail: async () => ({ sent: false }),
    brevoConfig: { configured: false },
    razorpayConfig: {
      configured: true,
      keyId,
      keySecret,
      baseAmountPaise: 500000,
      gatewayFeePaise: 10000,
      gstPaise: 1800,
      chargeAmountPaise: 511800,
      currency: "INR"
    },
    fetchImpl: async (url, options = {}) => {
      fetchCalls.push({ url, options });
      if (url.endsWith("/orders")) {
        return {
          ok: true,
          json: async () => ({
            id: "order_payment_test",
            amount: 255900,
            currency: "INR"
          })
        };
      }
      return {
        ok: true,
        json: async () => ({
          id: "pay_payment_test",
          order_id: "order_payment_test",
          amount: 255900,
          currency: "INR",
          status: "captured",
          method: "upi"
        })
      };
    }
  });
  const contextAuth = { uid: teamUid };

  const order = await handlers.createRazorpayPaymentOrder({}, contextAuth);
  assert.equal(order.ok, true);
  assert.equal(order.amountPaise, 255900);
  assert.equal(order.currency, "INR");
  const orderRequest = JSON.parse(fetchCalls[0].options.body);
  assert.equal(orderRequest.amount, 255900);
  assert.equal(orderRequest.currency, "INR");

  await assert.rejects(
    () =>
      handlers.verifyRazorpayPayment(
        {
          orderId: order.orderId,
          paymentId: "pay_payment_test",
          signature: "invalid"
        },
        contextAuth
      ),
    (err) => err.code === "permission-denied"
  );

  const signature = crypto
    .createHmac("sha256", keySecret)
    .update(`${order.orderId}|pay_payment_test`)
    .digest("hex");
  const verified = await handlers.verifyRazorpayPayment(
    {
      orderId: order.orderId,
      paymentId: "pay_payment_test",
      signature
    },
    contextAuth
  );

  assert.equal(verified.ok, true);
  assert.equal(verified.passUnlocked, true);
  assert.equal(db._dump("teams").get(teamUid).paymentStatus, "Paid");
  assert.equal(db._dump("teams").get(teamUid).transactionReferenceId, "pay_payment_test");
  assert.equal(
    db._dump("teams").get(teamUid).paymentHistory.at(-1).amount,
    "INR 2559"
  );
  assert.equal(
    db._dump("teams/uid-payment-team/payments").get("pay_payment_test").status,
    "Paid"
  );
  assert.equal(
    db._dump("passVerifications").get(verificationToken).paymentStatus,
    "Paid"
  );

  const passCheck = await handlers.verifyEntryPassPublic({
    registrationId,
    token: verificationToken
  });
  assert.equal(passCheck.valid, true);
});

test("Admin settings, role-based access management, and audit history are protected and persistent", async () => {
  const db = createMockFirestore();
  const auth = createMockAuth();
  const owner = await auth.createUser({ email: "owner@irc.test", displayName: "Owner" });
  const newAdmin = await auth.createUser({ email: "admin@irc.test", displayName: "Organizer" });
  await auth.setCustomUserClaims(owner.uid, { admin: true, adminRole: "superAdmin" });

  await db.collection("systemConfig").doc("portalStatus").set({
    totalTeams: 12,
    maxTeamsCap: 1000,
    registrationOpen: true
  });

  const handlers = createNetlifyPortalHandlers({
    db,
    auth,
    FieldValue: { serverTimestamp: () => "server-time" },
    cloudinary: {},
    cloudinaryConfig: { configured: false },
    sendEmail: async () => ({ sent: false }),
    brevoConfig: { configured: false },
    razorpayConfig: { configured: false, baseAmountPaise: 500000 },
    now: () => Date.parse("2026-12-15T00:00:00.000Z")
  });
  const adminAuth = {
    uid: owner.uid,
    email: owner.email,
    admin: true,
    adminRole: "superAdmin"
  };

  const updated = await handlers.updateAdminSettings({
    registrationOpen: true,
    pauseReason: "",
    maxTeamsCap: 1500,
    registrationOpensAtIso: "2026-12-16T10:00:00.000Z",
    registrationClosesAtIso: "2027-01-01T10:00:00.000Z",
    registrationFeeRupees: 6400,
    competitionTitle: "Vishawayantar IRC",
    competitionDescription: "Robotics championship",
    competitionStartsAtIso: "2027-02-01T10:00:00.000Z",
    competitionEndsAtIso: "2027-02-02T18:00:00.000Z"
  }, adminAuth);
  assert.equal(updated.ok, true);
  const settings = await handlers.getAdminSettings(adminAuth);
  assert.equal(settings.totalTeams, 12);
  assert.equal(settings.maxTeamsCap, 1500);
  assert.equal(settings.registrationOpen, true, "Scheduled availability remains enabled for editing");
  assert.equal(settings.effectiveRegistrationOpen, false, "Future opening date keeps signups closed");
  assert.equal(settings.registrationFeePaise, 640000);
  assert.equal(settings.chargeAmountPaise, 655104);

  const grant = await handlers.setAdminUserAccess({
    action: "grant",
    email: newAdmin.email
  }, adminAuth);
  assert.equal(grant.changed, true);
  assert.equal(auth._getUid(newAdmin.uid).customClaims.admin, true);
  assert.equal(auth._getUid(newAdmin.uid).customClaims.adminRole, "mainAdmin");
  const admins = await handlers.listAdminUsers(adminAuth);
  assert.equal(admins.admins.length, 2);
  assert.equal(admins.admins.find((user) => user.uid === newAdmin.uid).role, "mainAdmin");
  await assert.rejects(
    () => handlers.listAdminUsers({ uid: newAdmin.uid, admin: true, adminRole: "mainAdmin" }),
    (err) => err.code === "permission-denied"
  );
  await assert.rejects(
    () => handlers.setAdminUserAccess({ action: "grant", email: "third@irc.test" }, {
      uid: newAdmin.uid,
      admin: true,
      adminRole: "mainAdmin"
    }),
    (err) => err.code === "permission-denied"
  );
  const promoted = await handlers.setAdminUserAccess({
    action: "grant",
    email: newAdmin.email,
    role: "superAdmin"
  }, adminAuth);
  assert.equal(promoted.changed, true);
  assert.equal(auth._getUid(newAdmin.uid).customClaims.adminRole, "superAdmin");
  const demoted = await handlers.setAdminUserAccess({
    action: "grant",
    uid: newAdmin.uid,
    role: "mainAdmin"
  }, adminAuth);
  assert.equal(demoted.changed, true);
  assert.equal(auth._getUid(newAdmin.uid).customClaims.adminRole, "mainAdmin");

  const participant = await auth.createUser({ email: "participant@irc.test" });
  await auth.setCustomUserClaims(participant.uid, { teamRegId: "A10071" });
  await assert.rejects(
    () => handlers.setAdminUserAccess({
      action: "grant",
      email: participant.email,
      role: "superAdmin"
    }, adminAuth),
    (err) => err.code === "failed-precondition"
  );

  const revoke = await handlers.setAdminUserAccess({ action: "revoke", uid: newAdmin.uid }, adminAuth);
  assert.equal(revoke.changed, true);
  assert.equal(auth._getUid(newAdmin.uid).customClaims.admin, undefined);
  await assert.rejects(
    () => handlers.setAdminUserAccess({ action: "revoke", uid: owner.uid }, adminAuth),
    (err) => err.code === "failed-precondition"
  );
  await assert.rejects(
    () => handlers.listAdminAuditLogs({ uid: "participant", admin: false }),
    (err) => err.code === "permission-denied"
  );

  const audit = await handlers.listAdminAuditLogs(adminAuth);
  assert.deepEqual(
    audit.events.map((entry) => entry.action).sort(),
    ["admin.grant", "admin.revoke", "admin.role_changed", "admin.role_changed", "settings.updated"]
  );
});

test("Admin payment reconciliation unlocks passes only for Razorpay-confirmed captured payments", async () => {
  const db = createMockFirestore();
  const auth = createMockAuth();
  const admin = await auth.createUser({ email: "admin@irc.test" });
  await auth.setCustomUserClaims(admin.uid, { admin: true });
  const teamUid = "uid-reconcile-team";
  const registrationId = "B10101";
  const verificationToken = "reconcile-pass-token";
  db._dump("teams").set(teamUid, {
    uid: teamUid,
    ownerUid: teamUid,
    registrationId,
    teamName: "Reconcile Team",
    verificationToken,
    paymentOrderId: "order_reconcile_test",
    paymentStatus: "Failed",
    paymentAmount: 5118,
    paymentCurrency: "INR"
  });
  db._dump("paymentOrders").set("order_reconcile_test", {
    orderId: "order_reconcile_test",
    uid: teamUid,
    registrationId,
    amountPaise: 511800,
    baseAmountPaise: 500000,
    gatewayFeePaise: 10000,
    gstPaise: 1800,
    currency: "INR",
    status: "created"
  });
  db._dump("passVerifications").set(verificationToken, {
    valid: true,
    registrationId,
    paymentStatus: "Pending"
  });

  const handlers = createNetlifyPortalHandlers({
    db,
    auth,
    FieldValue: { serverTimestamp: () => "server-time" },
    cloudinary: {},
    cloudinaryConfig: { configured: false },
    sendEmail: async () => ({ sent: false }),
    brevoConfig: { configured: false },
    razorpayConfig: {
      configured: true,
      keyId: "rzp_test_key",
      keySecret: "test-secret",
      testMode: true,
      baseAmountPaise: 500000,
      gatewayFeePaise: 10000,
      gstPaise: 1800,
      chargeAmountPaise: 511800,
      currency: "INR"
    },
    fetchImpl: async (url) => {
      if (url.includes("/orders/")) {
        return {
          ok: true,
          json: async () => ({
            items: [{
              id: "pay_reconcile_test",
              order_id: "order_reconcile_test",
              amount: 511800,
              currency: "INR",
              status: "captured",
              method: "upi"
            }]
          })
        };
      }
      return {
        ok: true,
        json: async () => ({
          id: "pay_reconcile_test",
          order_id: "order_reconcile_test",
          amount: 511800,
          currency: "INR",
          status: "captured",
          method: "upi"
        })
      };
    }
  });

  const result = await handlers.adminReconcileRazorpayPayment(
    { teamUid },
    { uid: admin.uid, admin: true, email: admin.email }
  );
  assert.equal(result.reconciled, true);
  assert.equal(db._dump("teams").get(teamUid).paymentStatus, "Paid");
  assert.equal(db._dump("passVerifications").get(verificationToken).paymentStatus, "Paid");
  assert.equal(
    db._dump("adminAuditLogs").values().next().value.action,
    "payment.reconciled"
  );
});

test("Phase 2 Frontend Migration: removes firebase/storage & firebase/functions, targets /api/*, fixes UI/metadata compatibility", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");

  const firebaseSrc = fs.readFileSync(path.resolve("src/services/firebase.js"), "utf8");
  assert.equal(firebaseSrc.includes("firebase/functions"), false);
  assert.equal(firebaseSrc.includes("firebase/storage"), false);
  assert.equal(firebaseSrc.includes("httpsCallable"), false);
  assert.equal(firebaseSrc.includes("uploadBytes"), false);
  assert.equal(firebaseSrc.includes("firebase-admin"), false);
  assert.ok(firebaseSrc.includes("prepare-registration"));
  assert.ok(firebaseSrc.includes("finalize-registration"));
  assert.ok(firebaseSrc.includes("rollback-registration"));
  assert.ok(firebaseSrc.includes("team-login"));
  assert.ok(firebaseSrc.includes("team-dashboard"));
  assert.ok(firebaseSrc.includes("password-reset-request-otp"));
  assert.ok(firebaseSrc.includes("password-reset-verify-otp"));
  assert.ok(firebaseSrc.includes("password-reset-complete"));
  assert.ok(firebaseSrc.includes("student-asset"));

  const portalViewSrc = fs.readFileSync(path.resolve("src/portal/portalView.js"), "utf8");
  assert.equal(portalViewSrc.includes("verifyMethod"), false);
  assert.equal(portalViewSrc.includes('id="team-login-email"'), false);
  assert.ok(portalViewSrc.includes("Team Name (Username)"));
  assert.ok(portalViewSrc.includes("Team Registration ID"));
  assert.ok(portalViewSrc.includes("fileType || st.passportPhotoDocument?.contentType"));
  assert.ok(portalViewSrc.includes("docMeta?.publicId || docMeta?.storagePath"));
  assert.ok(portalViewSrc.includes('id="download-entry-pass-btn"'));
  assert.ok(portalViewSrc.includes('id="download-registration-form-btn"'));

  const regPdfSrc = fs.readFileSync(path.resolve("src/portal/registrationFormPdf.js"), "utf8");
  assert.ok(regPdfSrc.includes("docMeta.publicId || docMeta.storagePath"));

  const envLocal = fs.readFileSync(path.resolve(".env.local"), "utf8");
  assert.ok(envLocal.includes("VITE_FIREBASE_PROJECT_ID=international-robotics-c-39d9c"));
  assert.equal(/inventorymanage/i.test(envLocal), false);
});
