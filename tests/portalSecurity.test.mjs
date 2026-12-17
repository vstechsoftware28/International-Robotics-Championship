import assert from "node:assert/strict";
import test from "node:test";
import { normalizeTeamRecord, generateUniqueRegistrationId } from "../src/services/firebase.js";
import { createTeamSessionManager } from "../src/portal/teamSession.js";
import { buildEntryPassPdfDocument } from "../src/portal/entryPassPdf.js";
import { buildPassVerificationPayload } from "../src/portal/qrCode.js";

test("Clearing a participant session preserves the separately authenticated Firebase account", async () => {
  let signOutCalls = 0;
  const team = {
    uid: "team-uid",
    registrationId: "A1001",
    teamName: "Robot Team",
    isVerifiedSession: true
  };
  const session = createTeamSessionManager({
    async authenticateParticipant() {
      return { ok: true, team };
    },
    async signOutParticipant() {
      signOutCalls += 1;
    }
  });

  const login = await session.login({
    teamName: "Robot Team",
    registrationId: "A1001",
    password: "team-password"
  });
  assert.equal(login.ok, true);

  session.clearLocalSession();
  assert.equal(session.isAuthenticated(), false);
  assert.equal(session.getActiveTeam(), null);
  assert.equal(signOutCalls, 0);
});

/**
 * In-memory Firestore + Firebase Auth simulator enforcing the exact same
 * UID + Email + Registration ID isolation semantics as `firestore.rules`.
 */
function createIsolatedMockFirebase() {
  const users = new Map(); // emailLower -> { uid, email, password, otp }
  const teams = new Map(); // uid -> rawTeamDoc
  const regIndex = new Map(); // registrationId -> ownerUid
  let activeAuthUser = null;

  function registerTeamAccount({ uid, email, password, otp, teamName, schoolName, schoolBoard, students }) {
    const emailLower = email.toLowerCase();
    const regId = generateUniqueRegistrationId("VSH-2026");
    assert.equal(regIndex.has(regId), false, "Registration ID must be unique per team");

    users.set(emailLower, { uid, email, password, otp });
    regIndex.set(regId, uid);
    teams.set(uid, {
      ownerUid: uid,
      registrationId: regId,
      verificationToken: `tok_${uid}`,
      teamName,
      schoolName,
      schoolBoard,
      leaderEmail: email,
      leaderEmailLower: emailLower,
      registrationStatus: "Submitted",
      paymentStatus: "Pending",
      students,
      submittedAt: "2026-12-09T09:00:00Z"
    });
    return regId;
  }

  // Mirrors Firestore security rule:
  // allow get: if request.auth.uid == uid && resource.data.ownerUid == request.auth.uid
  function firestoreGetTeamDoc(requestedDocUid) {
    if (!activeAuthUser || activeAuthUser.uid !== requestedDocUid) {
      return { ok: false, code: "PERMISSION_DENIED" };
    }
    const doc = teams.get(requestedDocUid);
    if (!doc || doc.leaderEmailLower !== activeAuthUser.email.toLowerCase()) {
      return { ok: false, code: "PERMISSION_DENIED" };
    }
    return { ok: true, doc };
  }

  const backend = {
    async authenticateParticipant({ registrationId, email, method, verificationValue }) {
      const regId = String(registrationId || "").trim().toUpperCase();
      const emailLower = String(email || "").trim().toLowerCase();

      if (!regId || !emailLower) {
        return { ok: false, code: "MISSING_CREDENTIALS", message: "Missing ID or email" };
      }
      if (!String(verificationValue || "").trim()) {
        return { ok: false, code: "VERIFICATION_REQUIRED", message: "Verification required" };
      }

      const user = users.get(emailLower);
      if (!user) {
        return { ok: false, code: "AUTH_FAILED", message: "Invalid account" };
      }

      const verified =
        method === "password"
          ? user.password === verificationValue
          : user.otp === verificationValue;

      if (!verified) {
        return { ok: false, code: "AUTH_FAILED", message: "Invalid OTP or password" };
      }

      // Sign in as authenticated Firebase user
      activeAuthUser = { uid: user.uid, email: user.email };

      // Enforce UID-scoped Firestore read
      const snap = firestoreGetTeamDoc(user.uid);
      if (!snap.ok) {
        activeAuthUser = null;
        return { ok: false, code: snap.code, message: "Permission denied" };
      }

      // Reject if user attempts to supply another team's Registration ID
      if (snap.doc.registrationId !== regId) {
        activeAuthUser = null;
        return {
          ok: false,
          code: "TEAM_ACCESS_DENIED",
          message: "Registration ID does not belong to this authenticated account."
        };
      }

      return {
        ok: true,
        team: normalizeTeamRecord(snap.doc, [])
      };
    },
    async fetchParticipantDashboard() {
      if (!activeAuthUser) return { ok: false, code: "NOT_AUTHENTICATED", data: null };
      const snap = firestoreGetTeamDoc(activeAuthUser.uid);
      if (!snap.ok) return { ok: false, code: snap.code, data: null };
      return { ok: true, data: normalizeTeamRecord(snap.doc, []) };
    },
    async signOutParticipant() {
      activeAuthUser = null;
      return { ok: true };
    },
    // Helper to test direct cross-team Firestore document access attempts
    attemptDirectFirestoreRead(docUid) {
      return firestoreGetTeamDoc(docUid);
    }
  };

  return { registerTeamAccount, backend };
}

test("Team A & Team B strict isolation, login verification, PDF pass generation, and logout cleanup", async () => {
  const { registerTeamAccount, backend } = createIsolatedMockFirebase();

  const idA = registerTeamAccount({
    uid: "uid-team-a",
    email: "leader.a@example.edu",
    password: "TeamA#SecurePass1",
    otp: "112233",
    teamName: "Team A",
    schoolName: "Alpha Robotics Academy",
    schoolBoard: "CBSE",
    students: [
      {
        studentIndex: 1,
        role: "Team Leader",
        fields: {
          fullName: "Aarav Sharma",
          grade: "Grade B (4–6 Standard)",
          contactNumber: "+91 9800000001",
          parentName: "Rajesh Sharma",
          emailId: "leader.a@example.edu"
        }
      }
    ]
  });

  const idB = registerTeamAccount({
    uid: "uid-team-b",
    email: "leader.b@example.edu",
    password: "TeamB#SecurePass2",
    otp: "445566",
    teamName: "Team B",
    schoolName: "Beta Innovation High",
    schoolBoard: "ICSE",
    students: [
      {
        studentIndex: 1,
        role: "Team Leader",
        fields: {
          fullName: "Maya Santos",
          grade: "Grade C (7–10 Standard)",
          contactNumber: "+63 9170000002",
          parentName: "Elena Santos",
          emailId: "leader.b@example.edu"
        }
      }
    ]
  });

  assert.notEqual(idA, idB, "Team A and Team B must have unique Registration IDs");

  const session = createTeamSessionManager(backend);

  // Reject login with ONLY Registration ID (missing email/verification)
  const idOnlyAttempt = await session.login({
    registrationId: idA,
    email: "",
    method: "otp",
    verificationValue: ""
  });
  assert.equal(idOnlyAttempt.ok, false);
  assert.equal(session.isAuthenticated(), false);

  // Reject login when Team A's credentials are paired with Team B's Registration ID
  const crossIdAttempt = await session.login({
    registrationId: idB,
    email: "leader.a@example.edu",
    method: "password",
    verificationValue: "TeamA#SecurePass1"
  });
  assert.equal(crossIdAttempt.ok, false);
  assert.equal(session.getActiveTeam(), null);

  // 1. Team A logs in and sees ONLY Team A's information
  const loginA = await session.login({
    registrationId: idA,
    email: "leader.a@example.edu",
    method: "password",
    verificationValue: "TeamA#SecurePass1"
  });
  assert.equal(loginA.ok, true);
  const teamAView = session.getActiveTeam();
  assert.equal(teamAView.teamName, "Team A");
  assert.equal(teamAView.registrationId, idA);
  assert.equal(teamAView.schoolName, "Alpha Robotics Academy");
  assert.equal(teamAView.students[0].fullName, "Aarav Sharma");
  assert.equal(teamAView.paymentStatus.state, "Pending"); // Never falsely marked Paid

  // 3. Team A cannot access Team B's Firestore record directly by changing document ID
  const teamAReadingB = backend.attemptDirectFirestoreRead("uid-team-b");
  assert.equal(teamAReadingB.ok, false);
  assert.equal(teamAReadingB.code, "PERMISSION_DENIED");

  // 5 & 6. Team A downloads its own PDF entry pass containing Team A and ID A
  const pdfA = await buildEntryPassPdfDocument(teamAView);
  assert.equal(pdfA.filename, `Entry-Pass-${idA}.pdf`);
  const pdfAText = Buffer.from(pdfA.doc.output("arraybuffer")).toString("latin1");
  assert.ok(pdfAText.startsWith("%PDF-"));
  assert.ok(pdfAText.includes("Team A"));
  assert.ok(pdfAText.includes(idA));
  assert.equal(pdfAText.includes(idB), false, "Team A PDF must never include Team B ID");
  assert.ok(buildPassVerificationPayload(teamAView).includes(idA));

  // 7. Logout clears Team A session completely
  await session.logout();
  assert.equal(session.isAuthenticated(), false);
  assert.equal(session.getActiveTeam(), null);

  // 2. Team B logs in (using Email OTP verification) and sees ONLY Team B's information
  const loginB = await session.login({
    registrationId: idB,
    email: "leader.b@example.edu",
    method: "otp",
    verificationValue: "445566"
  });
  assert.equal(loginB.ok, true);
  const teamBView = session.getActiveTeam();
  assert.equal(teamBView.teamName, "Team B");
  assert.equal(teamBView.registrationId, idB);
  assert.equal(teamBView.schoolName, "Beta Innovation High");
  assert.equal(teamBView.students[0].fullName, "Maya Santos");
  assert.notEqual(teamBView.students[0].fullName, "Aarav Sharma");

  // 4. Team B cannot access Team A's Firestore record directly
  const teamBReadingA = backend.attemptDirectFirestoreRead("uid-team-a");
  assert.equal(teamBReadingA.ok, false);
  assert.equal(teamBReadingA.code, "PERMISSION_DENIED");

  // 5 & 6. Team B downloads its own PDF entry pass containing Team B and ID B
  const pdfB = await buildEntryPassPdfDocument(teamBView);
  assert.equal(pdfB.filename, `Entry-Pass-${idB}.pdf`);
  const pdfBText = Buffer.from(pdfB.doc.output("arraybuffer")).toString("latin1");
  assert.ok(pdfBText.startsWith("%PDF-"));
  assert.ok(pdfBText.includes("Team B"));
  assert.ok(pdfBText.includes(idB));
  assert.equal(pdfBText.includes(idA), false, "Team B PDF must never include Team A ID");
});
