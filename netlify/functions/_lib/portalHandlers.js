const crypto = require("node:crypto");
const {
  reserveEmailSlot,
  markQuotaOrReleaseSlot,
  dispatchOrQueueConfirmationEmail,
  drainConfirmationOutbox
} = require("./emailQueue");
const { buildXlsxWorkbookBuffer } = require("./xlsxBuilder");

const DEFAULT_MAX_TEAMS_CAP = 1000;
const DRAFT_LOCK_WINDOW_MS = 20 * 1000;
const STALE_DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const GRADE_SEQUENCE_START = 10071;
const LOGIN_RATE_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_PASSPORT_TYPES = new Set(["image/jpeg", "image/jpg", "image/png"]);
const ALLOWED_SCHOOL_ID_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "application/pdf"
]);
const ALLOWED_PASSPORT_FORMATS = new Set(["jpg", "jpeg", "png"]);
const ALLOWED_SCHOOL_ID_FORMATS = new Set(["jpg", "jpeg", "png", "pdf"]);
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

function normalizeTeamName(name) {
  return cleanString(name, 120).replace(/\s+/g, " ").toLowerCase();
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

function hashOtp(otpCode, saltHex) {
  return crypto.scryptSync(otpCode, saltHex, 64).toString("hex");
}

function verifyOtpHash(otpCode, saltHex, storedHashHex) {
  const candidate = Buffer.from(hashOtp(otpCode, saltHex), "hex");
  const expected = Buffer.from(storedHashHex, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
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
    fileSize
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

const DUPLICATE_TEAM_NAME_MESSAGE =
  "This Team Name is already registered by another team. Please choose a different Team Name.";

function getTeamNameDocId(teamNameNormalized) {
  return sha256Hex(`teamname:${String(teamNameNormalized || "").trim()}`);
}

function validateRegistrationPayload(data) {
  const schoolName = cleanString(data?.schoolName, 180);
  const schoolBoardRaw = cleanString(data?.schoolBoard, 80);
  const schoolBoardSelection = cleanString(data?.schoolBoardSelection, 40).toUpperCase();
  const explicitTeamLoginEmail = cleanString(data?.teamLoginEmail, 160);
  const password = typeof data?.password === "string" ? data.password : "";
  const confirmPassword =
    typeof data?.confirmPassword === "string" ? data.confirmPassword : password;
  const teamName = cleanString(data?.teamName, 120).replace(/\s+/g, " ");

  if (schoolName.length < 2) {
    throw new PortalError("invalid-argument", "School Name is required.");
  }
  if (schoolBoardSelection && !ALLOWED_BOARDS.has(schoolBoardSelection)) {
    throw new PortalError("invalid-argument", "School Board selection is invalid.");
  }
  if (schoolBoardRaw.length < 2) {
    throw new PortalError("invalid-argument", "School Board is required.");
  }
  if (explicitTeamLoginEmail && !isValidEmail(explicitTeamLoginEmail)) {
    throw new PortalError("invalid-argument", "Valid Team Email ID is required.");
  }
  if (password.length < 8) {
    throw new PortalError(
      "invalid-argument",
      "Team password must be at least 8 characters long."
    );
  }
  if (confirmPassword !== password) {
    throw new PortalError("invalid-argument", "Confirm Password must match Password.");
  }
  if (teamName.length < 2) {
    throw new PortalError("invalid-argument", "Team Name (Username) is required.");
  }

  const rawStudents = Array.isArray(data?.students) ? data.students : [];
  if (rawStudents.length < 1) {
    throw new PortalError("invalid-argument", "Student 1 (Team Leader) details are required.");
  }
  if (rawStudents.length > 4) {
    throw new PortalError("invalid-argument", "Maximum 4 students are allowed per team.");
  }

  const students = [];
  for (let idx = 1; idx <= 4; idx += 1) {
    const rawSlot =
      rawStudents.find((item) => Number(item?.slot || item?.studentIndex) === idx) ??
      rawStudents[idx - 1];
    const validated = validateStudentSlot(rawSlot, idx);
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

  const leaderEmail = students[0].emailId;
  const resolvedAuthEmail = explicitTeamLoginEmail || leaderEmail;
  const studentCount = students.filter((s) => !s.empty).length;
  const registrationType = studentCount === 1 ? "individual" : "team";

  return {
    schoolName,
    schoolBoard: schoolBoardRaw,
    teamLoginEmail: resolvedAuthEmail,
    teamLoginEmailLower: resolvedAuthEmail.toLowerCase(),
    leaderEmail,
    leaderEmailLower: leaderEmail.toLowerCase(),
    password,
    teamName,
    teamNameNormalized: normalizeTeamName(teamName),
    studentCount,
    registrationType,
    registrationTypeLabel: registrationType === "individual" ? "Individual" : "Team",
    students
  };
}

function formatGradeRegistrationId(prefix, seqNumber) {
  return `${prefix}${Number(seqNumber)}`;
}

function assertValidCloudinaryPublicId(publicId, uid, slotIndex, kind) {
  const expectedPrefix = `irc-2026/teams/${uid}/student-${slotIndex}/${kind}/`;
  if (
    typeof publicId !== "string" ||
    !publicId.startsWith(expectedPrefix) ||
    publicId.includes("..")
  ) {
    throw new PortalError(
      "permission-denied",
      `Invalid private upload identifier for Student ${slotIndex} (${kind}).`
    );
  }
}

function createNetlifyPortalHandlers({
  db,
  auth,
  FieldValue,
  cloudinary,
  cloudinaryConfig,
  sendEmail,
  brevoConfig,
  resendConfig,
  verifyFirebasePassword,
  razorpayConfig,
  fetchImpl = globalThis.fetch,
  now = () => Date.now()
}) {
  const emailConfig = brevoConfig || resendConfig;

  async function findTeamByEmailLower(emailLower) {
    const byLeader = await db
      .collection("teams")
      .where("leaderEmailLower", "==", emailLower)
      .limit(1)
      .get();
    if (!byLeader.empty) return byLeader.docs[0];

    // Fallback for legacy teams created with a separate teamLoginEmailLower
    const byCommon = await db
      .collection("teams")
      .where("teamLoginEmailLower", "==", emailLower)
      .limit(1)
      .get();
    return byCommon.empty ? null : byCommon.docs[0];
  }

  async function findExistingTeamByNormalizedName(teamNameNormalized) {
    const cleanNorm = normalizeTeamName(teamNameNormalized);
    if (!cleanNorm) return null;

    const teamsCol = db.collection("teams");
    const byNorm = await teamsCol
      .where("teamNameNormalized", "==", cleanNorm)
      .limit(1)
      .get();
    if (!byNorm.empty) return byNorm.docs[0];

    // Fallback for any legacy records without teamNameNormalized stored
    if (typeof teamsCol.get === "function") {
      const allSnap = await teamsCol.get();
      for (const d of allSnap.docs || []) {
        const rec = d.data() || {};
        if (normalizeTeamName(rec.teamName) === cleanNorm) {
          return d;
        }
      }
    }
    return null;
  }

  async function checkTeamNameAvailability(teamNameRaw = "") {
    const teamNameClean = cleanString(teamNameRaw, 120).replace(/\s+/g, " ");
    const teamNameNorm = normalizeTeamName(teamNameClean);
    if (!teamNameNorm || teamNameNorm.length < 2) {
      return { ok: true, available: true, normalized: teamNameNorm, message: "" };
    }

    const existingTeamDoc = await findExistingTeamByNormalizedName(teamNameNorm);
    if (existingTeamDoc) {
      return {
        ok: true,
        available: false,
        normalized: teamNameNorm,
        message: DUPLICATE_TEAM_NAME_MESSAGE
      };
    }

    const teamNameRef = db.collection("teamNames").doc(getTeamNameDocId(teamNameNorm));
    const lockSnap = await teamNameRef.get();
    if (lockSnap.exists) {
      const lock = lockSnap.data() || {};
      const nowMs = now();
      const isCommitted = lock.status === "committed";
      const isActiveReservation =
        lock.status === "reserved" && lock.lockedUntilMs && nowMs < Number(lock.lockedUntilMs);
      if (isCommitted || isActiveReservation) {
        return {
          ok: true,
          available: false,
          normalized: teamNameNorm,
          message: DUPLICATE_TEAM_NAME_MESSAGE
        };
      }
    }

    return { ok: true, available: true, normalized: teamNameNorm, message: "" };
  }

  async function findOrCreateTeamAuthUser(email, displayName, password) {
    try {
      const existing = await auth.getUserByEmail(email);
      const existingTeamSnap = await db.collection("teams").doc(existing.uid).get();
      if (existingTeamSnap.exists) {
        throw new PortalError(
          "already-exists",
          "This Team Login Email ID is already registered. Please use Participant Login."
        );
      }
      await auth.updateUser(existing.uid, { password, displayName });
      return { userRecord: existing, createdNewAuthUser: false };
    } catch (err) {
      if (err instanceof PortalError) throw err;
      if (err?.code === "auth/user-not-found") {
        const userRecord = await auth.createUser({
          email,
          password,
          displayName,
          emailVerified: false
        });
        return { userRecord, createdNewAuthUser: true };
      }
      throw err;
    }
  }

  async function assertRegistrationAccepting(dbClientOrTx = db) {
    const statusRef = db.collection("systemConfig").doc("portalStatus");
    const snap =
      typeof dbClientOrTx.get === "function" && dbClientOrTx !== db
        ? await dbClientOrTx.get(statusRef)
        : await statusRef.get();

    const cfg = snap.exists
      ? snap.data()
      : { registrationOpen: true, maxTeamsCap: DEFAULT_MAX_TEAMS_CAP, totalTeams: 0, pauseReason: "" };
    const currentTime = now();

    if (cfg.registrationOpen === false) {
      throw new PortalError(
        "unavailable",
        cfg.pauseReason || "Registrations are temporarily paused. Please check back shortly."
      );
    }
    if (Number(cfg.registrationOpensAtMs || 0) > currentTime) {
      throw new PortalError("unavailable", "Registration has not opened yet.");
    }
    if (Number(cfg.registrationClosesAtMs || 0) > 0 && currentTime >= Number(cfg.registrationClosesAtMs)) {
      throw new PortalError("unavailable", "The registration deadline has passed.");
    }

    const totalTeams = Number(cfg.totalTeams || 0);
    const maxCap = Number(cfg.maxTeamsCap || DEFAULT_MAX_TEAMS_CAP);
    if (totalTeams >= maxCap) {
      throw new PortalError(
        "resource-exhausted",
        `Maximum team capacity (${maxCap} teams) has been reached. Registrations are closed.`
      );
    }

    return {
      statusRef,
      registrationOpen: cfg.registrationOpen !== false,
      maxTeamsCap: maxCap,
      totalTeams,
      pauseReason: cfg.pauseReason || ""
    };
  }

  async function getPortalStatus() {
    const statusSnap = await db.collection("systemConfig").doc("portalStatus").get();
    const cfg = statusSnap.exists ? statusSnap.data() : {};
    const totalTeams = Number(cfg.totalTeams || 0);
    const maxTeamsCap = Number(cfg.maxTeamsCap || DEFAULT_MAX_TEAMS_CAP);
    const currentTime = now();
    const beforeOpening = Number(cfg.registrationOpensAtMs || 0) > currentTime;
    const afterDeadline = Number(cfg.registrationClosesAtMs || 0) > 0 &&
      currentTime >= Number(cfg.registrationClosesAtMs);
    const registrationOpen =
      cfg.registrationOpen !== false &&
      totalTeams < maxTeamsCap &&
      !beforeOpening &&
      !afterDeadline;
    const baseAmountPaise = Number(cfg.registrationFeePaise || razorpayConfig?.baseAmountPaise || 500000);
    const gatewayFeePaise = Math.round(baseAmountPaise * 0.02);
    const gstPaise = Math.round(gatewayFeePaise * 0.18);
    return {
      ok: true,
      registrationOpen,
      totalTeams,
      maxTeamsCap,
      pauseReason: cfg.pauseReason || "",
      registrationOpensAtIso: cfg.registrationOpensAtIso || "",
      registrationClosesAtIso: cfg.registrationClosesAtIso || "",
      competitionTitle: cfg.competitionTitle || "Vishawayantar - IRC 2026",
      competitionDescription: cfg.competitionDescription || "",
      competitionStartsAtIso: cfg.competitionStartsAtIso || "",
      competitionEndsAtIso: cfg.competitionEndsAtIso || "",
      registrationFeePaise: baseAmountPaise,
      gatewayFeePaise,
      gstPaise,
      chargeAmountPaise: baseAmountPaise + gatewayFeePaise + gstPaise
    };
  }

  async function setPortalStatus({ registrationOpen, pauseReason = "", maxTeamsCap } = {}) {
    const statusRef = db.collection("systemConfig").doc("portalStatus");
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(statusRef);
      const cur = snap.exists ? snap.data() : {};
      const next = {
        registrationOpen:
          typeof registrationOpen === "boolean"
            ? registrationOpen
            : cur.registrationOpen !== false,
        pauseReason: cleanString(pauseReason, 240),
        maxTeamsCap:
          Number.isFinite(Number(maxTeamsCap)) && Number(maxTeamsCap) > 0
            ? Number(maxTeamsCap)
            : Number(cur.maxTeamsCap || DEFAULT_MAX_TEAMS_CAP),
        totalTeams: Number(cur.totalTeams || 0),
        updatedAtMs: now(),
        updatedAt: FieldValue.serverTimestamp()
      };
      tx.set(statusRef, { ...cur, ...next });
      return next;
    });
    return { ok: true, ...result };
  }

  function parseAdminDate(value, label) {
    const clean = cleanString(value, 40);
    if (!clean) return { iso: "", ms: 0 };
    const parsedMs = Date.parse(clean);
    if (!Number.isFinite(parsedMs)) {
      throw new PortalError("invalid-argument", `${label} must be a valid date and time.`);
    }
    return { iso: new Date(parsedMs).toISOString(), ms: parsedMs };
  }

  async function updateAdminSettings(data = {}, contextAuth) {
    assertAdminAuthorized(contextAuth);
    const opens = parseAdminDate(data.registrationOpensAtIso, "Registration opening time");
    const closes = parseAdminDate(data.registrationClosesAtIso, "Registration deadline");
    const competitionStarts = parseAdminDate(data.competitionStartsAtIso, "Competition start time");
    const competitionEnds = parseAdminDate(data.competitionEndsAtIso, "Competition end time");
    if (opens.ms && closes.ms && closes.ms <= opens.ms) {
      throw new PortalError("invalid-argument", "Registration deadline must be after registration opening.");
    }
    if (competitionStarts.ms && competitionEnds.ms && competitionEnds.ms <= competitionStarts.ms) {
      throw new PortalError("invalid-argument", "Competition end time must be after its start.");
    }

    const feeRupees = Number(data.registrationFeeRupees);
    if (!Number.isFinite(feeRupees) || feeRupees < 1 || feeRupees > 1000000) {
      throw new PortalError("invalid-argument", "Registration fee must be between ₹1 and ₹10,00,000.");
    }
    const maxTeamsCap = Number(data.maxTeamsCap);
    if (!Number.isSafeInteger(maxTeamsCap) || maxTeamsCap < 1 || maxTeamsCap > 1000000) {
      throw new PortalError("invalid-argument", "Team capacity must be between 1 and 1,000,000.");
    }
    if (typeof data.registrationOpen !== "boolean") {
      throw new PortalError("invalid-argument", "Registration status must be provided.");
    }

    const settings = {
      registrationOpen: data.registrationOpen,
      pauseReason: cleanString(data.pauseReason, 240),
      maxTeamsCap,
      registrationOpensAtIso: opens.iso,
      registrationOpensAtMs: opens.ms,
      registrationClosesAtIso: closes.iso,
      registrationClosesAtMs: closes.ms,
      competitionTitle: cleanString(data.competitionTitle, 120),
      competitionDescription: cleanString(data.competitionDescription, 2000),
      competitionStartsAtIso: competitionStarts.iso,
      competitionEndsAtIso: competitionEnds.iso,
      registrationFeePaise: Math.round(feeRupees * 100),
      updatedByUid: contextAuth.uid,
      updatedAtMs: now(),
      updatedAt: FieldValue.serverTimestamp()
    };
    if (!settings.competitionTitle) {
      throw new PortalError("invalid-argument", "Competition title is required.");
    }

    const statusRef = db.collection("systemConfig").doc("portalStatus");
    await db.runTransaction(async (tx) => {
      const statusSnap = await tx.get(statusRef);
      const current = statusSnap.exists ? statusSnap.data() : {};
      tx.set(statusRef, { ...current, ...settings });
    });
    await recordAdminAudit(contextAuth, "settings.updated", "portalStatus", {
      registrationOpen: settings.registrationOpen,
      maxTeamsCap: settings.maxTeamsCap,
      registrationFeePaise: settings.registrationFeePaise,
      competitionTitle: settings.competitionTitle
    });
    return { ok: true, settings: { ...settings, updatedAt: undefined } };
  }

  async function getAdminSettings(contextAuth) {
    assertAdminAuthorized(contextAuth);
    const [status, settingsSnap] = await Promise.all([
      getPortalStatus(),
      db.collection("systemConfig").doc("portalStatus").get()
    ]);
    const settings = settingsSnap.exists ? settingsSnap.data() : {};
    return {
      ...status,
      effectiveRegistrationOpen: status.registrationOpen,
      registrationOpen: settings.registrationOpen !== false
    };
  }

  async function prepareTeamRegistration(data) {
    if (!cloudinaryConfig || !cloudinaryConfig.configured) {
      throw new PortalError(
        "failed-precondition",
        "Document upload service is currently unavailable. Please contact support."
      );
    }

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

    const [, existingTeamDoc, existingByTeamName] = await Promise.all([
      assertRegistrationAccepting(db),
      findTeamByEmailLower(teamLoginEmailLower),
      findExistingTeamByNormalizedName(validated.teamNameNormalized)
    ]);

    if (existingTeamDoc) {
      throw new PortalError(
        "already-exists",
        "A team is already registered with this Team Leader Email ID. Please use Participant Login or Forgot Password."
      );
    }

    if (existingByTeamName) {
      throw new PortalError("already-exists", DUPLICATE_TEAM_NAME_MESSAGE);
    }

    const { userRecord, createdNewAuthUser } = await findOrCreateTeamAuthUser(
      teamLoginEmail,
      validated.teamName,
      validated.password
    );
    const uid = userRecord.uid;
    const attemptId = crypto.randomBytes(8).toString("hex");
    const nowMs = now();

    const timestampSec = Math.floor(nowMs / 1000);
    const uploadGrants = [];
    for (const st of validated.students) {
      if (st.empty) continue;
      uploadGrants.push(
        cloudinary.createSignedUploadGrant({
          cloudName: cloudinaryConfig.cloudName,
          apiKey: cloudinaryConfig.apiKey,
          apiSecret: cloudinaryConfig.apiSecret,
          uid,
          slotIndex: st.slot,
          kind: "passport",
          isPdf: false,
          timestampSec
        })
      );
      const isSchoolIdPdf = st.schoolIdPhoto.fileType === "application/pdf";
      uploadGrants.push(
        cloudinary.createSignedUploadGrant({
          cloudName: cloudinaryConfig.cloudName,
          apiKey: cloudinaryConfig.apiKey,
          apiSecret: cloudinaryConfig.apiSecret,
          uid,
          slotIndex: st.slot,
          kind: "school-id",
          isPdf: isSchoolIdPdf,
          timestampSec
        })
      );
    }

    const teamNameKey = getTeamNameDocId(validated.teamNameNormalized);
    const teamNameRef = db.collection("teamNames").doc(teamNameKey);

    await db.runTransaction(async (tx) => {
      const existingTeamSnap = await tx.get(db.collection("teams").doc(uid));
      if (existingTeamSnap.exists) {
        throw new PortalError(
          "already-exists",
          "This account already has a finalized team registration."
        );
      }

      const draftRef = db.collection("draftRegistrations").doc(uid);
      const existingDraftSnap = await tx.get(draftRef);
      if (existingDraftSnap.exists) {
        const draft = existingDraftSnap.data();
        if (draft?.lockedUntilMs && nowMs < draft.lockedUntilMs) {
          throw new PortalError(
            "already-exists",
            "A registration upload attempt for this email is already in progress. Please wait a few seconds before retrying."
          );
        }
      }

      const teamNameSnap = await tx.get(teamNameRef);
      if (teamNameSnap.exists) {
        const lock = teamNameSnap.data() || {};
        if (lock.status === "committed") {
          throw new PortalError("already-exists", DUPLICATE_TEAM_NAME_MESSAGE);
        }
        if (
          lock.status === "reserved" &&
          lock.uid !== uid &&
          lock.lockedUntilMs &&
          nowMs < Number(lock.lockedUntilMs)
        ) {
          throw new PortalError("already-exists", DUPLICATE_TEAM_NAME_MESSAGE);
        }
      }

      const prevReservedKey = existingDraftSnap.exists
        ? existingDraftSnap.data()?.reservedTeamNameKey || ""
        : "";
      if (prevReservedKey && prevReservedKey !== teamNameKey) {
        const prevRef = db.collection("teamNames").doc(prevReservedKey);
        const prevSnap = await tx.get(prevRef);
        if (prevSnap.exists && prevSnap.data()?.status === "reserved" && prevSnap.data()?.uid === uid) {
          tx.delete(prevRef);
        }
      }

      tx.set(teamNameRef, {
        uid,
        ownerUid: uid,
        teamName: validated.teamName,
        teamNameNormalized: validated.teamNameNormalized,
        status: "reserved",
        lockedUntilMs: nowMs + DRAFT_LOCK_WINDOW_MS,
        updatedAtMs: nowMs,
        updatedAt: FieldValue.serverTimestamp()
      });

      tx.set(draftRef, {
        uid,
        activeAttemptId: attemptId,
        reservedTeamNameKey: teamNameKey,
        createdNewAuthUser:
          existingDraftSnap.exists && existingDraftSnap.data()?.createdNewAuthUser
            ? true
            : createdNewAuthUser,
        lockedUntilMs: nowMs + DRAFT_LOCK_WINDOW_MS,
        updatedAtMs: nowMs,
        createdAt: FieldValue.serverTimestamp()
      });

      tx.set(db.collection("draftAttempts").doc(`${uid}_${attemptId}`), {
        uid,
        attemptId,
        gradePrefix,
        reservedTeamNameKey: teamNameKey,
        createdNewAuthUser:
          existingDraftSnap.exists && existingDraftSnap.data()?.createdNewAuthUser
            ? true
            : createdNewAuthUser,
        teamLoginEmail,
        teamLoginEmailLower,
        leaderEmail,
        leaderEmailLower,
        teamName: validated.teamName,
        schoolName: validated.schoolName,
        schoolBoard: validated.schoolBoard,
        studentCount: validated.studentCount,
        registrationType: validated.registrationType,
        registrationTypeLabel: validated.registrationTypeLabel,
        students: validated.students,
        expectedPublicIds: uploadGrants.map((g) => ({
          slot: g.slot,
          kind: g.kind,
          fullPublicId: g.fullPublicId,
          resourceType: g.resourceType
        })),
        updatedAtMs: nowMs,
        createdAt: FieldValue.serverTimestamp()
      });
    });

    const customToken = await auth.createCustomToken(uid, {
      teamRegDraft: attemptId
    });

    return {
      ok: true,
      uid,
      attemptId,
      customToken,
      uploadGrants
    };
  }

  async function verifyCloudinaryAsset(uploadRef, uid, slotIndex, kind, draftStudentMeta, expectedGrant) {
    const publicId = cleanString(uploadRef?.publicId, 320);
    const resourceType = cleanString(uploadRef?.resourceType || expectedGrant?.resourceType || "image", 20);
    assertValidCloudinaryPublicId(publicId, uid, slotIndex, kind);

    if (expectedGrant && publicId !== expectedGrant.fullPublicId) {
      throw new PortalError(
        "permission-denied",
        `Uploaded asset identifier does not match signed grant for Student ${slotIndex} (${kind}).`
      );
    }

    let remote;
    try {
      remote = await cloudinary.verifyUploadedAsset(cloudinaryConfig, {
        fullPublicId: publicId,
        resourceType
      });
    } catch (err) {
      if (err?.code === "CLOUDINARY_QUOTA_EXCEEDED") {
        throw new PortalError("resource-exhausted", err.message, { quotaService: "cloudinary" });
      }
      throw err;
    }

    if (!remote.exists) {
      throw new PortalError(
        "failed-precondition",
        `Uploaded file missing in private Cloudinary storage for Student ${slotIndex} (${kind}).`
      );
    }

    if (remote.deliveryType !== "authenticated") {
      throw new PortalError(
        "permission-denied",
        `Private delivery type required for Student ${slotIndex} (${kind}).`
      );
    }

    if (!Number.isFinite(remote.bytes) || remote.bytes <= 0 || remote.bytes > MAX_FILE_BYTES) {
      throw new PortalError(
        "invalid-argument",
        `Uploaded file exceeds 5 MB limit for Student ${slotIndex} (${kind}).`
      );
    }

    const allowedFormats =
      kind === "passport" ? ALLOWED_PASSPORT_FORMATS : ALLOWED_SCHOOL_ID_FORMATS;
    const derivedFormat =
      remote.format ||
      (draftStudentMeta.fileType === "application/pdf" ? "pdf" : "jpg");
    if (!allowedFormats.has(derivedFormat)) {
      throw new PortalError(
        "invalid-argument",
        `Unsupported uploaded format (${derivedFormat}) for Student ${slotIndex} (${kind}).`
      );
    }

    return {
      provider: "cloudinary",
      deliveryType: "authenticated",
      resourceType: remote.resourceType || resourceType,
      publicId: remote.publicId,
      format: derivedFormat,
      version: remote.version,
      fileName: draftStudentMeta.fileName,
      fileType: draftStudentMeta.fileType,
      fileSize: remote.bytes,
      storageMode: "cloudinary-authenticated",
      uploadedAtMs: now()
    };
  }

  async function finalizeTeamRegistration(data, contextAuth) {
    if (!contextAuth?.uid) {
      throw new PortalError("unauthenticated", "Authentication required to finalize registration.");
    }
    const uid = contextAuth.uid;
    const attemptId = cleanString(data?.attemptId, 64);
    const uploadedFiles = Array.isArray(data?.uploadedFiles) ? data.uploadedFiles : [];

    if (!attemptId) {
      throw new PortalError("invalid-argument", "Upload attemptId is required to finalize.");
    }

    // Strict idempotency guard: if this exact attemptId was already finalized,
    // return the saved team details cleanly without duplicating IDs or emails.
    const existingTeamCheck = await db.collection("teams").doc(uid).get();
    if (existingTeamCheck.exists) {
      const existing = existingTeamCheck.data();
      if (existing?.attemptId === attemptId) {
        const confirmationRecipient = existing.leaderEmail || existing.teamLoginEmail;
        const existingPaymentConfig = await getEffectiveRazorpayConfig();
        const paymentConfig = getTeamPaymentConfig(existing, existingPaymentConfig);
        const emailResult = await dispatchOrQueueConfirmationEmail({
          db,
          sendEmail,
          brevoConfig: emailConfig,
          FieldValue,
          registrationId: existing.registrationId,
          toEmail: confirmationRecipient,
          teamName: existing.teamName,
          schoolName: existing.schoolName,
          grade: existing.category,
          paymentAmountPaise: paymentConfig.chargeAmountPaise,
          loginUrl: emailConfig?.portalLoginUrl,
          nowMs: now()
        });
        return {
          ok: true,
          idempotentRetry: true,
          registrationId: existing.registrationId,
          teamName: existing.teamName,
          leaderEmail: confirmationRecipient,
          grade: existing.category,
          registrationType: existing.registrationType || "team",
          registrationTypeLabel: existing.registrationTypeLabel || "Team",
          studentCount: Number(existing.studentCount || 1),
          registrationStatus: existing.registrationStatus,
          paymentStatus: existing.paymentStatus,
          createdAtIso: existing.createdAtIso,
          emailSent: emailResult.emailSent,
          emailQueued: emailResult.emailQueued,
          emailQuotaExceeded: emailResult.emailQuotaExceeded,
          emailStatusMessage: emailResult.message
        };
      }
      throw new PortalError("already-exists", "This team registration is already finalized.");
    }

    const attemptRef = db.collection("draftAttempts").doc(`${uid}_${attemptId}`);
    const attemptSnap = await attemptRef.get();
    if (!attemptSnap.exists) {
      throw new PortalError(
        "not-found",
        "Upload attempt session expired or was not found. Please submit again."
      );
    }

    const draft = attemptSnap.data();
    const grants = Array.isArray(draft.expectedPublicIds) ? draft.expectedPublicIds : [];

    // Pre-validate uploaded file metadata before firing parallel Cloudinary checks
    for (let idx = 1; idx <= 4; idx += 1) {
      const draftStudent = draft.students[idx - 1];
      if (!draftStudent || draftStudent.empty) continue;
      const uploadMatch = uploadedFiles.find((item) => Number(item?.slot) === idx);
      if (!uploadMatch?.passport?.publicId || !uploadMatch?.schoolId?.publicId) {
        throw new PortalError(
          "failed-precondition",
          `Student ${idx} uploaded document references are incomplete.`
        );
      }
    }

    // Concurrent verification of all student documents via Promise.all
    const verificationTasks = [];
    for (let idx = 1; idx <= 4; idx += 1) {
      const draftStudent = draft.students[idx - 1];
      if (!draftStudent || draftStudent.empty) {
        verificationTasks.push(
          Promise.resolve({
            slot: idx,
            role: `Member ${idx}`,
            empty: true,
            passportPhotoDocument: null,
            schoolIdDocument: null
          })
        );
        continue;
      }

      const uploadMatch = uploadedFiles.find((item) => Number(item?.slot) === idx);

      const expectedPassportGrant = grants.find((g) => g.slot === idx && g.kind === "passport");
      const expectedSchoolIdGrant = grants.find((g) => g.slot === idx && g.kind === "school-id");

      verificationTasks.push(
        Promise.all([
          verifyCloudinaryAsset(
            uploadMatch.passport,
            uid,
            idx,
            "passport",
            draftStudent.passportPhoto,
            expectedPassportGrant
          ),
          verifyCloudinaryAsset(
            uploadMatch.schoolId,
            uid,
            idx,
            "school-id",
            draftStudent.schoolIdPhoto,
            expectedSchoolIdGrant
          )
        ]).then(([passportPhotoDocument, schoolIdDocument]) => ({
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
        }))
      );
    }

    const finalStudents = await Promise.all(verificationTasks);
    const activeStudentCount = finalStudents.filter((s) => !s.empty).length;
    const registrationType =
      draft.registrationType === "individual" || activeStudentCount === 1
        ? "individual"
        : "team";
    const registrationTypeLabel = registrationType === "individual" ? "Individual" : "Team";

    const verificationToken = crypto.randomBytes(16).toString("hex");
    const createdAtIso = new Date(now()).toISOString();
    const registrationPaymentConfig = await getEffectiveRazorpayConfig();
    const leaderGrade = finalStudents[0]?.grade || "Not Specified";
    const gradePrefix = draft.gradePrefix || getGradePrefix(leaderGrade);
    const draftLockRef = db.collection("draftRegistrations").doc(uid);

    // Sequential Grade Registration ID allocated inside finalization transaction
    // only AFTER all private Cloudinary uploads verify cleanly (prevents abandoned seq gaps!).
    const txOutcome = await db.runTransaction(async (tx) => {
      const teamRef = db.collection("teams").doc(uid);
      const teamSnap = await tx.get(teamRef);

      if (teamSnap.exists) {
        const existing = teamSnap.data();
        if (existing?.attemptId === attemptId) {
          return { idempotentRetry: true, registrationId: existing.registrationId, existing };
        }
        throw new PortalError("already-exists", "This team registration is already finalized.");
      }

      const normalizedTeamName = normalizeTeamName(draft.teamName);
      const teamNameKey = draft.reservedTeamNameKey || getTeamNameDocId(normalizedTeamName);
      const teamNameRef = db.collection("teamNames").doc(teamNameKey);
      const teamNameSnap = await tx.get(teamNameRef);
      if (teamNameSnap.exists) {
        const lock = teamNameSnap.data() || {};
        if (lock.status === "committed" && lock.uid !== uid) {
          throw new PortalError("already-exists", DUPLICATE_TEAM_NAME_MESSAGE);
        }
      }

      const statusState = await assertRegistrationAccepting(tx);

      const counterRef = db.collection("counters").doc(`grade_${gradePrefix}`);
      const counterSnap = await tx.get(counterRef);
      const existingNextSeq = counterSnap.exists
        ? Number(counterSnap.data()?.nextSeq || GRADE_SEQUENCE_START)
        : GRADE_SEQUENCE_START;
      let nextSeq = Math.max(GRADE_SEQUENCE_START, existingNextSeq);
      let allocatedId = "";

      for (let probe = 0; probe < 25; probe += 1) {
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

      tx.set(statusState.statusRef, {
        registrationOpen: statusState.registrationOpen,
        maxTeamsCap: statusState.maxTeamsCap,
        totalTeams: statusState.totalTeams + 1,
        pauseReason: statusState.pauseReason,
        updatedAtMs: now(),
        updatedAt: FieldValue.serverTimestamp()
      });

      tx.set(teamRef, {
        uid,
        ownerUid: uid,
        attemptId,
        registrationId: allocatedId,
        gradePrefix,
        registrationType,
        registrationTypeLabel,
        studentCount: activeStudentCount,
        teamName: draft.teamName,
        teamNameNormalized: normalizeTeamName(draft.teamName),
        schoolName: draft.schoolName,
        schoolBoard: draft.schoolBoard,
        teamLoginEmail: draft.teamLoginEmail,
        teamLoginEmailLower: draft.teamLoginEmailLower,
        leaderEmail: draft.leaderEmail,
        leaderEmailLower: draft.leaderEmailLower,
        category: leaderGrade,
        gradeCategory: leaderGrade,
        registrationStatus: "Submitted",
        paymentStatus: "Pending",
        registrationFeePaise: registrationPaymentConfig.baseAmountPaise,
        gatewayFeePaise: registrationPaymentConfig.gatewayFeePaise,
        gstPaise: registrationPaymentConfig.gstPaise,
        totalPayablePaise: registrationPaymentConfig.chargeAmountPaise,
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

      tx.set(teamNameRef, {
        uid,
        ownerUid: uid,
        registrationId: allocatedId,
        teamName: draft.teamName,
        teamNameNormalized: normalizedTeamName,
        status: "committed",
        updatedAtMs: now(),
        updatedAt: FieldValue.serverTimestamp()
      });

      tx.set(db.collection("registrationIds").doc(allocatedId), {
        uid,
        ownerUid: uid,
        registrationId: allocatedId,
        createdAt: FieldValue.serverTimestamp()
      });

      tx.set(db.collection("passVerifications").doc(verificationToken), {
        uid,
        ownerUid: uid,
        registrationId: allocatedId,
        registrationType,
        studentCount: activeStudentCount,
        teamName: draft.teamName,
        schoolName: draft.schoolName,
        registrationStatus: "Submitted",
        paymentStatus: "Pending",
        valid: true,
        updatedAt: FieldValue.serverTimestamp()
      });

      tx.delete(attemptRef);
      tx.delete(draftLockRef);

      return { idempotentRetry: false, registrationId: allocatedId };
    });

    if (txOutcome.idempotentRetry && txOutcome.existing) {
      const ex = txOutcome.existing;
      return {
        ok: true,
        idempotentRetry: true,
        registrationId: ex.registrationId,
        teamName: ex.teamName,
        teamLoginEmail: ex.teamLoginEmail,
        grade: ex.category,
        registrationType: ex.registrationType || registrationType,
        registrationTypeLabel: ex.registrationTypeLabel || registrationTypeLabel,
        studentCount: Number(ex.studentCount || activeStudentCount),
        registrationStatus: ex.registrationStatus,
        paymentStatus: ex.paymentStatus,
        createdAtIso: ex.createdAtIso,
        emailSent: false,
        emailQueued: false,
        emailStatusMessage: "Registration already finalized."
      };
    }

    const allocatedId = txOutcome.registrationId;

    // Dispatch Confirmation Email strictly to Team Leader (Student 1) email via Brevo + Outbox Queue
    // alongside custom claim assignment so neither blocks the other.
    const confirmationRecipient = draft.leaderEmail || draft.teamLoginEmail;
    const [, emailResult] = await Promise.all([
      auth.setCustomUserClaims(uid, { teamRegId: allocatedId }),
      dispatchOrQueueConfirmationEmail({
        db,
        sendEmail,
        brevoConfig: emailConfig,
        FieldValue,
        registrationId: allocatedId,
        toEmail: confirmationRecipient,
        teamName: draft.teamName,
        schoolName: draft.schoolName,
        grade: leaderGrade,
        paymentAmountPaise: registrationPaymentConfig.chargeAmountPaise,
        loginUrl: emailConfig?.portalLoginUrl,
        nowMs: now()
      })
    ]);

    return {
      ok: true,
      registrationId: allocatedId,
      teamName: draft.teamName,
      leaderEmail: confirmationRecipient,
      grade: leaderGrade,
      registrationType,
      registrationTypeLabel,
      studentCount: activeStudentCount,
      registrationStatus: "Submitted",
      paymentStatus: "Pending",
      createdAtIso,
      emailSent: Boolean(emailResult?.emailSent),
      emailQueued: Boolean(emailResult?.emailQueued),
      emailQuotaExceeded: Boolean(emailResult?.emailQuotaExceeded),
      emailStatusMessage: emailResult?.message
    };
  }

  async function rollbackRegistration(data, contextAuth) {
    if (!contextAuth?.uid) {
      throw new PortalError("unauthenticated", "Authentication required to roll back draft.");
    }
    const uid = contextAuth.uid;
    const attemptId = cleanString(data?.attemptId, 64);
    const teamSnap = await db.collection("teams").doc(uid).get();
    if (teamSnap.exists) {
      throw new PortalError(
        "failed-precondition",
        "Cannot roll back a registration that is already finalized."
      );
    }

    const draftSnap = await db.collection("draftRegistrations").doc(uid).get();
    const draft = draftSnap.exists ? draftSnap.data() : null;

    await db.collection("draftRegistrations").doc(uid).delete();
    if (draft?.reservedTeamNameKey) {
      const nameRef = db.collection("teamNames").doc(draft.reservedTeamNameKey);
      const nameSnap = await nameRef.get();
      if (nameSnap.exists && nameSnap.data()?.status === "reserved" && nameSnap.data()?.uid === uid) {
        await nameRef.delete();
      }
    }
    if (attemptId) {
      await db.collection("draftAttempts").doc(`${uid}_${attemptId}`).delete();
    } else if (draft?.activeAttemptId) {
      await db.collection("draftAttempts").doc(`${uid}_${draft.activeAttemptId}`).delete();
    }

    if (cloudinaryConfig?.configured) {
      await cloudinary.deleteAssetsByPrefix(cloudinaryConfig, `irc-2026/teams/${uid}/`);
    }

    if (draft?.createdNewAuthUser) {
      try {
        await auth.deleteUser(uid);
      } catch {
        // Ignore if Auth user already removed.
      }
    }

    return { ok: true, rolledBack: true };
  }

  async function cleanupStaleDrafts({
    maxAgeMs = STALE_DRAFT_MAX_AGE_MS,
    limit = 25
  } = {}) {
    const cutoffMs = now() - maxAgeMs;
    const staleSnap = await db
      .collection("draftRegistrations")
      .where("updatedAtMs", "<", cutoffMs)
      .limit(limit)
      .get();

    let cleaned = 0;
    let skippedFinalized = 0;

    for (const d of staleSnap.docs || []) {
      const uid = d.id;
      const draft = d.data();

      // Safety invariant: NEVER delete an account or assets if a finalized team exists!
      const teamSnap = await db.collection("teams").doc(uid).get();
      if (teamSnap.exists) {
        await db.collection("draftRegistrations").doc(uid).delete();
        if (draft?.activeAttemptId) {
          await db.collection("draftAttempts").doc(`${uid}_${draft.activeAttemptId}`).delete();
        }
        skippedFinalized += 1;
        continue;
      }

      if (cloudinaryConfig?.configured) {
        await cloudinary.deleteAssetsByPrefix(cloudinaryConfig, `irc-2026/teams/${uid}/`);
      }

      await db.collection("draftRegistrations").doc(uid).delete();
      if (draft?.reservedTeamNameKey) {
        const nameRef = db.collection("teamNames").doc(draft.reservedTeamNameKey);
        const nameSnap = await nameRef.get();
        if (nameSnap.exists && nameSnap.data()?.status === "reserved" && nameSnap.data()?.uid === uid) {
          await nameRef.delete();
        }
      }
      if (draft?.activeAttemptId) {
        await db.collection("draftAttempts").doc(`${uid}_${draft.activeAttemptId}`).delete();
      }

      if (draft?.createdNewAuthUser) {
        try {
          await auth.deleteUser(uid);
        } catch {
          // Ignore already-deleted user.
        }
      }
      cleaned += 1;
    }

    return { ok: true, cleaned, skippedFinalized };
  }

  async function drainEmailQueue({
    batchSize = 10,
    registrationId = "",
    ignoreBackoff = false,
    includeFailedPermanent = false,
    dryRun = false
  } = {}) {
    return await drainConfirmationOutbox({
      db,
      sendEmail,
      brevoConfig: emailConfig,
      FieldValue,
      batchSize,
      nowMs: now(),
      registrationId,
      ignoreBackoff,
      includeFailedPermanent,
      dryRun
    });
  }

  /**
   * Server-side Team Login mapping (Team Name + Team Registration ID + Password).
   * Resolves the team by unique Registration ID, validates Team Name consistently,
   * verifies password directly through Firebase Auth on the server, and returns a scoped
   * Custom Token WITHOUT exposing the team's Auth email or students' PII.
   */
  async function teamLogin(data) {
    const teamNameRaw = cleanString(data?.teamName, 120);
    const teamNameNorm = normalizeTeamName(teamNameRaw);
    const regIdNorm = cleanString(data?.registrationId, 40).toUpperCase();
    const password = typeof data?.password === "string" ? data.password : "";

    if (!teamNameNorm || !regIdNorm || !password) {
      throw new PortalError(
        "invalid-argument",
        "Team Name (Username), Password, and Team Registration ID are all required."
      );
    }

    if (typeof verifyFirebasePassword !== "function") {
      throw new PortalError(
        "failed-precondition",
        "Team password verification service is not configured on the backend."
      );
    }

    const nowMs = now();
    const throttleRef = db.collection("loginAttempts").doc(regIdNorm);
    const throttleSnap = await throttleRef.get();
    if (throttleSnap.exists) {
      const throttle = throttleSnap.data();
      if (
        throttle.windowStartMs &&
        nowMs - Number(throttle.windowStartMs) < LOGIN_RATE_WINDOW_MS &&
        Number(throttle.failures || 0) >= LOGIN_MAX_FAILURES
      ) {
        throw new PortalError(
          "resource-exhausted",
          "Too many failed login attempts for this Team Registration ID. Please wait 15 minutes and try again."
        );
      }
    }

    async function recordFailedAttempt() {
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(throttleRef);
        const cur = snap.exists ? snap.data() : {};
        const withinWindow =
          cur.windowStartMs && nowMs - Number(cur.windowStartMs) < LOGIN_RATE_WINDOW_MS;
        tx.set(throttleRef, {
          registrationId: regIdNorm,
          windowStartMs: withinWindow ? cur.windowStartMs : nowMs,
          failures: withinWindow ? Number(cur.failures || 0) + 1 : 1,
          totalFailures: Number(cur.totalFailures || 0) + 1,
          lastFailedAtMs: nowMs,
          lastFailedAtIso: new Date(nowMs).toISOString(),
          updatedAtMs: nowMs
        });
      });
    }

    const uniformFailureMsg = "Invalid Team Name, Team Registration ID, or Password. Access Denied.";

    // Unique lookup by Team Registration ID safely disambiguates duplicate Team Names
    const regSnap = await db.collection("registrationIds").doc(regIdNorm).get();
    let uid = regSnap.exists ? regSnap.data()?.uid || regSnap.data()?.ownerUid || "" : "";

    if (!uid) {
      const legacyByRegId = await db
        .collection("teams")
        .where("registrationId", "==", regIdNorm)
        .limit(1)
        .get();
      if (!legacyByRegId.empty) {
        uid = legacyByRegId.docs[0].id;
      }
    }

    if (!uid) {
      await recordFailedAttempt();
      throw new PortalError("permission-denied", uniformFailureMsg);
    }

    const teamSnap = await db.collection("teams").doc(uid).get();
    if (!teamSnap.exists) {
      await recordFailedAttempt();
      throw new PortalError("permission-denied", uniformFailureMsg);
    }

    const team = teamSnap.data();
    const statusLower = String(team.registrationStatus || "").toLowerCase();
    if (statusLower === "inactive" || statusLower === "cancelled") {
      throw new PortalError("permission-denied", "Access Denied: This team registration is inactive.");
    }

    if (
      String(team.registrationId || "").toUpperCase() !== regIdNorm ||
      normalizeTeamName(team.teamName) !== teamNameNorm
    ) {
      await recordFailedAttempt();
      throw new PortalError("permission-denied", uniformFailureMsg);
    }

    let authEmail = "";
    if (typeof auth.getUser === "function") {
      try {
        const userRecord = await auth.getUser(uid);
        authEmail = userRecord?.email || "";
      } catch {
        authEmail = "";
      }
    }
    if (!authEmail) {
      authEmail = team.teamLoginEmail || team.leaderEmail || "";
    }
    if (!authEmail) {
      throw new PortalError("failed-precondition", "Team authentication account is incomplete.");
    }

    const pwVerify = await verifyFirebasePassword(authEmail, password);
    if (pwVerify?.rateLimited) {
      throw new PortalError(
        "resource-exhausted",
        pwVerify.message || "Too many failed login attempts. Please try again later."
      );
    }
    if (!pwVerify?.ok || (pwVerify.uid && pwVerify.uid !== uid)) {
      await recordFailedAttempt();
      throw new PortalError("permission-denied", uniformFailureMsg);
    }

    await throttleRef.delete();

    // Record non-sensitive successful login timestamp for organizer account activity audit
    try {
      await db.collection("teams").doc(uid).update({
        lastLoginAtMs: nowMs,
        lastLoginAtIso: new Date(nowMs).toISOString(),
        loginCount: Number(team.loginCount || 0) + 1,
        updatedAt: FieldValue.serverTimestamp()
      });
    } catch {
      // Do not fail login if audit timestamp write cannot complete.
    }

    await auth.setCustomUserClaims(uid, { teamRegId: team.registrationId });
    const customToken = await auth.createCustomToken(uid, {
      teamRegId: team.registrationId,
      email: String(authEmail).toLowerCase()
    });

    return {
      ok: true,
      customToken,
      registrationId: team.registrationId,
      teamName: team.teamName
    };
  }

  function assertRazorpayConfigured() {
      if (!razorpayConfig?.configured) {
        throw new PortalError(
          "failed-precondition",
          "Razorpay payment is not configured yet. Please contact support."
        );
      }
    }

    async function getEffectiveRazorpayConfig() {
      const configSnap = await db.collection("systemConfig").doc("portalStatus").get();
      const settings = configSnap.exists ? configSnap.data() : {};
      const baseAmountPaise = Number(
        settings.registrationFeePaise || razorpayConfig?.baseAmountPaise || 500000
      );
      const gatewayFeePaise = Math.round(baseAmountPaise * 0.02);
      const gstPaise = Math.round(gatewayFeePaise * 0.18);
      return {
        ...razorpayConfig,
        baseAmountPaise,
        gatewayFeePaise,
        gstPaise,
        chargeAmountPaise: baseAmountPaise + gatewayFeePaise + gstPaise
      };
    }

    function getTeamPaymentConfig(team, currentConfig) {
      const baseAmountPaise = Number(team.registrationFeePaise);
      const gatewayFeePaise = Number(team.gatewayFeePaise);
      const gstPaise = Number(team.gstPaise);
      const chargeAmountPaise = Number(team.totalPayablePaise);
      if (
        [baseAmountPaise, gatewayFeePaise, gstPaise, chargeAmountPaise].every(Number.isSafeInteger) &&
        baseAmountPaise >= 100 &&
        gatewayFeePaise >= 0 &&
        gstPaise >= 0 &&
        chargeAmountPaise === baseAmountPaise + gatewayFeePaise + gstPaise
      ) {
        return {
          ...currentConfig,
          baseAmountPaise,
          gatewayFeePaise,
          gstPaise,
          chargeAmountPaise
        };
      }
      return currentConfig;
    }

    async function getPaymentEligibleTeam(contextAuth) {
      if (!contextAuth?.uid) {
        throw new PortalError("unauthenticated", "Authentication required for payment.");
      }

      const teamRef = db.collection("teams").doc(contextAuth.uid);
      const teamSnap = await teamRef.get();
      if (!teamSnap.exists) {
        throw new PortalError("not-found", "Team registration record not found.");
      }

      const team = teamSnap.data() || {};
      if (team.ownerUid && team.ownerUid !== contextAuth.uid) {
        throw new PortalError("permission-denied", "Team ownership mismatch.");
      }
      if (String(team.paymentStatus || "").toLowerCase() === "paid") {
        throw new PortalError("failed-precondition", "This team registration is already paid.");
      }
      if (!team.registrationId || !team.verificationToken) {
        throw new PortalError("failed-precondition", "Registration is incomplete.");
      }

      return { teamRef, team };
    }

  async function createRazorpayPaymentOrder(data, contextAuth) {
      assertRazorpayConfigured();
      const { teamRef, team } = await getPaymentEligibleTeam(contextAuth);
      const currentPaymentConfig = await getEffectiveRazorpayConfig();
      const paymentConfig = getTeamPaymentConfig(team, currentPaymentConfig);

      if (team.paymentOrderId) {
        const existingOrderSnap = await db.collection("paymentOrders").doc(team.paymentOrderId).get();
        const existingOrder = existingOrderSnap.exists ? existingOrderSnap.data() : null;
        if (
          existingOrder?.status === "created" &&
          Number(existingOrder.amountPaise) === paymentConfig.chargeAmountPaise
        ) {
          return {
            ok: true,
            orderId: existingOrder.orderId,
            amountPaise: existingOrder.amountPaise,
            currency: existingOrder.currency,
            testMode: paymentConfig.testMode,
            keyId: razorpayConfig.keyId,
            registrationId: team.registrationId
          };
        }
      }

      const receipt = `irc_${String(team.registrationId).replace(/[^A-Za-z0-9]/g, "").slice(0, 30)}`;
      const response = await fetchImpl("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(
            `${razorpayConfig.keyId}:${razorpayConfig.keySecret}`
          ).toString("base64")}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          amount: paymentConfig.chargeAmountPaise,
          currency: paymentConfig.currency,
          receipt,
          notes: {
            registrationId: team.registrationId,
            teamName: team.teamName,
            uid: contextAuth.uid,
            baseAmountPaise: paymentConfig.baseAmountPaise,
            gatewayFeePaise: paymentConfig.gatewayFeePaise,
            gstPaise: paymentConfig.gstPaise
          }
        })
      });
      const order = await response.json().catch(() => ({}));
      if (
        !response.ok ||
        !order?.id ||
        Number(order.amount) !== paymentConfig.chargeAmountPaise ||
        order.currency !== paymentConfig.currency
      ) {
        throw new PortalError(
          "unavailable",
          "Unable to create a payment order. Please try again."
        );
      }

      const createdAtIso = new Date(now()).toISOString();
      const orderRef = db.collection("paymentOrders").doc(order.id);
      await db.runTransaction(async (tx) => {
        tx.set(orderRef, {
          orderId: order.id,
          uid: contextAuth.uid,
          ownerUid: contextAuth.uid,
          registrationId: team.registrationId,
          amountPaise: paymentConfig.chargeAmountPaise,
          baseAmountPaise: paymentConfig.baseAmountPaise,
          gatewayFeePaise: paymentConfig.gatewayFeePaise,
          gstPaise: paymentConfig.gstPaise,
          currency: paymentConfig.currency,
          status: "created",
          createdAtIso,
          createdAt: FieldValue.serverTimestamp()
        });
        tx.update(teamRef, {
          paymentOrderId: order.id,
          paymentStatus: "Pending",
          paymentAmount: paymentConfig.chargeAmountPaise / 100,
          paymentCurrency: paymentConfig.currency,
          updatedAt: FieldValue.serverTimestamp()
        });
      });

      return {
        ok: true,
        orderId: order.id,
        amountPaise: paymentConfig.chargeAmountPaise,
        currency: paymentConfig.currency,
        testMode: paymentConfig.testMode,
        keyId: paymentConfig.keyId,
        registrationId: team.registrationId
      };
    }

  async function verifyRazorpayPayment(data, contextAuth) {
      assertRazorpayConfigured();
      const orderId = cleanString(data?.orderId, 80);
      const paymentId = cleanString(data?.paymentId, 80);
      const signature = cleanString(data?.signature, 128);
      if (!orderId || !paymentId || !signature) {
        throw new PortalError("invalid-argument", "Payment verification details are incomplete.");
      }

      const { teamRef, team } = await getPaymentEligibleTeam(contextAuth);
      if (team.paymentOrderId !== orderId) {
        throw new PortalError("permission-denied", "Payment order does not belong to this team.");
      }

      const expectedSignature = crypto
        .createHmac("sha256", razorpayConfig.keySecret)
        .update(`${orderId}|${paymentId}`)
        .digest("hex");
      const provided = Buffer.from(signature, "utf8");
      const expected = Buffer.from(expectedSignature, "utf8");
      if (
        provided.length !== expected.length ||
        !crypto.timingSafeEqual(provided, expected)
      ) {
        throw new PortalError("permission-denied", "Payment signature verification failed.");
      }

      const orderRef = db.collection("paymentOrders").doc(orderId);
      const orderSnap = await orderRef.get();
      if (!orderSnap.exists) {
        throw new PortalError("not-found", "Payment order not found.");
      }
      const order = orderSnap.data() || {};
      if (order.uid !== contextAuth.uid || order.registrationId !== team.registrationId) {
        throw new PortalError("permission-denied", "Payment order ownership mismatch.");
      }
      const expectedAmountPaise = Number(order.amountPaise);
      if (!Number.isSafeInteger(expectedAmountPaise) || expectedAmountPaise < 1) {
        throw new PortalError("failed-precondition", "Payment order amount is invalid.");
      }

      const paymentResponse = await fetchImpl(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
        {
          headers: {
            Authorization: `Basic ${Buffer.from(
              `${razorpayConfig.keyId}:${razorpayConfig.keySecret}`
            ).toString("base64")}`
          }
        }
      );
      const payment = await paymentResponse.json().catch(() => ({}));
      if (
        !paymentResponse.ok ||
        payment.order_id !== orderId ||
        payment.status !== "captured" ||
        Number(payment.amount) !== expectedAmountPaise ||
        payment.currency !== order.currency
      ) {
        throw new PortalError(
          "failed-precondition",
          "Payment was not captured successfully. Entry pass remains locked."
        );
      }

      const paidAtIso = new Date(now()).toISOString();
      const paymentRef = db.collection(`teams/${contextAuth.uid}/payments`).doc(paymentId);
      const passRef = db.collection("passVerifications").doc(team.verificationToken);
      await db.runTransaction(async (tx) => {
        tx.set(orderRef, {
          ...order,
          paymentId,
          status: "paid",
          paymentStatus: payment.status,
          paidAtIso,
          updatedAt: FieldValue.serverTimestamp()
        });
        tx.set(paymentRef, {
          referenceId: paymentId,
          transactionReferenceId: paymentId,
          orderId,
          status: "Paid",
          amount: expectedAmountPaise / 100,
          baseAmount: Number(order.baseAmountPaise || expectedAmountPaise) / 100,
          gatewayFee: Number(order.gatewayFeePaise || 0) / 100,
          gst: Number(order.gstPaise || 0) / 100,
          currency: order.currency,
          method: payment.method || "",
          email: payment.email || "",
          createdAtIso: paidAtIso,
          createdAt: FieldValue.serverTimestamp(),
          createdAtMs: now()
        });
        tx.update(teamRef, {
          paymentStatus: "Paid",
          paymentAmount: expectedAmountPaise / 100,
          paymentCurrency: order.currency,
          transactionReferenceId: paymentId,
          paymentDate: paidAtIso,
          paymentHistory: [
            ...(Array.isArray(team.paymentHistory) ? team.paymentHistory : []),
            {
              referenceId: paymentId,
              status: "Paid",
              amount: `INR ${expectedAmountPaise / 100}`,
              date: paidAtIso
            }
          ],
          updatedAt: FieldValue.serverTimestamp()
        });
        tx.set(passRef, {
          paymentStatus: "Paid",
          paymentVerifiedAtIso: paidAtIso,
          updatedAt: FieldValue.serverTimestamp()
        }, { merge: true });
      });

      return {
        ok: true,
        paymentStatus: "Paid",
        paymentId,
        orderId,
        passUnlocked: true,
        amountPaise: expectedAmountPaise,
        currency: order.currency
      };
    }

  async function markRazorpayPaymentFailed(data, contextAuth) {
      assertRazorpayConfigured();
      if (!contextAuth?.uid) {
        throw new PortalError("unauthenticated", "Authentication required for payment.");
      }
      const orderId = cleanString(data?.orderId, 80);
      const paymentId = cleanString(data?.paymentId, 80);
      const reason = cleanString(data?.reason, 200) || "Payment failed";
      if (!orderId) {
        throw new PortalError("invalid-argument", "Payment order ID is required.");
      }

      const teamRef = db.collection("teams").doc(contextAuth.uid);
      const teamSnap = await teamRef.get();
      if (!teamSnap.exists) {
        throw new PortalError("not-found", "Team registration record not found.");
      }
      const team = teamSnap.data() || {};
      if (team.ownerUid && team.ownerUid !== contextAuth.uid) {
        throw new PortalError("permission-denied", "Team ownership mismatch.");
      }
      if (team.paymentOrderId !== orderId) {
        throw new PortalError("permission-denied", "Payment order does not belong to this team.");
      }
      if (String(team.paymentStatus || "").toLowerCase() === "paid") {
        throw new PortalError("failed-precondition", "A paid payment cannot be marked failed.");
      }

      const paidAtIso = new Date(now()).toISOString();
      const orderRef = db.collection("paymentOrders").doc(orderId);
      await db.runTransaction(async (tx) => {
        tx.set(orderRef, {
          status: "failed",
          paymentStatus: "failed",
          ...(paymentId ? { paymentId } : {}),
          failureReason: reason,
          failedAtIso: paidAtIso,
          updatedAt: FieldValue.serverTimestamp()
        }, { merge: true });
        tx.update(teamRef, {
          paymentStatus: "Failed",
          paymentFailureReason: reason,
          paymentFailedAtIso: paidAtIso,
          paymentHistory: [
            ...(Array.isArray(team.paymentHistory) ? team.paymentHistory : []),
            {
              referenceId: paymentId || orderId,
              status: "Failed",
              reason,
              date: paidAtIso
            }
          ],
          updatedAt: FieldValue.serverTimestamp()
        });
      });

      return {
        ok: true,
        paymentStatus: "Failed",
        orderId,
        passUnlocked: false
      };
    }

  async function adminRefundRazorpayPayment(data, contextAuth) {
      assertAdminAuthorized(contextAuth);
      assertRazorpayConfigured();
      const teamUid = cleanString(data?.teamUid, 128);
      const paymentId = cleanString(data?.paymentId, 80);
      const amountPaise = Number(data?.amountPaise || 0);
      if (!teamUid || !paymentId) {
        throw new PortalError("invalid-argument", "Team UID and payment ID are required.");
      }
      if (!Number.isSafeInteger(amountPaise) || amountPaise < 0) {
        throw new PortalError("invalid-argument", "Invalid refund amount.");
      }

      const teamRef = db.collection("teams").doc(teamUid);
      const teamSnap = await teamRef.get();
      if (!teamSnap.exists) {
        throw new PortalError("not-found", "Team registration record not found.");
      }
      const team = teamSnap.data() || {};
      if (team.transactionReferenceId !== paymentId) {
        throw new PortalError("failed-precondition", "The requested payment does not belong to this team.");
      }
      if (String(team.paymentStatus || "").toLowerCase() !== "paid") {
        throw new PortalError("failed-precondition", "Only paid registrations can be refunded.");
      }
      const paidAmountPaise = Math.round(Number(team.paymentAmount || 0) * 100);
      if (!Number.isSafeInteger(paidAmountPaise) || paidAmountPaise < 1) {
        throw new PortalError("failed-precondition", "The recorded payment amount is invalid.");
      }
      if (amountPaise && amountPaise !== paidAmountPaise) {
        throw new PortalError("invalid-argument", "Only a full payment refund is currently supported.");
      }

      const refundBody = {
        notes: {
          registrationId: team.registrationId,
          teamName: team.teamName,
          refundedByAdminUid: contextAuth.uid,
          reason: cleanString(data?.reason, 200) || "Organizer refund"
        }
      };
      if (amountPaise > 0) refundBody.amount = amountPaise;

      const response = await fetchImpl(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/refunds`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${Buffer.from(
              `${razorpayConfig.keyId}:${razorpayConfig.keySecret}`
            ).toString("base64")}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(refundBody)
        }
      );
      const refund = await response.json().catch(() => ({}));
      if (!response.ok || !refund?.id) {
        throw new PortalError("unavailable", "Razorpay could not process the refund.");
      }

      const refundedAtIso = new Date(now()).toISOString();
      const paymentRef = db.collection(`teams/${teamUid}/payments`).doc(paymentId);
      const passRef = db.collection("passVerifications").doc(team.verificationToken);
      await db.runTransaction(async (tx) => {
        tx.set(paymentRef, {
          status: "Refunded",
          refundId: refund.id,
          refundAmount: Number(refund.amount || paidAmountPaise) / 100,
          refundedAtIso,
          updatedAt: FieldValue.serverTimestamp()
        }, { merge: true });
        tx.update(teamRef, {
          paymentStatus: "Refunded",
          refundId: refund.id,
          refundAmount: Number(refund.amount || paidAmountPaise) / 100,
          refundedAtIso,
          paymentHistory: [
            ...(Array.isArray(team.paymentHistory) ? team.paymentHistory : []),
            {
              referenceId: paymentId,
              status: "Refunded",
              refundId: refund.id,
              date: refundedAtIso
            }
          ],
          updatedAt: FieldValue.serverTimestamp()
        });
        if (team.verificationToken) {
          tx.set(passRef, {
            paymentStatus: "Refunded",
            valid: false,
            updatedAt: FieldValue.serverTimestamp()
          }, { merge: true });
        }
      });

      await recordAdminAudit(contextAuth, "payment.refunded", paymentId, {
        teamUid,
        registrationId: team.registrationId,
        refundId: refund.id,
        amountPaise: Number(refund.amount || paidAmountPaise)
      });

      return {
        ok: true,
        paymentStatus: "Refunded",
        refundId: refund.id,
        paymentId,
        passUnlocked: false
      };
    }

  async function adminReconcileRazorpayPayment(data = {}, contextAuth) {
      assertAdminAuthorized(contextAuth);
      assertRazorpayConfigured();
      const teamUid = cleanString(data.teamUid, 128);
      if (!teamUid) {
        throw new PortalError("invalid-argument", "Team UID is required.");
      }
      const teamSnap = await db.collection("teams").doc(teamUid).get();
      if (!teamSnap.exists) {
        throw new PortalError("not-found", "Team registration record not found.");
      }
      const team = teamSnap.data() || {};
      if (String(team.paymentStatus || "").toLowerCase() === "refunded") {
        throw new PortalError("failed-precondition", "Refunded payments cannot be reconciled as paid.");
      }
      const orderId = cleanString(team.paymentOrderId, 80);
      if (!orderId) {
        throw new PortalError("failed-precondition", "No Razorpay order is linked to this registration.");
      }
      const orderSnap = await db.collection("paymentOrders").doc(orderId).get();
      if (!orderSnap.exists) {
        throw new PortalError("not-found", "Razorpay order record not found.");
      }
      const order = orderSnap.data() || {};
      if (order.uid !== teamUid || order.registrationId !== team.registrationId) {
        throw new PortalError("permission-denied", "Payment order ownership mismatch.");
      }

      const response = await fetchImpl(
        `https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`,
        {
          headers: {
            Authorization: `Basic ${Buffer.from(
              `${razorpayConfig.keyId}:${razorpayConfig.keySecret}`
            ).toString("base64")}`
          }
        }
      );
      const paymentList = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(paymentList.items)) {
        throw new PortalError("unavailable", "Unable to retrieve Razorpay order payments.");
      }
      const payment = paymentList.items.find((item) =>
        item.order_id === orderId &&
        item.status === "captured" &&
        Number(item.amount) === Number(order.amountPaise) &&
        item.currency === order.currency
      );
      if (!payment) {
        return {
          ok: true,
          reconciled: false,
          paymentStatus: team.paymentStatus || "Pending",
          message: "Razorpay has no matching captured payment; registration status was not changed."
        };
      }

      const signature = crypto
        .createHmac("sha256", razorpayConfig.keySecret)
        .update(`${orderId}|${payment.id}`)
        .digest("hex");
      const result = await verifyRazorpayPayment({
        orderId,
        paymentId: payment.id,
        signature
      }, { uid: teamUid });
      await recordAdminAudit(contextAuth, "payment.reconciled", payment.id, {
        teamUid,
        registrationId: team.registrationId,
        orderId
      });
      return {
        ...result,
        reconciled: true,
        message: "Captured Razorpay payment confirmed and entry pass unlocked."
      };
    }

  /**
   * Returns strictly the authenticated team's own Firestore record and payment
   * subcollection entries using the verified Firebase ID token UID.
   * Never accepts a client-supplied UID and enforces ownerUid, email, and teamRegId match.
   */
  async function getAuthenticatedTeamDashboard(queryData = {}, contextAuth) {
    if (!contextAuth?.uid) {
      throw new PortalError("unauthenticated", "Authentication required to load team dashboard.");
    }

    const uid = contextAuth.uid;
    const teamSnap = await db.collection("teams").doc(uid).get();
    if (!teamSnap.exists) {
      throw new PortalError("not-found", "Team registration record not found.");
    }

    const team = teamSnap.data() || {};
    if (team.ownerUid && team.ownerUid !== uid) {
      throw new PortalError("permission-denied", "Access denied: team ownership mismatch.");
    }

    const statusLower = String(team.registrationStatus || "").toLowerCase();
    if (statusLower === "inactive" || statusLower === "cancelled") {
      throw new PortalError("permission-denied", "Access Denied: This team registration is inactive.");
    }

    const tokenRegId =
      typeof contextAuth.teamRegId === "string"
        ? contextAuth.teamRegId.trim().toUpperCase()
        : "";
    const teamRegId = String(team.registrationId || "").trim().toUpperCase();
    if (tokenRegId && teamRegId !== tokenRegId) {
      throw new PortalError("permission-denied", "Access denied: team registration claim mismatch.");
    }

    const requestedRegId = cleanString(queryData?.registrationId, 40).toUpperCase();
    if (requestedRegId && teamRegId !== requestedRegId) {
      throw new PortalError("permission-denied", "Access denied: cannot inspect another team's dashboard.");
    }

    const tokenEmailLower =
      typeof contextAuth.email === "string" ? contextAuth.email.trim().toLowerCase() : "";
    const teamLoginEmailLower = String(team.teamLoginEmailLower || team.teamLoginEmail || "")
      .trim()
      .toLowerCase();
    const leaderEmailLower = String(team.leaderEmailLower || team.leaderEmail || "")
      .trim()
      .toLowerCase();
    if (
      tokenEmailLower &&
      tokenEmailLower !== teamLoginEmailLower &&
      tokenEmailLower !== leaderEmailLower
    ) {
      throw new PortalError("permission-denied", "Access denied: authenticated email mismatch.");
    }

    let payments = [];
    const paymentsCol = db.collection(`teams/${uid}/payments`);
    if (paymentsCol && typeof paymentsCol.get === "function") {
      try {
        const paySnap = await paymentsCol.get();
        payments = (paySnap.docs || [])
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0));
      } catch {
        payments = [];
      }
    }

    return {
      ok: true,
      team: {
        uid,
        ownerUid: team.ownerUid || uid,
        registrationId: team.registrationId || "",
        gradePrefix: team.gradePrefix || "",
        registrationType:
          team.registrationType ||
          (Array.isArray(team.students) && team.students.filter((s) => s && !s.empty).length === 1
            ? "individual"
            : "team"),
        registrationTypeLabel:
          team.registrationTypeLabel ||
          (team.registrationType === "individual" ||
          (Array.isArray(team.students) && team.students.filter((s) => s && !s.empty).length === 1)
            ? "Individual"
            : "Team"),
        studentCount: Number(
          team.studentCount ||
            (Array.isArray(team.students) ? team.students.filter((s) => s && !s.empty).length : 0)
        ),
        teamName: team.teamName || "",
        schoolName: team.schoolName || "",
        schoolBoard: team.schoolBoard || "",
        teamLoginEmail: team.teamLoginEmail || "",
        leaderEmail: team.leaderEmail || "",
        category: team.category || "",
        gradeCategory: team.gradeCategory || "",
        registrationStatus: team.registrationStatus || "Submitted",
        paymentStatus: team.paymentStatus || "Pending",
        registrationFeePaise: team.registrationFeePaise ?? null,
        gatewayFeePaise: team.gatewayFeePaise ?? null,
        gstPaise: team.gstPaise ?? null,
        totalPayablePaise: team.totalPayablePaise ?? null,
        paymentAmount: team.paymentAmount ?? null,
        paymentCurrency: team.paymentCurrency || "INR",
        transactionReferenceId: team.transactionReferenceId || null,
        paymentDate: team.paymentDate || null,
        paymentHistory: Array.isArray(team.paymentHistory) ? team.paymentHistory : [],
        verificationToken: team.verificationToken || "",
        students: Array.isArray(team.students) ? team.students : [],
        createdAtIso: team.createdAtIso || team.submittedAt || ""
      },
      payments
    };
  }

  async function requestPasswordResetOtp(data) {
    const emailClean = cleanString(data?.email, 160);
    const emailLower = emailClean.toLowerCase();
    if (!isValidEmail(emailClean)) {
      throw new PortalError("invalid-argument", "Enter a valid Registered Team Leader Email ID.");
    }

    if (!emailConfig || !emailConfig.configured) {
      throw new PortalError(
        "failed-precondition",
        "Email provider (Brevo) is not configured on the backend. Email could not be sent."
      );
    }

    const emailHash = sha256Hex(emailLower);
    const resetRef = db.collection("passwordResetOtps").doc(emailHash);
    const nowMs = now();

    const matchedTeamDoc = await findTeamByEmailLower(emailLower);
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
      const otpSlot = await reserveEmailSlot(db, {
        kind: "otp",
        nowMs,
        FieldValue
      });
      if (!otpSlot.allowed) {
        await resetRef.delete();
        throw new PortalError("resource-exhausted", otpSlot.message, {
          quotaService: "brevo"
        });
      }

      const otpTargetEmail =
        matchedTeam.leaderEmailLower === emailLower
          ? matchedTeam.leaderEmail
          : matchedTeam.teamLoginEmail || emailClean;

      const delivery = await sendEmail(emailConfig, {
        to: otpTargetEmail,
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

      if (!delivery?.sent) {
        await markQuotaOrReleaseSlot(db, {
          kind: "otp",
          quotaExceeded: Boolean(delivery?.quotaExceeded),
          nowMs,
          FieldValue
        });
        await resetRef.delete();
        if (delivery?.quotaExceeded) {
          throw new PortalError("resource-exhausted", delivery.message, {
            quotaService: "brevo"
          });
        }
        throw new PortalError(
          "unavailable",
          delivery?.message || "Unable to deliver password reset OTP email."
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
      throw new PortalError("invalid-argument", "Enter your Registered Team Leader Email ID.");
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

  function assertAdminAuthorized(contextAuth) {
    if (!contextAuth?.uid) {
      throw new PortalError("unauthenticated", "Authentication required.");
    }
    if (contextAuth.admin !== true) {
      throw new PortalError(
        "permission-denied",
        "Access denied: administrator custom claim (admin === true) is required."
      );
    }
  }

  function assertSuperAdminAuthorized(contextAuth) {
    assertAdminAuthorized(contextAuth);
    if (contextAuth.adminRole !== "superAdmin") {
      throw new PortalError(
        "permission-denied",
        "Access denied: Superadmin role is required to manage administrator access."
      );
    }
  }

  async function recordAdminAudit(contextAuth, action, targetId, details = {}) {
    const auditId = crypto.randomUUID();
    const auditRef = db.collection("adminAuditLogs").doc(auditId);
    await auditRef.set({
      actorUid: contextAuth.uid,
      actorEmail: cleanString(contextAuth.email, 160),
      action: cleanString(action, 80),
      targetId: cleanString(targetId, 160),
      details,
      createdAtMs: now(),
      createdAt: FieldValue.serverTimestamp()
    });
  }

  async function listAdminAuditLogs(contextAuth, queryData = {}) {
    assertAdminAuthorized(contextAuth);
    const requestedLimit = Number(queryData.limit || 100);
    const limit = Number.isSafeInteger(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 1), 200)
      : 100;
    const snapshot = await db
      .collection("adminAuditLogs")
      .orderBy("createdAtMs", "desc")
      .limit(limit)
      .get();
    const events = (snapshot.docs || []).map((doc) => ({
      id: doc.id,
      ...(doc.data() || {})
    }));
    return { ok: true, events };
  }

  async function collectAdminUsers() {
    if (typeof auth.listUsers !== "function") {
      throw new PortalError("unavailable", "Admin account listing is unavailable.");
    }

    const admins = [];
    let pageToken;
    do {
      const page = await auth.listUsers(1000, pageToken);
      for (const user of page.users || []) {
        if (user.customClaims?.admin === true) {
          admins.push({
            uid: user.uid,
            email: user.email || "",
            displayName: user.displayName || "",
            disabled: Boolean(user.disabled),
            createdAt: user.metadata?.creationTime || "",
            role: user.customClaims.adminRole === "superAdmin" ? "superAdmin" : "mainAdmin"
          });
        }
      }
      pageToken = page.pageToken;
    } while (pageToken);
    admins.sort((a, b) => a.email.localeCompare(b.email));
    return { ok: true, admins };
  }

  async function listAdminUsers(contextAuth) {
    assertSuperAdminAuthorized(contextAuth);
    return await collectAdminUsers();
  }

  async function setAdminUserAccess(data = {}, contextAuth) {
    assertSuperAdminAuthorized(contextAuth);
    const action = cleanString(data.action, 20).toLowerCase();
    if (action !== "grant" && action !== "revoke") {
      throw new PortalError("invalid-argument", "Choose grant or revoke admin access.");
    }
    const role = cleanString(data.role || "mainAdmin", 24);
    if (action === "grant" && role !== "mainAdmin" && role !== "superAdmin") {
      throw new PortalError("invalid-argument", "Choose Main Admin or Superadmin.");
    }

    let user;
    const uid = cleanString(data.uid, 128);
    const email = cleanString(data.email, 160).toLowerCase();
    if (uid) {
      try {
        user = await auth.getUser(uid);
      } catch {
        throw new PortalError("not-found", "Firebase account not found.");
      }
    } else if (action === "grant" && isValidEmail(email)) {
      try {
        user = await auth.getUserByEmail(email);
      } catch {
        throw new PortalError("not-found", "Create the Firebase account before granting admin access.");
      }
    } else {
      throw new PortalError("invalid-argument", "Provide a valid account email or UID.");
    }

    const wasAdmin = user.customClaims?.admin === true;
    if (action === "revoke" && !wasAdmin) {
      return { ok: true, changed: false, message: "This account does not have admin access." };
    }

    const existingRole = user.customClaims?.adminRole === "superAdmin"
      ? "superAdmin"
      : "mainAdmin";
    const targetRole = action === "grant" ? role : "";
    if (action === "grant") {
      if (user.customClaims?.teamRegId) {
        throw new PortalError(
          "failed-precondition",
          "Participant-linked Firebase accounts cannot be made administrators. Use a separate organizer account."
        );
      }
      const [teamSnap, draftSnap, registrationSnap] = await Promise.all([
        db.collection("teams").doc(user.uid).get(),
        db.collection("draftRegistrations").doc(user.uid).get(),
        db.collection("registrationIds").where("uid", "==", user.uid).limit(1).get()
      ]);
      if (teamSnap.exists || draftSnap.exists || !registrationSnap.empty) {
        throw new PortalError(
          "failed-precondition",
          "Participant-linked Firebase accounts cannot be made administrators. Use a separate organizer account."
        );
      }
      if (wasAdmin && existingRole === targetRole) {
        return { ok: true, changed: false, role: targetRole, message: "This account already has that admin role." };
      }
      if (user.uid === contextAuth.uid && existingRole === "superAdmin" && targetRole !== "superAdmin") {
        throw new PortalError(
          "failed-precondition",
          "Ask another Superadmin to change your own role."
        );
      }
    }

    const isRemovingSuperAdmin =
      wasAdmin &&
      existingRole === "superAdmin" &&
      (action === "revoke" || targetRole !== "superAdmin");
    if (isRemovingSuperAdmin) {
      if (user.uid === contextAuth.uid) {
        throw new PortalError(
          "failed-precondition",
          "Ask another Superadmin to change or revoke your own access."
        );
      }
      const currentAdmins = await collectAdminUsers();
      const superAdminCount = currentAdmins.admins.filter((admin) => admin.role === "superAdmin").length;
      if (superAdminCount <= 1) {
        throw new PortalError("failed-precondition", "Cannot remove or demote the last Superadmin.");
      }
    }

    const nextClaims = { ...(user.customClaims || {}) };
    if (action === "grant") {
      nextClaims.admin = true;
      nextClaims.adminRole = targetRole;
    } else {
      delete nextClaims.admin;
      delete nextClaims.adminRole;
    }
    await auth.setCustomUserClaims(user.uid, nextClaims);
    if (typeof auth.revokeRefreshTokens === "function") {
      await auth.revokeRefreshTokens(user.uid);
    }
    const auditAction = action === "grant" && wasAdmin ? "admin.role_changed" : `admin.${action}`;
    await recordAdminAudit(contextAuth, auditAction, user.uid, {
      targetEmail: user.email || "",
      targetDisplayName: user.displayName || "",
      previousRole: wasAdmin ? existingRole : "",
      role: action === "grant" ? targetRole : ""
    });
    return {
      ok: true,
      changed: true,
      role: action === "grant" ? targetRole : "",
      message: action === "grant"
        ? `Admin access granted as ${targetRole === "superAdmin" ? "Superadmin" : "Main Admin"}.`
        : "Admin access revoked."
    };
  }

  function sanitizeCsvCell(value) {
    const raw = String(value ?? "");
    // Guard against spreadsheet formula injection (=, +, -, @, leading tab/CR + formula chars)
    const formulaSafe = /^[\t\r ]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
    if (/[",\r\n]/.test(formulaSafe) || formulaSafe.startsWith("'")) {
      return `"${formulaSafe.replace(/"/g, '""')}"`;
    }
    return formulaSafe;
  }

  function normalizeOutboxStatus(outbox = null) {
    if (!outbox) {
      return {
        emailStatus: "not_queued",
        emailStatusLabel: "Not Queued",
        emailAttempts: 0,
        emailSentAtIso: null,
        emailLastError: "",
        emailRetryAvailable: true
      };
    }
    const rawStatus = String(outbox.status || "pending").toLowerCase();
    const labelMap = {
      sent: "Sent",
      pending: "Pending",
      retrying: "Retrying",
      failed_permanent: "Failed"
    };
    return {
      emailStatus: rawStatus,
      emailStatusLabel: labelMap[rawStatus] || "Pending",
      emailAttempts: Number(outbox.attempts || 0),
      emailSentAtIso: outbox.sentAtMs ? new Date(Number(outbox.sentAtMs)).toISOString() : null,
      emailLastError: rawStatus === "sent" ? "" : cleanString(outbox.lastError || "", 200),
      emailRetryAvailable: rawStatus !== "sent"
    };
  }

  function normalizeAdminTeamRecord(uid, raw = {}, { outbox = null, loginAttempt = null } = {}) {
    const rawStudents = Array.isArray(raw.students) ? raw.students : [];
    const students = rawStudents
      .map((st, idx) => {
        if (!st || st.empty) return null;
        const slot = Number(st.slot || st.studentIndex || idx + 1);
        const f = st.fields || st;
        const fullName = cleanString(f.fullName, 120);
        const grade = normalizeGrade(f.grade || "");
        const contactNumber = cleanString(f.contactNumber, 30);
        const parentName = cleanString(f.parentName, 120);
        const emailId = cleanString(f.emailId, 160);
        const passportPhotoDocument = st.passportPhotoDocument || f.passportPhoto || null;
        const schoolIdDocument = st.schoolIdDocument || f.schoolIdPhoto || null;

        if (!fullName && !emailId && !contactNumber) return null;

        return {
          slot,
          role: st.role || (slot === 1 ? "Team Leader" : `Member ${slot}`),
          fullName,
          grade,
          contactNumber,
          parentName,
          emailId,
          passportPhotoDocument: passportPhotoDocument
            ? {
                fileName: passportPhotoDocument.fileName || "Passport Photo",
                fileType:
                  passportPhotoDocument.fileType ||
                  passportPhotoDocument.contentType ||
                  "image/jpeg",
                fileSize: Number(passportPhotoDocument.fileSize || 0),
                resourceType: passportPhotoDocument.resourceType || "image",
                publicId:
                  passportPhotoDocument.publicId ||
                  passportPhotoDocument.storagePath ||
                  ""
              }
            : null,
          schoolIdDocument: schoolIdDocument
            ? {
                fileName: schoolIdDocument.fileName || "School ID",
                fileType:
                  schoolIdDocument.fileType ||
                  schoolIdDocument.contentType ||
                  "image/jpeg",
                fileSize: Number(schoolIdDocument.fileSize || 0),
                resourceType: schoolIdDocument.resourceType || "image",
                publicId:
                  schoolIdDocument.publicId ||
                  schoolIdDocument.storagePath ||
                  ""
              }
            : null
        };
      })
      .filter(Boolean);

    const leader = students.find((s) => s.slot === 1) || students[0] || null;
    const gradeCategory = normalizeGrade(
      raw.gradeCategory || raw.category || leader?.grade || "Not Specified"
    );
    const gradePrefix = raw.gradePrefix || getGradePrefix(gradeCategory);
    const emailInfo = normalizeOutboxStatus(outbox);

    const nowMs = now();
    const recentFailures = Number(loginAttempt?.failures || 0);
    const inThrottleWindow = Boolean(
      loginAttempt?.windowStartMs &&
        nowMs - Number(loginAttempt.windowStartMs) < LOGIN_RATE_WINDOW_MS
    );

    return {
      uid,
      teamName: raw.teamName || "",
      registrationId: raw.registrationId || "",
      schoolName: raw.schoolName || "",
      schoolBoard: raw.schoolBoard || "",
      gradeCategory,
      gradePrefix,
      teamLeaderName: leader?.fullName || "",
      teamLeaderEmail: raw.leaderEmail || leader?.emailId || raw.teamLoginEmail || "",
      studentCount: students.length,
      registrationType: raw.registrationType || (students.length === 1 ? "individual" : "team"),
      registrationTypeLabel:
        raw.registrationTypeLabel ||
        (raw.registrationType === "individual" || students.length === 1 ? "Individual" : "Team"),
      registrationStatus: raw.registrationStatus || "Submitted",
      paymentStatus: raw.paymentStatus || "Pending",
      paymentAmount: raw.paymentAmount ?? null,
      paymentCurrency: raw.paymentCurrency || "INR",
      paymentDate: raw.paymentDate || null,
      paymentOrderId: raw.paymentOrderId || null,
      transactionReferenceId: raw.transactionReferenceId || null,
      refundId: raw.refundId || null,
      refundAmount: raw.refundAmount ?? null,
      refundedAtIso: raw.refundedAtIso || null,
      paymentFailureReason: raw.paymentFailureReason || "",
      paymentHistory: Array.isArray(raw.paymentHistory) ? raw.paymentHistory : [],
      createdAtIso: raw.createdAtIso || raw.submittedAt || "",
      lastLoginAtIso:
        raw.lastLoginAtIso ||
        (raw.lastLoginAtMs ? new Date(Number(raw.lastLoginAtMs)).toISOString() : null),
      loginCount: Number(raw.loginCount || 0),
      loginFailureCount: inThrottleWindow
        ? recentFailures
        : Number(loginAttempt?.totalFailures || 0),
      lastFailedLoginAtIso:
        loginAttempt?.lastFailedAtIso ||
        (loginAttempt?.lastFailedAtMs
          ? new Date(Number(loginAttempt.lastFailedAtMs)).toISOString()
          : null),
      accountLocked: Boolean(inThrottleWindow && recentFailures >= LOGIN_MAX_FAILURES),
      ...emailInfo,
      students
    };
  }

  function filterAdminTeams(records, queryData = {}) {
    const search = cleanString(queryData?.q, 120).toLowerCase();
    const gradeFilter = cleanString(queryData?.grade, 20).toUpperCase();
    const regStatusFilter = cleanString(queryData?.registrationStatus, 40).toLowerCase();
    const payStatusFilter = cleanString(queryData?.paymentStatus, 40).toLowerCase();
    const emailStatusFilter = cleanString(queryData?.emailStatus, 40).toLowerCase();
    const schoolFilter = cleanString(queryData?.school, 160).toLowerCase();
    const dateFrom = cleanString(queryData?.dateFrom, 20);
    const dateTo = cleanString(queryData?.dateTo, 20);

    return records.filter((team) => {
      if (gradeFilter && gradeFilter !== "ALL") {
        const teamGradeCode = (team.gradePrefix || getGradePrefix(team.gradeCategory)).toUpperCase();
        if (teamGradeCode !== gradeFilter) return false;
      }
      if (regStatusFilter && regStatusFilter !== "all") {
        if (String(team.registrationStatus || "").toLowerCase() !== regStatusFilter) {
          return false;
        }
      }
      if (payStatusFilter && payStatusFilter !== "all") {
        if (String(team.paymentStatus || "").toLowerCase() !== payStatusFilter) {
          return false;
        }
      }
      if (emailStatusFilter && emailStatusFilter !== "all") {
        const st = String(team.emailStatus || "not_queued").toLowerCase();
        if (emailStatusFilter === "pending_or_retrying") {
          if (st !== "pending" && st !== "retrying") return false;
        } else if (emailStatusFilter === "failed") {
          if (st !== "failed_permanent" && st !== "failed") return false;
        } else if (st !== emailStatusFilter) {
          return false;
        }
      }
      if (schoolFilter && schoolFilter !== "all") {
        if (String(team.schoolName || "").trim().toLowerCase() !== schoolFilter) {
          return false;
        }
      }
      if (dateFrom || dateTo) {
        const teamDate = String(team.createdAtIso || "").slice(0, 10);
        if (!teamDate) return false;
        if (dateFrom && teamDate < dateFrom) return false;
        if (dateTo && teamDate > dateTo) return false;
      }
      if (search) {
        const haystackParts = [
          team.teamName,
          team.registrationId,
          team.schoolName,
          team.schoolBoard,
          team.gradeCategory,
          team.teamLeaderName,
          team.teamLeaderEmail,
          ...team.students.flatMap((s) => [s.fullName, s.emailId, s.contactNumber, s.parentName])
        ];
        const matched = haystackParts.some((part) =>
          String(part || "").toLowerCase().includes(search)
        );
        if (!matched) return false;
      }
      return true;
    });
  }

  function computeAdminAnalytics(teamsList = []) {
    const schoolsMap = new Map();
    const dailyMap = new Map();

    const summary = {
      totalTeams: teamsList.length,
      totalStudents: 0,
      totalSchools: 0,
      gradeACount: 0,
      gradeBCount: 0,
      gradeCCount: 0,
      gradeAStudentsCount: 0,
      gradeBStudentsCount: 0,
      gradeCStudentsCount: 0,
      submittedCount: 0,
      pendingRegistrationsCount: 0,
      inactiveCount: 0,
      paymentPendingCount: 0,
      paymentPaidCount: 0,
      paymentFailedCount: 0,
      paymentRefundedCount: 0,
      totalPaymentAmount: 0,
      totalRefundAmount: 0,
      emailSentCount: 0,
      emailPendingCount: 0,
      emailFailedCount: 0,
      emailNotQueuedCount: 0,
      schoolSummary: [],
      dailyTrends: []
    };

    for (const team of teamsList) {
      const sCount = Number(team.studentCount || 0);
      summary.totalStudents += sCount;

      const prefix = (team.gradePrefix || getGradePrefix(team.gradeCategory)).toUpperCase();
      if (prefix === "A") {
        summary.gradeACount += 1;
        summary.gradeAStudentsCount += sCount;
      } else if (prefix === "B") {
        summary.gradeBCount += 1;
        summary.gradeBStudentsCount += sCount;
      } else if (prefix === "C") {
        summary.gradeCCount += 1;
        summary.gradeCStudentsCount += sCount;
      }

      const regLower = String(team.registrationStatus || "").toLowerCase();
      if (regLower === "submitted") summary.submittedCount += 1;
      else if (regLower === "inactive" || regLower === "cancelled") summary.inactiveCount += 1;
      else summary.pendingRegistrationsCount += 1;

      const payLower = String(team.paymentStatus || "Pending").toLowerCase();
      if (payLower === "paid") {
        summary.paymentPaidCount += 1;
        summary.totalPaymentAmount += Number(team.paymentAmount || 0);
      }
      else if (payLower === "failed") summary.paymentFailedCount += 1;
      else if (payLower === "refunded") {
        summary.paymentRefundedCount += 1;
        summary.totalPaymentAmount += Number(team.paymentAmount || 0);
        summary.totalRefundAmount += Number(team.refundAmount || team.paymentAmount || 0);
      }
      else summary.paymentPendingCount += 1;

      const emailLower = String(team.emailStatus || "not_queued").toLowerCase();
      if (emailLower === "sent") summary.emailSentCount += 1;
      else if (emailLower === "failed_permanent") summary.emailFailedCount += 1;
      else if (emailLower === "pending" || emailLower === "retrying") summary.emailPendingCount += 1;
      else summary.emailNotQueuedCount += 1;

      const rawSchool = String(team.schoolName || "").trim();
      if (rawSchool) {
        const schoolKey = rawSchool.toLowerCase();
        const curSchool = schoolsMap.get(schoolKey) || {
          schoolName: rawSchool,
          teamCount: 0,
          studentCount: 0,
          gradeACount: 0,
          gradeBCount: 0,
          gradeCCount: 0,
          submittedCount: 0,
          paidCount: 0
        };
        curSchool.teamCount += 1;
        curSchool.studentCount += sCount;
        if (prefix === "A") curSchool.gradeACount += 1;
        else if (prefix === "B") curSchool.gradeBCount += 1;
        else if (prefix === "C") curSchool.gradeCCount += 1;
        if (regLower === "submitted") curSchool.submittedCount += 1;
        if (payLower === "paid") curSchool.paidCount += 1;
        schoolsMap.set(schoolKey, curSchool);
      }

      const dateKey = String(team.createdAtIso || "").slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
        const curDay = dailyMap.get(dateKey) || {
          date: dateKey,
          teamsCount: 0,
          studentsCount: 0
        };
        curDay.teamsCount += 1;
        curDay.studentsCount += sCount;
        dailyMap.set(dateKey, curDay);
      }
    }

    summary.schoolSummary = Array.from(schoolsMap.values()).sort(
      (a, b) => b.teamCount - a.teamCount || b.studentCount - a.studentCount || a.schoolName.localeCompare(b.schoolName)
    );
    summary.totalSchools = summary.schoolSummary.length;
    summary.dailyTrends = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    return summary;
  }

  async function safeGetCollectionDocs(colName) {
    const col = db.collection(colName);
    if (!col || typeof col.get !== "function") return [];
    try {
      const snap = await col.get();
      return snap.docs || [];
    } catch {
      return [];
    }
  }

  function isCommittedTeamRecord(raw = {}) {
    const regId = cleanString(raw?.registrationId, 40);
    if (!regId) return false;
    const statusLower = String(raw?.registrationStatus || "").trim().toLowerCase();
    if (
      statusLower === "incomplete" ||
      statusLower === "failed" ||
      statusLower === "draft" ||
      statusLower === "rolledback" ||
      statusLower === "abandoned"
    ) {
      return false;
    }
    const students = Array.isArray(raw?.students) ? raw.students : [];
    const hasEnrolledStudent = students.some((st) => st && !st.empty);
    return hasEnrolledStudent;
  }

  async function listAdminRegistrations(queryData = {}, contextAuth) {
    assertAdminAuthorized(contextAuth);

    const [teamsSnap, outboxDocs, attemptDocs] = await Promise.all([
      db.collection("teams").get(),
      safeGetCollectionDocs("emailOutbox"),
      safeGetCollectionDocs("loginAttempts")
    ]);
    const teamDocs = teamsSnap?.docs || [];

    const outboxByRegId = new Map();
    for (const d of outboxDocs) {
      const data = d.data() || {};
      const regId = String(
        data.registrationId || (d.id.startsWith("confirm_") ? d.id.slice("confirm_".length) : "")
      )
        .trim()
        .toUpperCase();
      if (regId) outboxByRegId.set(regId, data);
    }

    const attemptsByRegId = new Map();
    for (const d of attemptDocs) {
      const data = d.data() || {};
      const regId = String(data.registrationId || d.id || "").trim().toUpperCase();
      if (regId) attemptsByRegId.set(regId, data);
    }

    const allTeams = teamDocs
      .filter((d) => isCommittedTeamRecord(d.data() || {}))
      .map((d) => {
        const raw = d.data() || {};
        const regId = String(raw.registrationId || "").trim().toUpperCase();
        return normalizeAdminTeamRecord(d.id, raw, {
          outbox: outboxByRegId.get(regId) || null,
          loginAttempt: attemptsByRegId.get(regId) || null
        });
      });

    allTeams.sort((a, b) => {
      const regCmp = String(a.registrationId || "").localeCompare(
        String(b.registrationId || ""),
        undefined,
        { numeric: true }
      );
      return regCmp !== 0
        ? regCmp
        : String(b.createdAtIso || "").localeCompare(String(a.createdAtIso || ""));
    });

    const summary = computeAdminAnalytics(allTeams);
    const filteredTeams = filterAdminTeams(allTeams, queryData);
    const filteredSummary = computeAdminAnalytics(filteredTeams);

    return {
      ok: true,
      fetchedAtIso: new Date(now()).toISOString(),
      summary,
      filteredSummary,
      filteredCount: filteredTeams.length,
      teams: filteredTeams
    };
  }

  async function exportAdminRegistrationsCsv(queryData = {}, contextAuth) {
    assertAdminAuthorized(contextAuth);

    const { teams } = await listAdminRegistrations(queryData, contextAuth);
    const headers = [
      "Registration ID",
      "Team Name",
      "School Name",
      "School Board",
      "Grade Category",
      "Team Leader Name",
      "Team Leader Email",
      "Total Students",
      "Registration Status",
      "Payment Status",
      "Confirmation Email Status",
      "Registration Date",
      "Last Successful Login",
      "Student Slot",
      "Student Role",
      "Student Full Name",
      "Student Grade",
      "Student Contact Number",
      "Parent / Guardian Name",
      "Student Email ID",
      "Passport Photo File",
      "School ID File"
    ];

    const rows = [headers.map(sanitizeCsvCell).join(",")];

    for (const team of teams) {
      const teamStudents = team.students.length ? team.students : [null];
      for (const st of teamStudents) {
        const line = [
          team.registrationId,
          team.teamName,
          team.schoolName,
          team.schoolBoard,
          team.gradeCategory,
          team.teamLeaderName,
          team.teamLeaderEmail,
          team.studentCount,
          team.registrationStatus,
          team.paymentStatus,
          team.emailStatusLabel,
          team.createdAtIso,
          team.lastLoginAtIso || "Not recorded",
          st ? st.slot : "",
          st ? st.role : "",
          st ? st.fullName : "",
          st ? st.grade : "",
          st ? st.contactNumber : "",
          st ? st.parentName : "",
          st ? st.emailId : "",
          st?.passportPhotoDocument?.fileName || "",
          st?.schoolIdDocument?.fileName || ""
        ];
        rows.push(line.map(sanitizeCsvCell).join(","));
      }
    }

    const csvContent = rows.join("\r\n");
    const dateStamp = new Date(now()).toISOString().slice(0, 10);

    return {
      ok: true,
      filename: `vishawayantar-irc-registrations-${dateStamp}.csv`,
      contentType: "text/csv; charset=utf-8",
      csv: csvContent,
      rowCount: rows.length - 1
    };
  }

  async function exportAdminRegistrationsXlsx(queryData = {}, contextAuth) {
    assertAdminAuthorized(contextAuth);

    const { teams, filteredSummary } = await listAdminRegistrations(queryData, contextAuth);
    const teamHeaders = [
      "Registration ID",
      "Team Name",
      "School Name",
      "School Board",
      "Grade Category",
      "Team Leader Name",
      "Team Leader Email",
      "Student Count",
      "Registration Date",
      "Registration Status",
      "Payment Status",
      "Confirmation Email Status",
      "Last Successful Login"
    ];

    const toTeamRow = (t) => [
      t.registrationId,
      t.teamName,
      t.schoolName,
      t.schoolBoard,
      t.gradeCategory,
      t.teamLeaderName,
      t.teamLeaderEmail,
      t.studentCount,
      t.createdAtIso,
      t.registrationStatus,
      t.paymentStatus,
      t.emailStatusLabel,
      t.lastLoginAtIso || "Not recorded"
    ];

    const allRegistrationsRows = [teamHeaders, ...teams.map(toTeamRow)];
    const gradeARows = [
      teamHeaders,
      ...teams
        .filter((t) => (t.gradePrefix || getGradePrefix(t.gradeCategory)).toUpperCase() === "A")
        .map(toTeamRow)
    ];
    const gradeBRows = [
      teamHeaders,
      ...teams
        .filter((t) => (t.gradePrefix || getGradePrefix(t.gradeCategory)).toUpperCase() === "B")
        .map(toTeamRow)
    ];
    const gradeCRows = [
      teamHeaders,
      ...teams
        .filter((t) => (t.gradePrefix || getGradePrefix(t.gradeCategory)).toUpperCase() === "C")
        .map(toTeamRow)
    ];

    const studentDetailsHeaders = [
      "Registration ID",
      "Team Name",
      "School Name",
      "School Board",
      "Team Grade Category",
      "Student Slot",
      "Student Role",
      "Student Full Name",
      "Student Grade",
      "Contact Number",
      "Parent / Guardian Name",
      "Email ID",
      "Passport Photo Uploaded",
      "School ID Uploaded"
    ];
    const studentDetailsRows = [studentDetailsHeaders];
    for (const team of teams) {
      for (const st of team.students || []) {
        studentDetailsRows.push([
          team.registrationId,
          team.teamName,
          team.schoolName,
          team.schoolBoard,
          team.gradeCategory,
          st.slot,
          st.role,
          st.fullName,
          st.grade,
          st.contactNumber,
          st.parentName,
          st.emailId,
          st.passportPhotoDocument?.fileName ? "Yes" : "No",
          st.schoolIdDocument?.fileName ? "Yes" : "No"
        ]);
      }
    }

    const schoolSummaryRows = [
      [
        "School Name",
        "Registered Teams",
        "Total Students",
        "Grade A Teams",
        "Grade B Teams",
        "Grade C Teams",
        "Submitted Teams",
        "Paid Teams"
      ],
      ...(filteredSummary.schoolSummary || []).map((s) => [
        s.schoolName,
        s.teamCount,
        s.studentCount,
        s.gradeACount,
        s.gradeBCount,
        s.gradeCCount,
        s.submittedCount,
        s.paidCount
      ])
    ];

    const summaryRows = [
      ["Metric", "Value"],
      ["Official Competition", "Vishawayantar - IRC"],
      ["Total Registered Teams", filteredSummary.totalTeams],
      ["Total Participating Students", filteredSummary.totalStudents],
      ["Total Participating Schools", filteredSummary.totalSchools],
      ["Grade A Teams (Grades 1-3)", filteredSummary.gradeACount],
      ["Grade B Teams (Grades 4-6)", filteredSummary.gradeBCount],
      ["Grade C Teams (Grades 7-10)", filteredSummary.gradeCCount],
      ["Grade A Students", filteredSummary.gradeAStudentsCount],
      ["Grade B Students", filteredSummary.gradeBStudentsCount],
      ["Grade C Students", filteredSummary.gradeCStudentsCount],
      ["Completed (Submitted) Registrations", filteredSummary.submittedCount],
      ["Pending Registrations", filteredSummary.pendingRegistrationsCount],
      ["Inactive / Cancelled Registrations", filteredSummary.inactiveCount],
      ["Payments Paid", filteredSummary.paymentPaidCount],
      ["Payments Pending", filteredSummary.paymentPendingCount],
      ["Payments Failed", filteredSummary.paymentFailedCount],
      ["Confirmation Emails Sent", filteredSummary.emailSentCount],
      ["Confirmation Emails Pending / Retrying", filteredSummary.emailPendingCount],
      ["Confirmation Emails Failed", filteredSummary.emailFailedCount],
      ["Confirmation Emails Not Queued", filteredSummary.emailNotQueuedCount]
    ];

    const buffer = buildXlsxWorkbookBuffer([
      { name: "All Registrations", rows: allRegistrationsRows },
      { name: "Student Details", rows: studentDetailsRows },
      { name: "Grade A", rows: gradeARows },
      { name: "Grade B", rows: gradeBRows },
      { name: "Grade C", rows: gradeCRows },
      { name: "School Summary", rows: schoolSummaryRows },
      { name: "Registration Summary", rows: summaryRows }
    ]);

    const dateStamp = new Date(now()).toISOString().slice(0, 10);
    return {
      ok: true,
      filename: `vishawayantar-irc-registrations-${dateStamp}.xlsx`,
      contentType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer
    };
  }

  async function adminRetryConfirmationEmail(data = {}, contextAuth) {
    assertAdminAuthorized(contextAuth);

    const regIdNorm = cleanString(data?.registrationId, 40).toUpperCase();
    if (!regIdNorm) {
      throw new PortalError("invalid-argument", "Registration ID is required.");
    }
    if (!emailConfig || !emailConfig.configured) {
      throw new PortalError(
        "failed-precondition",
        "Brevo email provider is not configured on the backend."
      );
    }

    const jobId = `confirm_${regIdNorm}`;
    const outboxRef = db.collection("emailOutbox").doc(jobId);
    const outboxSnap = await outboxRef.get();

    if (outboxSnap.exists && outboxSnap.data()?.status === "sent") {
      return {
        ok: true,
        alreadySent: true,
        sent: false,
        registrationId: regIdNorm,
        status: "sent",
        message: `Confirmation email for ${regIdNorm} was already delivered.`
      };
    }

    if (!outboxSnap.exists) {
      const regSnap = await db.collection("registrationIds").doc(regIdNorm).get();
      let uid = regSnap.exists ? regSnap.data()?.uid || regSnap.data()?.ownerUid || "" : "";
      if (!uid) {
        const teamMatch = await db
          .collection("teams")
          .where("registrationId", "==", regIdNorm)
          .limit(1)
          .get();
        if (!teamMatch.empty) {
          uid = teamMatch.docs[0].id;
        }
      }
      if (!uid) {
        throw new PortalError("not-found", `Team ${regIdNorm} not found.`);
      }
      const teamSnap = await db.collection("teams").doc(uid).get();
      if (!teamSnap.exists) {
        throw new PortalError("not-found", `Team ${regIdNorm} not found.`);
      }
      const team = teamSnap.data() || {};
      const toEmail = team.leaderEmail || team.teamLoginEmail || "";
      if (!toEmail) {
        throw new PortalError("failed-precondition", "Team Leader email is missing on record.");
      }
      const nowMs = now();
      await outboxRef.set({
        jobId,
        type: "registration_confirmation",
        to: toEmail,
        registrationId: regIdNorm,
        teamName: team.teamName || "",
        schoolName: team.schoolName || "",
        grade: team.gradeCategory || team.category || "",
        loginUrl:
          emailConfig?.portalLoginUrl ||
          "https://international-robotics-comp.netlify.app/#/portal/login",
        status: "pending",
        attempts: 0,
        maxAttempts: 8,
        nextRetryAtMs: nowMs,
        processingAtMs: null,
        lastError: "",
        createdAtMs: nowMs,
        updatedAtMs: nowMs
      });
    }

    const drainRes = await drainConfirmationOutbox({
      db,
      sendEmail,
      brevoConfig: emailConfig,
      FieldValue,
      batchSize: 1,
      nowMs: now(),
      registrationId: regIdNorm,
      ignoreBackoff: true,
      includeFailedPermanent: true
    });

    const latestSnap = await outboxRef.get();
    const latest = latestSnap.exists ? latestSnap.data() : {};
    const finalStatus = latest?.status || "pending";

    await recordAdminAudit(contextAuth, "email.confirmation.retry", regIdNorm, {
      status: finalStatus,
      sent: drainRes.sent > 0
    });

    return {
      ok: true,
      registrationId: regIdNorm,
      alreadySent: drainRes.skippedAlreadySent > 0 && drainRes.sent === 0,
      sent: drainRes.sent > 0,
      deferred: drainRes.deferred > 0,
      stoppedByQuota: Boolean(drainRes.stoppedByQuota),
      status: finalStatus,
      message:
        drainRes.sent > 0
          ? `Confirmation email sent to Team Leader for ${regIdNorm}.`
          : drainRes.stoppedByQuota
            ? "Daily Brevo email limit reached; confirmation email remains safely queued."
            : latest?.lastError || "Confirmation email retry deferred."
    };
  }

  async function adminPrepareManualRegistration(data = {}, contextAuth) {
    assertAdminAuthorized(contextAuth);
    const prep = await prepareTeamRegistration(data);
    return {
      ok: true,
      uid: prep.uid,
      attemptId: prep.attemptId,
      uploadGrants: prep.uploadGrants
    };
  }

  async function adminFinalizeManualRegistration(data = {}, contextAuth) {
    assertAdminAuthorized(contextAuth);
    const uid = cleanString(data?.uid, 128);
    if (!uid) {
      throw new PortalError("invalid-argument", "Manual registration UID is required.");
    }
    const result = await finalizeTeamRegistration(
      {
        attemptId: data?.attemptId,
        uploadedFiles: data?.uploadedFiles
      },
      { uid }
    );
    await recordAdminAudit(contextAuth, "registration.manual.created", result.registrationId || uid, {
      teamUid: uid,
      registrationId: result.registrationId || ""
    });
    return result;
  }

  async function adminRollbackManualRegistration(data = {}, contextAuth) {
    assertAdminAuthorized(contextAuth);
    const uid = cleanString(data?.uid, 128);
    if (!uid) {
      throw new PortalError("invalid-argument", "Manual registration UID is required.");
    }
    const result = await rollbackRegistration({ attemptId: data?.attemptId }, { uid });
    await recordAdminAudit(contextAuth, "registration.manual.rolled_back", uid, { teamUid: uid });
    return result;
  }

  async function getStudentAsset(queryData, contextAuth) {
    if (!contextAuth?.uid) {
      throw new PortalError("unauthenticated", "Authentication required to access private documents.");
    }
    if (!cloudinaryConfig || !cloudinaryConfig.configured) {
      throw new PortalError(
        "failed-precondition",
        "Private asset storage (Cloudinary) is not configured on the backend."
      );
    }

    const publicId = cleanString(queryData?.publicId, 320);
    if (!publicId || publicId.includes("..")) {
      throw new PortalError("permission-denied", "Access denied to requested asset.");
    }

    let targetUid = contextAuth.uid;
    if (contextAuth.admin === true) {
      const idMatch = /^irc-2026\/teams\/([^/]+)\//.exec(publicId);
      const requestedTeamUid = cleanString(queryData?.teamUid, 128);
      if (!idMatch || (requestedTeamUid && requestedTeamUid !== idMatch[1])) {
        throw new PortalError("permission-denied", "Invalid team document reference.");
      }
      targetUid = idMatch[1];
    } else if (!publicId.startsWith(`irc-2026/teams/${contextAuth.uid}/`)) {
      throw new PortalError("permission-denied", "Access denied to requested asset.");
    }

    const teamSnap = await db.collection("teams").doc(targetUid).get();
    if (!teamSnap.exists) {
      throw new PortalError("not-found", "Team record not found.");
    }

    const team = teamSnap.data();
    let matchedDoc = null;
    for (const st of Array.isArray(team.students) ? team.students : []) {
      if (st?.passportPhotoDocument?.publicId === publicId) {
        matchedDoc = st.passportPhotoDocument;
        break;
      }
      if (st?.schoolIdDocument?.publicId === publicId) {
        matchedDoc = st.schoolIdDocument;
        break;
      }
    }

    if (!matchedDoc) {
      throw new PortalError("permission-denied", "Asset does not belong to the requested team record.");
    }

    try {
      const downloaded = await cloudinary.fetchAuthenticatedAssetBytes(cloudinaryConfig, {
        fullPublicId: publicId,
        resourceType: matchedDoc.resourceType || "image",
        format: matchedDoc.format || ""
      });
      return {
        contentType: matchedDoc.fileType || downloaded.contentType,
        fileName: matchedDoc.fileName || "document",
        buffer: downloaded.buffer
      };
    } catch (err) {
      if (err?.code === "CLOUDINARY_QUOTA_EXCEEDED") {
        throw new PortalError("resource-exhausted", err.message, { quotaService: "cloudinary" });
      }
      throw new PortalError("unavailable", err.message || "Unable to fetch private student document.");
    }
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
    if (
      !record.valid ||
      String(record.paymentStatus || "").toLowerCase() !== "paid" ||
      (regId && record.registrationId !== regId)
    ) {
      return { valid: false, message: "Entry pass verification mismatch." };
    }

    // Strict privacy: NEVER include student names, emails, phone numbers, or asset IDs.
    return {
      valid: true,
      registrationId: record.registrationId,
      teamName: record.teamName,
      schoolName: record.schoolName,
      registrationStatus: record.registrationStatus
    };
  }

  return {
    getPortalStatus,
    setPortalStatus,
    getAdminSettings,
    updateAdminSettings,
    checkTeamNameAvailability,
    prepareTeamRegistration,
    finalizeTeamRegistration,
    rollbackRegistration,
    createRazorpayPaymentOrder,
    verifyRazorpayPayment,
    markRazorpayPaymentFailed,
    adminRefundRazorpayPayment,
    adminReconcileRazorpayPayment,
    cleanupStaleDrafts,
    drainEmailQueue,
    teamLogin,
    getAuthenticatedTeamDashboard,
    requestPasswordResetOtp,
    verifyPasswordResetOtp,
    completePasswordResetWithOtp,
    listAdminRegistrations,
    listAdminUsers,
    setAdminUserAccess,
    listAdminAuditLogs,
    exportAdminRegistrationsCsv,
    exportAdminRegistrationsXlsx,
    adminRetryConfirmationEmail,
    adminPrepareManualRegistration,
    adminFinalizeManualRegistration,
    adminRollbackManualRegistration,
    getStudentAsset,
    verifyEntryPassPublic
  };
}

module.exports = {
  PortalError,
  MAX_FILE_BYTES,
  OTP_EXPIRY_MS,
  OTP_COOLDOWN_MS,
  OTP_MAX_PER_HOUR,
  OTP_MAX_ATTEMPTS,
  LOGIN_RATE_WINDOW_MS,
  LOGIN_MAX_FAILURES,
  GRADE_SEQUENCE_START,
  normalizeTeamName,
  getGradePrefix,
  formatGradeRegistrationId,
  validateRegistrationPayload,
  hashOtp,
  verifyOtpHash,
  assertValidCloudinaryPublicId,
  createNetlifyPortalHandlers
};
