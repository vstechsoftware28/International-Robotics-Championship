const crypto = require("node:crypto");

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_PASSPORT_TYPES = new Set(["image/jpeg", "image/jpg", "image/png"]);
const ALLOWED_SCHOOL_ID_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "application/pdf"
]);
const ALLOWED_BOARDS = new Set(["MSBSHE", "CBSE", "ICSE", "OTHER"]);
const ALLOWED_GRADES = new Set([
  "Grade A (1-3 Standard)",
  "Grade B (4-6 Standard)",
  "Grade C (7-10 Standard)",
  "Grade A (1\u20133 Standard)",
  "Grade B (4\u20136 Standard)",
  "Grade C (7\u201310 Standard)"
]);

const OTP_EXPIRY_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_RATE_WINDOW_MS = 60 * 60 * 1000;
const OTP_MAX_PER_HOUR = 5;
const OTP_MAX_ATTEMPTS = 5;
const GRADE_SEQUENCE_START = 10071;

class PortalError extends Error {
  constructor(code, message, details = undefined) {
    super(message);
    this.name = "PortalError";
    this.code = code;
    this.details = details;
  }
}

function cleanString(value, maxLen = 200) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function isValidPhone(phone) {
  const digits = phone.replace(/[^\d]/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

function normalizeGrade(grade) {
  const cleaned = cleanString(grade, 80);
  if (cleaned === "Grade A (1-3 Standard)") return "Grade A (1\u20133 Standard)";
  if (cleaned === "Grade B (4-6 Standard)") return "Grade B (4\u20136 Standard)";
  if (cleaned === "Grade C (7-10 Standard)") return "Grade C (7\u201310 Standard)";
  return cleaned;
}

function getGradePrefix(grade) {
  const norm = normalizeGrade(grade);
  if (norm.startsWith("Grade A")) return "A";
  if (norm.startsWith("Grade B")) return "B";
  if (norm.startsWith("Grade C")) return "C";
  return "";
}

function sha256Hex(value) {
  return crypto.createHash("sha256").update(String(value || "")).digest("hex");
}

function hasAnyStudentInput(student) {
  if (!student || typeof student !== "object") return false;
  return Boolean(
    cleanString(student.fullName) ||
      cleanString(student.grade) ||
      cleanString(student.contactNumber) ||
      cleanString(student.parentName) ||
      cleanString(student.emailId) ||
      student.passportPhoto ||
      student.schoolIdPhoto
  );
}

function validateFileMetadata(fileMeta, kind, labelPrefix) {
  if (!fileMeta || typeof fileMeta !== "object") {
    throw new PortalError("invalid-argument", `${labelPrefix}: file metadata is required.`);
  }
  const fileName = cleanString(fileMeta.fileName, 180);
  const fileType = cleanString(fileMeta.fileType, 80).toLowerCase();
  const fileSize = Number(fileMeta.fileSize);
  const allowedSet =
    kind === "passport" ? ALLOWED_PASSPORT_TYPES : ALLOWED_SCHOOL_ID_TYPES;

  if (!fileName) {
    throw new PortalError("invalid-argument", `${labelPrefix}: file name is required.`);
  }
  if (!allowedSet.has(fileType)) {
    throw new PortalError(
      "invalid-argument",
      `${labelPrefix}: unsupported file type (${fileType || "unknown"}).`
    );
  }
  if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > MAX_FILE_BYTES) {
    throw new PortalError(
      "invalid-argument",
      `${labelPrefix}: file size must be between 1 byte and 5 MB.`
    );
  }

  return {
    fileName,
    fileType,
    fileSize,
    storagePath: fileMeta.storagePath ? cleanString(fileMeta.storagePath, 320) : undefined
  };
}

function validateStudentSlot(rawStudent, slotIndex) {
  const isLeader = slotIndex === 1;
  const started = hasAnyStudentInput(rawStudent);

  if (!isLeader && !started) {
    return null;
  }

  const label = isLeader ? "Student 1 (Team Leader)" : `Student ${slotIndex}`;
  const fullName = cleanString(rawStudent?.fullName, 120);
  const grade = normalizeGrade(rawStudent?.grade);
  const contactNumber = cleanString(rawStudent?.contactNumber, 30);
  const parentName = cleanString(rawStudent?.parentName, 120);
  const emailId = cleanString(rawStudent?.emailId, 160);

  if (fullName.length < 2) {
    throw new PortalError("invalid-argument", `${label}: Full Name is required.`);
  }
  if (!ALLOWED_GRADES.has(grade)) {
    throw new PortalError("invalid-argument", `${label}: Please select a valid Grade.`);
  }
  if (!isValidPhone(contactNumber)) {
    throw new PortalError("invalid-argument", `${label}: Valid Contact Number is required.`);
  }
  if (parentName.length < 2) {
    throw new PortalError("invalid-argument", `${label}: Parent / Guardian Name is required.`);
  }
  if (!isValidEmail(emailId)) {
    throw new PortalError("invalid-argument", `${label}: Valid Email ID is required.`);
  }

  const passportPhoto = validateFileMetadata(
    rawStudent?.passportPhoto,
    "passport",
    `${label} Passport Size Photo`
  );
  const schoolIdPhoto = validateFileMetadata(
    rawStudent?.schoolIdPhoto,
    "school-id",
    `${label} School ID Photo`
  );

  return {
    slot: slotIndex,
    role: isLeader ? "Team Leader" : `Member ${slotIndex}`,
    fullName,
    grade,
    contactNumber,
    parentName,
    emailId,
    emailLower: emailId.toLowerCase(),
    passportPhoto,
    schoolIdPhoto
  };
}

function validateRegistrationPayload(data) {
  const schoolName = cleanString(data?.schoolName, 180);
  const schoolBoardRaw = cleanString(data?.schoolBoard, 80);
  const schoolBoardSelection = cleanString(data?.schoolBoardSelection, 40).toUpperCase();
  const teamLoginEmail = cleanString(data?.teamLoginEmail, 160);
  const password = typeof data?.password === "string" ? data.password : "";
  const confirmPassword =
    typeof data?.confirmPassword === "string" ? data.confirmPassword : password;
  const teamName = cleanString(data?.teamName, 120);

  if (schoolName.length < 2) {
    throw new PortalError("invalid-argument", "School Name is required.");
  }
  if (schoolBoardSelection && !ALLOWED_BOARDS.has(schoolBoardSelection)) {
    throw new PortalError("invalid-argument", "School Board selection is invalid.");
  }
  if (schoolBoardRaw.length < 2) {
    throw new PortalError("invalid-argument", "School Board is required.");
  }
  if (!isValidEmail(teamLoginEmail)) {
    throw new PortalError("invalid-argument", "Valid Team Login Email ID is required.");
  }
  if (password && password.length < 8) {
    throw new PortalError(
      "invalid-argument",
      "Team password must be at least 8 characters long."
    );
  }
  if (password && confirmPassword !== password) {
    throw new PortalError("invalid-argument", "Confirm Password must match Password.");
  }
  if (teamName.length < 2) {
    throw new PortalError("invalid-argument", "Team Name is required.");
  }

  const rawStudents = Array.isArray(data?.students) ? data.students : [];
  if (rawStudents.length < 1) {
    throw new PortalError("invalid-argument", "Student 1 (Team Leader) details are required.");
  }

  const students = [];
  for (let idx = 1; idx <= 4; idx += 1) {
    const validated = validateStudentSlot(rawStudents[idx - 1], idx);
    if (idx === 1 && !validated) {
      throw new PortalError("invalid-argument", "Student 1 (Team Leader) details are required.");
    }
    students.push(
      validated || {
        slot: idx,
        role: `Member ${idx}`,
        empty: true
      }
    );
  }

  return {
    schoolName,
    schoolBoard: schoolBoardRaw,
    teamLoginEmail,
    teamLoginEmailLower: teamLoginEmail.toLowerCase(),
    password,
    teamName,
    students
  };
}

function formatGradeRegistrationId(prefix, seqNumber) {
  return `${prefix}${Number(seqNumber)}`;
}

function hashOtp(otpCode, saltHex) {
  return crypto.scryptSync(otpCode, saltHex, 64).toString("hex");
}

function verifyOtpHash(otpCode, saltHex, storedHashHex) {
  const candidate = Buffer.from(hashOtp(otpCode, saltHex), "hex");
  const expected = Buffer.from(storedHashHex, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function assertValidStoragePath(storagePath, uid, slotIndex, kind) {
  const expectedPrefix = `team-assets/${uid}/student-${slotIndex}/${kind}/`;
  if (
    typeof storagePath !== "string" ||
    !storagePath.startsWith(expectedPrefix) ||
    storagePath.includes("..")
  ) {
    throw new PortalError(
      "permission-denied",
      `Invalid private storage path for Student ${slotIndex} (${kind}).`
    );
  }
}

function createPortalHandlers({
  db,
  auth,
  storageBucket,
  FieldValue,
  createMailer,
  readSmtpConfig,
  now = () => Date.now()
}) {
  async function findOrCreateTeamAuthUser(email, displayName, password = "") {
    try {
      const existing = await auth.getUserByEmail(email);
      const existingTeamSnap = await db.collection("teams").doc(existing.uid).get();
      if (existingTeamSnap.exists) {
        throw new PortalError(
          "already-exists",
          "This Team Login Email ID is already registered. Please use Participant Login."
        );
      }
      if (password) {
        await auth.updateUser(existing.uid, { password, displayName });
      }
      return existing;
    } catch (err) {
      if (err instanceof PortalError) throw err;
      if (err?.code === "auth/user-not-found") {
        const createArgs = {
          email,
          displayName,
          emailVerified: false
        };
        if (password) createArgs.password = password;
        return await auth.createUser(createArgs);
      }
      throw err;
    }
  }

  async function prepareTeamRegistration(data) {
    const validated = validateRegistrationPayload(data);
    const leader = validated.students[0];
    const teamLoginEmail = validated.teamLoginEmail;
    const teamLoginEmailLower = validated.teamLoginEmailLower;
    const leaderEmail = leader.emailId;
    const leaderEmailLower = leader.emailLower;
    const gradePrefix = getGradePrefix(leader.grade);

    if (!gradePrefix) {
      throw new PortalError("invalid-argument", "Student 1 Grade must be Grade A, B, or C.");
    }

    // Enforce one active team per common Team Login Email ID.
    const existingByLoginEmail = await db
      .collection("teams")
      .where("teamLoginEmailLower", "==", teamLoginEmailLower)
      .limit(1)
      .get();

    if (!existingByLoginEmail.empty) {
      throw new PortalError(
        "already-exists",
        "This Team Login Email ID is already registered. Please use Participant Login."
      );
    }

    const userRecord = await findOrCreateTeamAuthUser(
      teamLoginEmail,
      validated.teamName,
      validated.password
    );
    const uid = userRecord.uid;

    const registrationId = await db.runTransaction(async (tx) => {
      const existingTeamSnap = await tx.get(db.collection("teams").doc(uid));
      if (existingTeamSnap.exists) {
        throw new PortalError(
          "already-exists",
          "This account already has a finalized team registration. Please use Participant Login."
        );
      }

      const existingDraftSnap = await tx.get(db.collection("draftRegistrations").doc(uid));
      if (existingDraftSnap.exists) {
        const draft = existingDraftSnap.data();
        if (
          draft?.registrationId &&
          String(draft.registrationId).startsWith(gradePrefix)
        ) {
          const idCheck = await tx.get(db.collection("registrationIds").doc(draft.registrationId));
          if (!idCheck.exists) {
            tx.set(db.collection("draftRegistrations").doc(uid), {
              uid,
              registrationId: draft.registrationId,
              gradePrefix,
              teamLoginEmail,
              teamLoginEmailLower,
              leaderEmail,
              leaderEmailLower,
              teamName: validated.teamName,
              schoolName: validated.schoolName,
              schoolBoard: validated.schoolBoard,
              students: validated.students,
              updatedAtMs: now(),
              createdAt: FieldValue.serverTimestamp()
            });
            return draft.registrationId;
          }
        }
      }

      const counterRef = db.collection("counters").doc(`grade_${gradePrefix}`);
      const counterSnap = await tx.get(counterRef);
      const existingNextSeq = counterSnap.exists
        ? Number(counterSnap.data()?.nextSeq || GRADE_SEQUENCE_START)
        : GRADE_SEQUENCE_START;
      let nextSeq = Math.max(GRADE_SEQUENCE_START, existingNextSeq);
      let allocatedId = "";

      for (let attempt = 0; attempt < 25; attempt += 1) {
        const candidate = formatGradeRegistrationId(gradePrefix, nextSeq);
        const regRef = db.collection("registrationIds").doc(candidate);
        const regSnap = await tx.get(regRef);
        nextSeq += 1;
        if (!regSnap.exists) {
          allocatedId = candidate;
          break;
        }
      }

      if (!allocatedId) {
        throw new PortalError(
          "resource-exhausted",
          "Unable to allocate a unique Registration ID. Please retry."
        );
      }

      tx.set(counterRef, {
        prefix: gradePrefix,
        nextSeq,
        updatedAt: FieldValue.serverTimestamp()
      });

      tx.set(db.collection("draftRegistrations").doc(uid), {
        uid,
        registrationId: allocatedId,
        gradePrefix,
        teamLoginEmail,
        teamLoginEmailLower,
        leaderEmail,
        leaderEmailLower,
        teamName: validated.teamName,
        schoolName: validated.schoolName,
        schoolBoard: validated.schoolBoard,
        students: validated.students,
        updatedAtMs: now(),
        createdAt: FieldValue.serverTimestamp()
      });

      return allocatedId;
    });

    const customToken = await auth.createCustomToken(uid, {
      teamRegDraft: registrationId
    });

    return {
      ok: true,
      uid,
      registrationId,
      customToken
    };
  }

  async function verifyUploadedStorageAsset(storagePath, uid, slotIndex, kind, expectedMeta) {
    assertValidStoragePath(storagePath, uid, slotIndex, kind);
    const file = storageBucket.file(storagePath);
    const [exists] = await file.exists();
    if (!exists) {
      throw new PortalError(
        "failed-precondition",
        `Uploaded file missing in private Storage for Student ${slotIndex} (${kind}).`
      );
    }

    const [metadata] = await file.getMetadata();
    const remoteSize = Number(metadata?.size || expectedMeta.fileSize);
    const remoteType = cleanString(
      metadata?.contentType || expectedMeta.fileType,
      80
    ).toLowerCase();
    const allowedSet =
      kind === "passport" ? ALLOWED_PASSPORT_TYPES : ALLOWED_SCHOOL_ID_TYPES;

    if (!allowedSet.has(remoteType)) {
      throw new PortalError(
        "invalid-argument",
        `Stored file type invalid for Student ${slotIndex} (${kind}).`
      );
    }
    if (!Number.isFinite(remoteSize) || remoteSize <= 0 || remoteSize > MAX_FILE_BYTES) {
      throw new PortalError(
        "invalid-argument",
        `Stored file size invalid for Student ${slotIndex} (${kind}).`
      );
    }

    return {
      fileName: expectedMeta.fileName,
      fileType: remoteType,
      fileSize: remoteSize,
      storagePath,
      storageMode: "firebase-storage",
      uploadedAtMs: now()
    };
  }

  async function finalizeTeamRegistration(data, contextAuth) {
    if (!contextAuth?.uid) {
      throw new PortalError("unauthenticated", "Authentication is required to finalize registration.");
    }
    const uid = contextAuth.uid;
    const requestedRegId = cleanString(data?.registrationId, 40).toUpperCase();
    const uploadedFiles = Array.isArray(data?.uploadedFiles) ? data.uploadedFiles : [];

    const draftRef = db.collection("draftRegistrations").doc(uid);
    const draftSnap = await draftRef.get();
    if (!draftSnap.exists) {
      throw new PortalError(
        "not-found",
        "Registration draft not found or already finalized. Please submit again."
      );
    }

    const draft = draftSnap.data();
    if (!requestedRegId || draft.registrationId !== requestedRegId) {
      throw new PortalError("permission-denied", "Draft Registration ID mismatch.");
    }

    const finalStudents = [];
    for (let idx = 1; idx <= 4; idx += 1) {
      const draftStudent = draft.students[idx - 1];
      if (!draftStudent || draftStudent.empty) {
        finalStudents.push({
          slot: idx,
          role: `Member ${idx}`,
          empty: true,
          passportPhotoDocument: null,
          schoolIdDocument: null
        });
        continue;
      }

      const uploadMatch = uploadedFiles.find((item) => Number(item?.slot) === idx);
      if (!uploadMatch?.passportStoragePath || !uploadMatch?.schoolIdStoragePath) {
        throw new PortalError(
          "failed-precondition",
          `Student ${idx} uploaded file references are incomplete.`
        );
      }

      const passportPhotoDocument = await verifyUploadedStorageAsset(
        uploadMatch.passportStoragePath,
        uid,
        idx,
        "passport",
        draftStudent.passportPhoto
      );
      const schoolIdDocument = await verifyUploadedStorageAsset(
        uploadMatch.schoolIdStoragePath,
        uid,
        idx,
        "school-id",
        draftStudent.schoolIdPhoto
      );

      finalStudents.push({
        slot: idx,
        role: draftStudent.role,
        empty: false,
        fullName: draftStudent.fullName,
        grade: draftStudent.grade,
        contactNumber: draftStudent.contactNumber,
        parentName: draftStudent.parentName,
        emailId: draftStudent.emailId,
        passportPhotoDocument,
        schoolIdDocument
      });
    }

    const verificationToken = crypto.randomBytes(16).toString("hex");
    const createdAtIso = new Date(now()).toISOString();
    const leaderGrade = finalStudents[0]?.grade || "Not Specified";

    await db.runTransaction(async (tx) => {
      const teamRef = db.collection("teams").doc(uid);
      const regRef = db.collection("registrationIds").doc(draft.registrationId);
      const teamSnap = await tx.get(teamRef);
      const regSnap = await tx.get(regRef);

      if (teamSnap.exists) {
        throw new PortalError("already-exists", "This team registration has already been finalized.");
      }
      if (regSnap.exists) {
        throw new PortalError(
          "already-exists",
          "Allocated Registration ID is already claimed. Please retry registration."
        );
      }

      tx.set(teamRef, {
        uid,
        ownerUid: uid,
        registrationId: draft.registrationId,
        gradePrefix: draft.gradePrefix || getGradePrefix(leaderGrade),
        teamName: draft.teamName,
        schoolName: draft.schoolName,
        schoolBoard: draft.schoolBoard,
        teamLoginEmail: draft.teamLoginEmail || draft.leaderEmail,
        teamLoginEmailLower: draft.teamLoginEmailLower || draft.leaderEmailLower,
        leaderEmail: draft.leaderEmail,
        leaderEmailLower: draft.leaderEmailLower,
        category: leaderGrade,
        gradeCategory: leaderGrade,
        registrationStatus: "Submitted",
        paymentStatus: "Pending",
        paymentAmount: null,
        paymentCurrency: "INR",
        transactionReferenceId: null,
        paymentDate: null,
        paymentHistory: [],
        verificationToken,
        students: finalStudents,
        createdAtIso,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });

      tx.set(regRef, {
        uid,
        ownerUid: uid,
        registrationId: draft.registrationId,
        createdAt: FieldValue.serverTimestamp()
      });

      tx.set(db.collection("passVerifications").doc(verificationToken), {
        uid,
        ownerUid: uid,
        registrationId: draft.registrationId,
        teamName: draft.teamName,
        schoolName: draft.schoolName,
        registrationStatus: "Submitted",
        valid: true,
        updatedAt: FieldValue.serverTimestamp()
      });

      tx.delete(draftRef);
    });

    await auth.setCustomUserClaims(uid, { teamRegId: draft.registrationId });

    const teamLoginEmail = draft.teamLoginEmail || draft.leaderEmail;
    const emailResult = await sendRegistrationConfirmationEmail({
      toEmail: teamLoginEmail,
      teamName: draft.teamName,
      schoolName: draft.schoolName,
      grade: leaderGrade,
      registrationId: draft.registrationId
    });

    return {
      ok: true,
      registrationId: draft.registrationId,
      teamName: draft.teamName,
      teamLoginEmail,
      grade: leaderGrade,
      registrationStatus: "Submitted",
      paymentStatus: "Pending",
      createdAtIso,
      emailSent: emailResult.emailSent,
      emailStatusMessage: emailResult.message
    };
  }

  async function sendRegistrationConfirmationEmail({
    toEmail,
    teamName,
    schoolName,
    grade,
    registrationId
  }) {
    const smtp = typeof readSmtpConfig === "function" ? readSmtpConfig() : null;
    if (!smtp || !smtp.host || !smtp.user || !smtp.pass || !smtp.from) {
      return {
        emailSent: false,
        message:
          "Registration saved, but confirmation email was not sent because the email delivery provider is not configured on the backend."
      };
    }

    try {
      const transporter = createMailer(smtp);
      // Security: NEVER include the team's password in this confirmation email.
      const info = await transporter.sendMail({
        from: smtp.from,
        to: toEmail,
        subject: `Vishawayantar - IRC — Registration Confirmed - Team ${teamName} (${registrationId})`,
        text: [
          "Vishawayantar - IRC — Official Registration Confirmation",
          "Presented by VS Tech Horizon",
          "",
          "Competition registration successful!",
          "Official Competition: Vishawayantar - IRC",
          `Team Name: ${teamName}`,
          `School Name: ${schoolName}`,
          `Grade Category: ${grade}`,
          `Unique Registration ID: ${registrationId}`,
          `Registered Team Login Email ID: ${toEmail}`,
          "",
          "Login Instructions:",
          "- Visit the Participant Login page on the website.",
          "- Sign in using your Registered Team Login Email ID and the password you created during registration.",
          "- All registered members of your team can access the shared Team Dashboard using these common credentials.",
          "",
          "Security Reminder: Your password was created securely during registration and is never sent by email. Please keep it saved securely."
        ].join("\n"),
        html: `
          <div style="font-family: Arial, sans-serif; background:#030816; color:#eaf6ff; padding:24px; border-radius:12px;">
            <p style="margin:0 0 6px 0; font-size:11px; letter-spacing:2px; text-transform:uppercase; color:#9eb8d9;">VS Tech Horizon Presents</p>
            <h1 style="color:#00f0ff; font-size:24px; margin:0 0 6px 0;">Vishawayantar - IRC</h1>
            <h2 style="color:#eaf6ff; font-size:16px; margin:0 0 12px 0;">Official Team Registration Confirmation</h2>
            <p>Your team has been registered for <strong>Vishawayantar - IRC</strong>.</p>
            <table style="border-collapse:collapse; width:100%; max-width:520px; margin:16px 0;">
              <tr><td style="padding:6px 0; color:#9eb8d9;">Official Competition:</td><td style="padding:6px 0;"><strong style="color:#00f0ff;">Vishawayantar - IRC</strong></td></tr>
              <tr><td style="padding:6px 0; color:#9eb8d9;">Team Name:</td><td style="padding:6px 0;"><strong>${teamName}</strong></td></tr>
              <tr><td style="padding:6px 0; color:#9eb8d9;">School Name:</td><td style="padding:6px 0;"><strong>${schoolName}</strong></td></tr>
              <tr><td style="padding:6px 0; color:#9eb8d9;">Grade Category:</td><td style="padding:6px 0;"><strong>${grade}</strong></td></tr>
              <tr><td style="padding:6px 0; color:#9eb8d9;">Unique Registration ID:</td><td style="padding:6px 0; color:#00f0ff;"><strong>${registrationId}</strong></td></tr>
              <tr><td style="padding:6px 0; color:#9eb8d9;">Team Login Email ID:</td><td style="padding:6px 0;"><strong>${toEmail}</strong></td></tr>
            </table>
            <p><strong>Login Instructions:</strong> Open the Participant Login tab and sign in with your Registered Team Login Email ID and the password you created during registration. All team members share these common credentials.</p>
            <p style="color:#9eb8d9; font-size:13px;"><strong>Security Reminder:</strong> Your password was created by you during registration and is not included in this email. Please save it securely.</p>
          </div>
        `
      });

      const rejected = Array.isArray(info?.rejected) ? info.rejected : [];
      if (rejected.length > 0) {
        return {
          emailSent: false,
          message: `Registration saved, but confirmation email was rejected by the mail server (${rejected.join(", ")}).`
        };
      }

      return {
        emailSent: true,
        message: `Confirmation email sent to ${toEmail}.`
      };
    } catch (err) {
      return {
        emailSent: false,
        message: `Registration saved, but confirmation email could not be delivered: ${err.message}`
      };
    }
  }

  async function rollbackDraftRegistration(data, contextAuth) {
    if (!contextAuth?.uid) {
      throw new PortalError("unauthenticated", "Authentication required to roll back draft.");
    }
    const uid = contextAuth.uid;
    const teamSnap = await db.collection("teams").doc(uid).get();
    if (teamSnap.exists) {
      throw new PortalError(
        "failed-precondition",
        "Cannot roll back a registration that is already finalized."
      );
    }

    await db.collection("draftRegistrations").doc(uid).delete();
    if (typeof storageBucket.deleteFiles === "function") {
      await storageBucket.deleteFiles({ prefix: `team-assets/${uid}/` });
    }

    return { ok: true, rolledBack: true };
  }

  async function resolveMatchingTeamByRegIdAndEmail(registrationId, email) {
    const regId = cleanString(registrationId, 40).toUpperCase();
    const emailClean = cleanString(email, 160);
    const emailLower = emailClean.toLowerCase();

    if (!regId || !isValidEmail(emailClean)) {
      throw new PortalError(
        "invalid-argument",
        "Enter a valid Registration ID and registered Email ID."
      );
    }

    const regSnap = await db.collection("registrationIds").doc(regId).get();
    if (!regSnap.exists) {
      throw new PortalError(
        "permission-denied",
        "Registration ID and registered Email ID do not match an existing team."
      );
    }

    const { uid } = regSnap.data();
    const teamSnap = await db.collection("teams").doc(uid).get();
    if (!teamSnap.exists) {
      throw new PortalError("not-found", "Team record was not found.");
    }

    const team = teamSnap.data();
    const effectiveLoginEmailLower = team.teamLoginEmailLower || team.leaderEmailLower;
    if (effectiveLoginEmailLower !== emailLower || team.registrationId !== regId) {
      throw new PortalError(
        "permission-denied",
        "Registration ID and registered Email ID do not match the same team."
      );
    }

    return { uid, regId, emailClean, emailLower, team };
  }

  async function requestLoginOtp(data) {
    const { uid, regId, emailClean, emailLower, team } =
      await resolveMatchingTeamByRegIdAndEmail(data?.registrationId, data?.email);

    const smtp = typeof readSmtpConfig === "function" ? readSmtpConfig() : null;
    if (!smtp || !smtp.host || !smtp.user || !smtp.pass || !smtp.from) {
      throw new PortalError(
        "failed-precondition",
        "Email OTP provider is not configured on the backend. Configure SMTP secrets (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM) before requesting an OTP."
      );
    }

    const challengeRef = db.collection("otpChallenges").doc(uid);
    const nowMs = now();

    const otpCode = crypto.randomInt(100000, 1000000).toString();
    const salt = crypto.randomBytes(16).toString("hex");
    const otpHash = hashOtp(otpCode, salt);

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(challengeRef);
      let windowStartMs = nowMs;
      let hourlyCount = 0;

      if (snap.exists) {
        const existing = snap.data();
        if (existing.cooldownUntilMs && nowMs < existing.cooldownUntilMs) {
          const waitSec = Math.ceil((existing.cooldownUntilMs - nowMs) / 1000);
          throw new PortalError(
            "resource-exhausted",
            `Please wait ${waitSec}s before requesting another OTP.`
          );
        }

        if (
          existing.windowStartMs &&
          nowMs - existing.windowStartMs < OTP_RATE_WINDOW_MS
        ) {
          windowStartMs = existing.windowStartMs;
          hourlyCount = Number(existing.hourlyCount || 0);
          if (hourlyCount >= OTP_MAX_PER_HOUR) {
            throw new PortalError(
              "resource-exhausted",
              "OTP request limit reached for this hour. Please try again later."
            );
          }
        }
      }

      tx.set(challengeRef, {
        uid,
        registrationId: regId,
        emailLower,
        otpHash,
        salt,
        expiresAtMs: nowMs + OTP_EXPIRY_MS,
        attemptsLeft: OTP_MAX_ATTEMPTS,
        cooldownUntilMs: nowMs + OTP_COOLDOWN_MS,
        windowStartMs,
        hourlyCount: hourlyCount + 1,
        updatedAt: FieldValue.serverTimestamp()
      });
    });

    try {
      const transporter = createMailer(smtp);
      const info = await transporter.sendMail({
        from: smtp.from,
        to: emailClean,
        subject: `Vishawayantar - IRC — Login Verification OTP (${regId})`,
        text: [
          `Hello ${team.teamName},`,
          "",
          `Your one-time verification code for Vishawayantar - IRC (VS Tech Horizon) (${regId}) is:`,
          "",
          `    ${otpCode}`,
          "",
          "This OTP expires in 10 minutes. Do not share it with anyone.",
          "If you did not request this login, please ignore this email."
        ].join("\n"),
        html: `
          <div style="font-family: Arial, sans-serif; background:#030816; color:#eaf6ff; padding:24px; border-radius:12px;">
            <p style="margin:0 0 6px 0; font-size:11px; letter-spacing:2px; text-transform:uppercase; color:#9eb8d9;">VS Tech Horizon</p>
            <h1 style="color:#00f0ff; font-size:22px; margin:0 0 6px 0;">Vishawayantar - IRC</h1>
            <h2 style="color:#eaf6ff; font-size:16px; margin:0 0 12px 0;">Login Verification OTP</h2>
            <p>Team: <strong>${team.teamName}</strong> (${regId})</p>
            <p>Use the verification code below to access your team dashboard:</p>
            <div style="font-size:28px; font-weight:700; letter-spacing:6px; color:#00f0ff; background:#091738; padding:14px 20px; border-radius:8px; display:inline-block;">
              ${otpCode}
            </div>
            <p style="color:#9eb8d9; margin-top:16px;">This code is valid for 10 minutes. Maximum 5 attempts allowed.</p>
          </div>
        `
      });

      const rejected = Array.isArray(info?.rejected) ? info.rejected : [];
      if (rejected.length > 0) {
        throw new Error(`Email rejected by SMTP server: ${rejected.join(", ")}`);
      }
    } catch (deliveryError) {
      await challengeRef.delete();
      throw new PortalError(
        "unavailable",
        `OTP email could not be delivered by the email provider: ${deliveryError.message}`
      );
    }

    return {
      ok: true,
      expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
      cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
      message: "Verification OTP sent to your registered email address."
    };
  }

  async function verifyLoginOtp(data) {
    const otpCode = cleanString(data?.otpCode, 12).replace(/\s+/g, "");
    if (!/^\d{6}$/.test(otpCode)) {
      throw new PortalError("invalid-argument", "Enter the 6-digit numeric OTP sent to your email.");
    }

    const { uid, regId, emailLower } = await resolveMatchingTeamByRegIdAndEmail(
      data?.registrationId,
      data?.email
    );

    const challengeRef = db.collection("otpChallenges").doc(uid);
    const nowMs = now();

    const verificationOutcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(challengeRef);
      if (!snap.exists) {
        return { status: "missing" };
      }

      const challenge = snap.data();
      if (
        challenge.registrationId !== regId ||
        challenge.emailLower !== emailLower
      ) {
        return { status: "mismatch-record" };
      }

      if (nowMs > challenge.expiresAtMs) {
        tx.delete(challengeRef);
        return { status: "expired" };
      }

      const attemptsLeft = Number(challenge.attemptsLeft || 0);
      if (attemptsLeft <= 0) {
        return { status: "locked" };
      }

      const isValid = verifyOtpHash(otpCode, challenge.salt, challenge.otpHash);
      if (!isValid) {
        const nextAttempts = attemptsLeft - 1;
        tx.update(challengeRef, {
          attemptsLeft: nextAttempts,
          updatedAt: FieldValue.serverTimestamp()
        });
        return { status: "invalid", attemptsLeft: nextAttempts };
      }

      tx.delete(challengeRef);
      return { status: "matched" };
    });

    if (verificationOutcome.status === "missing") {
      throw new PortalError(
        "failed-precondition",
        "No active OTP found. Click Send Verification OTP first."
      );
    }
    if (verificationOutcome.status === "mismatch-record") {
      throw new PortalError(
        "permission-denied",
        "OTP challenge does not match this Registration ID and email."
      );
    }
    if (verificationOutcome.status === "expired") {
      throw new PortalError(
        "deadline-exceeded",
        "OTP has expired. Please request a new OTP."
      );
    }
    if (verificationOutcome.status === "locked") {
      throw new PortalError(
        "resource-exhausted",
        "Maximum incorrect OTP attempts reached. Please request a new OTP."
      );
    }
    if (verificationOutcome.status === "invalid") {
      const rem = verificationOutcome.attemptsLeft;
      throw new PortalError(
        "permission-denied",
        rem > 0
          ? `Incorrect OTP. ${rem} attempt${rem === 1 ? "" : "s"} remaining.`
          : "Incorrect OTP. Maximum attempts reached; please request a new OTP."
      );
    }

    await auth.updateUser(uid, { emailVerified: true });
    await auth.setCustomUserClaims(uid, { teamRegId: regId });
    const customToken = await auth.createCustomToken(uid, { teamRegId: regId });

    return {
      ok: true,
      registrationId: regId,
      customToken
    };
  }

  async function verifyEntryPassPublic(queryOrData) {
    const token = cleanString(queryOrData?.token, 128);
    const regId = cleanString(queryOrData?.registrationId, 40).toUpperCase();

    if (!token) {
      throw new PortalError("invalid-argument", "Pass verification token is required.");
    }

    const snap = await db.collection("passVerifications").doc(token).get();
    if (!snap.exists) {
      return { valid: false, message: "Entry pass record not found." };
    }

    const record = snap.data();
    if (!record.valid || (regId && record.registrationId !== regId)) {
      return { valid: false, message: "Entry pass verification mismatch." };
    }

    // Strict privacy: NEVER include student names, emails, phone numbers, or storage paths.
    return {
      valid: true,
      registrationId: record.registrationId,
      teamName: record.teamName,
      schoolName: record.schoolName,
      registrationStatus: record.registrationStatus
    };
  }

  async function requestPasswordResetOtp(data) {
    const emailClean = cleanString(data?.email, 160);
    const emailLower = emailClean.toLowerCase();
    if (!isValidEmail(emailClean)) {
      throw new PortalError("invalid-argument", "Enter a valid Registered Team Login Email ID.");
    }

    const smtp = typeof readSmtpConfig === "function" ? readSmtpConfig() : null;
    if (!smtp || !smtp.host || !smtp.user || !smtp.pass || !smtp.from) {
      throw new PortalError(
        "failed-precondition",
        "Custom Email OTP service is not configured on this backend. Email could not be sent."
      );
    }

    const emailHash = sha256Hex(emailLower);
    const resetRef = db.collection("passwordResetOtps").doc(emailHash);
    const nowMs = now();

    // Enforce cooldown and hourly rate limit uniformly regardless of email match
    // so callers cannot enumerate whether an arbitrary email is registered.
    const teamQuery = await db
      .collection("teams")
      .where("teamLoginEmailLower", "==", emailLower)
      .limit(1)
      .get();

    const matchedTeamDoc = teamQuery.empty ? null : teamQuery.docs[0];
    const matchedTeam = matchedTeamDoc ? matchedTeamDoc.data() : null;
    const isActiveTeam = Boolean(
      matchedTeam &&
        matchedTeam.registrationStatus !== "Inactive" &&
        matchedTeam.registrationStatus !== "Cancelled"
    );

    const otpCode = crypto.randomInt(100000, 1000000).toString();
    const salt = crypto.randomBytes(16).toString("hex");
    const otpHash = hashOtp(otpCode, salt);

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(resetRef);
      let windowStartMs = nowMs;
      let hourlyCount = 0;

      if (snap.exists) {
        const existing = snap.data();
        if (existing.cooldownUntilMs && nowMs < existing.cooldownUntilMs) {
          const waitSec = Math.ceil((existing.cooldownUntilMs - nowMs) / 1000);
          throw new PortalError(
            "resource-exhausted",
            `Please wait ${waitSec}s before requesting another password reset OTP.`
          );
        }
        if (
          existing.windowStartMs &&
          nowMs - existing.windowStartMs < OTP_RATE_WINDOW_MS
        ) {
          windowStartMs = existing.windowStartMs;
          hourlyCount = Number(existing.hourlyCount || 0);
          if (hourlyCount >= OTP_MAX_PER_HOUR) {
            throw new PortalError(
              "resource-exhausted",
              "OTP request limit reached for this hour. Please try again later."
            );
          }
        }
      }

      tx.set(resetRef, {
        uid: isActiveTeam ? matchedTeamDoc.id : null,
        emailLower,
        activeAccount: isActiveTeam,
        otpHash: isActiveTeam ? otpHash : null,
        salt: isActiveTeam ? salt : null,
        otpConsumed: false,
        resetTokenHash: null,
        expiresAtMs: nowMs + OTP_EXPIRY_MS,
        attemptsLeft: OTP_MAX_ATTEMPTS,
        cooldownUntilMs: nowMs + OTP_COOLDOWN_MS,
        windowStartMs,
        hourlyCount: hourlyCount + 1,
        updatedAt: FieldValue.serverTimestamp()
      });
    });

    if (isActiveTeam) {
      try {
        const transporter = createMailer(smtp);
        const info = await transporter.sendMail({
          from: smtp.from,
          to: emailClean,
          subject: `Vishawayantar - IRC — Password Reset OTP - Team ${matchedTeam.teamName}`,
          text: [
            `Hello ${matchedTeam.teamName},`,
            "",
            "We received a password reset request for your Vishawayantar - IRC (VS Tech Horizon) team account.",
            "",
            `Your single-use verification OTP is: ${otpCode}`,
            "",
            "This OTP expires in 10 minutes and can be used once.",
            "If you did not request a password reset, you can safely ignore this email."
          ].join("\n"),
          html: `
            <div style="font-family: Arial, sans-serif; background:#030816; color:#eaf6ff; padding:24px; border-radius:12px;">
              <p style="margin:0 0 6px 0; font-size:11px; letter-spacing:2px; text-transform:uppercase; color:#9eb8d9;">VS Tech Horizon</p>
              <h1 style="color:#00f0ff; font-size:22px; margin:0 0 6px 0;">Vishawayantar - IRC</h1>
              <h2 style="color:#eaf6ff; font-size:16px; margin:0 0 12px 0;">Password Reset Verification</h2>
              <p>Team: <strong>${matchedTeam.teamName}</strong> (${matchedTeam.registrationId})</p>
              <p>Enter this single-use 6-digit OTP to verify your password reset request:</p>
              <div style="font-size:28px; font-weight:700; letter-spacing:6px; color:#00f0ff; background:#091738; padding:14px 20px; border-radius:8px; display:inline-block;">
                ${otpCode}
              </div>
              <p style="color:#9eb8d9; margin-top:16px;">Expires in 10 minutes. Maximum 5 attempts allowed.</p>
            </div>
          `
        });

        const rejected = Array.isArray(info?.rejected) ? info.rejected : [];
        if (rejected.length > 0) {
          throw new Error(`SMTP rejected recipient: ${rejected.join(", ")}`);
        }
      } catch (err) {
        await resetRef.delete();
        throw new PortalError(
          "unavailable",
          `Unable to deliver password reset OTP email: ${err.message}`
        );
      }
    }

    return {
      ok: true,
      expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
      cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
      message:
        "If an active team account is registered with this Email ID, a 6-digit password reset OTP has been sent (valid 10 minutes)."
    };
  }

  async function verifyPasswordResetOtp(data) {
    const emailClean = cleanString(data?.email, 160);
    const emailLower = emailClean.toLowerCase();
    const otpCode = cleanString(data?.otpCode, 12).replace(/\s+/g, "");

    if (!isValidEmail(emailClean)) {
      throw new PortalError("invalid-argument", "Enter your Registered Team Login Email ID.");
    }
    if (!/^\d{6}$/.test(otpCode)) {
      throw new PortalError("invalid-argument", "Enter the 6-digit numeric OTP.");
    }

    const emailHash = sha256Hex(emailLower);
    const resetRef = db.collection("passwordResetOtps").doc(emailHash);
    const nowMs = now();
    const singleUseResetToken = crypto.randomBytes(24).toString("hex");

    const outcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(resetRef);
      if (!snap.exists) {
        return { status: "missing" };
      }

      const challenge = snap.data();
      if (challenge.otpConsumed) {
        return { status: "used" };
      }
      if (!challenge.activeAccount || !challenge.uid || !challenge.otpHash || !challenge.salt) {
        return { status: "invalid", attemptsLeft: 0 };
      }
      if (nowMs > challenge.expiresAtMs) {
        tx.delete(resetRef);
        return { status: "expired" };
      }

      const attemptsLeft = Number(challenge.attemptsLeft || 0);
      if (attemptsLeft <= 0) {
        return { status: "locked" };
      }

      const isValid = verifyOtpHash(otpCode, challenge.salt, challenge.otpHash);
      if (!isValid) {
        const nextAttempts = attemptsLeft - 1;
        tx.update(resetRef, {
          attemptsLeft: nextAttempts,
          updatedAt: FieldValue.serverTimestamp()
        });
        return { status: "invalid", attemptsLeft: nextAttempts };
      }

      // Single-use OTP: invalidate otpHash immediately and issue a short-lived hashed resetToken.
      tx.update(resetRef, {
        otpHash: null,
        otpConsumed: true,
        resetTokenHash: hashOtp(singleUseResetToken, challenge.salt),
        expiresAtMs: nowMs + OTP_EXPIRY_MS,
        updatedAt: FieldValue.serverTimestamp()
      });

      return { status: "verified" };
    });

    if (outcome.status === "missing") {
      throw new PortalError(
        "failed-precondition",
        "No active password reset OTP found. Please request an OTP first."
      );
    }
    if (outcome.status === "used") {
      throw new PortalError(
        "failed-precondition",
        "This OTP has already been used. Please request a new OTP."
      );
    }
    if (outcome.status === "expired") {
      throw new PortalError("deadline-exceeded", "OTP has expired. Please request a new OTP.");
    }
    if (outcome.status === "locked") {
      throw new PortalError(
        "resource-exhausted",
        "Maximum incorrect OTP attempts reached. Please request a new OTP."
      );
    }
    if (outcome.status === "invalid") {
      const rem = outcome.attemptsLeft;
      throw new PortalError(
        "permission-denied",
        rem > 0
          ? `Incorrect OTP. ${rem} attempt${rem === 1 ? "" : "s"} remaining.`
          : "Incorrect OTP. Maximum attempts reached; please request a new OTP."
      );
    }

    return {
      ok: true,
      resetToken: singleUseResetToken,
      message: "OTP verified. Enter your new team password below."
    };
  }

  async function completePasswordResetWithOtp(data) {
    const emailClean = cleanString(data?.email, 160);
    const emailLower = emailClean.toLowerCase();
    const resetToken = cleanString(data?.resetToken, 128);
    const newPassword = typeof data?.newPassword === "string" ? data.newPassword : "";
    const confirmNewPassword =
      typeof data?.confirmNewPassword === "string" ? data.confirmNewPassword : newPassword;

    if (!isValidEmail(emailClean) || !resetToken) {
      throw new PortalError(
        "permission-denied",
        "Verified OTP session is required before resetting password."
      );
    }
    if (newPassword.length < 8) {
      throw new PortalError(
        "invalid-argument",
        "New password must be at least 8 characters long."
      );
    }
    if (newPassword !== confirmNewPassword) {
      throw new PortalError("invalid-argument", "Confirm New Password must match New Password.");
    }

    const emailHash = sha256Hex(emailLower);
    const resetRef = db.collection("passwordResetOtps").doc(emailHash);
    const nowMs = now();

    const outcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(resetRef);
      if (!snap.exists) {
        return { status: "missing" };
      }

      const challenge = snap.data();
      if (!challenge.otpConsumed || !challenge.resetTokenHash || !challenge.salt || !challenge.uid) {
        return { status: "unverified" };
      }
      if (nowMs > challenge.expiresAtMs) {
        tx.delete(resetRef);
        return { status: "expired" };
      }

      const isTokenValid = verifyOtpHash(resetToken, challenge.salt, challenge.resetTokenHash);
      if (!isTokenValid) {
        return { status: "invalid" };
      }

      // Single-use reset completion: remove challenge record immediately.
      tx.delete(resetRef);
      return { status: "ready", uid: challenge.uid };
    });

    if (outcome.status === "expired") {
      throw new PortalError(
        "deadline-exceeded",
        "Verification session expired. Please request a new OTP."
      );
    }
    if (outcome.status !== "ready" || !outcome.uid) {
      throw new PortalError(
        "permission-denied",
        "OTP verification is required before changing password."
      );
    }

    await auth.updateUser(outcome.uid, { password: newPassword });

    return {
      ok: true,
      message: "Password Reset Successful! Redirecting to Participant Login..."
    };
  }

  return {
    prepareTeamRegistration,
    finalizeTeamRegistration,
    rollbackDraftRegistration,
    requestLoginOtp,
    verifyLoginOtp,
    verifyEntryPassPublic,
    requestPasswordResetOtp,
    verifyPasswordResetOtp,
    completePasswordResetWithOtp
  };
}

module.exports = {
  PortalError,
  MAX_FILE_BYTES,
  OTP_EXPIRY_MS,
  OTP_COOLDOWN_MS,
  OTP_MAX_PER_HOUR,
  OTP_MAX_ATTEMPTS,
  getGradePrefix,
  formatGradeRegistrationId,
  validateRegistrationPayload,
  hashOtp,
  verifyOtpHash,
  assertValidStoragePath,
  createPortalHandlers
};
