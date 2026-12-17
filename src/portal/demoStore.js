/**
 * Frontend-Only Demo Mode Local Storage Adapter.
 *
 * IMPORTANT:
 * - Saves demo registrations ONLY in the browser's `localStorage` (`vsh_irc_demo_teams_v1`).
 * - Executes zero Firebase or backend network calls.
 * - Intended solely for frontend preview/testing — localStorage is NOT production security.
 */

import { DUPLICATE_TEAM_NAME_MESSAGE, STUDENT_COUNT } from "./registrationConfig.js";

export const DEMO_STORAGE_KEY = "vsh_irc_demo_teams_v1";
const ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function getStorage(customStorage = null) {
  if (customStorage) return customStorage;
  if (typeof globalThis.localStorage !== "undefined") return globalThis.localStorage;
  return null;
}

function readDemoStore(customStorage = null) {
  const store = getStorage(customStorage);
  if (!store) return {};
  try {
    const raw = store.getItem(DEMO_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeDemoStore(records, customStorage = null) {
  const store = getStorage(customStorage);
  if (!store) {
    throw new Error("LOCAL_STORAGE_UNAVAILABLE");
  }
  store.setItem(DEMO_STORAGE_KEY, JSON.stringify(records));
}

function resolveGradePrefix(grade = "") {
  const norm = String(grade || "").trim();
  if (norm.startsWith("Grade A")) return "A";
  if (norm.startsWith("Grade B")) return "B";
  if (norm.startsWith("Grade C")) return "C";
  return "A";
}

function normalizeTeamName(name = "") {
  return String(name || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function generateDemoRegistrationId(existingRecords = {}, grade = "Grade A") {
  const prefix = resolveGradePrefix(grade);
  let maxSeq = 1000;
  for (const key of Object.keys(existingRecords || {})) {
    if (key.startsWith(prefix)) {
      const n = Number(key.slice(prefix.length));
      if (Number.isInteger(n) && n > maxSeq) {
        maxSeq = n;
      }
    }
  }
  return `${prefix}${maxSeq + 1}`;
}

function deriveGradeCategory(students = []) {
  const grades = Array.from(
    new Set(
      students
        .map((s) => s?.fields?.grade || s?.grade || "")
        .map((g) => g.trim())
        .filter(Boolean)
    )
  );
  if (grades.length === 0) return "Pending Grade Selection";
  if (grades.length === 1) return grades[0];
  return grades.join(" · ");
}

function formatDateDisplay(value) {
  if (!value) return "Pending";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

export function normalizeDemoTeamRecord(raw) {
  const students = Array.isArray(raw.students) ? raw.students : [];
  const enrolledCount = students.length;
  const registrationType =
    raw.registrationType === "individual" || enrolledCount === 1 ? "individual" : "team";

  return {
    isVerifiedSession: true,
    isDemoRecord: true,
    uid: `demo-${raw.registrationId}`,
    ownerUid: `demo-${raw.registrationId}`,
    registrationId: raw.registrationId,
    registrationType,
    registrationTypeLabel:
      raw.registrationTypeLabel || (registrationType === "individual" ? "Individual" : "Team"),
    studentCount: Number(raw.studentCount || enrolledCount || 0),
    verificationToken: raw.verificationToken || raw.registrationId,
    teamName: raw.teamName,
    schoolName: raw.schoolName,
    schoolBoard: raw.schoolBoard,
    teamLoginEmail: raw.teamLoginEmail || raw.leaderEmail,
    leaderEmail: raw.leaderEmail || raw.teamLoginEmail,
    registrationInfo: {
      competitionCategory: raw.competitionCategory || deriveGradeCategory(students),
      status: raw.registrationStatus || "Demo Submitted",
      submittedAt: formatDateDisplay(raw.createdAt),
      portalMode: "Frontend Demo Mode (localStorage)"
    },
    paymentStatus: {
      state: "Pending",
      label: "Pending (Demo Mode — No Payment Processed)",
      amount: "Pending Fee Rule",
      gatewayRef: "Not Available",
      paymentDate: "Not Available"
    },
    paymentHistory: [],
    students: [1, 2, 3, 4].map((num) => {
      const found = students.find((s) => Number(s.studentIndex) === num);
      if (!found) {
        return {
          index: num,
          role: num === 1 ? "Team Leader" : "Optional Member",
          enrolled: false,
          status: "Not Registered (Optional)"
        };
      }
      const f = found.fields || found;
      const passportMeta = f.passportPhoto || null;
      const docMeta = f.schoolIdPhoto || null;
      return {
        index: num,
        role: found.role || (num === 1 ? "Team Leader" : "Team Member"),
        enrolled: true,
        fullName: f.fullName || "",
        grade: f.grade || "",
        contactNumber: f.contactNumber || "",
        parentName: f.parentName || "",
        emailId: f.emailId || "",
        passportPhotoDocument: passportMeta
          ? {
              fileName: passportMeta.fileName || passportMeta.name || "Passport Photo",
              contentType: passportMeta.contentType || passportMeta.type || "",
              storageMode: "local-demo"
            }
          : null,
        schoolIdDocument: docMeta
          ? {
              fileName: docMeta.fileName || docMeta.name || "Selected ID",
              contentType: docMeta.contentType || docMeta.type || "",
              storageMode: "local-demo"
            }
          : null,
        status: "Demo Saved (Local)"
      };
    })
  };
}

function normalizeDemoTeamName(value = "") {
  return String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
}

export async function submitDemoRegistration(payload, customStorage = null) {
  const submittedStudents = Array.isArray(payload.students) ? payload.students : [];
  if (submittedStudents.length > STUDENT_COUNT) {
    return {
      ok: false,
      code: "TEAM_MAX_STUDENTS_EXCEEDED",
      message: "Maximum 4 students are allowed per team."
    };
  }
  const leader = submittedStudents.find((s) => Number(s.studentIndex) === 1);
  if (!leader || !String(leader?.fields?.fullName || "").trim()) {
    return {
      ok: false,
      code: "MISSING_TEAM_LEADER",
      message: "Student 1 (Team Leader) details are required."
    };
  }
  const teamNameNormalized = normalizeDemoTeamName(payload.teamName);
  if (!teamNameNormalized || teamNameNormalized.length < 2) {
    return {
      ok: false,
      code: "MISSING_TEAM_NAME",
      message: "Team Name (Login Username) is required."
    };
  }
  const leaderEmail = (leader?.fields?.emailId || "").trim();
  const teamLoginEmail = String(payload.teamLoginEmail || leaderEmail).trim();
  const teamLoginEmailLower = teamLoginEmail.toLowerCase();
  const leaderEmailLower = leaderEmail.toLowerCase();
  const password = String(payload.password || "");

  if (!teamLoginEmail) {
    return {
      ok: false,
      code: "MISSING_TEAM_EMAIL",
      message: "Team Login Email ID is required."
    };
  }
  if (password && password.length < 8) {
    return {
      ok: false,
      code: "WEAK_PASSWORD",
      message: "Password must be at least 8 characters long."
    };
  }

  try {
    const records = readDemoStore(customStorage);
    const duplicateTeamName = Object.values(records).find(
      (rec) => normalizeDemoTeamName(rec.teamName) === teamNameNormalized
    );
    if (duplicateTeamName) {
      return {
        ok: false,
        code: "TEAM_NAME_ALREADY_REGISTERED",
        message: DUPLICATE_TEAM_NAME_MESSAGE
      };
    }
    const duplicate = Object.values(records).find(
      (rec) => (rec.teamLoginEmailLower || rec.leaderEmailLower) === teamLoginEmailLower
    );
    if (duplicate) {
      return {
        ok: false,
        code: "EMAIL_ALREADY_REGISTERED",
        message: "This Team Login Email ID is already registered."
      };
    }

    const leaderGrade = leader?.fields?.grade || "";
    const registrationId = generateDemoRegistrationId(records, leaderGrade);
    const verificationToken = `demo_${registrationId.toLowerCase()}`;

    const sanitizedStudents = (payload.students || []).map((student) => {
      const f = student.fields || {};
      const passport = f.passportPhoto;
      const photo = f.schoolIdPhoto;
      return {
        studentIndex: student.studentIndex,
        role: student.role || (student.studentIndex === 1 ? "Team Leader" : "Member"),
        schoolName: payload.schoolName,
        schoolBoard: payload.schoolBoard,
        fields: {
          fullName: f.fullName || "",
          grade: f.grade || "",
          contactNumber: f.contactNumber || "",
          parentName: f.parentName || "",
          emailId: f.emailId || "",
          passportPhoto: passport
            ? {
                fileName: passport.name || passport.fileName || "Passport Photo",
                contentType: passport.type || passport.contentType || "",
                size: passport.size || 0,
                storageMode: "local-demo"
              }
            : null,
          schoolIdPhoto: photo
            ? {
                fileName: photo.name || photo.fileName || "Selected ID",
                contentType: photo.type || photo.contentType || "",
                size: photo.size || 0,
                storageMode: "local-demo"
              }
            : null
        }
      };
    });

    const registrationType = sanitizedStudents.length === 1 ? "individual" : "team";
    const registrationTypeLabel = registrationType === "individual" ? "Individual" : "Team";

    const record = {
      isDemoRecord: true,
      registrationId,
      registrationType,
      registrationTypeLabel,
      studentCount: sanitizedStudents.length,
      verificationToken,
      teamName: payload.teamName,
      schoolName: payload.schoolName,
      schoolSource: payload.schoolSource || "directory",
      schoolBoard: payload.schoolBoard,
      schoolBoardSource: payload.schoolBoardSource || "preset",
      teamLoginEmail,
      teamLoginEmailLower,
      demoPassword: password || "DemoPass#2026",
      leaderEmail: leaderEmail || teamLoginEmail,
      leaderEmailLower: leaderEmailLower || teamLoginEmailLower,
      competitionCategory: deriveGradeCategory(sanitizedStudents),
      registrationStatus: "Demo Submitted",
      paymentStatus: "Pending",
      students: sanitizedStudents,
      createdAt: new Date().toISOString()
    };

    records[registrationId] = record;
    writeDemoStore(records, customStorage);

    return {
      ok: true,
      isDemo: true,
      code: "DEMO_REGISTRATION_SAVED",
      registrationId,
      registrationType,
      registrationTypeLabel,
      studentCount: sanitizedStudents.length,
      teamName: payload.teamName,
      teamLoginEmail,
      leaderEmail: leaderEmail || teamLoginEmail,
      emailSent: false,
      emailStatusMessage: "Demo Mode: saved locally in browser localStorage (no confirmation email sent).",
      message:
        registrationType === "individual"
          ? "Your individual student registration has been successfully completed!"
          : "Your team registration has been successfully completed!",
      team: normalizeDemoTeamRecord(record)
    };
  } catch {
    return {
      ok: false,
      code: "DEMO_STORAGE_ERROR",
      message: "Could not save demo registration in browser localStorage."
    };
  }
}

export function generateDemoOtpCode() {
  const bytes = new Uint8Array(4);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const num = ((bytes[0] << 16) | (bytes[1] << 8) | bytes[2]) % 900000;
  return String(100000 + num);
}

export async function issueDemoOtp({ registrationId, email }, customStorage = null) {
  const regIdNorm = String(registrationId || "").trim().toUpperCase();
  const emailNorm = String(email || "").trim().toLowerCase();

  if (!regIdNorm || !emailNorm) {
    return {
      ok: false,
      code: "MISSING_CREDENTIALS",
      message: "Enter both Registration ID and Registered Email to generate a DEMO OTP."
    };
  }

  const records = readDemoStore(customStorage);
  const matched = records[regIdNorm];

  if (!matched || matched.leaderEmailLower !== emailNorm) {
    return {
      ok: false,
      code: "DEMO_TEAM_NOT_FOUND",
      message:
        "No demo registration found matching that Registration ID and Registered Email."
    };
  }

  const demoOtp = generateDemoOtpCode();
  matched.demoOtp = demoOtp;
  matched.demoOtpIssuedAt = new Date().toISOString();
  records[regIdNorm] = matched;
  writeDemoStore(records, customStorage);

  return {
    ok: true,
    isDemo: true,
    registrationId: regIdNorm,
    email: matched.leaderEmail,
    demoOtp,
    message: "DEMO OTP generated locally for testing — No Email Sent."
  };
}

export async function authenticateDemoParticipant(
  { teamName = "", registrationId, email = "", password, verificationValue },
  customStorage = null
) {
  const teamNameNorm = normalizeTeamName(teamName);
  const regIdNorm = String(registrationId || "").trim().toUpperCase();
  const emailNorm = String(email || "").trim().toLowerCase();
  const secretNorm = String(password !== undefined ? password : verificationValue || "");

  const records = readDemoStore(customStorage);

  // Team Name + Password + Team Registration ID mode
  if (teamNameNorm) {
    if (!regIdNorm || !secretNorm) {
      return {
        ok: false,
        code: "MISSING_CREDENTIALS",
        message: "Team Name (Username), Password, and Team Registration ID are all required."
      };
    }

    const matched = records[regIdNorm];
    if (
      !matched ||
      normalizeTeamName(matched.teamName) !== teamNameNorm ||
      matched.demoPassword !== secretNorm
    ) {
      return {
        ok: false,
        code: "INVALID_CREDENTIALS",
        message: "Invalid Team Name, Team Registration ID, or Password. Access Denied."
      };
    }

    return {
      ok: true,
      isDemo: true,
      team: normalizeDemoTeamRecord(matched)
    };
  }

  // Legacy email/OTP mode preserved for unit test compatibility
  if (!emailNorm || !secretNorm) {
    return {
      ok: false,
      code: "MISSING_CREDENTIALS",
      message: "Team credentials are required."
    };
  }

  const matched = regIdNorm
    ? records[regIdNorm]
    : Object.values(records).find(
        (rec) => (rec.teamLoginEmailLower || rec.leaderEmailLower) === emailNorm
      );

  if (
    !matched ||
    (matched.teamLoginEmailLower || matched.leaderEmailLower) !== emailNorm
  ) {
    return {
      ok: false,
      code: "DEMO_TEAM_NOT_FOUND",
      message: "Invalid Team credentials. Access Denied."
    };
  }

  if (matched.demoPassword !== secretNorm && matched.demoOtp !== secretNorm) {
    return {
      ok: false,
      code: "INVALID_CREDENTIALS",
      message: "Invalid Team credentials. Access Denied."
    };
  }

  return {
    ok: true,
    isDemo: true,
    team: normalizeDemoTeamRecord(matched)
  };
}

export function createDemoPortalBackend(customStorage = null) {
  let currentDemoRegId = null;

  return {
    async checkTeamNameAvailability(teamName) {
      const target = normalizeDemoTeamName(teamName);
      if (!target || target.length < 2) {
        return { ok: true, available: true, normalized: target, message: "" };
      }
      const records = readDemoStore(customStorage);
      const taken = Object.values(records).some(
        (rec) => normalizeDemoTeamName(rec.teamName) === target
      );
      return {
        ok: true,
        available: !taken,
        normalized: target,
        message: taken ? DUPLICATE_TEAM_NAME_MESSAGE : ""
      };
    },
    async submitTeamRegistration(payload) {
      return submitDemoRegistration(payload, customStorage);
    },
    async issueDemoOtp({ registrationId, email }) {
      return issueDemoOtp({ registrationId, email }, customStorage);
    },
    async authenticateParticipant({ teamName = "", registrationId, email = "", password, verificationValue }) {
      const res = await authenticateDemoParticipant(
        { teamName, registrationId, email, password, verificationValue },
        customStorage
      );
      currentDemoRegId = res.ok ? res.team.registrationId : null;
      return res;
    },
    async fetchParticipantDashboard() {
      if (!currentDemoRegId) {
        return { ok: false, code: "NOT_AUTHENTICATED", data: null };
      }
      const records = readDemoStore(customStorage);
      const matched = records[currentDemoRegId];
      if (!matched) {
        currentDemoRegId = null;
        return { ok: false, code: "DEMO_TEAM_NOT_FOUND", data: null };
      }
      return { ok: true, data: normalizeDemoTeamRecord(matched) };
    },
    async signOutParticipant() {
      currentDemoRegId = null;
      return { ok: true };
    }
  };
}
