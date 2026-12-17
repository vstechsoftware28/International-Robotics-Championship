import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import { createDemoPortalBackend } from "../src/portal/demoStore.js";
import { createTeamSessionManager } from "../src/portal/teamSession.js";
import { buildEntryPassPdfDocument } from "../src/portal/entryPassPdf.js";
import {
  calculateRegistrationProgress,
  DUPLICATE_TEAM_NAME_MESSAGE,
  isDemoMode,
  PORTAL_MODE,
  REGISTRATION_STEPS
} from "../src/portal/registrationConfig.js";
import { createFirebasePortalBackend } from "../src/services/firebase.js";

const require = createRequire(import.meta.url);
const { createNetlifyPortalHandlers, PortalError } = require("../netlify/functions/_lib/portalHandlers.js");

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    }
  };
}

test("Offline Demo Store preserves explicit demo isolation, PDF export, and logout switching while production defaults to Firebase", async () => {
  assert.equal(PORTAL_MODE, "firebase", "Portal must default to production Firebase mode");
  assert.equal(isDemoMode(), false);

  const firebaseBackend = createFirebasePortalBackend();
  assert.equal(firebaseBackend.mode, "firebase");

  const storage = createMemoryStorage();
  const demoBackend = createDemoPortalBackend(storage);
  const session = createTeamSessionManager(demoBackend);

  // Register Demo Team 1 (Grade B -> B1001) with Team Login Email + Password
  const reg1 = await demoBackend.submitTeamRegistration({
    schoolName: "Sunrise Robotics High",
    schoolSource: "other",
    schoolBoard: "CBSE",
    schoolBoardSource: "preset",
    teamLoginEmail: "team1@sunriserobotics.test",
    password: "Team1#Password",
    teamName: "Solar Sparks",
    students: [
      {
        studentIndex: 1,
        role: "Team Leader",
        fields: {
          fullName: "Riya Verma",
          grade: "Grade B (4–6 Standard)",
          contactNumber: "+91 9811111111",
          parentName: "Anil Verma",
          emailId: "riya@sunriserobotics.test",
          passportPhoto: { name: "riya-passport.jpg", type: "image/jpeg", size: 32000 },
          schoolIdPhoto: { name: "riya-id.png", type: "image/png", size: 24500 }
        }
      },
      {
        studentIndex: 2,
        role: "Member",
        fields: {
          fullName: "Aarav Verma",
          grade: "Grade B (4–6 Standard)",
          contactNumber: "+91 9811111112",
          parentName: "Anil Verma",
          emailId: "aarav@sunriserobotics.test",
          passportPhoto: { name: "aarav-passport.jpg", type: "image/jpeg", size: 32000 },
          schoolIdPhoto: { name: "aarav-id.png", type: "image/png", size: 24500 }
        }
      }
    ]
  });

  assert.equal(reg1.ok, true);
  assert.equal(reg1.isDemo, true);
  assert.equal(reg1.message, "Your team registration has been successfully completed!");
  assert.equal(reg1.registrationId, "B1001");
  assert.equal(reg1.team.paymentStatus.state, "Pending");

  // Register Demo Team 2 (Grade C -> C1001)
  const reg2 = await demoBackend.submitTeamRegistration({
    schoolName: "Manila Tech Academy",
    schoolSource: "other",
    schoolBoard: "OTHER",
    schoolBoardSource: "other",
    teamLoginEmail: "team2@manilatech.test",
    password: "Team2#Password",
    teamName: "Cyber Voyagers",
    students: [
      {
        studentIndex: 1,
        role: "Team Leader",
        fields: {
          fullName: "Lucas Reyes",
          grade: "Grade C (7–10 Standard)",
          contactNumber: "+63 9172222222",
          parentName: "Marco Reyes",
          emailId: "lucas@manilatech.test",
          passportPhoto: { name: "lucas-passport.png", type: "image/png", size: 41000 },
          schoolIdPhoto: { name: "lucas-id.pdf", type: "application/pdf", size: 51200 }
        }
      },
      {
        studentIndex: 2,
        role: "Member",
        fields: {
          fullName: "Elena Reyes",
          grade: "Grade C (7–10 Standard)",
          contactNumber: "+63 9172222223",
          parentName: "Marco Reyes",
          emailId: "elena@manilatech.test",
          passportPhoto: { name: "elena-passport.png", type: "image/png", size: 41000 },
          schoolIdPhoto: { name: "elena-id.pdf", type: "application/pdf", size: 51200 }
        }
      }
    ]
  });

  assert.equal(reg2.ok, true);
  assert.equal(reg2.registrationId, "C1001");
  assert.notEqual(reg1.registrationId, reg2.registrationId, "Each demo team must get a unique ID");

  // Login without password or with wrong password must be rejected
  const noPassAttempt = await session.login({
    email: "team1@sunriserobotics.test",
    password: ""
  });
  assert.equal(noPassAttempt.ok, false);
  assert.equal(session.isAuthenticated(), false);

  const wrongPassAttempt = await session.login({
    email: "team1@sunriserobotics.test",
    password: "WrongPassword#1"
  });
  assert.equal(wrongPassAttempt.ok, false);
  assert.equal(session.isAuthenticated(), false);

  // Team 1 logs in with common Team Email + Password
  const login1 = await session.login({
    email: "team1@sunriserobotics.test",
    password: "Team1#Password"
  });
  assert.equal(login1.ok, true);
  const active1 = session.getActiveTeam();
  assert.equal(active1.teamName, "Solar Sparks");
  assert.equal(active1.registrationId, "B1001");
  assert.equal(active1.schoolName, "Sunrise Robotics High");
  assert.equal(active1.students[0].fullName, "Riya Verma");
  assert.equal(active1.paymentStatus.state, "Pending");

  // Team 1 generates its own A5 landscape PDF entry pass
  const pdf1 = await buildEntryPassPdfDocument(active1);
  assert.equal(pdf1.filename, `Entry-Pass-${reg1.registrationId}.pdf`);
  const pdf1Text = Buffer.from(pdf1.doc.output("arraybuffer")).toString("latin1");
  assert.ok(pdf1Text.includes("Solar Sparks"));
  assert.ok(pdf1Text.includes(reg1.registrationId));
  assert.equal(pdf1Text.includes("Cyber Voyagers"), false);
  assert.equal(pdf1Text.includes(reg2.registrationId), false);

  // Logout clears Team 1 session completely
  await session.logout();
  assert.equal(session.isAuthenticated(), false);
  assert.equal(session.getActiveTeam(), null);

  // Team 2 logs in seeing ONLY Team 2 data
  const login2 = await session.login({
    email: "team2@manilatech.test",
    password: "Team2#Password"
  });
  assert.equal(login2.ok, true);
  const active2 = session.getActiveTeam();
  assert.equal(active2.teamName, "Cyber Voyagers");
  assert.equal(active2.registrationId, reg2.registrationId);
  assert.equal(active2.schoolName, "Manila Tech Academy");
  assert.equal(active2.students[0].fullName, "Lucas Reyes");
  assert.notEqual(active2.students[0].fullName, "Riya Verma");

  // Team 2 generates its own A5 landscape PDF entry pass
  const pdf2 = await buildEntryPassPdfDocument(active2);
  assert.equal(pdf2.filename, `Entry-Pass-${reg2.registrationId}.pdf`);
  const pdf2Text = Buffer.from(pdf2.doc.output("arraybuffer")).toString("latin1");
  assert.ok(pdf2Text.includes("Cyber Voyagers"));
  assert.ok(pdf2Text.includes(reg2.registrationId));
  assert.equal(pdf2Text.includes("Solar Sparks"), false);
  assert.equal(pdf2Text.includes(reg1.registrationId), false);
});

test("Single & Team (1-4 students) registration, progress percentage, login email notice, duplicate team name blocking & About photo 16", async () => {
  const portalViewSrc = fs.readFileSync(path.resolve("src/portal/portalView.js"), "utf8");
  const mainSrc = fs.readFileSync(path.resolve("src/main.js"), "utf8");

  // 1. Existing design preserved: single shared form, vertical side stepper, login email/spam notice
  assert.equal(portalViewSrc.includes("reg-type-selector"), false);
  assert.equal(portalViewSrc.includes("individual-registration-form"), false);
  assert.ok(portalViewSrc.includes('class="registration-workspace"'));
  assert.ok(portalViewSrc.includes('class="stepper-sidebar"'));
  assert.ok(
    portalViewSrc.includes(
      "Your Team Name, Email ID and Password have already been sent to your registered email address. If you face any problem while logging in, please check your email inbox once, including your spam folder."
    )
  );

  // Step 02 (Student 1) required, Steps 03-05 (Students 2-4) optional on same form
  assert.equal(REGISTRATION_STEPS.find((s) => s.id === "student-1")?.required, true);
  assert.equal(REGISTRATION_STEPS.find((s) => s.id === "student-2")?.required, false);
  assert.equal(REGISTRATION_STEPS.find((s) => s.id === "student-3")?.required, false);
  assert.equal(REGISTRATION_STEPS.find((s) => s.id === "student-4")?.required, false);

  // 2. About gallery includes photo 16 alongside existing photos & file exists on disk
  assert.ok(mainSrc.includes("{1,2,3,4,5,7,8,10,12,13,15,16}"));
  assert.equal(fs.existsSync(path.resolve("src/assets/about/16.jpeg")), true);

  // 3. Accurate registration progress percentage calculation across steps
  assert.equal(
    calculateRegistrationProgress({ teamValidCount: 0, leaderValidCount: 0, teamComplete: false, leaderComplete: false }).percent,
    0
  );
  assert.equal(
    calculateRegistrationProgress({ teamValidCount: 5, leaderValidCount: 0, teamComplete: true, leaderComplete: false }).percent,
    42
  );
  assert.equal(
    calculateRegistrationProgress({ teamValidCount: 5, leaderValidCount: 5, teamComplete: true, leaderComplete: false }).percent,
    83
  );
  // 100% ONLY when all required fields & valid photos are completed
  assert.equal(
    calculateRegistrationProgress({ teamValidCount: 5, leaderValidCount: 7, teamComplete: true, leaderComplete: true }).percent,
    100
  );

  // 4. Demo store supports 1-student, 2-student, 3-student & 4-student registrations, rejects >4 and duplicate names (case/space-insensitive)
  const demoStorage = createMemoryStorage();
  const demoBackend = createDemoPortalBackend(demoStorage);
  const demoSession = createTeamSessionManager(demoBackend);

  const makeStudent = (idx, email) => ({
    studentIndex: idx,
    role: idx === 1 ? "Team Leader" : "Member",
    fields: {
      fullName: `Student ${idx}`,
      grade: "Grade A (1–3 Standard)",
      contactNumber: `+91 980000000${idx}`,
      parentName: `Guardian ${idx}`,
      emailId: email,
      passportPhoto: { name: `p${idx}.jpg`, type: "image/jpeg", size: 20000 },
      schoolIdPhoto: { name: `id${idx}.jpg`, type: "image/jpeg", size: 20000 }
    }
  });

  // Single student (1 student) succeeds cleanly
  const soloRes = await demoBackend.submitTeamRegistration({
    schoolName: "Solo High",
    schoolBoard: "CBSE",
    teamName: "NEXA",
    password: "Password#1",
    students: [makeStudent(1, "solo1@school.test")]
  });
  assert.equal(soloRes.ok, true);
  assert.ok(soloRes.registrationId.startsWith("A"));

  // Single student logs in & accesses dashboard
  const soloLogin = await demoSession.login({
    teamName: "nexa",
    password: "Password#1",
    registrationId: soloRes.registrationId
  });
  assert.equal(soloLogin.ok, true);
  assert.equal(demoSession.getActiveTeam().students[0].fullName, "Student 1");
  await demoSession.logout();

  // Duplicate Team Name (" nexa ") blocked cleanly in Demo Mode
  const dupCheckDemo = await demoBackend.checkTeamNameAvailability("  nexa  ");
  assert.equal(dupCheckDemo.available, false);
  assert.equal(dupCheckDemo.message, DUPLICATE_TEAM_NAME_MESSAGE);

  const dupSubmitDemo = await demoBackend.submitTeamRegistration({
    schoolName: "Other School",
    schoolBoard: "ICSE",
    teamName: "  nexa  ",
    password: "Password#2",
    students: [makeStudent(1, "other@school.test")]
  });
  assert.equal(dupSubmitDemo.ok, false);
  assert.equal(dupSubmitDemo.code, "TEAM_NAME_ALREADY_REGISTERED");
  assert.equal(dupSubmitDemo.message, DUPLICATE_TEAM_NAME_MESSAGE);

  // 3-student and 4-student registrations succeed; >4 rejected
  const triRes = await demoBackend.submitTeamRegistration({
    schoolName: "Tri School",
    schoolBoard: "CBSE",
    teamName: "Tri Bots",
    password: "Password#3",
    students: [1, 2, 3].map((i) => makeStudent(i, `tri${i}@school.test`))
  });
  assert.equal(triRes.ok, true);

  const quadRes = await demoBackend.submitTeamRegistration({
    schoolName: "Quad School",
    schoolBoard: "CBSE",
    teamName: "Quad Bots",
    password: "Password#4",
    students: [1, 2, 3, 4].map((i) => makeStudent(i, `quad${i}@school.test`))
  });
  assert.equal(quadRes.ok, true);

  const rejectedFive = await demoBackend.submitTeamRegistration({
    schoolName: "Over School",
    schoolBoard: "CBSE",
    teamName: "Over Bots",
    password: "Password#5",
    students: [1, 2, 3, 4, 5].map((i) => makeStudent(i, `over${i}@school.test`))
  });
  assert.equal(rejectedFive.ok, false);
  assert.equal(rejectedFive.code, "TEAM_MAX_STUDENTS_EXCEEDED");

  // 5. Backend handler tests: 1-4 students allowed, concurrent duplicate team names prevented atomically, rollback frees reservation
  const cols = new Map();
  function ensureCol(name) {
    if (!cols.has(name)) cols.set(name, new Map());
    return cols.get(name);
  }
  const mockDb = {
    collection(colName) {
      const colMap = ensureCol(colName);
      return {
        doc(id) {
          return {
            async get() {
              const hit = colMap.get(id);
              return { id, exists: Boolean(hit), data: () => hit };
            },
            async set(data) {
              colMap.set(id, data);
            },
            async delete() {
              colMap.delete(id);
            }
          };
        },
        where(field, _op, val) {
          return {
            limit() {
              return {
                async get() {
                  const docs = [];
                  for (const [id, data] of colMap.entries()) {
                    if (data && data[field] === val) {
                      docs.push({ id, exists: true, data: () => data });
                    }
                  }
                  return { empty: docs.length === 0, docs };
                }
              };
            }
          };
        },
        async get() {
          const docs = Array.from(colMap.entries()).map(([id, data]) => ({
            id,
            exists: true,
            data: () => data
          }));
          return { empty: docs.length === 0, docs };
        }
      };
    },
    async runTransaction(fn) {
      const tx = {
        async get(ref) {
          return await ref.get();
        },
        set(ref, data) {
          return ref.set(data);
        },
        delete(ref) {
          return ref.delete();
        }
      };
      return await fn(tx);
    }
  };
  let authCounter = 0;
  const usersByEmail = new Map();
  const mockAuth = {
    async getUserByEmail(email) {
      const hit = usersByEmail.get(email.toLowerCase());
      if (!hit) {
        const err = new Error("not found");
        err.code = "auth/user-not-found";
        throw err;
      }
      return hit;
    },
    async createUser({ email, password, displayName }) {
      const uid = `u-${++authCounter}`;
      const u = { uid, email, password, displayName };
      usersByEmail.set(email.toLowerCase(), u);
      return u;
    },
    async updateUser(uid, patch) {
      for (const u of usersByEmail.values()) {
        if (u.uid === uid) Object.assign(u, patch);
      }
    },
    async deleteUser(uid) {
      for (const [k, u] of usersByEmail.entries()) {
        if (u.uid === uid) usersByEmail.delete(k);
      }
    },
    async createCustomToken(uid, claims) {
      return JSON.stringify({ uid, claims });
    }
  };
  const backendHandlers = createNetlifyPortalHandlers({
    db: mockDb,
    auth: mockAuth,
    FieldValue: { serverTimestamp: () => 1 },
    cloudinary: {
      createSignedUploadGrant: ({ uid, slotIndex, kind }) => ({
        slot: slotIndex,
        kind,
        fullPublicId: `irc-2026/teams/${uid}/s${slotIndex}/${kind}`,
        resourceType: "image"
      }),
      deleteAssetsByPrefix: async () => {}
    },
    cloudinaryConfig: { configured: true, cloudName: "c", apiKey: "k", apiSecret: "s" },
    brevoConfig: { configured: false },
    now: () => 1_770_000_000_000
  });
  const baseStudent = (slot) => ({
    slot,
    fullName: `Student ${slot}`,
    grade: "Grade A (1–3 Standard)",
    contactNumber: `980000000${slot}`,
    parentName: `Parent ${slot}`,
    emailId: `s${slot}@school.test`,
    passportPhoto: { fileName: "p.jpg", fileType: "image/jpeg", fileSize: 20000 },
    schoolIdPhoto: { fileName: "id.jpg", fileType: "image/jpeg", fileSize: 20000 }
  });

  // 1-student backend registration prepare succeeds
  const soloPrep = await backendHandlers.prepareTeamRegistration({
    schoolName: "Solo Backend School",
    schoolBoardSelection: "CBSE",
    schoolBoard: "CBSE",
    teamName: "NEXA",
    password: "Password#123",
    confirmPassword: "Password#123",
    students: [baseStudent(1)]
  });
  assert.ok(soloPrep.uid);

  // Competing registration claiming "  nexa  " while reservation is active MUST be blocked
  await assert.rejects(
    () =>
      backendHandlers.prepareTeamRegistration({
        schoolName: "Competing School",
        schoolBoardSelection: "ICSE",
        schoolBoard: "ICSE",
        teamName: "  nexa  ",
        password: "Password#123",
        confirmPassword: "Password#123",
        students: [{ ...baseStudent(1), emailId: "other@school.test" }]
      }),
    (err) => err instanceof PortalError && err.code === "already-exists" && err.message === DUPLICATE_TEAM_NAME_MESSAGE
  );

  // Rollback releases reservation cleanly so another team can claim "NEXA"
  await backendHandlers.rollbackRegistration({ attemptId: soloPrep.attemptId }, { uid: soloPrep.uid });
  const checkAfterRollback = await backendHandlers.checkTeamNameAvailability("nexa");
  assert.equal(checkAfterRollback.available, true);

  // 4-student prepare succeeds; 5-student prepare rejected
  const fourPrep = await backendHandlers.prepareTeamRegistration({
    schoolName: "Four School",
    schoolBoardSelection: "CBSE",
    schoolBoard: "CBSE",
    teamName: "Four Team",
    password: "Password#123",
    confirmPassword: "Password#123",
    students: [1, 2, 3, 4].map(baseStudent)
  });
  assert.equal(fourPrep.uploadGrants.length, 8);

  await assert.rejects(
    () =>
      backendHandlers.prepareTeamRegistration({
        schoolName: "Alpha School",
        schoolBoardSelection: "CBSE",
        schoolBoard: "CBSE",
        teamName: "Five Team",
        password: "Password#123",
        confirmPassword: "Password#123",
        students: [1, 2, 3, 4, 5].map(baseStudent)
      }),
    (err) =>
      err instanceof PortalError &&
      err.code === "invalid-argument" &&
      /Maximum 4 students/i.test(err.message)
  );
});
