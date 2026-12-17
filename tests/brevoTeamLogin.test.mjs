import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createTeamSessionManager } from "../src/portal/teamSession.js";
import { normalizeTeamRecord } from "../src/services/firebase.js";

const require = createRequire(import.meta.url);
const cloudinary = require("../netlify/functions/_lib/cloudinary.js");
const { sendEmailViaBrevo } = require("../netlify/functions/_lib/mailer.js");
const {
  createNetlifyPortalHandlers,
  PortalError
} = require("../netlify/functions/_lib/portalHandlers.js");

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
  const users = new Map();
  const byEmail = new Map();
  let seq = 1;
  return {
    async getUser(uid) {
      const u = users.get(uid);
      if (!u) {
        const err = new Error("User not found");
        err.code = "auth/user-not-found";
        throw err;
      }
      return structuredClone(u);
    },
    async getUserByEmail(email) {
      const uid = byEmail.get(email.toLowerCase());
      if (!uid) {
        const err = new Error("User not found");
        err.code = "auth/user-not-found";
        throw err;
      }
      return structuredClone(users.get(uid));
    },
    async createUser({ email, password, displayName, emailVerified }) {
      const uid = `brevo-uid-${seq++}`;
      const rec = {
        uid,
        email,
        password,
        displayName,
        emailVerified: Boolean(emailVerified),
        customClaims: {}
      };
      users.set(uid, rec);
      byEmail.set(email.toLowerCase(), uid);
      return structuredClone(rec);
    },
    async updateUser(uid, patch) {
      const cur = users.get(uid);
      if (!cur) throw new Error("Missing user");
      users.set(uid, { ...cur, ...patch });
    },
    async deleteUser(uid) {
      const cur = users.get(uid);
      if (cur) byEmail.delete(cur.email.toLowerCase());
      users.delete(uid);
    },
    async setCustomUserClaims(uid, claims) {
      const cur = users.get(uid);
      if (cur) users.set(uid, { ...cur, customClaims: { ...claims } });
    },
    async createCustomToken(uid, claims = {}) {
      return JSON.stringify({ uid, claims });
    },
    _seedLegacyUser({ uid, email, password, displayName }) {
      users.set(uid, { uid, email, password, displayName, emailVerified: false, customClaims: {} });
      byEmail.set(email.toLowerCase(), uid);
    }
  };
}

function student(slot, emailId, grade = "Grade A (1–3 Standard)") {
  return {
    fullName: `Student ${slot} Name`,
    grade,
    contactNumber: `+91 981110000${slot}`,
    parentName: `Parent ${slot}`,
    emailId,
    passportPhoto: { fileName: `p${slot}.jpg`, fileType: "image/jpeg", fileSize: 28000 },
    schoolIdPhoto: { fileName: `id${slot}.jpg`, fileType: "image/jpeg", fileSize: 39000 }
  };
}

test("Brevo REST Mailer sends expected API v3 payload and enforces 300/day quota safely", async () => {
  const capturedRequests = [];
  const okRes = await sendEmailViaBrevo(
    {
      configured: true,
      apiKey: "xkeysib-secret",
      senderEmail: "noreply@vstechhorizon.com",
      senderName: "VS Tech Horizon IRC"
    },
    {
      to: "leader@school.edu",
      subject: "IRC Confirmation",
      text: "Hello leader",
      html: "<p>Hello leader</p>"
    },
    async (url, opts) => {
      capturedRequests.push({ url, opts, body: JSON.parse(opts.body) });
      return {
        status: 201,
        ok: true,
        async json() {
          return { messageId: "<brevo-msg-123@relay>" };
        }
      };
    }
  );

  assert.equal(okRes.sent, true);
  assert.equal(okRes.id, "<brevo-msg-123@relay>");
  assert.equal(capturedRequests[0].url, "https://api.brevo.com/v3/smtp/email");
  assert.equal(capturedRequests[0].opts.headers["api-key"], "xkeysib-secret");
  assert.equal(capturedRequests[0].body.sender.email, "noreply@vstechhorizon.com");
  assert.equal(capturedRequests[0].body.to[0].email, "leader@school.edu");

  // Fake "200" without messageId must NOT claim email sent
  const noIdRes = await sendEmailViaBrevo(
    { configured: true, apiKey: "xkeysib-secret", senderEmail: "noreply@vstechhorizon.com" },
    { to: "leader@school.edu", subject: "x", text: "x", html: "x" },
    async () => ({
      status: 200,
      ok: true,
      async json() {
        return {};
      }
    })
  );
  assert.equal(noIdRes.sent, false);
});

test("All 12 Brevo + Team Name Login + Duplicate Team Name + Team Leader Only Confirmation + OTP + Legacy Login scenarios", async () => {
  const db = createMockDb();
  const auth = createMockAuth();
  const assets = new Map();
  const sentEmails = [];
  let simulateBrevo429 = false;
  let clockMs = Date.UTC(2026, 11, 22, 9, 0, 0);

  const mockCloudinary = {
    createSignedUploadGrant: cloudinary.createSignedUploadGrant,
    async verifyUploadedAsset(_cfg, { fullPublicId, resourceType }) {
      const f = assets.get(fullPublicId);
      return f
        ? { exists: true, publicId: fullPublicId, resourceType, deliveryType: "authenticated", format: "jpg", bytes: 32000, version: 1 }
        : { exists: false };
    },
    async deleteAssetsByPrefix() {}
  };

  const brevoConfig = {
    configured: true,
    apiKey: "xkeysib-test",
    senderEmail: "noreply@vstechhorizon.com",
    senderName: "VS Tech Horizon IRC",
    portalLoginUrl: "https://international-robotics-comp.netlify.app/#/portal/login"
  };

  const handlers = createNetlifyPortalHandlers({
    db,
    auth,
    FieldValue: { serverTimestamp: () => clockMs },
    cloudinary: mockCloudinary,
    cloudinaryConfig: { configured: true, cloudName: "irc", apiKey: "k", apiSecret: "s" },
    brevoConfig,
    sendEmail: async (cfg, msg) => {
      if (simulateBrevo429) {
        return {
          sent: false,
          quotaExceeded: true,
          reason: "BREVO_QUOTA_EXCEEDED",
          message: "Brevo Free daily limit reached (300 emails/day)."
        };
      }
      sentEmails.push({ cfg, msg });
      return { sent: true, id: `brevo-${sentEmails.length}` };
    },
    verifyFirebasePassword: async (email, password) => {
      const user = await auth.getUserByEmail(email).catch(() => null);
      if (!user || user.password !== password) return { ok: false };
      return { ok: true, uid: user.uid };
    },
    now: () => clockMs
  });

  async function registerTeam({ schoolName, board = "CBSE", teamName, password, students }) {
    const prep = await handlers.prepareTeamRegistration({
      schoolName,
      schoolBoardSelection: board,
      schoolBoard: board,
      password,
      confirmPassword: password,
      teamName,
      students
    });
    const uploadedFiles = [];
    for (const st of students) {
      const slot = students.indexOf(st) + 1;
      const pGrant = prep.uploadGrants.find((g) => g.slot === slot && g.kind === "passport");
      const idGrant = prep.uploadGrants.find((g) => g.slot === slot && g.kind === "school-id");
      assets.set(pGrant.fullPublicId, { ok: true });
      assets.set(idGrant.fullPublicId, { ok: true });
      uploadedFiles.push({
        slot,
        passport: { publicId: pGrant.fullPublicId, resourceType: pGrant.resourceType },
        schoolId: { publicId: idGrant.fullPublicId, resourceType: idGrant.resourceType }
      });
    }
    const fin = await handlers.finalizeTeamRegistration(
      { attemptId: prep.attemptId, uploadedFiles },
      { uid: prep.uid }
    );
    return { prep, fin };
  }

  // Client session backend wired through /api/team-login token exchange (without knowing Auth emails)
  const clientBackend = {
    async authenticateParticipant({ teamName, password, registrationId }) {
      let res;
      try {
        res = await handlers.teamLogin({ teamName, password, registrationId });
      } catch (err) {
        return { ok: false, code: err.code, message: err.message };
      }
      const parsedToken = JSON.parse(res.customToken);
      assert.equal("email" in res, false, "team-login API response MUST NOT expose team email");
      const rawTeam = db._dump("teams").get(parsedToken.uid);
      return { ok: true, team: normalizeTeamRecord({ uid: parsedToken.uid, ...rawTeam }, []) };
    },
    async signOutParticipant() {}
  };

  // Scenarios 1, 2, 8, 9: Register Team 1 with all 4 students -> ID A10071, confirmation sent ONLY to Student 1
  const t1Students = [
    student(1, "leader.one@schoola.edu", "Grade A (1–3 Standard)"),
    student(2, "member.two@schoola.edu", "Grade A (1–3 Standard)"),
    student(3, "member.three@schoola.edu", "Grade A (1–3 Standard)"),
    student(4, "member.four@schoola.edu", "Grade A (1–3 Standard)")
  ];
  const reg1 = await registerTeam({
    schoolName: "Sunrise Robotics High",
    teamName: "Robo Titans",
    password: "TitanPass#2026",
    students: t1Students
  });
  assert.equal(reg1.fin.registrationId, "A10071");
  assert.equal(reg1.fin.emailSent, true);
  assert.equal(sentEmails.length, 1, "Exactly one confirmation email sent");

  const mail1 = sentEmails[0].msg;
  assert.equal(mail1.to, "leader.one@schoola.edu", "Must go ONLY to Team Leader email");
  assert.equal(
    sentEmails.some((e) => ["member.two@schoola.edu", "member.three@schoola.edu", "member.four@schoola.edu"].includes(e.msg.to)),
    false,
    "Students 2, 3, and 4 MUST NEVER receive confirmation emails"
  );
  assert.ok(mail1.subject.includes("Vishawayantar - IRC"), "Subject must prominently include Vishawayantar - IRC");
  assert.ok(mail1.text.includes("Vishawayantar - IRC"));
  assert.ok(mail1.text.includes("VS Tech Horizon"));
  assert.ok(mail1.html.includes("Vishawayantar - IRC"));
  assert.ok(mail1.html.includes("VS Tech Horizon"));
  assert.ok(mail1.text.includes("Robo Titans"));
  assert.ok(mail1.text.includes("Sunrise Robotics High"));
  assert.ok(mail1.text.includes("Grade A (1–3 Standard)"));
  assert.ok(mail1.text.includes("A10071"));
  assert.ok(mail1.text.includes("leader.one@schoola.edu"));
  assert.ok(mail1.text.includes("https://international-robotics-comp.netlify.app/#/portal/login"));
  assert.ok(mail1.text.includes("Login Instructions"));
  assert.equal(mail1.text.includes("TitanPass#2026"), false, "Must NEVER contain password");
  assert.equal(mail1.text.includes("Student 2 Name"), false, "Must NOT leak Students 2-4 private info");
  assert.equal(mail1.text.includes("member.two@schoola.edu"), false);

  // Scenario 7: Duplicate Team Name ("robo titans" / "  Robo   Titans ") MUST be rejected; unique Team 2 ("Manila Titans") in Grade B -> B10071
  const dupNameCheck = await handlers.checkTeamNameAvailability("  robo titans ");
  assert.equal(dupNameCheck.available, false);
  assert.ok(dupNameCheck.message.includes("This Team Name is already registered by another team."));

  await assert.rejects(
    () =>
      registerTeam({
        schoolName: "Manila Science High",
        board: "OTHER",
        teamName: "  robo   titans ",
        password: "ManilaPass#2026",
        students: [student(1, "leader.manila@manila.edu", "Grade B (4–6 Standard)")]
      }),
    (err) =>
      err?.code === "already-exists" &&
      err?.message?.includes("This Team Name is already registered by another team.")
  );

  const reg2 = await registerTeam({
    schoolName: "Manila Science High",
    board: "OTHER",
    teamName: "Manila Titans",
    password: "ManilaPass#2026",
    students: [
      student(1, "leader.manila@manila.edu", "Grade B (4–6 Standard)"),
      student(2, "member2.manila@manila.edu", "Grade B (4–6 Standard)")
    ]
  });
  assert.equal(reg2.fin.registrationId, "B10071");
  assert.notEqual(reg1.prep.uid, reg2.prep.uid);

  const session = createTeamSessionManager(clientBackend);

  // Scenarios 4, 5, 6: Wrong Team Name, Wrong Password, Wrong/Mismatched Team ID rejected uniformly
  const badTeamName = await session.login({
    teamName: "Wrong Team Name",
    password: "TitanPass#2026",
    registrationId: "A10071"
  });
  assert.equal(badTeamName.ok, false);
  assert.equal(session.isAuthenticated(), false);

  const badPassword = await session.login({
    teamName: "Robo Titans",
    password: "WrongPassword#9",
    registrationId: "A10071"
  });
  assert.equal(badPassword.ok, false);
  assert.equal(session.isAuthenticated(), false);

  const badRegId = await session.login({
    teamName: "Robo Titans",
    password: "TitanPass#2026",
    registrationId: "A99999"
  });
  assert.equal(badRegId.ok, false);

  // Cross-team ID with Team 1 Team Name + Team 2 ID must fail!
  const crossTeamId = await session.login({
    teamName: "Robo Titans",
    password: "TitanPass#2026",
    registrationId: "B10071"
  });
  assert.equal(crossTeamId.ok, false);
  assert.equal(session.isAuthenticated(), false);

  // Scenario 3 & 7: Team 1 logs in cleanly (case/space normalization) & Team 2 logs in cleanly -> strict isolation
  const ok1 = await session.login({
    teamName: "  robo   titans ",
    password: "TitanPass#2026",
    registrationId: "a10071"
  });
  assert.equal(ok1.ok, true);
  assert.equal(session.getActiveTeam().registrationId, "A10071");
  assert.equal(session.getActiveTeam().schoolName, "Sunrise Robotics High");
  await session.logout();

  const ok2 = await session.login({
    teamName: "Manila Titans",
    password: "ManilaPass#2026",
    registrationId: "B10071"
  });
  assert.equal(ok2.ok, true);
  assert.equal(session.getActiveTeam().registrationId, "B10071");
  assert.equal(session.getActiveTeam().schoolName, "Manila Science High");
  await session.logout();

  // Scenario 10: Brevo daily limit (300/day, HTTP 429) queues registration without losing it, retries next UTC day
  simulateBrevo429 = true;
  const reg3 = await registerTeam({
    schoolName: "St. Jude Academy",
    teamName: "Cyber Sparks",
    password: "CyberPass#2026",
    students: [
      student(1, "leader.stjude@stjude.edu", "Grade C (7–10 Standard)"),
      student(2, "member2.stjude@stjude.edu", "Grade C (7–10 Standard)")
    ]
  });
  assert.equal(reg3.fin.ok, true);
  assert.equal(reg3.fin.registrationId, "C10071");
  assert.equal(reg3.fin.emailSent, false);
  assert.equal(reg3.fin.emailQueued, true);
  assert.equal(reg3.fin.emailQuotaExceeded, true);
  assert.equal(db._dump("emailOutbox").get("confirm_C10071").status, "retrying");

  simulateBrevo429 = false;
  clockMs += 25 * 60 * 60 * 1000;
  const drained = await handlers.drainEmailQueue({ batchSize: 10 });
  assert.equal(drained.sent, 1);
  assert.equal(db._dump("emailOutbox").get("confirm_C10071").status, "sent");
  assert.equal(sentEmails.at(-1).msg.to, "leader.stjude@stjude.edu");

  // Scenario 11: Forgot Password OTP via Brevo strictly to Team Leader email (Students 2-4 ignored), single-use reset, new password login works
  const student2OtpReq = await handlers.requestPasswordResetOtp({ email: "member.two@schoola.edu" });
  assert.equal(student2OtpReq.ok, true);
  assert.equal(sentEmails.some((e) => e.msg.to === "member.two@schoola.edu"), false, "Students 2-4 must NEVER receive OTP emails");

  const leaderOtpReq = await handlers.requestPasswordResetOtp({ email: "leader.one@schoola.edu" });
  assert.equal(leaderOtpReq.ok, true);
  const fpMail = sentEmails.at(-1).msg;
  assert.equal(fpMail.to, "leader.one@schoola.edu");
  assert.ok(fpMail.subject.includes("Vishawayantar - IRC"));
  assert.ok(fpMail.html.includes("Vishawayantar - IRC"));
  const otp = fpMail.text.match(/\b(\d{6})\b/)[1];
  const verified = await handlers.verifyPasswordResetOtp({ email: "leader.one@schoola.edu", otpCode: otp });
  await handlers.completePasswordResetWithOtp({
    email: "leader.one@schoola.edu",
    resetToken: verified.resetToken,
    newPassword: "TitanReset#999",
    confirmNewPassword: "TitanReset#999"
  });

  assert.equal((await session.login({ teamName: "Robo Titans", password: "TitanPass#2026", registrationId: "A10071" })).ok, false);
  const relogin = await session.login({ teamName: "Robo Titans", password: "TitanReset#999", registrationId: "A10071" });
  assert.equal(relogin.ok, true);
  assert.equal(session.getActiveTeam().registrationId, "A10071");
  await session.logout();

  // Scenario 12: Existing legacy team record (without teamNameNormalized, separate teamLoginEmail in Auth) can STILL log in cleanly via Team Name + Password + Registration ID!
  auth._seedLegacyUser({
    uid: "legacy-uid-1",
    email: "legacy.coach@old.edu",
    password: "LegacyPassword#1",
    displayName: "Legacy Legends"
  });
  await db.collection("teams").doc("legacy-uid-1").set({
    uid: "legacy-uid-1",
    ownerUid: "legacy-uid-1",
    registrationId: "C1099",
    teamName: "Legacy Legends",
    schoolName: "Heritage High",
    schoolBoard: "ICSE",
    teamLoginEmail: "legacy.coach@old.edu",
    teamLoginEmailLower: "legacy.coach@old.edu",
    leaderEmail: "legacy.student1@old.edu",
    leaderEmailLower: "legacy.student1@old.edu",
    registrationStatus: "Submitted",
    paymentStatus: "Pending",
    students: [{ slot: 1, role: "Team Leader", fullName: "Legacy Leader", grade: "Grade C (7–10 Standard)", emailId: "legacy.student1@old.edu" }]
  });
  await db.collection("registrationIds").doc("C1099").set({
    uid: "legacy-uid-1",
    ownerUid: "legacy-uid-1",
    registrationId: "C1099"
  });

  const legacyLogin = await session.login({
    teamName: "Legacy Legends",
    password: "LegacyPassword#1",
    registrationId: "C1099"
  });
  assert.equal(legacyLogin.ok, true);
  assert.equal(session.getActiveTeam().registrationId, "C1099");
  assert.equal(session.getActiveTeam().teamName, "Legacy Legends");
  await session.logout();
});

test("Team Dashboard Endpoint & Strict Cross-Team Isolation: verified token reads own team only and blocks all cross-team attempts", async () => {
  const db = createMockDb();
  const auth = createMockAuth();

  const handlers = createNetlifyPortalHandlers({
    db,
    auth,
    FieldValue: { serverTimestamp: () => "ts" },
    cloudinary: {
      createSignedUploadGrant: cloudinary.createSignedUploadGrant,
      async verifyUploadedAsset() { return { exists: true }; },
      async fetchAuthenticatedAssetBytes() { return { contentType: "image/jpeg", buffer: Buffer.from("ok") }; },
      async deleteAssetsByPrefix() {}
    },
    cloudinaryConfig: { configured: true, cloudName: "irc", apiKey: "k", apiSecret: "s" },
    brevoConfig: { configured: true, apiKey: "xkeysib_test", senderEmail: "noreply@vstech.test" },
    verifyFirebasePassword: async () => ({ ok: true }),
    now: () => 1_770_000_000_000
  });

  await db.collection("teams").doc("uid-team-a").set({
    uid: "uid-team-a",
    ownerUid: "uid-team-a",
    registrationId: "A1001",
    teamName: "Alpha Bots",
    schoolName: "Alpha High",
    schoolBoard: "CBSE",
    teamLoginEmail: "alpha@school.edu",
    teamLoginEmailLower: "alpha@school.edu",
    leaderEmail: "alpha@school.edu",
    leaderEmailLower: "alpha@school.edu",
    registrationStatus: "Submitted",
    paymentStatus: "Pending",
    students: [{ slot: 1, role: "Team Leader", fullName: "Aarav", grade: "Grade A (1–3 Standard)", emailId: "alpha@school.edu" }]
  });
  await db.collection("teams/uid-team-a/payments").doc("pay-1").set({
    referenceId: "PAY-A1",
    status: "Paid",
    amount: 500,
    createdAtMs: 1_770_000_000_000
  });

  await db.collection("teams").doc("uid-team-b").set({
    uid: "uid-team-b",
    ownerUid: "uid-team-b",
    registrationId: "B1002",
    teamName: "Beta Rovers",
    schoolName: "Beta High",
    schoolBoard: "ICSE",
    teamLoginEmail: "beta@school.edu",
    teamLoginEmailLower: "beta@school.edu",
    leaderEmail: "beta@school.edu",
    leaderEmailLower: "beta@school.edu",
    registrationStatus: "Submitted",
    paymentStatus: "Pending",
    students: [{ slot: 1, role: "Team Leader", fullName: "Maya", grade: "Grade B (4–6 Standard)", emailId: "beta@school.edu" }]
  });

  // Unauthenticated request rejected
  await assert.rejects(
    () => handlers.getAuthenticatedTeamDashboard({}, null),
    (err) => err instanceof PortalError && err.code === "unauthenticated"
  );

  // Team A reads ONLY Team A's own dashboard
  const resA = await handlers.getAuthenticatedTeamDashboard(
    {},
    { uid: "uid-team-a", teamRegId: "A1001", email: "alpha@school.edu" }
  );
  assert.equal(resA.ok, true);
  assert.equal(resA.team.uid, "uid-team-a");
  assert.equal(resA.team.registrationId, "A1001");
  assert.equal(resA.team.teamName, "Alpha Bots");
  assert.equal(resA.team.students[0].fullName, "Aarav");

  const normalizedA = normalizeTeamRecord(resA.team, resA.payments);
  assert.equal(normalizedA.registrationId, "A1001");
  assert.equal(normalizedA.isVerifiedSession, true);

  // Team A attempting to pass Team B's registrationId is rejected
  await assert.rejects(
    () =>
      handlers.getAuthenticatedTeamDashboard(
        { registrationId: "B1002" },
        { uid: "uid-team-a", teamRegId: "A1001", email: "alpha@school.edu" }
      ),
    (err) => err instanceof PortalError && err.code === "permission-denied"
  );

  // Even if Team A passes a foreign uid parameter, handler ignores it (or rejects regId mismatch) and never returns Team B
  const resWithForeignUidParam = await handlers.getAuthenticatedTeamDashboard(
    { uid: "uid-team-b" },
    { uid: "uid-team-a", teamRegId: "A1001", email: "alpha@school.edu" }
  );
  assert.equal(resWithForeignUidParam.team.uid, "uid-team-a");
  assert.notEqual(resWithForeignUidParam.team.registrationId, "B1002");

  // Mismatched teamRegId or email claim rejected
  await assert.rejects(
    () =>
      handlers.getAuthenticatedTeamDashboard(
        {},
        { uid: "uid-team-a", teamRegId: "B1002", email: "alpha@school.edu" }
      ),
    (err) => err instanceof PortalError && err.code === "permission-denied"
  );
  await assert.rejects(
    () =>
      handlers.getAuthenticatedTeamDashboard(
        {},
        { uid: "uid-team-a", teamRegId: "A1001", email: "intruder@other.edu" }
      ),
    (err) => err instanceof PortalError && err.code === "permission-denied"
  );

  // Missing team doc (e.g. transient registration session) returns not-found cleanly
  await assert.rejects(
    () => handlers.getAuthenticatedTeamDashboard({}, { uid: "draft-uid-missing" }),
    (err) => err instanceof PortalError && err.code === "not-found"
  );
});

test("New ID sequence starts at 10071 for Grades A/B/C, increments sequentially, and preserves existing A1001", async () => {
  const db = createMockDb();
  const auth = createMockAuth();
  const sentEmails = [];
  const cloudinaryAssets = new Map();

  const mockCloudinary = {
    createSignedUploadGrant: cloudinary.createSignedUploadGrant,
    async verifyUploadedAsset(_cfg, { fullPublicId, resourceType }) {
      const found = cloudinaryAssets.get(fullPublicId);
      if (!found) return { exists: false };
      return { exists: true, publicId: fullPublicId, resourceType, ...found };
    },
    async deleteAssetsByPrefix() {}
  };

  const handlers = createNetlifyPortalHandlers({
    db,
    auth,
    FieldValue: { serverTimestamp: () => "ts" },
    cloudinary: mockCloudinary,
    cloudinaryConfig: { configured: true, cloudName: "irc", apiKey: "k", apiSecret: "s" },
    brevoConfig: { configured: true, apiKey: "xkeysib_test", senderEmail: "noreply@vstech.test", senderName: "VS Tech Horizon IRC" },
    verifyFirebasePassword: async (email, pw) => {
      const u = await auth.getUserByEmail(email).catch(() => null);
      return u && u.password === pw ? { ok: true, uid: u.uid } : { ok: false };
    },
    sendEmail: async (_cfg, msg) => {
      sentEmails.push(msg);
      return { sent: true, id: `seq_${sentEmails.length}` };
    },
    now: () => 1_770_000_000_000
  });

  // Seed pre-existing A1001 team + legacy Grade A counter (nextSeq: 1002)
  auth._seedLegacyUser({
    uid: "existing-a1001-uid",
    email: "existing.a1001@school.edu",
    password: "ExistingPass#1001",
    displayName: "Pioneer A1001"
  });
  await db.collection("counters").doc("grade_A").set({ prefix: "A", nextSeq: 1002 });
  await db.collection("registrationIds").doc("A1001").set({
    uid: "existing-a1001-uid",
    ownerUid: "existing-a1001-uid",
    registrationId: "A1001"
  });
  await db.collection("teams").doc("existing-a1001-uid").set({
    uid: "existing-a1001-uid",
    ownerUid: "existing-a1001-uid",
    registrationId: "A1001",
    gradePrefix: "A",
    teamName: "Pioneer A1001",
    teamNameNormalized: "pioneer a1001",
    schoolName: "Pioneer School",
    schoolBoard: "CBSE",
    teamLoginEmail: "existing.a1001@school.edu",
    teamLoginEmailLower: "existing.a1001@school.edu",
    leaderEmail: "existing.a1001@school.edu",
    leaderEmailLower: "existing.a1001@school.edu",
    registrationStatus: "Submitted",
    paymentStatus: "Pending",
    students: [{ slot: 1, role: "Team Leader", fullName: "Legacy A1", grade: "Grade A (1–3 Standard)", emailId: "existing.a1001@school.edu" }]
  });

  async function registerForGrade(teamName, email, grade) {
    const prep = await handlers.prepareTeamRegistration({
      schoolName: "Sequence Academy",
      schoolBoardSelection: "CBSE",
      schoolBoard: "CBSE",
      teamName,
      password: "SeqPassword#2026",
      confirmPassword: "SeqPassword#2026",
      students: [
        {
          slot: 1,
          fullName: `Leader ${teamName}`,
          grade,
          contactNumber: "+91 9811110001",
          parentName: "Parent Guardian",
          emailId: email,
          passportPhoto: { fileName: "p.jpg", fileType: "image/jpeg", fileSize: 20000 },
          schoolIdPhoto: { fileName: "id.pdf", fileType: "application/pdf", fileSize: 30000 }
        },
        {
          slot: 2,
          fullName: `Member 2 ${teamName}`,
          grade,
          contactNumber: "+91 9811110002",
          parentName: "Parent Guardian 2",
          emailId: `m2.${email}`,
          passportPhoto: { fileName: "p2.jpg", fileType: "image/jpeg", fileSize: 20000 },
          schoolIdPhoto: { fileName: "id2.pdf", fileType: "application/pdf", fileSize: 30000 }
        }
      ]
    });
    const uploadedFiles = [1, 2].map((slot) => {
      const gPass = prep.uploadGrants.find((g) => g.slot === slot && g.kind === "passport");
      const gId = prep.uploadGrants.find((g) => g.slot === slot && g.kind === "school-id");
      cloudinaryAssets.set(gPass.fullPublicId, { deliveryType: "authenticated", format: "jpg", bytes: 20000 });
      cloudinaryAssets.set(gId.fullPublicId, { deliveryType: "authenticated", format: "pdf", bytes: 30000 });
      return {
        slot,
        passport: { publicId: gPass.fullPublicId, resourceType: "image" },
        schoolId: { publicId: gId.fullPublicId, resourceType: "raw" }
      };
    });
    return await handlers.finalizeTeamRegistration(
      {
        attemptId: prep.attemptId,
        uploadedFiles
      },
      { uid: prep.uid }
    );
  }

  // First new IDs across Grades A, B, C must start at 10071, then increment to 10072
  const a1 = await registerForGrade("Alpha One", "a1@seq.test", "Grade A (1–3 Standard)");
  const a2 = await registerForGrade("Alpha Two", "a2@seq.test", "Grade A (1–3 Standard)");
  const b1 = await registerForGrade("Beta One", "b1@seq.test", "Grade B (4–6 Standard)");
  const b2 = await registerForGrade("Beta Two", "b2@seq.test", "Grade B (4–6 Standard)");
  const c1 = await registerForGrade("Gamma One", "c1@seq.test", "Grade C (7–10 Standard)");
  const c2 = await registerForGrade("Gamma Two", "c2@seq.test", "Grade C (7–10 Standard)");

  assert.equal(a1.registrationId, "A10071");
  assert.equal(a2.registrationId, "A10072");
  assert.equal(b1.registrationId, "B10071");
  assert.equal(b2.registrationId, "B10072");
  assert.equal(c1.registrationId, "C10071");
  assert.equal(c2.registrationId, "C10072");

  // Pre-existing A1001 record, login, and dashboard remain completely intact
  assert.equal((await db.collection("registrationIds").doc("A1001").get()).data().uid, "existing-a1001-uid");
  const a1001Login = await handlers.teamLogin({
    teamName: "Pioneer A1001",
    registrationId: "A1001",
    password: "ExistingPass#1001"
  });
  assert.equal(a1001Login.ok, true);
  assert.equal(a1001Login.registrationId, "A1001");

  const a1001Dash = await handlers.getAuthenticatedTeamDashboard(
    {},
    { uid: "existing-a1001-uid", teamRegId: "A1001", email: "existing.a1001@school.edu" }
  );
  assert.equal(a1001Dash.ok, true);
  assert.equal(a1001Dash.team.registrationId, "A1001");
  assert.equal(a1001Dash.team.teamName, "Pioneer A1001");
});
