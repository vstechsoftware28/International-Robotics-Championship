import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import { buildEntryPassPdfDocument } from "../src/portal/entryPassPdf.js";
import { buildRegistrationFormPdfDocument } from "../src/portal/registrationFormPdf.js";
import { buildPassVerificationPayload } from "../src/portal/qrCode.js";
import { createTeamSessionManager } from "../src/portal/teamSession.js";

const require = createRequire(import.meta.url);
const { createPortalHandlers, PortalError } = require("../functions/handlers.js");

function createMockFirestore() {
  const collections = new Map();

  function ensureCollection(name) {
    if (!collections.has(name)) {
      collections.set(name, new Map());
    }
    return collections.get(name);
  }

  function makeDocSnapshot(id, data) {
    return {
      id,
      exists: data !== undefined,
      data: () => (data !== undefined ? structuredClone(data) : undefined)
    };
  }

  function docRef(colName, docId) {
    return {
      __col: colName,
      __id: docId,
      path: `${colName}/${docId}`,
      async get() {
        const col = ensureCollection(colName);
        return makeDocSnapshot(docId, col.get(docId));
      },
      async set(data) {
        ensureCollection(colName).set(docId, structuredClone(data));
      },
      async update(patch) {
        const col = ensureCollection(colName);
        if (!col.has(docId)) {
          throw new Error(`Document missing for update: ${colName}/${docId}`);
        }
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
          let limitCount = Infinity;
          return {
            limit(n) {
              limitCount = n;
              return this;
            },
            async get() {
              const col = ensureCollection(colName);
              const matched = [];
              for (const [id, data] of col.entries()) {
                if (op === "==" && data?.[field] === value) {
                  matched.push(makeDocSnapshot(id, data));
                  if (matched.length >= limitCount) break;
                }
              }
              return {
                empty: matched.length === 0,
                docs: matched
              };
            }
          };
        }
      };
    },
    async runTransaction(fn) {
      const stagedWrites = [];
      const tx = {
        async get(ref) {
          return await ref.get();
        },
        set(ref, data) {
          stagedWrites.push({ type: "set", ref, data });
        },
        update(ref, patch) {
          stagedWrites.push({ type: "update", ref, patch });
        },
        delete(ref) {
          stagedWrites.push({ type: "delete", ref });
        }
      };
      const result = await fn(tx);
      for (const op of stagedWrites) {
        if (op.type === "set") await op.ref.set(op.data);
        if (op.type === "update") await op.ref.update(op.patch);
        if (op.type === "delete") await op.ref.delete();
      }
      return result;
    },
    _dumpCollection(name) {
      return ensureCollection(name);
    }
  };
}

function createMockAuth() {
  const usersByUid = new Map();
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
      return structuredClone(usersByUid.get(uid));
    },
    async createUser({ email, password, displayName, emailVerified }) {
      const uid = `uid-team-${seq++}`;
      const record = {
        uid,
        email,
        password: password || null,
        displayName,
        emailVerified: Boolean(emailVerified),
        customClaims: {}
      };
      usersByUid.set(uid, record);
      uidByEmail.set(email.toLowerCase(), uid);
      return structuredClone(record);
    },
    async updateUser(uid, patch) {
      const existing = usersByUid.get(uid);
      if (!existing) throw new Error("User missing");
      usersByUid.set(uid, { ...existing, ...patch });
    },
    async setCustomUserClaims(uid, claims) {
      const existing = usersByUid.get(uid);
      if (!existing) throw new Error("User missing");
      usersByUid.set(uid, { ...existing, customClaims: { ...claims } });
    },
    async createCustomToken(uid, claims = {}) {
      return JSON.stringify({ uid, claims });
    },
    _verifyPassword(email, password) {
      const uid = uidByEmail.get(String(email || "").toLowerCase());
      if (!uid) return null;
      const user = usersByUid.get(uid);
      if (!user || !user.password || user.password !== password) return null;
      return structuredClone(user);
    }
  };
}

function createMockStorageBucket() {
  const files = new Map();

  return {
    file(storagePath) {
      return {
        async exists() {
          return [files.has(storagePath)];
        },
        async getMetadata() {
          const meta = files.get(storagePath);
          if (!meta) throw new Error("Object not found");
          return [meta];
        }
      };
    },
    async deleteFiles({ prefix }) {
      for (const key of Array.from(files.keys())) {
        if (key.startsWith(prefix)) {
          files.delete(key);
        }
      }
    },
    _putMockFile(storagePath, { contentType, size, contents = "mock-binary" }) {
      files.set(storagePath, { contentType, size, contents });
    },
    _hasPrefix(prefix) {
      return Array.from(files.keys()).some((k) => k.startsWith(prefix));
    },
    _get(storagePath) {
      return files.get(storagePath);
    }
  };
}

function makeStudentFixture(name, email, phone, grade = "Grade C (7–10 Standard)") {
  return {
    fullName: name,
    grade,
    contactNumber: phone,
    parentName: `Guardian of ${name}`,
    emailId: email,
    passportPhoto: {
      fileName: `${name.toLowerCase().replace(/\s+/g, "-")}-passport.jpg`,
      fileType: "image/jpeg",
      fileSize: 42000
    },
    schoolIdPhoto: {
      fileName: `${name.toLowerCase().replace(/\s+/g, "-")}-school-id.pdf`,
      fileType: "application/pdf",
      fileSize: 85000
    }
  };
}

function buildTestClientBackend(db, auth, storageBucket) {
  let currentAuth = null;

  function toDashboardShape(uid) {
    const raw = db._dumpCollection("teams").get(uid);
    if (!raw) return null;
    return {
      uid,
      ownerUid: uid,
      mode: "firebase",
      isVerifiedSession: true,
      isDemoRecord: false,
      registrationId: raw.registrationId,
      teamName: raw.teamName,
      schoolName: raw.schoolName,
      schoolBoard: raw.schoolBoard,
      teamLoginEmail: raw.teamLoginEmail,
      leaderEmail: raw.leaderEmail,
      verificationToken: raw.verificationToken,
      registrationInfo: {
        competitionCategory: raw.category,
        status: raw.registrationStatus,
        submittedAt: raw.createdAtIso,
        portalMode: "Firebase Email & Password Session"
      },
      paymentStatus: {
        state: raw.paymentStatus,
        amount: raw.paymentAmount ?? "Pending Fee Rule",
        gatewayRef: raw.transactionReferenceId ?? "Not Available",
        paymentDate: raw.paymentDate ?? "Not Available"
      },
      paymentHistory: raw.paymentHistory || [],
      students: raw.students.map((st, idx) => ({
        index: idx + 1,
        role: st.role,
        enrolled: !st.empty,
        status: st.empty ? "Not Registered (Optional)" : "Registered",
        fullName: st.fullName || "",
        grade: st.grade || "",
        contactNumber: st.contactNumber || "",
        parentName: st.parentName || "",
        emailId: st.emailId || "",
        passportPhotoDocument: st.passportPhotoDocument || null,
        schoolIdDocument: st.schoolIdDocument || null
      }))
    };
  }

  return {
    async authenticateParticipant({ email, password, verificationValue }) {
      const secret = password !== undefined ? password : verificationValue;
      const user = auth._verifyPassword(email, secret);
      if (!user) {
        return {
          ok: false,
          message: "Invalid Team Email ID or Password. Access Denied."
        };
      }
      const team = toDashboardShape(user.uid);
      if (!team || String(team.registrationInfo.status).toLowerCase() === "inactive") {
        return { ok: false, message: "Access Denied: Inactive or missing team record." };
      }
      currentAuth = { uid: user.uid, email: user.email };
      return { ok: true, team };
    },
    async fetchParticipantDashboard(expectedRegId = null) {
      if (!currentAuth?.uid) {
        return { ok: false, message: "Unauthenticated" };
      }
      const team = toDashboardShape(currentAuth.uid);
      if (!team || (expectedRegId && team.registrationId !== expectedRegId)) {
        return { ok: false, message: "Cross-team access denied" };
      }
      return { ok: true, team, data: team };
    },
    async loadPrivateStudentAssetUrl(storagePath) {
      if (!currentAuth?.uid || !storagePath.startsWith(`team-assets/${currentAuth.uid}/`)) {
        throw new Error("Unauthorized Storage access");
      }
      return storageBucket._get(storagePath) ? `memory://${storagePath}` : null;
    },
    async signOutParticipant() {
      currentAuth = null;
    }
  };
}

test("All 17 Registration, Grade-Prefixed ID, Confirmation Email, Common Login, Forgot Password OTP, Isolation & PDF scenarios", async () => {
  const db = createMockFirestore();
  const auth = createMockAuth();
  const storageBucket = createMockStorageBucket();
  const sentEmails = [];
  let smtpConfigured = true;
  let clockMs = 1_770_000_000_000;

  const handlers = createPortalHandlers({
    db,
    auth,
    storageBucket,
    FieldValue: { serverTimestamp: () => new Date(clockMs).toISOString() },
    readSmtpConfig: () =>
      smtpConfigured
        ? {
            host: "smtp.example.test",
            port: 587,
            user: "noreply@vstechhorizon.test",
            pass: "secret-smtp-token",
            from: "VS Tech Horizon <noreply@vstechhorizon.test>"
          }
        : null,
    createMailer: () => ({
      async sendMail(msg) {
        sentEmails.push(msg);
        return { accepted: [msg.to], rejected: [] };
      }
    }),
    now: () => clockMs
  });

  async function registerFullTeam({
    teamLoginEmail,
    password,
    teamName,
    schoolName,
    schoolBoard,
    students
  }) {
    const prep = await handlers.prepareTeamRegistration({
      schoolName,
      schoolBoardSelection: schoolBoard === "CBSE" || schoolBoard === "ICSE" || schoolBoard === "MSBSHE" ? schoolBoard : "OTHER",
      schoolBoard,
      teamLoginEmail,
      password,
      confirmPassword: password,
      teamName,
      students
    });

    const uploadedFiles = [];
    for (let i = 0; i < students.length; i += 1) {
      const slot = i + 1;
      const pPath = `team-assets/${prep.uid}/student-${slot}/passport/s${slot}.jpg`;
      const idPath = `team-assets/${prep.uid}/student-${slot}/school-id/s${slot}.pdf`;
      storageBucket._putMockFile(pPath, { contentType: "image/jpeg", size: 42000 });
      storageBucket._putMockFile(idPath, { contentType: "application/pdf", size: 85000 });
      uploadedFiles.push({
        slot,
        passportStoragePath: pPath,
        schoolIdStoragePath: idPath
      });
    }

    const fin = await handlers.finalizeTeamRegistration(
      {
        registrationId: prep.registrationId,
        uploadedFiles
      },
      { uid: prep.uid }
    );
    return { prep, fin };
  }

  // Scenario 1: Register Grade A team -> A10071
  const teamA = await registerFullTeam({
    teamLoginEmail: "team.alpha@schoolA.test",
    password: "AlphaPassword#1",
    teamName: "Alpha Juniors",
    schoolName: "Sunrise Academy",
    schoolBoard: "CBSE",
    students: [
      makeStudentFixture("Aarav Joshi", "aarav@schoolA.test", "+91 9811110001", "Grade A (1–3 Standard)"),
      makeStudentFixture("Mira Patel", "mira@schoolA.test", "+91 9811110002", "Grade A (1–3 Standard)")
    ]
  });
  assert.equal(teamA.fin.registrationId, "A10071");
  assert.equal(teamA.fin.paymentStatus, "Pending");
  assert.equal(teamA.fin.emailSent, true);

  // Check Confirmation Email never exposes password and contains required details
  const confirmMailA = sentEmails.at(-1);
  assert.equal(confirmMailA.to, "team.alpha@schoolA.test");
  assert.ok(confirmMailA.subject.includes("Vishawayantar - IRC"));
  assert.ok(confirmMailA.html.includes("Vishawayantar - IRC"));
  assert.ok(confirmMailA.text.includes("Vishawayantar - IRC"));
  assert.ok(confirmMailA.text.includes("A10071"));
  assert.ok(confirmMailA.text.includes("Alpha Juniors"));
  assert.ok(confirmMailA.text.includes("Sunrise Academy"));
  assert.ok(confirmMailA.text.includes("Grade A"));
  assert.equal(confirmMailA.text.includes("AlphaPassword#1"), false, "Confirmation email must NEVER contain password");

  // Confirm Firestore doc stores ZERO plaintext passwords
  const storedTeamADoc = db._dumpCollection("teams").get(teamA.prep.uid);
  assert.equal(storedTeamADoc.ownerUid, teamA.prep.uid);
  assert.equal(JSON.stringify(storedTeamADoc).includes("AlphaPassword#1"), false);

  // Scenario 4 (sequential uniqueness): Second Grade A team gets A10072; honest email status when SMTP is unconfigured
  smtpConfigured = false;
  const teamA2 = await registerFullTeam({
    teamLoginEmail: "team.alpha2@schoolA.test",
    password: "Alpha2Password#1",
    teamName: "Alpha Sparks",
    schoolName: "Oakridge School",
    schoolBoard: "ICSE",
    students: [
      makeStudentFixture("Kiran Rao", "kiran@oakridge.test", "+91 9822220001", "Grade A (1–3 Standard)")
    ]
  });
  assert.equal(teamA2.fin.registrationId, "A10072");
  assert.equal(teamA2.fin.emailSent, false);
  assert.match(teamA2.fin.emailStatusMessage, /not configured/i);
  smtpConfigured = true;

  // Scenario 2: Register Grade B team -> B10071
  const teamB = await registerFullTeam({
    teamLoginEmail: "team.bravo@schoolB.test",
    password: "BravoPassword#2",
    teamName: "Bravo Builders",
    schoolName: "Metro High",
    schoolBoard: "MSBSHE",
    students: [
      makeStudentFixture("Diya Nair", "diya@schoolB.test", "+91 9833330001", "Grade B (4–6 Standard)")
    ]
  });
  assert.equal(teamB.fin.registrationId, "B10071");

  // Scenario 3: Register Grade C team -> C10071
  const teamC = await registerFullTeam({
    teamLoginEmail: "team.charlie@schoolC.test",
    password: "CharliePassword#3",
    teamName: "Charlie Titans",
    schoolName: "Manila STEM High",
    schoolBoard: "DepEd STEM",
    students: [
      makeStudentFixture("Mateo Santos", "mateo@schoolC.test", "+63 9170001122", "Grade C (7–10 Standard)")
    ]
  });
  assert.equal(teamC.fin.registrationId, "C10071");

  // Scenario 5: Registering with already-used email must be rejected
  await assert.rejects(
    () =>
      handlers.prepareTeamRegistration({
        schoolName: "Clone School",
        schoolBoardSelection: "CBSE",
        schoolBoard: "CBSE",
        teamLoginEmail: "team.alpha@schoolA.test",
        password: "DuplicatePassword#1",
        confirmPassword: "DuplicatePassword#1",
        teamName: "Clone Bots",
        students: [makeStudentFixture("Clone Kid", "clone@school.test", "+91 9844440001", "Grade B (4–6 Standard)")]
      }),
    (err) => err instanceof PortalError && err.code === "already-exists"
  );

  // Reject cross-team storage path injection
  await assert.rejects(
    () =>
      handlers.finalizeTeamRegistration(
        {
          registrationId: teamC.fin.registrationId,
          uploadedFiles: [
            {
              slot: 1,
              passportStoragePath: `team-assets/${teamA.prep.uid}/student-1/passport/s1.jpg`,
              schoolIdStoragePath: `team-assets/${teamA.prep.uid}/student-1/school-id/s1.pdf`
            }
          ]
        },
        { uid: teamB.prep.uid }
      ),
    (err) => err instanceof PortalError
  );

  // Scenarios 6, 7, 8, 9: Common Team Login + Cross-Device + Isolation
  const device1Backend = buildTestClientBackend(db, auth, storageBucket);
  const device1Session = createTeamSessionManager(device1Backend);

  // Scenario 7: Wrong password rejected
  const wrongPw = await device1Session.login({
    email: "team.alpha@schoolA.test",
    password: "WrongPassword#99"
  });
  assert.equal(wrongPw.ok, false);
  assert.equal(device1Session.isAuthenticated(), false);

  // Scenario 8: Unregistered email rejected
  const unknownEmail = await device1Session.login({
    email: "nobody@unknown.test",
    password: "SomePassword#12"
  });
  assert.equal(unknownEmail.ok, false);

  // Scenario 6: Correct common login succeeds & displays ONLY Team A
  const loginA = await device1Session.login({
    email: "team.alpha@schoolA.test",
    password: "AlphaPassword#1"
  });
  assert.equal(loginA.ok, true);
  assert.equal(device1Session.getActiveTeam().registrationId, "A10071");
  assert.equal(device1Session.getActiveTeam().teamLoginEmail, "team.alpha@schoolA.test");
  assert.equal(device1Session.getActiveTeam().paymentStatus.state, "Pending");

  // Scenario 9: Second device logs in simultaneously using same team credentials
  const device2Backend = buildTestClientBackend(db, auth, storageBucket);
  const device2Session = createTeamSessionManager(device2Backend);
  const loginADevice2 = await device2Session.login({
    email: "team.alpha@schoolA.test",
    password: "AlphaPassword#1"
  });
  assert.equal(loginADevice2.ok, true);
  assert.equal(device2Session.getActiveTeam().registrationId, "A10071");
  assert.equal(device2Session.getActiveTeam().teamName, "Alpha Juniors");

  // Scenario 16 & 17: Team isolation, private photos, QR privacy & A5 PDF entry pass
  const ownPhoto = await device1Backend.loadPrivateStudentAssetUrl(
    `team-assets/${teamA.prep.uid}/student-1/passport/s1.jpg`
  );
  assert.ok(ownPhoto);
  await assert.rejects(
    () =>
      device1Backend.loadPrivateStudentAssetUrl(
        `team-assets/${teamB.prep.uid}/student-1/passport/s1.jpg`
      ),
    /Unauthorized/
  );
  assert.equal((await device1Backend.fetchParticipantDashboard("B10071")).ok, false);

  const pdfA = await buildEntryPassPdfDocument(device1Session.getActiveTeam());
  assert.equal(pdfA.filename, "Entry-Pass-A10071.pdf");
  const pdfAText = Buffer.from(pdfA.doc.output("arraybuffer")).toString("latin1");
  assert.ok(pdfAText.includes("Alpha Juniors"));
  assert.ok(pdfAText.includes("A10071"));
  assert.equal(pdfAText.includes("Bravo Builders"), false);

  const qrA = buildPassVerificationPayload(device1Session.getActiveTeam());
  assert.equal(qrA.includes("Aarav"), false);
  assert.equal(qrA.includes("team.alpha"), false);
  const verifyA = await handlers.verifyEntryPassPublic({
    registrationId: "A10071",
    token: device1Session.getActiveTeam().verificationToken
  });
  assert.equal(verifyA.valid, true);
  assert.equal("students" in verifyA, false);

  // Logout Team A -> login Team B -> verify isolation
  await device1Session.logout();
  assert.equal(device1Session.isAuthenticated(), false);
  const loginB = await device1Session.login({
    email: "team.bravo@schoolB.test",
    password: "BravoPassword#2"
  });
  assert.equal(loginB.ok, true);
  assert.equal(device1Session.getActiveTeam().registrationId, "B10071");
  await device1Session.logout();

  // Scenarios 10–15: Forgot Password Custom 6-Digit OTP Flow
  // Scenario 10: Unconfigured SMTP rejects honestly; configured SMTP sends salted hashed OTP
  smtpConfigured = false;
  await assert.rejects(
    () => handlers.requestPasswordResetOtp({ email: "team.alpha@schoolA.test" }),
    (err) => err instanceof PortalError && err.code === "failed-precondition"
  );
  smtpConfigured = true;

  const fpReq = await handlers.requestPasswordResetOtp({ email: "team.alpha@schoolA.test" });
  assert.equal(fpReq.ok, true);
  assert.equal("otp" in fpReq, false);
  const fpMail = sentEmails.at(-1);
  const fpOtp = fpMail.text.match(/\b(\d{6})\b/)[1];

  // Confirm zero plaintext OTP in Firestore
  const resetDocs = Array.from(db._dumpCollection("passwordResetOtps").values());
  assert.equal(JSON.stringify(resetDocs).includes(fpOtp), false);

  // Cooldown check
  await assert.rejects(
    () => handlers.requestPasswordResetOtp({ email: "team.alpha@schoolA.test" }),
    (err) => err instanceof PortalError && err.code === "resource-exhausted"
  );

  // Scenario 12: Incorrect OTP rejected & attempts decremented
  await assert.rejects(
    () =>
      handlers.verifyPasswordResetOtp({
        email: "team.alpha@schoolA.test",
        otpCode: fpOtp === "111111" ? "222222" : "111111"
      }),
    (err) => err instanceof PortalError && err.message.includes("4 attempts remaining")
  );

  // Scenario 11: Correct OTP returns single-use resetToken & rejects reusing the same OTP
  const fpVerified = await handlers.verifyPasswordResetOtp({
    email: "team.alpha@schoolA.test",
    otpCode: fpOtp
  });
  assert.equal(fpVerified.ok, true);
  assert.ok(fpVerified.resetToken);

  await assert.rejects(
    () =>
      handlers.verifyPasswordResetOtp({
        email: "team.alpha@schoolA.test",
        otpCode: fpOtp
      }),
    (err) => err instanceof PortalError && err.code === "failed-precondition"
  );

  // Scenario 14 & 15: Complete reset -> old password fails, new password works
  const resetDone = await handlers.completePasswordResetWithOtp({
    email: "team.alpha@schoolA.test",
    resetToken: fpVerified.resetToken,
    newPassword: "AlphaNewPassword#9",
    confirmNewPassword: "AlphaNewPassword#9"
  });
  assert.equal(resetDone.ok, true);

  const oldPwLogin = await device1Session.login({
    email: "team.alpha@schoolA.test",
    password: "AlphaPassword#1"
  });
  assert.equal(oldPwLogin.ok, false);

  const newPwLogin = await device1Session.login({
    email: "team.alpha@schoolA.test",
    password: "AlphaNewPassword#9"
  });
  assert.equal(newPwLogin.ok, true);
  assert.equal(device1Session.getActiveTeam().registrationId, "A10071");

  // Scenario 13: Expired OTP (> 10 minutes) rejected
  clockMs += 70 * 1000;
  await handlers.requestPasswordResetOtp({ email: "team.charlie@schoolC.test" });
  const expOtp = sentEmails.at(-1).text.match(/\b(\d{6})\b/)[1];
  clockMs += 11 * 60 * 1000;
  await assert.rejects(
    () =>
      handlers.verifyPasswordResetOtp({
        email: "team.charlie@schoolC.test",
        otpCode: expOtp
      }),
    (err) => err instanceof PortalError && err.code === "deadline-exceeded"
  );
});

test("Security Rules & Frontend Bundle Safety: lock client modifications, separate project, zero secrets in src/", () => {
  const firestoreRules = fs.readFileSync(path.resolve("firestore.rules"), "utf8");
  assert.match(firestoreRules, /allow list:\s*if isAdmin\(\)/);
  assert.match(firestoreRules, /allow create,\s*update,\s*delete:\s*if false/);
  assert.match(firestoreRules, /match \/passwordResetOtps\/\{emailHash\}[\s\S]*?allow read, write:\s*if false/);

  const storageRules = fs.readFileSync(path.resolve("storage.rules"), "utf8");
  assert.match(storageRules, /match \/team-assets\/\{uid\}\/student-\{studentIndex\}\/passport\/\{fileName\}/);
  assert.match(storageRules, /isOwner\(uid\)/);

  const configAndSourceFiles = [
    ".firebaserc",
    ".env.example",
    ".env.local",
    "firebase.json",
    "firestore.rules",
    "storage.rules",
    "FIREBASE_SETUP.md",
    "functions/index.js",
    "functions/handlers.js",
    "src/services/firebase.js",
    "src/portal/portalView.js",
    "src/portal/registrationConfig.js"
  ];
  for (const relPath of configAndSourceFiles) {
    const content = fs.readFileSync(path.resolve(relPath), "utf8");
    assert.equal(/inventorymanage/i.test(content), false, `${relPath} must not reference inventorymanage`);
    assert.equal(content.includes("699784839174"), false, `${relPath} must not contain foreign sender/app IDs`);
  }

  const srcFiles = [
    "src/services/firebase.js",
    "src/portal/portalView.js",
    "src/portal/registrationConfig.js"
  ];
  for (const relPath of srcFiles) {
    const content = fs.readFileSync(path.resolve(relPath), "utf8");
    assert.equal(content.includes("firebase-admin"), false);
    assert.equal(content.includes("PRIVATE KEY"), false);
    assert.equal(content.includes("SMTP_PASS"), false);
  }
});

test("Dashboard Dual PDF Downloads: Entry Pass & Full Registration Form with 4 Students, Embedded Photos & Strict Team Isolation", async () => {
  const MOCK_PNG_DATA_URL =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

  // Unauthenticated session must fail cleanly
  await assert.rejects(
    () => buildRegistrationFormPdfDocument({ isVerifiedSession: false, registrationId: "A1001" }),
    /AUTHENTICATED_TEAM_REQUIRED/
  );

  const teamA = {
    isVerifiedSession: true,
    isDemoRecord: false,
    registrationId: "B1042",
    verificationToken: "tok_secret_a",
    teamName: "Quantum Builders",
    schoolName: "St. Xavier Robotics High",
    schoolBoard: "CBSE",
    teamLoginEmail: "quantum.team@xavier.edu",
    leaderEmail: "arjun@xavier.edu",
    registrationInfo: {
      competitionCategory: "Grade B (4–6 Standard)",
      status: "Submitted",
      submittedAt: "Dec 9, 2026, 2:30 PM"
    },
    paymentStatus: {
      state: "Pending",
      amount: "Pending Fee Rule",
      gatewayRef: "Not Available",
      paymentDate: "Not Available"
    },
    students: [1, 2, 3, 4].map((num) => ({
      index: num,
      role: num === 1 ? "Team Leader" : `Member ${num}`,
      enrolled: true,
      fullName: `Student Member ${num}`,
      grade: "Grade B (4–6 Standard)",
      contactNumber: `+91 981000000${num}`,
      parentName: `Parent Guardian ${num}`,
      emailId: `member${num}@xavier.edu`,
      passportPhotoDocument: {
        fileName: `member${num}-passport.png`,
        fileType: "image/png",
        storagePath: `team-assets/uidA/student-${num}/passport/p${num}.png`
      },
      schoolIdDocument:
        num === 4
          ? {
              fileName: `member4-school-id.pdf`,
              fileType: "application/pdf",
              storagePath: `team-assets/uidA/student-4/school-id/id4.pdf`
            }
          : {
              fileName: `member${num}-school-id.png`,
              fileType: "image/png",
              storagePath: `team-assets/uidA/student-${num}/school-id/id${num}.png`
            }
    }))
  };

  // Option 1: Entry Pass PDF remains A5 landscape
  const entryPdf = await buildEntryPassPdfDocument(teamA, MOCK_PNG_DATA_URL);
  assert.equal(entryPdf.filename, "Entry-Pass-B1042.pdf");

  // Option 2: Full Registration Form PDF embeds all 4 students, photos, header ID, and page numbers
  const loadedPaths = [];
  const fullPdf = await buildRegistrationFormPdfDocument(teamA, {
    logoSrc: MOCK_PNG_DATA_URL,
    assetLoader: async (storagePath) => {
      loadedPaths.push(storagePath);
      return MOCK_PNG_DATA_URL;
    }
  });

  assert.equal(fullPdf.filename, "Registration-Form-B1042.pdf");
  assert.equal(loadedPaths.length, 7); // 4 PNG passports + 3 PNG school IDs (4th ID is PDF)
  assert.ok(fullPdf.doc.getNumberOfPages() >= 2, "4-student detailed form paginates cleanly with page numbers");

  const pdfBytesText = Buffer.from(fullPdf.doc.output("arraybuffer")).toString("latin1");
  assert.ok(pdfBytesText.startsWith("%PDF-"));
  assert.ok(pdfBytesText.includes("Quantum Builders"));
  assert.ok(pdfBytesText.includes("B1042"));
  assert.ok(pdfBytesText.includes("St. Xavier Robotics High"));
  assert.ok(pdfBytesText.includes("quantum.team@xavier.edu"));
  assert.ok(pdfBytesText.includes("Student Member 1"));
  assert.ok(pdfBytesText.includes("Student Member 4"));
  assert.ok(pdfBytesText.includes("member4-school-id.pdf"));
  assert.ok(pdfBytesText.includes("Page 1 of "));
  assert.equal(pdfBytesText.includes("tok_secret_a"), false, "PDF must never leak verification secrets");
  assert.equal(pdfBytesText.includes("Other Rival Team"), false);

  // Confirm both download buttons exist on the Dashboard markup
  const portalViewSrc = fs.readFileSync(path.resolve("src/portal/portalView.js"), "utf8");
  assert.ok(portalViewSrc.includes('id="download-entry-pass-btn"'));
  assert.ok(portalViewSrc.includes('id="download-registration-form-btn"'));
  assert.ok(portalViewSrc.includes("Download Full Registration Form"));
});
