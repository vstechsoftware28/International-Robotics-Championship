/**
 * Registration Portal Schema & Stepper Configuration.
 *
 * NOTE: Student field names will be supplied separately.
 * Leave `STUDENT_FIELD_SCHEMA` empty until the exact fields are provided.
 * Adding `{ id, label, type, placeholder, required }` entries here will
 * automatically render those fields across Student 1–4 and wire them
 * into the live registration progress stepper.
 */

const ENV_PORTAL_MODE =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_PORTAL_MODE
    ? String(import.meta.env.VITE_PORTAL_MODE).trim().toLowerCase()
    : "";

/**
 * Default production portal mode connects to the Competition Website's own
 * configured Firebase project (via VITE_FIREBASE_* environment variables).
 * Set `VITE_PORTAL_MODE=demo` only for offline UI previewing.
 */
export const PORTAL_MODE = ENV_PORTAL_MODE === "demo" ? "demo" : "firebase";

export function isDemoMode() {
  return PORTAL_MODE === "demo";
}

export const STUDENT_COUNT = 4;

/**
 * Centralized School Directory.
 * Add or remove official school names here; duplicates are filtered automatically.
 * Future Admin Dashboard updates can pass Firestore-managed schools into `getAvailableSchools()`.
 */
export const DEFAULT_SCHOOLS = [
  "Dnyansagar Gurukul English Medium School",
  "Little Angles School Malegaon",
  "Siddhi Educational Academy",
  "Seri English School",
  "Indo British Global School",
  "Sanskriti School",
  "Sanskruti International School",
  "The Lexicon International School",
  "Rising Star CBSE School & Jr College",
  "G H Raisoni Public School",
  "Indo Scots Global School",
  "VIBGYOR Kids Pre School",
  "CP Goenka International School",
  "Mount Litera Zee School",
  "Pune Public School",
  "Dhole Patil School For Excellence",
  "D.A.V. Public School",
  "MIT World Peace School",
  "SNBP International School",
  "Phoenix World School",
  "OWS World School",
  "Prodigy Public School",
  "Saraswati English Medium School",
  "Wellington College International School",
  "Ryan International Academy",
  "My Kalyani International School",
  "Suyog Sunderji Wisdom School",
  "Billabong High International School",
  "Fortune High School",
  "Priyadarshini English Medium School",
  "Pune International Public School",
  "New Blossom Public School",
  "Pune International School",
  "D Y Patil International School",
  "Priyadarshani School",
  "Sanskar Gurukul CBSE School",
  "Galaxy International School",
  "Radcliffe School",
  "SNBP International School & College",
  "Vishwashanti Gurukul",
  "Innovative World School (IWS)",
  "APEX INTERNATIONAL SCHOOL",
  "Guru Global School",
  "ORCHIDS The International School",
  "S.P. INTERNATIONAL SCHOOL & JR COLLEGE",
  "Pune Cambridge Public School & Jr. College",
  "Indrayani International School & Jr College",
  "Abhinav Education Society's English Medium School & Junior College",
  "Aaryans World School",
  "Euro School",
  "Dhruv Global School",
  "JSPM'S JAYAWANT PUBLIC SCHOOL",
  "Delhi Public School",
  "SERI International School",
  "Podar International School",
  "VIBGYOR High School",
  "New Times International School",
  "Bharati Vidyapeeth's English Medium School",
  "C M International School",
  "Millennium National School",
  "RIMS International School and Junior College",
  "Trinity International School",
  "Nutan English Medium School",
  "Vidya Pratishthan's Nanded City Public School",
  "Oxford International School",
  "Gurukul Public School Khamtane",
  "Priyadarshani Group Of School",
  "Sanskar Group of Education",
  "Everest Group Of Schools",
  "GG International School",
  "Abhinav Vidyalay",
  "Global Indian International School, Pune",
  "Holy Cross Convent High School",
  "GEMS English School",
  "Arya Gurukul",
  "Shaheen Group of Institutions",
  "Scholars Group"
];

export const SCHOOL_OTHER_VALUE = "__OTHER__";

export const SCHOOL_BOARD_OPTIONS = ["MSBSHE", "CBSE", "ICSE", "OTHER"];

/**
 * Deduplicates and preserves original school name casing while excluding empty
 * entries or manual "Other" duplicates.
 */
export function normalizeSchoolList(schools = DEFAULT_SCHOOLS) {
  if (!Array.isArray(schools)) return [];
  const seen = new Map();

  for (const rawName of schools) {
    if (typeof rawName !== "string") continue;
    const trimmed = rawName.trim();
    if (!trimmed) continue;

    const key = trimmed.toLowerCase();
    if (key === "other" || seen.has(key)) continue;
    seen.set(key, trimmed);
  }

  return Array.from(seen.values());
}

/**
 * Returns the active deduplicated school list, ready to accept an optional
 * Admin Dashboard / Firestore school array in a future update.
 */
export function getAvailableSchools(adminSchools = null) {
  const source = Array.isArray(adminSchools) ? adminSchools : DEFAULT_SCHOOLS;
  return normalizeSchoolList(source);
}

export const STUDENT_GRADE_OPTIONS = [
  "Grade A (1–3 Standard)",
  "Grade B (4–6 Standard)",
  "Grade C (7–10 Standard)"
];

export const MAX_PASSPORT_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_ID_MIME_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "application/pdf"
];

export const ALLOWED_ID_EXTENSIONS = [".jpg", ".jpeg", ".png", ".pdf"];

/**
 * Exact student fields used across Student 1 (Team Leader) and Students 2–4.
 */
export const STUDENT_FIELD_SCHEMA = [
  {
    id: "fullName",
    label: "Full Name",
    type: "text",
    placeholder: "Enter Student Full Name"
  },
  {
    id: "grade",
    label: "Grade",
    type: "select",
    placeholder: "Select Grade",
    options: STUDENT_GRADE_OPTIONS
  },
  {
    id: "contactNumber",
    label: "Contact Number",
    type: "tel",
    placeholder: "Enter WhatsApp Contact Number",
    hint: "WhatsApp number preferred."
  },
  {
    id: "parentName",
    label: "Parent / Guardian Name",
    type: "text",
    placeholder: "Enter Parent / Guardian Full Name"
  },
  {
    id: "emailId",
    label: "Email ID",
    type: "email",
    placeholder: "Enter Email ID"
  },
  {
    id: "passportPhoto",
    label: "Passport Size Photo (Recent Photograph)",
    type: "file",
    accept: ".jpg,.jpeg,.png,image/jpeg,image/png",
    maxSizeBytes: MAX_PASSPORT_PHOTO_BYTES,
    allowedExtensions: [".jpg", ".jpeg", ".png"],
    allowedMimeTypes: ["image/jpeg", "image/jpg", "image/png"],
    buttonLabel: "Choose Photo",
    changeButtonLabel: "Change Photo",
    acceptedText: "Accepted: JPG, JPEG, PNG (Max 5 MB)",
    hint: "Please upload your recent passport-size photograph.",
    previewVariant: "passport"
  },
  {
    id: "schoolIdPhoto",
    label: "Student School ID Photo",
    type: "file",
    accept: ".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf",
    allowedExtensions: [".jpg", ".jpeg", ".png", ".pdf"],
    allowedMimeTypes: ["image/jpeg", "image/jpg", "image/png", "application/pdf"],
    buttonLabel: "Choose ID File",
    changeButtonLabel: "Change ID File",
    acceptedText: "Accepted: JPG, JPEG, PNG, PDF",
    hint: "Allowed formats: JPG, JPEG, PNG, PDF",
    previewVariant: "document"
  }
];

export function validateStudentFile(file, field) {
  if (!file) {
    return { ok: false, reason: "missing", message: "No file selected." };
  }

  const lowerName = String(file.name || "").toLowerCase();
  const allowedExt = field?.allowedExtensions || [".jpg", ".jpeg", ".png", ".pdf"];
  const allowedMime = field?.allowedMimeTypes || [
    "image/jpeg",
    "image/jpg",
    "image/png",
    "application/pdf"
  ];

  const extOk = allowedExt.some((ext) => lowerName.endsWith(ext));
  const mimeOk = !file.type || allowedMime.includes(String(file.type).toLowerCase());
  if (!extOk || !mimeOk) {
    const formatsLabel = allowedExt.map((e) => e.replace(".", "").toUpperCase()).join(", ");
    return {
      ok: false,
      reason: "format",
      message: `Invalid format. Only ${formatsLabel} files are allowed.`
    };
  }

  if (field?.maxSizeBytes && file.size > field.maxSizeBytes) {
    const maxMb = Math.round(field.maxSizeBytes / (1024 * 1024));
    return {
      ok: false,
      reason: "size",
      message: `File is too large. Maximum allowed size is ${maxMb} MB.`
    };
  }

  return { ok: true };
}

export const REGISTRATION_STEPS = [
  {
    id: "team",
    code: "01",
    title: "Team Details",
    subtitle: "School, board & team identity",
    required: true,
    targetSelector: "#portal-step-team"
  },
  {
    id: "student-1",
    code: "02",
    title: "Student 1 (Team Leader)",
    subtitle: "Compulsory team leader details",
    required: true,
    targetSelector: "#portal-step-student-1"
  },
  {
    id: "student-2",
    code: "03",
    title: "Student 2 Details",
    subtitle: "Optional team member",
    required: false,
    targetSelector: "#portal-step-student-2"
  },
  {
    id: "student-3",
    code: "04",
    title: "Student 3 Details",
    subtitle: "Optional team member",
    required: false,
    targetSelector: "#portal-step-student-3"
  },
  {
    id: "student-4",
    code: "05",
    title: "Student 4 Details",
    subtitle: "Optional team member",
    required: false,
    targetSelector: "#portal-step-student-4"
  },
  {
    id: "submit",
    code: "06",
    title: "Review & Submit",
    subtitle: "Confirm & await backend confirmation",
    targetSelector: "#portal-step-submit"
  }
];

export const DUPLICATE_TEAM_NAME_MESSAGE =
  "This Team Name is already registered by another team. Please choose a different Team Name.";

export const REGISTRATION_REQUIRED_TEAM_FIELDS = 5;
export const REGISTRATION_REQUIRED_LEADER_FIELDS = STUDENT_FIELD_SCHEMA.length; // 7
export const TOTAL_REQUIRED_REGISTRATION_FIELDS =
  REGISTRATION_REQUIRED_TEAM_FIELDS + REGISTRATION_REQUIRED_LEADER_FIELDS;

/**
 * Computes completion percentage strictly from required registration fields
 * (5 Team Details + 7 Student 1 Team Leader fields & valid uploaded files).
 * Optional team member fields (Students 2-4) never reduce progress percentage.
 * Reaches 100% only when all 12 required fields/uploads are complete and valid.
 */
export function calculateRegistrationProgress({
  teamValidCount = 0,
  leaderValidCount = 0,
  teamComplete = false,
  leaderComplete = false,
  isSubmitted = false
} = {}) {
  const safeTeamValid = Math.max(
    0,
    Math.min(REGISTRATION_REQUIRED_TEAM_FIELDS, Number(teamValidCount) || 0)
  );
  const safeLeaderValid = Math.max(
    0,
    Math.min(REGISTRATION_REQUIRED_LEADER_FIELDS, Number(leaderValidCount) || 0)
  );
  const completedRequiredFields = safeTeamValid + safeLeaderValid;
  const allRequiredComplete =
    Boolean(isSubmitted) ||
    (Boolean(teamComplete) &&
      Boolean(leaderComplete) &&
      completedRequiredFields === TOTAL_REQUIRED_REGISTRATION_FIELDS);

  const percent = allRequiredComplete
    ? 100
    : completedRequiredFields === 0
      ? 0
      : Math.min(
          99,
          Math.round((completedRequiredFields / TOTAL_REQUIRED_REGISTRATION_FIELDS) * 100)
        );

  return {
    percent,
    completedRequiredFields,
    totalRequiredFields: TOTAL_REQUIRED_REGISTRATION_FIELDS,
    allRequiredComplete
  };
}

export function createEmptyDashboardTemplate() {
  return {
    isVerifiedSession: false,
    ownerUid: "",
    teamName: "Awaiting Team Registration",
    registrationId: "VSH-2026-PENDING",
    verificationToken: "",
    schoolName: "Pending School Selection",
    schoolBoard: "Pending Board Selection",
    leaderEmail: "",
    registrationInfo: {
      competitionCategory: "Pending Grade Selection",
      status: "Not Confirmed",
      submittedAt: "Pending Submission",
      portalMode: "Firestore Integration Ready"
    },
    paymentStatus: {
      state: "Pending",
      label: "Awaiting Verified Payment Confirmation",
      amount: "Pending Fee Rule",
      gatewayRef: "Not Available",
      paymentDate: "Not Available"
    },
    paymentHistory: [],
    students: [1, 2, 3, 4].map((num) => ({
      index: num,
      role: num === 1 ? "Team Leader" : "Optional Member",
      enrolled: false,
      status: "Awaiting Authenticated Session"
    }))
  };
}
