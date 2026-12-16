import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import zlib from "node:zlib";
import {
  assertAdminProjectAllowed,
  grantAdminClaimSafely,
  parseAdminCliArgs,
  revokeAdminClaimSafely
} from "../scripts/admin/set-admin-claim.mjs";

const require = createRequire(import.meta.url);
const {
  createNetlifyPortalHandlers,
  PortalError
} = require("../netlify/functions/_lib/portalHandlers.js");
const { handleError } = require("../netlify/functions/_lib/http.js");

function createMockAdminDb() {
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
  return {
    collection(c) {
      return {
        doc(id) {
          return {
            async get() {
              return snap(id, col(c).get(id));
            },
            async set(d) {
              col(c).set(id, structuredClone(d));
            }
          };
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
                if (op === "==" && data?.[field] === val) {
                  out.push(snap(id, data));
                  if (out.length >= lim) break;
                }
              }
              return { empty: out.length === 0, docs: out };
            }
          };
        },
        async get() {
          const docs = [];
          for (const [id, data] of col(c).entries()) {
            docs.push(snap(id, data));
          }
          return { empty: docs.length === 0, docs };
        }
      };
    },
    _seed: col
  };
}

test("Admin Dataset & CSV Security: strict admin===true enforcement, counts, filters, asset access, and CSV formula protection", async () => {
  const db = createMockAdminDb();
  const assets = new Map([
    [
      "irc-2026/teams/uid-a/student-1/passport/p1.jpg",
      { contentType: "image/jpeg", buffer: Buffer.from("TEAM_A_PASSPORT") }
    ],
    [
      "irc-2026/teams/uid-b/student-1/school-id/id1.pdf",
      { contentType: "application/pdf", buffer: Buffer.from("%PDF-TEAM_B_ID") }
    ]
  ]);

  await db.collection("teams").doc("uid-a").set({
    uid: "uid-a",
    ownerUid: "uid-a",
    registrationId: "A1001",
    gradePrefix: "A",
    teamName: "Alpha Bots",
    schoolName: "Sunrise High",
    schoolBoard: "CBSE",
    leaderEmail: "leader.a@school.test",
    verificationToken: "SECRET_TOK_A",
    registrationStatus: "Submitted",
    paymentStatus: "Pending",
    createdAtIso: "2026-12-15T10:00:00.000Z",
    students: [
      {
        slot: 1,
        role: "Team Leader",
        fullName: "=CMD|' /C calc'!A0",
        grade: "Grade A (1–3 Standard)",
        contactNumber: "+91 9811110001",
        parentName: "-Parent Formula",
        emailId: "leader.a@school.test",
        passportPhotoDocument: {
          publicId: "irc-2026/teams/uid-a/student-1/passport/p1.jpg",
          fileName: "p1.jpg",
          fileType: "image/jpeg",
          resourceType: "image"
        },
        schoolIdDocument: {
          publicId: "irc-2026/teams/uid-a/student-1/school-id/id1.jpg",
          fileName: "id1.jpg",
          fileType: "image/jpeg",
          resourceType: "image"
        }
      },
      {
        slot: 2,
        role: "Member 2",
        fullName: "@SUM(1+1)",
        grade: "Grade A (1–3 Standard)",
        contactNumber: "9811110002",
        parentName: "\t=HYPERLINK(\"bad\")",
        emailId: "m2@school.test",
        passportPhotoDocument: { fileName: "p2.jpg", fileType: "image/jpeg" },
        schoolIdDocument: { fileName: "id2.jpg", fileType: "image/jpeg" }
      }
    ]
  });

  await db.collection("teams").doc("uid-b").set({
    uid: "uid-b",
    ownerUid: "uid-b",
    registrationId: "B1001",
    gradePrefix: "B",
    teamName: "Bravo Sparks",
    schoolName: "Manila Science High",
    schoolBoard: "OTHER",
    leaderEmail: "leader.b@manila.test",
    verificationToken: "SECRET_TOK_B",
    registrationStatus: "Pending",
    paymentStatus: "Paid",
    createdAtIso: "2026-12-16T10:00:00.000Z",
    students: [
      {
        slot: 1,
        role: "Team Leader",
        fullName: "Lucas Reyes",
        grade: "Grade B (4–6 Standard)",
        contactNumber: "+63 9170000001",
        parentName: "Elena Reyes",
        emailId: "leader.b@manila.test",
        passportPhotoDocument: {
          publicId: "irc-2026/teams/uid-b/student-1/passport/p1.jpg",
          fileName: "lucas.jpg",
          fileType: "image/jpeg",
          resourceType: "image"
        },
        schoolIdDocument: {
          publicId: "irc-2026/teams/uid-b/student-1/school-id/id1.pdf",
          fileName: "lucas-id.pdf",
          fileType: "application/pdf",
          resourceType: "raw"
        }
      }
    ]
  });

  await db.collection("teams").doc("uid-c").set({
    uid: "uid-c",
    ownerUid: "uid-c",
    registrationId: "C1001",
    gradePrefix: "C",
    teamName: "Charlie Rovers",
    schoolName: "City Tech",
    schoolBoard: "ICSE",
    leaderEmail: "leader.c@city.test",
    registrationStatus: "Submitted",
    paymentStatus: "Pending",
    createdAtIso: "2026-12-17T10:00:00.000Z",
    students: [
      {
        slot: 1,
        role: "Team Leader",
        fullName: "Diya Nair",
        grade: "Grade C (7–10 Standard)",
        contactNumber: "9833330001",
        parentName: "Suresh Nair",
        emailId: "leader.c@city.test"
      }
    ]
  });

  const handlers = createNetlifyPortalHandlers({
    db,
    auth: {},
    FieldValue: { serverTimestamp: () => 1 },
    cloudinary: {
      async fetchAuthenticatedAssetBytes(_cfg, { fullPublicId }) {
        const hit = assets.get(fullPublicId);
        if (!hit) throw new Error("Missing");
        return hit;
      }
    },
    cloudinaryConfig: { configured: true, cloudName: "c", apiKey: "k", apiSecret: "s" },
    brevoConfig: { configured: false },
    sendEmail: async () => ({ sent: false }),
    now: () => Date.UTC(2026, 11, 20)
  });

  // 1. Unauthenticated user denied (401)
  await assert.rejects(
    () => handlers.listAdminRegistrations({}, null),
    (err) => err instanceof PortalError && err.code === "unauthenticated" && handleError(err).statusCode === 401
  );
  await assert.rejects(
    () => handlers.exportAdminRegistrationsCsv({}, null),
    (err) => err instanceof PortalError && err.code === "unauthenticated"
  );

  // 2. Normal team account denied (403), even if admin: false or teamRegId claim exists
  const teamAuth = { uid: "uid-a", teamRegId: "A1001", admin: false };
  await assert.rejects(
    () => handlers.listAdminRegistrations({}, teamAuth),
    (err) => err instanceof PortalError && err.code === "permission-denied" && handleError(err).statusCode === 403
  );
  await assert.rejects(
    () => handlers.exportAdminRegistrationsCsv({}, teamAuth),
    (err) => err instanceof PortalError && err.code === "permission-denied"
  );
  await assert.rejects(
    () =>
      handlers.getStudentAsset(
        { publicId: "irc-2026/teams/uid-b/student-1/school-id/id1.pdf", teamUid: "uid-b" },
        teamAuth
      ),
    (err) => err instanceof PortalError && err.code === "permission-denied"
  );

  // 3 & 4. Admin custom claim accepted + exact team, student, grade, status & payment counts
  const adminAuth = { uid: "admin-uid-1", admin: true };
  const fullView = await handlers.listAdminRegistrations({}, adminAuth);
  assert.equal(fullView.ok, true);
  assert.equal(fullView.summary.totalTeams, 3);
  assert.equal(fullView.summary.totalStudents, 4);
  assert.equal(fullView.summary.totalSchools, 3);
  assert.equal(fullView.summary.gradeACount, 1);
  assert.equal(fullView.summary.gradeBCount, 1);
  assert.equal(fullView.summary.gradeCCount, 1);
  assert.equal(fullView.summary.gradeAStudentsCount, 2);
  assert.equal(fullView.summary.gradeBStudentsCount, 1);
  assert.equal(fullView.summary.gradeCStudentsCount, 1);
  assert.equal(fullView.summary.submittedCount, 2);
  assert.equal(fullView.summary.pendingRegistrationsCount, 1);
  assert.equal(fullView.summary.paymentPaidCount, 1);
  assert.equal(fullView.summary.paymentPendingCount, 2);
  assert.equal(fullView.summary.schoolSummary.length, 3);
  assert.equal(fullView.summary.dailyTrends.length, 3);
  assert.equal(fullView.teams.length, 3);
  assert.equal("verificationToken" in fullView.teams[0], false, "Must never expose QR verificationToken to dataset UI");

  // 5. Search & Grade / Status / Payment / Date filters
  const searchManila = await handlers.listAdminRegistrations({ q: "Manila" }, adminAuth);
  assert.equal(searchManila.filteredCount, 1);
  assert.equal(searchManila.teams[0].registrationId, "B1001");

  const gradeCOnly = await handlers.listAdminRegistrations({ grade: "C" }, adminAuth);
  assert.equal(gradeCOnly.filteredCount, 1);
  assert.equal(gradeCOnly.teams[0].teamName, "Charlie Rovers");

  const paidOnly = await handlers.listAdminRegistrations({ paymentStatus: "Paid" }, adminAuth);
  assert.equal(paidOnly.filteredCount, 1);
  assert.equal(paidOnly.teams[0].registrationId, "B1001");

  const dateFiltered = await handlers.listAdminRegistrations(
    { dateFrom: "2026-12-16", dateTo: "2026-12-17" },
    adminAuth
  );
  assert.equal(dateFiltered.filteredCount, 2);
  assert.equal(dateFiltered.filteredSummary.totalTeams, 2);

  // 6. Private student asset access allowed strictly for admin (with matching teamUid)
  const adminPassport = await handlers.getStudentAsset(
    { publicId: "irc-2026/teams/uid-a/student-1/passport/p1.jpg", teamUid: "uid-a" },
    adminAuth
  );
  assert.equal(adminPassport.buffer.toString(), "TEAM_A_PASSPORT");

  const adminSchoolPdf = await handlers.getStudentAsset(
    { publicId: "irc-2026/teams/uid-b/student-1/school-id/id1.pdf", teamUid: "uid-b" },
    adminAuth
  );
  assert.equal(adminSchoolPdf.buffer.toString(), "%PDF-TEAM_B_ID");
  assert.equal(adminSchoolPdf.contentType, "application/pdf");

  // Reject mismatched teamUid even for admin (integrity check)
  await assert.rejects(
    () =>
      handlers.getStudentAsset(
        { publicId: "irc-2026/teams/uid-b/student-1/school-id/id1.pdf", teamUid: "uid-a" },
        adminAuth
      ),
    (err) => err instanceof PortalError && err.code === "permission-denied"
  );

  // 7 & 8. CSV export verified with formula-injection protection and zero secrets
  const csvRes = await handlers.exportAdminRegistrationsCsv({}, adminAuth);
  assert.equal(csvRes.ok, true);
  assert.equal(csvRes.filename, "vishawayantar-irc-registrations-2026-12-20.csv");
  assert.equal(csvRes.rowCount, 4); // 4 registered students across 3 teams
  assert.ok(csvRes.csv.includes("'=CMD|' /C calc'!A0"));
  assert.ok(csvRes.csv.includes("'+91 9811110001"));
  assert.ok(csvRes.csv.includes("'-Parent Formula"));
  assert.ok(csvRes.csv.includes("'@SUM(1+1)"));
  assert.ok(csvRes.csv.includes("'=HYPERLINK(\"\"bad\"\")"));
  assert.equal(csvRes.csv.includes("SECRET_TOK_A"), false);
  assert.equal(csvRes.csv.includes("irc-2026/teams/uid-a"), false, "Never expose private document paths");

  // Confirm Admin UI routes cleanly without touching homepage sections and includes footer Admin Login link
  const mainSrc = fs.readFileSync(path.resolve("src/main.js"), "utf8");
  assert.ok(mainSrc.includes("#/admin"));
  assert.ok(mainSrc.includes("admin-portal-root"));
  assert.ok(mainSrc.includes('id="footer-admin-link"'));
});

test("Phase 4B Finalized Firestore Rules & Admin Claim Script Guards", async () => {
  const rulesText = fs.readFileSync(path.resolve("firestore.rules"), "utf8");

  // 1. Teams allow owner/admin get + admin list, and forbid all client writes
  assert.match(rulesText, /match \/teams\/\{uid\}[\s\S]*?allow create, update, delete:\s*if false;/);
  assert.match(rulesText, /allow list:\s*if isAdmin\(\);/);
  assert.match(rulesText, /match \/payments\/\{paymentId\}[\s\S]*?allow write:\s*if false;/);
  assert.match(rulesText, /'admin' in request\.auth\.token/);
  assert.match(rulesText, /'email' in request\.auth\.token/);
  assert.match(rulesText, /'teamRegId' in request\.auth\.token/);

  // 2. All backend collections locked to allow read, write: if false;
  for (const colName of [
    "counters",
    "registrationIds",
    "passVerifications",
    "draftRegistrations",
    "draftAttempts",
    "otpChallenges",
    "passwordResetOtps",
    "loginAttempts",
    "emailOutbox",
    "dailyEmailLedger",
    "monthlyEmailLedger",
    "systemConfig"
  ]) {
    const re = new RegExp(`match \\/${colName}\\/\\{[^}]+\\}[\\s\\S]*?allow read, write:\\s*if false;`);
    assert.match(rulesText, re, `Expected ${colName} to forbid client read/write`);
  }

  // 3. Frontend must NEVER assign or grant admin claims
  for (const rel of [
    "src/services/firebase.js",
    "src/portal/adminDashboardView.js",
    "src/portal/portalView.js",
    "src/main.js"
  ]) {
    const content = fs.readFileSync(path.resolve(rel), "utf8");
    assert.equal(content.includes("setCustomUserClaims"), false);
    assert.equal(/inventorymanage/i.test(content), false);
  }

  // 4. Admin claim script guards (dry-run by default, project isolation, team-collision block, claim merge)
  assert.throws(() => assertAdminProjectAllowed("inventorymanage-19139"), /Security block/);
  assert.throws(() => assertAdminProjectAllowed("international-robotics-comp"), /Security block/);
  assert.throws(() => assertAdminProjectAllowed("other-project"), /Security block/);
  assert.doesNotThrow(() => assertAdminProjectAllowed("international-robotics-c-39d9c"));

  assert.deepEqual(parseAdminCliArgs(["--uid", "org-uid-1"]), {
    uid: "org-uid-1",
    confirm: false,
    role: "mainAdmin"
  });
  assert.deepEqual(parseAdminCliArgs(["--uid=org-uid-1", "--role=superAdmin", "--confirm"]), {
    uid: "org-uid-1",
    confirm: true,
    role: "superAdmin"
  });

  const db = createMockAdminDb();
  await db.collection("teams").doc("student-uid-1").set({ ownerUid: "student-uid-1", registrationId: "A1001" });
  db._seed("registrationIds").set("A1001", { uid: "student-uid-1" });

  let setClaimsCalled = null;
  const mockAuth = {
    async getUser(uid) {
      if (uid === "missing-uid") {
        const err = new Error("missing");
        err.code = "auth/user-not-found";
        throw err;
      }
      if (uid === "student-uid-1") {
        return { uid, customClaims: { teamRegId: "A1001" } };
      }
      return { uid, customClaims: { reviewerTier: "lead" } };
    },
    async setCustomUserClaims(uid, claims) {
      setClaimsCalled = { uid, claims };
    }
  };

  // Missing UID rejected
  await assert.rejects(
    () => grantAdminClaimSafely({ projectId: "international-robotics-c-39d9c", uid: "missing-uid", confirm: true, auth: mockAuth, db }),
    /not found/
  );

  // Student/Team UID strictly refused
  await assert.rejects(
    () => grantAdminClaimSafely({ projectId: "international-robotics-c-39d9c", uid: "student-uid-1", confirm: true, auth: mockAuth, db }),
    /Safety block/
  );

  // Dry run default does NOT modify Auth claims
  const dryRes = await grantAdminClaimSafely({
    projectId: "international-robotics-c-39d9c",
    uid: "organizer-uid-9",
    confirm: false,
    auth: mockAuth,
    db
  });
  assert.equal(dryRes.dryRun, true);
  assert.equal(setClaimsCalled, null);

  // Confirmed assignment preserves existing claims and assigns the default Main Admin role
  const okRes = await grantAdminClaimSafely({
    projectId: "international-robotics-c-39d9c",
    uid: "organizer-uid-9",
    confirm: true,
    auth: mockAuth,
    db
  });
  assert.equal(okRes.dryRun, false);
  assert.deepEqual(setClaimsCalled, {
    uid: "organizer-uid-9",
    claims: { reviewerTier: "lead", admin: true, adminRole: "mainAdmin" }
  });

  await grantAdminClaimSafely({
    projectId: "international-robotics-c-39d9c",
    uid: "organizer-uid-9",
    role: "superAdmin",
    confirm: true,
    auth: mockAuth,
    db
  });
  assert.deepEqual(setClaimsCalled, {
    uid: "organizer-uid-9",
    claims: { reviewerTier: "lead", admin: true, adminRole: "superAdmin" }
  });
});

function readZipEntries(zipBuffer) {
  const entries = new Map();
  let offset = 0;
  while (offset + 30 <= zipBuffer.length) {
    const sig = zipBuffer.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;
    const compressedSize = zipBuffer.readUInt32LE(offset + 18);
    const nameLen = zipBuffer.readUInt16LE(offset + 26);
    const extraLen = zipBuffer.readUInt16LE(offset + 28);
    const name = zipBuffer.subarray(offset + 30, offset + 30 + nameLen).toString("utf8");
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + compressedSize;
    entries.set(name, zlib.inflateRawSync(zipBuffer.subarray(dataStart, dataEnd)).toString("utf8"));
    offset = dataEnd;
  }
  return entries;
}

test("Organizer Admin Panel: 7-sheet XLSX export, Manual Registration, Email Retry, Login Activity Audit & Access Isolation", async () => {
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
  const db = {
    collection(c) {
      return {
        doc(id) {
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
                if (op === "==" && data?.[field] === val) {
                  out.push(snap(id, data));
                  if (out.length >= lim) break;
                }
              }
              return { empty: out.length === 0, docs: out };
            }
          };
        },
        async get() {
          const docs = [];
          for (const [id, data] of col(c).entries()) docs.push(snap(id, data));
          return { empty: docs.length === 0, docs };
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
      const out = await fn(tx);
      for (const op of ops) {
        if (op.t === "set") await op.r.set(op.d);
        if (op.t === "update") await op.r.update(op.p);
        if (op.t === "delete") await op.r.delete();
      }
      return out;
    }
  };

  const authUsers = new Map();
  const byEmail = new Map();
  let seq = 1;
  const auth = {
    async getUser(uid) {
      const u = authUsers.get(uid);
      if (!u) {
        const err = new Error("Not found");
        err.code = "auth/user-not-found";
        throw err;
      }
      return structuredClone(u);
    },
    async getUserByEmail(email) {
      const uid = byEmail.get(email.toLowerCase());
      if (!uid) {
        const err = new Error("Not found");
        err.code = "auth/user-not-found";
        throw err;
      }
      return structuredClone(authUsers.get(uid));
    },
    async createUser({ email, password, displayName }) {
      const uid = `adm-u-${seq++}`;
      const rec = { uid, email, password, displayName, customClaims: {} };
      authUsers.set(uid, rec);
      byEmail.set(email.toLowerCase(), uid);
      return structuredClone(rec);
    },
    async updateUser(uid, patch) {
      authUsers.set(uid, { ...authUsers.get(uid), ...patch });
    },
    async deleteUser(uid) {
      const u = authUsers.get(uid);
      if (u) byEmail.delete(u.email.toLowerCase());
      authUsers.delete(uid);
    },
    async setCustomUserClaims(uid, claims) {
      authUsers.set(uid, { ...authUsers.get(uid), customClaims: { ...claims } });
    },
    async createCustomToken(uid, claims) {
      return JSON.stringify({ uid, claims });
    }
  };

  const assets = new Map();
  const sentEmails = [];
  let allowBrevoSend = false;
  let clockMs = Date.UTC(2026, 11, 10, 8, 0, 0);

  const handlers = createNetlifyPortalHandlers({
    db,
    auth,
    FieldValue: { serverTimestamp: () => clockMs },
    cloudinary: {
      createSignedUploadGrant: require("../netlify/functions/_lib/cloudinary.js").createSignedUploadGrant,
      async verifyUploadedAsset(_cfg, { fullPublicId, resourceType }) {
        const hit = assets.get(fullPublicId);
        return hit ? { exists: true, publicId: fullPublicId, resourceType, ...hit } : { exists: false };
      },
      async deleteAssetsByPrefix() {}
    },
    cloudinaryConfig: { configured: true, cloudName: "irc", apiKey: "k", apiSecret: "s" },
    brevoConfig: { configured: true, apiKey: "xkeysib_test", senderEmail: "noreply@vstech.test", senderName: "VS Tech Horizon IRC" },
    verifyFirebasePassword: async (email, pw) => {
      const u = await auth.getUserByEmail(email).catch(() => null);
      return u && u.password === pw ? { ok: true, uid: u.uid } : { ok: false };
    },
    sendEmail: async (_cfg, msg) => {
      if (!allowBrevoSend) {
        return { sent: false, reason: "BREVO_TEMP_ERR", message: "Temporary delivery outage" };
      }
      sentEmails.push(msg);
      return { sent: true, id: `msg_${sentEmails.length}` };
    },
    now: () => clockMs
  });

  // Seed legacy A1001 + counter 1002
  authUsers.set("legacy-a1001", {
    uid: "legacy-a1001",
    email: "a1001@school.test",
    password: "LegacyPassword#1",
    displayName: "Legacy A1001",
    customClaims: { teamRegId: "A1001" }
  });
  byEmail.set("a1001@school.test", "legacy-a1001");
  await db.collection("counters").doc("grade_A").set({ prefix: "A", nextSeq: 1002 });
  await db.collection("registrationIds").doc("A1001").set({ uid: "legacy-a1001", ownerUid: "legacy-a1001", registrationId: "A1001" });
  await db.collection("teams").doc("legacy-a1001").set({
    uid: "legacy-a1001",
    ownerUid: "legacy-a1001",
    registrationId: "A1001",
    gradePrefix: "A",
    teamName: "Legacy A1001",
    teamNameNormalized: "legacy a1001",
    schoolName: "Pioneer School",
    schoolBoard: "CBSE",
    teamLoginEmail: "a1001@school.test",
    teamLoginEmailLower: "a1001@school.test",
    leaderEmail: "a1001@school.test",
    leaderEmailLower: "a1001@school.test",
    registrationStatus: "Submitted",
    paymentStatus: "Pending",
    createdAtIso: "2026-12-09T09:00:00.000Z",
    students: [
      {
        slot: 1,
        role: "Team Leader",
        fullName: "=FormulaKid",
        grade: "Grade A (1–3 Standard)",
        contactNumber: "9800000001",
        parentName: "Parent A",
        emailId: "a1001@school.test",
        passportPhotoDocument: { publicId: "irc-2026/teams/legacy-a1001/student-1/passport/p.jpg", fileName: "p.jpg" },
        schoolIdDocument: { publicId: "irc-2026/teams/legacy-a1001/student-1/school-id/id.pdf", fileName: "id.pdf" }
      }
    ]
  });

  const adminAuth = { uid: "org-admin-1", admin: true };
  const participantAuth = { uid: "legacy-a1001", teamRegId: "A1001", admin: false };

  // 1. Participant denied on ALL new admin endpoints (403)
  await assert.rejects(() => handlers.exportAdminRegistrationsXlsx({}, participantAuth), (e) => e.code === "permission-denied");
  await assert.rejects(() => handlers.adminRetryConfirmationEmail({ registrationId: "A1001" }, participantAuth), (e) => e.code === "permission-denied");
  await assert.rejects(() => handlers.adminPrepareManualRegistration({}, participantAuth), (e) => e.code === "permission-denied");
  await assert.rejects(() => handlers.adminFinalizeManualRegistration({ uid: "x" }, participantAuth), (e) => e.code === "permission-denied");
  await assert.rejects(() => handlers.adminRollbackManualRegistration({ uid: "x" }, participantAuth), (e) => e.code === "permission-denied");

  // 2. Manual Registration by Admin follows exact same pipeline & allocates A10071 (keeping A1001 intact)
  const manualPrep = await handlers.adminPrepareManualRegistration(
    {
      schoolName: "Sunrise Academy",
      schoolBoardSelection: "CBSE",
      schoolBoard: "CBSE",
      teamName: "Admin Assisted Bots",
      password: "ManualTeamPass#1",
      confirmPassword: "ManualTeamPass#1",
      students: [
        {
          slot: 1,
          fullName: "Neha Kulkarni",
          grade: "Grade A (1–3 Standard)",
          contactNumber: "+91 9811122233",
          parentName: "Vikram Kulkarni",
          emailId: "neha@sunrise.edu",
          passportPhoto: { fileName: "neha.jpg", fileType: "image/jpeg", fileSize: 25000 },
          schoolIdPhoto: { fileName: "neha-id.pdf", fileType: "application/pdf", fileSize: 45000 }
        },
        {
          slot: 2,
          fullName: "Rohan Mehta",
          grade: "Grade A (1–3 Standard)",
          contactNumber: "+91 9811122244",
          parentName: "Anil Mehta",
          emailId: "rohan@sunrise.edu",
          passportPhoto: { fileName: "rohan.jpg", fileType: "image/jpeg", fileSize: 24000 },
          schoolIdPhoto: { fileName: "rohan-id.jpg", fileType: "image/jpeg", fileSize: 32000 }
        }
      ]
    },
    adminAuth
  );
  assert.equal("customToken" in manualPrep, false, "Admin manual prepare must not mint participant customToken for admin browser");
  const uploadedFiles = [1, 2].map((slot) => {
    const p = manualPrep.uploadGrants.find((g) => g.slot === slot && g.kind === "passport");
    const i = manualPrep.uploadGrants.find((g) => g.slot === slot && g.kind === "school-id");
    assets.set(p.fullPublicId, { deliveryType: "authenticated", format: "jpg", bytes: 25000 });
    assets.set(i.fullPublicId, { deliveryType: "authenticated", format: slot === 1 ? "pdf" : "jpg", bytes: 45000 });
    return {
      slot,
      passport: { publicId: p.fullPublicId, resourceType: "image" },
      schoolId: { publicId: i.fullPublicId, resourceType: slot === 1 ? "raw" : "image" }
    };
  });

  // First try fails Brevo -> queued as retrying
  const manualFin = await handlers.adminFinalizeManualRegistration(
    { uid: manualPrep.uid, attemptId: manualPrep.attemptId, uploadedFiles },
    adminAuth
  );
  assert.equal(manualFin.ok, true);
  assert.equal(manualFin.registrationId, "A10071");
  assert.equal(manualFin.emailQueued, true);
  assert.equal(sentEmails.length, 0);

  // 3. Admin Email Retry sends strictly to Student 1 (neha@sunrise.edu) and prevents duplicates
  allowBrevoSend = true;
  const retryRes = await handlers.adminRetryConfirmationEmail({ registrationId: "A10071" }, adminAuth);
  assert.equal(retryRes.ok, true);
  assert.equal(retryRes.sent, true);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, "neha@sunrise.edu");
  assert.ok(sentEmails[0].subject.includes("Vishawayantar - IRC"));

  const duplicateRetry = await handlers.adminRetryConfirmationEmail({ registrationId: "A10071" }, adminAuth);
  assert.equal(duplicateRetry.alreadySent, true);
  assert.equal(duplicateRetry.sent, false);
  assert.equal(sentEmails.length, 1, "Idempotency must block duplicate confirmation emails");

  // 4. Login & Account Activity audit tracking (1 failure + 1 success on A1001)
  await assert.rejects(
    () => handlers.teamLogin({ teamName: "Legacy A1001", registrationId: "A1001", password: "WrongPassword#9" }),
    (e) => e.code === "permission-denied"
  );
  clockMs += 5000;
  const okLogin = await handlers.teamLogin({
    teamName: "Legacy A1001",
    registrationId: "A1001",
    password: "LegacyPassword#1"
  });
  assert.equal(okLogin.ok, true);

  const adminView = await handlers.listAdminRegistrations({}, adminAuth);
  const a1001Row = adminView.teams.find((t) => t.registrationId === "A1001");
  const a10071Row = adminView.teams.find((t) => t.registrationId === "A10071");
  assert.ok(a1001Row.lastLoginAtIso, "Successful team login must record lastLoginAtIso");
  assert.equal(a1001Row.loginCount, 1);
  assert.equal(a10071Row.lastLoginAtIso, null, "Never invent login data for teams that never logged in");
  assert.equal(a10071Row.emailStatus, "sent");
  assert.equal("password" in a10071Row, false);

  // 5. 7-sheet .xlsx workbook verification (sheets, headers, student rows, formula protection, zero private URLs)
  const xlsxRes = await handlers.exportAdminRegistrationsXlsx({}, adminAuth);
  assert.equal(xlsxRes.ok, true);
  assert.equal(xlsxRes.filename, "vishawayantar-irc-registrations-2026-12-10.xlsx");
  const zipEntries = readZipEntries(xlsxRes.buffer);
  const workbookXml = zipEntries.get("xl/workbook.xml") || "";
  for (const sheetName of [
    "All Registrations",
    "Student Details",
    "Grade A",
    "Grade B",
    "Grade C",
    "School Summary",
    "Registration Summary"
  ]) {
    assert.ok(workbookXml.includes(`name="${sheetName}"`), `Workbook missing sheet: ${sheetName}`);
  }
  const studentSheetXml = zipEntries.get("xl/worksheets/sheet2.xml") || "";
  assert.ok(studentSheetXml.includes("A1001"));
  assert.ok(studentSheetXml.includes("A10071"));
  assert.ok(studentSheetXml.includes("Neha Kulkarni"));
  assert.ok(studentSheetXml.includes("Rohan Mehta"));
  assert.ok(
    studentSheetXml.includes("&apos;=FormulaKid"),
    "Formula injection must be neutralized in XLSX"
  );
  assert.equal(studentSheetXml.includes(">=FormulaKid"), false);
  assert.equal(studentSheetXml.includes("irc-2026/teams/"), false, "XLSX must never expose private document paths");
  assert.equal(studentSheetXml.includes("ManualTeamPass#1"), false);

  // 6. Frontend Admin UI safety & features verification
  const adminUiSrc = fs.readFileSync(path.resolve("src/portal/adminDashboardView.js"), "utf8");
  const firebaseSrc = fs.readFileSync(path.resolve("src/services/firebase.js"), "utf8");
  assert.ok(adminUiSrc.includes("Vishawayantar - IRC"));
  assert.ok(adminUiSrc.includes("admin-export-xlsx-btn"));
  assert.ok(adminUiSrc.includes("admin-manual-reg-form"));
  assert.ok(adminUiSrc.includes("data-admin-section=\"analytics\""));
  assert.ok(adminUiSrc.includes("data-admin-section=\"emails\""));
  assert.ok(adminUiSrc.includes("data-admin-section=\"activity\""));
  assert.ok(firebaseSrc.includes("admin-export-xlsx"));
  assert.ok(firebaseSrc.includes("admin-retry-email"));
  assert.ok(firebaseSrc.includes("admin-manual-register"));
  assert.ok(firebaseSrc.includes("participantDenied"));
  assert.ok(firebaseSrc.includes("subscribeRegistrationDatasetSync"));
  assert.ok(adminUiSrc.includes("admin-loading-banner"));
  assert.ok(adminUiSrc.includes("admin-error-banner"));
  assert.ok(adminUiSrc.includes("admin-sync-timestamp"));
  assert.equal(/admin_?password\s*[:=]\s*["']/i.test(adminUiSrc), false);
  assert.equal(/admin_?password\s*[:=]\s*["']/i.test(firebaseSrc), false);
});

test("Centralized Admin Dataset: public + manual registrations sync automatically, exclude failed/incomplete records, and surface DB errors", async () => {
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
  let failTeamsRead = false;
  const db = {
    collection(c) {
      return {
        doc(id) {
          return {
            async get() { return snap(id, col(c).get(id)); },
            async set(d) { col(c).set(id, structuredClone(d)); },
            async update(p) { col(c).set(id, { ...col(c).get(id), ...structuredClone(p) }); },
            async delete() { col(c).delete(id); }
          };
        },
        where(field, op, val) {
          let lim = Infinity;
          return {
            limit(n) { lim = n; return this; },
            async get() {
              const out = [];
              for (const [id, data] of col(c).entries()) {
                if (op === "==" && data?.[field] === val) {
                  out.push(snap(id, data));
                  if (out.length >= lim) break;
                }
              }
              return { empty: out.length === 0, docs: out };
            }
          };
        },
        async get() {
          if (c === "teams" && failTeamsRead) {
            throw new Error("Firestore backend temporarily unavailable");
          }
          const docs = [];
          for (const [id, data] of col(c).entries()) docs.push(snap(id, data));
          return { empty: docs.length === 0, docs };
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
      const out = await fn(tx);
      for (const op of ops) {
        if (op.t === "set") await op.r.set(op.d);
        if (op.t === "update") await op.r.update(op.p);
        if (op.t === "delete") await op.r.delete();
      }
      return out;
    }
  };

  const authUsers = new Map();
  const byEmail = new Map();
  let uidSeq = 1;
  const auth = {
    async getUser(uid) {
      const u = authUsers.get(uid);
      if (!u) { const e = new Error("missing"); e.code = "auth/user-not-found"; throw e; }
      return structuredClone(u);
    },
    async getUserByEmail(email) {
      const uid = byEmail.get(email.toLowerCase());
      if (!uid) { const e = new Error("missing"); e.code = "auth/user-not-found"; throw e; }
      return structuredClone(authUsers.get(uid));
    },
    async createUser({ email, password, displayName }) {
      const uid = `central-u-${uidSeq++}`;
      const rec = { uid, email, password, displayName, customClaims: {} };
      authUsers.set(uid, rec);
      byEmail.set(email.toLowerCase(), uid);
      return structuredClone(rec);
    },
    async updateUser(uid, p) { authUsers.set(uid, { ...authUsers.get(uid), ...p }); },
    async deleteUser(uid) {
      const u = authUsers.get(uid);
      if (u) byEmail.delete(u.email.toLowerCase());
      authUsers.delete(uid);
    },
    async setCustomUserClaims(uid, claims) {
      authUsers.set(uid, { ...authUsers.get(uid), customClaims: { ...claims } });
    },
    async createCustomToken(uid, claims) { return JSON.stringify({ uid, claims }); }
  };

  const assets = new Map();
  const handlers = createNetlifyPortalHandlers({
    db,
    auth,
    FieldValue: { serverTimestamp: () => 1_770_000_000_000 },
    cloudinary: {
      createSignedUploadGrant: require("../netlify/functions/_lib/cloudinary.js").createSignedUploadGrant,
      async verifyUploadedAsset(_cfg, { fullPublicId, resourceType }) {
        const hit = assets.get(fullPublicId);
        return hit ? { exists: true, publicId: fullPublicId, resourceType, ...hit } : { exists: false };
      },
      async fetchAuthenticatedAssetBytes(_cfg, { fullPublicId }) {
        const hit = assets.get(fullPublicId);
        if (!hit) throw new Error("Missing");
        return { contentType: "image/jpeg", buffer: Buffer.from(hit.bytesData || "IMG") };
      },
      async deleteAssetsByPrefix() {}
    },
    cloudinaryConfig: { configured: true, cloudName: "irc", apiKey: "k", apiSecret: "s" },
    brevoConfig: { configured: false },
    sendEmail: async () => ({ sent: false }),
    now: () => 1_770_000_000_000
  });

  const adminAuth = { uid: "admin-1", admin: true };

  // Seed an incomplete draft & an invalid/failed record in teams -> MUST NOT be counted!
  await db.collection("draftRegistrations").doc("draft-only-uid").set({
    uid: "draft-only-uid",
    teamName: "Abandoned Draft"
  });
  await db.collection("teams").doc("failed-or-incomplete-uid").set({
    uid: "failed-or-incomplete-uid",
    registrationId: "",
    teamName: "Incomplete Team",
    registrationStatus: "Incomplete",
    students: []
  });

  const initialView = await handlers.listAdminRegistrations({}, adminAuth);
  assert.equal(initialView.summary.totalTeams, 0);
  assert.equal(initialView.summary.totalStudents, 0);

  // 1. Public registration (Grade B, 2 students minimum) commits to centralized teams collection
  const pubPrep = await handlers.prepareTeamRegistration({
    schoolName: "Sunrise Public",
    schoolBoardSelection: "CBSE",
    schoolBoard: "CBSE",
    teamName: "Public Voyagers",
    password: "PublicPassword#1",
    confirmPassword: "PublicPassword#1",
    students: [
      {
        slot: 1,
        fullName: "Asha Rao",
        grade: "Grade B (4–6 Standard)",
        contactNumber: "9811100001",
        parentName: "Rao",
        emailId: "asha@sunrise.test",
        passportPhoto: { fileName: "p.jpg", fileType: "image/jpeg", fileSize: 20000 },
        schoolIdPhoto: { fileName: "id.jpg", fileType: "image/jpeg", fileSize: 20000 }
      },
      {
        slot: 2,
        fullName: "Dev Rao",
        grade: "Grade B (4–6 Standard)",
        contactNumber: "9811100002",
        parentName: "Rao",
        emailId: "dev@sunrise.test",
        passportPhoto: { fileName: "p2.jpg", fileType: "image/jpeg", fileSize: 20000 },
        schoolIdPhoto: { fileName: "id2.jpg", fileType: "image/jpeg", fileSize: 20000 }
      }
    ]
  });
  const pubPass = pubPrep.uploadGrants.find((g) => g.slot === 1 && g.kind === "passport");
  const pubId = pubPrep.uploadGrants.find((g) => g.slot === 1 && g.kind === "school-id");
  const pubPass2 = pubPrep.uploadGrants.find((g) => g.slot === 2 && g.kind === "passport");
  const pubId2 = pubPrep.uploadGrants.find((g) => g.slot === 2 && g.kind === "school-id");
  assets.set(pubPass.fullPublicId, { deliveryType: "authenticated", format: "jpg", bytes: 20000, bytesData: "PUB_PHOTO" });
  assets.set(pubId.fullPublicId, { deliveryType: "authenticated", format: "jpg", bytes: 20000, bytesData: "PUB_ID" });
  assets.set(pubPass2.fullPublicId, { deliveryType: "authenticated", format: "jpg", bytes: 20000, bytesData: "PUB_PHOTO_2" });
  assets.set(pubId2.fullPublicId, { deliveryType: "authenticated", format: "jpg", bytes: 20000, bytesData: "PUB_ID_2" });
  const pubFin = await handlers.finalizeTeamRegistration(
    {
      attemptId: pubPrep.attemptId,
      uploadedFiles: [
        { slot: 1, passport: { publicId: pubPass.fullPublicId, resourceType: "image" }, schoolId: { publicId: pubId.fullPublicId, resourceType: "image" } },
        { slot: 2, passport: { publicId: pubPass2.fullPublicId, resourceType: "image" }, schoolId: { publicId: pubId2.fullPublicId, resourceType: "image" } }
      ]
    },
    { uid: pubPrep.uid }
  );
  assert.equal(pubFin.registrationId, "B10071");

  // Failed/rolled-back draft does NOT appear in admin dataset
  const abortedPrep = await handlers.prepareTeamRegistration({
    schoolName: "Rolled Back School",
    schoolBoardSelection: "ICSE",
    schoolBoard: "ICSE",
    teamName: "Rolled Back Team",
    password: "RollbackPassword#1",
    confirmPassword: "RollbackPassword#1",
    students: [
      {
        slot: 1,
        fullName: "Ghost",
        grade: "Grade C (7–10 Standard)",
        contactNumber: "9811100099",
        parentName: "Ghost Parent",
        emailId: "ghost@rb.test",
        passportPhoto: { fileName: "p.jpg", fileType: "image/jpeg", fileSize: 20000 },
        schoolIdPhoto: { fileName: "id.jpg", fileType: "image/jpeg", fileSize: 20000 }
      },
      {
        slot: 2,
        fullName: "Ghost Two",
        grade: "Grade C (7–10 Standard)",
        contactNumber: "9811100098",
        parentName: "Ghost Parent 2",
        emailId: "ghost2@rb.test",
        passportPhoto: { fileName: "p2.jpg", fileType: "image/jpeg", fileSize: 20000 },
        schoolIdPhoto: { fileName: "id2.jpg", fileType: "image/jpeg", fileSize: 20000 }
      }
    ]
  });
  await handlers.rollbackRegistration({ attemptId: abortedPrep.attemptId }, { uid: abortedPrep.uid });

  // 2. Admin manual registration (Grade C, 2 students) commits to exact same collection
  const manPrep = await handlers.adminPrepareManualRegistration(
    {
      schoolName: "Horizon STEM",
      schoolBoardSelection: "ICSE",
      schoolBoard: "ICSE",
      teamName: "Admin Manual Team",
      password: "ManualPassword#1",
      confirmPassword: "ManualPassword#1",
      students: [
        {
          slot: 1,
          fullName: "Kabir Sen",
          grade: "Grade C (7–10 Standard)",
          contactNumber: "9822200001",
          parentName: "Sen",
          emailId: "kabir@horizon.test",
          passportPhoto: { fileName: "k.jpg", fileType: "image/jpeg", fileSize: 20000 },
          schoolIdPhoto: { fileName: "kid.jpg", fileType: "image/jpeg", fileSize: 20000 }
        },
        {
          slot: 2,
          fullName: "Tara Sen",
          grade: "Grade C (7–10 Standard)",
          contactNumber: "9822200002",
          parentName: "Sen",
          emailId: "tara@horizon.test",
          passportPhoto: { fileName: "t.jpg", fileType: "image/jpeg", fileSize: 20000 },
          schoolIdPhoto: { fileName: "tid.jpg", fileType: "image/jpeg", fileSize: 20000 }
        }
      ]
    },
    adminAuth
  );
  const manUploaded = [1, 2].map((slot) => {
    const p = manPrep.uploadGrants.find((g) => g.slot === slot && g.kind === "passport");
    const i = manPrep.uploadGrants.find((g) => g.slot === slot && g.kind === "school-id");
    assets.set(p.fullPublicId, { deliveryType: "authenticated", format: "jpg", bytes: 20000, bytesData: `MAN_P_${slot}` });
    assets.set(i.fullPublicId, { deliveryType: "authenticated", format: "jpg", bytes: 20000, bytesData: `MAN_I_${slot}` });
    return { slot, passport: { publicId: p.fullPublicId, resourceType: "image" }, schoolId: { publicId: i.fullPublicId, resourceType: "image" } };
  });
  const manFin = await handlers.adminFinalizeManualRegistration(
    { uid: manPrep.uid, attemptId: manPrep.attemptId, uploadedFiles: manUploaded },
    adminAuth
  );
  assert.equal(manFin.registrationId, "C10071");

  // 3. Centralized admin view includes BOTH public & manual teams, updated metrics, school analytics & private asset previews
  const view = await handlers.listAdminRegistrations({}, adminAuth);
  assert.equal(view.summary.totalTeams, 2);
  assert.equal(view.summary.totalStudents, 4);
  assert.equal(view.summary.totalSchools, 2);
  assert.equal(view.summary.gradeACount, 0);
  assert.equal(view.summary.gradeBCount, 1);
  assert.equal(view.summary.gradeCCount, 1);
  assert.equal(view.summary.schoolSummary.length, 2);
  assert.ok(view.fetchedAtIso);

  const pubAssetRes = await handlers.getStudentAsset(
    { publicId: pubPass.fullPublicId, teamUid: pubPrep.uid },
    adminAuth
  );
  assert.equal(pubAssetRes.buffer.toString(), "PUB_PHOTO");

  // 4. DB failure surfaces error rather than silently showing 0 teams
  failTeamsRead = true;
  await assert.rejects(() => handlers.listAdminRegistrations({}, adminAuth), /unavailable/);
});

test("Admin Credential Management: safe claim revocation, reauthentication, verified email update & doc coverage", async () => {
  // 1. CLI parsing supports --revoke while keeping default grant signature clean
  assert.deepEqual(
    parseAdminCliArgs(["--uid", "old-org-1", "--revoke"]),
    { uid: "old-org-1", confirm: false, role: "mainAdmin", revoke: true }
  );
  assert.deepEqual(
    parseAdminCliArgs(["--uid=old-org-1", "--revoke", "--confirm"]),
    { uid: "old-org-1", confirm: true, role: "mainAdmin", revoke: true }
  );

  // 2. Revocation blocks inventorymanage-19139
  await assert.rejects(
    () => revokeAdminClaimSafely({ projectId: "inventorymanage-19139", uid: "old-org-1", confirm: true, auth: {} }),
    /Security block/
  );

  // 3. Dry run does NOT modify claims or revoke refresh tokens; confirmed revocation removes ONLY admin & invalidates tokens
  let updatedClaims = null;
  let tokensRevokedFor = null;
  const mockAuth = {
    async getUser(uid) {
      if (uid === "non-admin") return { uid, customClaims: { reviewerTier: "guest" } };
      return { uid, customClaims: { admin: true, reviewerTier: "lead" } };
    },
    async setCustomUserClaims(uid, claims) {
      updatedClaims = { uid, claims };
    },
    async revokeRefreshTokens(uid) {
      tokensRevokedFor = uid;
    }
  };

  const dryRevoke = await revokeAdminClaimSafely({
    projectId: "international-robotics-c-39d9c",
    uid: "old-org-1",
    confirm: false,
    auth: mockAuth
  });
  assert.equal(dryRevoke.dryRun, true);
  assert.equal(updatedClaims, null);
  assert.equal(tokensRevokedFor, null);

  const confirmedRevoke = await revokeAdminClaimSafely({
    projectId: "international-robotics-c-39d9c",
    uid: "old-org-1",
    confirm: true,
    auth: mockAuth
  });
  assert.equal(confirmedRevoke.dryRun, false);
  assert.equal(confirmedRevoke.tokensRevoked, true);
  assert.deepEqual(updatedClaims, { uid: "old-org-1", claims: { reviewerTier: "lead" } });
  assert.equal(tokensRevokedFor, "old-org-1");

  const alreadyRevoked = await revokeAdminClaimSafely({
    projectId: "international-robotics-c-39d9c",
    uid: "non-admin",
    confirm: true,
    auth: mockAuth
  });
  assert.equal(alreadyRevoked.alreadyRevoked, true);

  await assert.rejects(
    () => revokeAdminClaimSafely({
      projectId: "international-robotics-c-39d9c",
      uid: "only-superadmin",
      confirm: true,
      auth: {
        async getUser(uid) {
          return { uid, customClaims: { admin: true, adminRole: "superAdmin" } };
        },
        async listUsers() {
          return {
            users: [{
              uid: "only-superadmin",
              customClaims: { admin: true, adminRole: "superAdmin" }
            }]
          };
        }
      }
    }),
    /last Superadmin/
  );

  // 4. Verify Firebase Auth reauthentication, password update, verified email update & zero hardcoded credentials
  const firebaseSrc = fs.readFileSync(path.resolve("src/services/firebase.js"), "utf8");
  const adminUiSrc = fs.readFileSync(path.resolve("src/portal/adminDashboardView.js"), "utf8");
  const docSrc = fs.readFileSync(path.resolve("ADMIN_CREDENTIAL_MANAGEMENT.md"), "utf8");

  assert.ok(firebaseSrc.includes("reauthenticateWithCredential"));
  assert.ok(firebaseSrc.includes("EmailAuthProvider"));
  assert.ok(firebaseSrc.includes("updatePassword"));
  assert.ok(firebaseSrc.includes("verifyBeforeUpdateEmail"));
  assert.ok(firebaseSrc.includes("changeAdminPassword"));
  assert.ok(firebaseSrc.includes("requestAdminEmailChange"));
  assert.ok(adminUiSrc.includes('data-admin-section="security"'));
  assert.ok(adminUiSrc.includes("admin-change-password-form"));
  assert.ok(adminUiSrc.includes("admin-change-email-form"));
  assert.ok(docSrc.includes("verifyBeforeUpdateEmail"));
  assert.ok(docSrc.includes("--revoke --confirm"));
});
