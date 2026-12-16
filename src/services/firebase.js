import { getApp, getApps, initializeApp } from "firebase/app";
import {
  EmailAuthProvider,
  getAuth,
  getIdTokenResult,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  verifyBeforeUpdateEmail
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  orderBy,
  query
} from "firebase/firestore";
import { isDemoMode } from "../portal/registrationConfig.js";
import { optimizeStudentDocumentFile } from "../portal/imageOptimizer.js";

const ENV = typeof import.meta !== "undefined" && import.meta.env ? import.meta.env : {};

const ALLOWED_PROJECT_ID = "international-robotics-c-39d9c";

const firebaseConfig = {
  apiKey: ENV.VITE_FIREBASE_API_KEY || "",
  authDomain: ENV.VITE_FIREBASE_AUTH_DOMAIN || "",
  projectId: ENV.VITE_FIREBASE_PROJECT_ID || "",
  storageBucket: ENV.VITE_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: ENV.VITE_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: ENV.VITE_FIREBASE_APP_ID || "",
  measurementId: ENV.VITE_FIREBASE_MEASUREMENT_ID || ""
};

const PORTAL_API_BASE = String(ENV.VITE_PORTAL_API_BASE || "/api").replace(/\/+$/, "");
const RAZORPAY_KEY_ID = String(ENV.VITE_RAZORPAY_KEY_ID || "").trim();

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId &&
      firebaseConfig.projectId === ALLOWED_PROJECT_ID &&
      firebaseConfig.appId
  );
}

export function getGradePrefix(grade = "") {
  const norm = String(grade || "").trim();
  if (norm.startsWith("Grade A")) return "A";
  if (norm.startsWith("Grade B")) return "B";
  if (norm.startsWith("Grade C")) return "C";
  return "";
}

export function normalizeTeamName(name = "") {
  return String(name || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function generateUniqueRegistrationId(prefix = "A") {
  const cleanPrefix = String(prefix || "A").trim().toUpperCase();
  if (cleanPrefix === "A" || cleanPrefix === "B" || cleanPrefix === "C") {
    const num = 1001 + Math.floor(Math.random() * 8999);
    return `${cleanPrefix}${num}`;
  }
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `${cleanPrefix}-${suffix}`;
}

let cachedServices = null;

function ensureFirebaseServices() {
  if (isDemoMode()) {
    throw new Error("Firebase execution is disabled in demo mode.");
  }
  if (
    firebaseConfig.projectId &&
    firebaseConfig.projectId !== ALLOWED_PROJECT_ID
  ) {
    throw new Error(
      `Security block: Competition Website must connect only to Firebase project "${ALLOWED_PROJECT_ID}".`
    );
  }
  if (!isFirebaseConfigured()) {
    throw new Error(
      "Firebase environment variables (VITE_FIREBASE_*) are missing or misconfigured. Check .env.local or .env.example."
    );
  }
  if (!cachedServices) {
    const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
    const auth = getAuth(app);
    const db = getFirestore(app);
    cachedServices = { app, auth, db };
  }
  return cachedServices;
}

function sanitizeUserFacingErrorMessage(
  rawMessage,
  fallbackMessage = "Unable to complete your request right now. Please try again."
) {
  const clean = String(rawMessage || "").trim();
  if (!clean) return fallbackMessage;
  if (
    /vercel|netlify|function_invocation|endpoint|\/api\/|http\s*\d{3}|signed upload|public_id|stack|\bat\s+\w+\s*\(|unexpected token|failed to fetch|networkerror|econnrefused|enotfound|internal server|server error|syntaxerror/i.test(
      clean
    )
  ) {
    return fallbackMessage;
  }
  return clean;
}

function mapFirebaseError(err, fallbackMessage) {
  const code = String(err?.code || "");
  const rawMessage = String(err?.message || "").trim();

  if (code === "auth/email-already-in-use") {
    return new Error(
      "This Team Login Email ID is already registered. Please use Participant Login or Forgot Password."
    );
  }
  if (
    code === "auth/invalid-credential" ||
    code === "auth/wrong-password" ||
    code === "auth/user-not-found"
  ) {
    return new Error("Invalid Team Email ID or Password. Access Denied.");
  }
  if (code === "auth/too-many-requests") {
    return new Error("Too many failed attempts. Please wait a few minutes and try again.");
  }
  if (code === "auth/weak-password") {
    return new Error("Password must be at least 8 characters long.");
  }
  if (code === "auth/requires-recent-login") {
    return new Error("For security, please reauthenticate with your current password before updating credentials.");
  }
  if (code === "auth/operation-not-allowed") {
    return new Error("Account email update is currently unavailable. Please contact support.");
  }
  if (rawMessage) {
    const cleaned = rawMessage.replace(/^FirebaseError:\s*/i, "");
    return new Error(sanitizeUserFacingErrorMessage(cleaned, fallbackMessage));
  }
  return new Error(fallbackMessage);
}

function normalizeStudentSlotForDashboard(slotDoc, index) {
  const slotNum = index + 1;
  const defaultRole = slotNum === 1 ? "Team Leader" : `Member ${slotNum}`;
  if (!slotDoc || slotDoc.empty) {
    return {
      index: slotNum,
      role: defaultRole,
      enrolled: false,
      status: "Not Registered (Optional)",
      fullName: "",
      grade: "",
      contactNumber: "",
      parentName: "",
      emailId: "",
      passportPhotoDocument: null,
      schoolIdDocument: null
    };
  }
  const f = slotDoc.fields || slotDoc;
  return {
    index: Number(slotDoc.slot || slotDoc.studentIndex || slotNum),
    role: slotDoc.role || defaultRole,
    enrolled: true,
    status: "Registered",
    fullName: f.fullName || "",
    grade: f.grade || "",
    contactNumber: f.contactNumber || "",
    parentName: f.parentName || "",
    emailId: f.emailId || "",
    passportPhotoDocument: slotDoc.passportPhotoDocument || f.passportPhoto || null,
    schoolIdDocument: slotDoc.schoolIdDocument || f.schoolIdPhoto || null
  };
}

export function normalizeTeamRecord(data = {}, paymentsList = []) {
  const uid = data.ownerUid || data.uid || "";
  const students = [0, 1, 2, 3].map((idx) =>
    normalizeStudentSlotForDashboard(data?.students?.[idx], idx)
  );
  const rawHistory = paymentsList.length
    ? paymentsList
    : Array.isArray(data?.paymentHistory)
      ? data.paymentHistory
      : [];

  const leaderGrade =
    data.gradeCategory ||
    data.category ||
    students[0]?.grade ||
    "Not Specified";

  const enrolledCount = students.filter((s) => s.enrolled).length;
  const registrationType =
    data.registrationType === "individual" || enrolledCount === 1 ? "individual" : "team";

  return {
    uid,
    ownerUid: uid,
    mode: "firebase",
    isVerifiedSession: true,
    isDemoRecord: false,
    registrationId: data.registrationId || "",
    registrationType,
    registrationTypeLabel:
      data.registrationTypeLabel || (registrationType === "individual" ? "Individual" : "Team"),
    studentCount: Number(data.studentCount || enrolledCount || 0),
    teamName: data.teamName || "",
    schoolName: data.schoolName || "",
    schoolBoard: data.schoolBoard || "",
    teamLoginEmail: data.teamLoginEmail || data.leaderEmail || "",
    leaderEmail: data.leaderEmail || data.teamLoginEmail || "",
    verificationToken: data.verificationToken || "",
    registrationInfo: {
      competitionCategory: leaderGrade,
      status: data.registrationStatus || "Submitted",
      submittedAt: data.createdAtIso
        ? new Date(data.createdAtIso).toLocaleString()
        : data.submittedAt || "Submitted",
      portalMode: "Online Portal"
    },
    paymentStatus: {
      state: data.paymentStatus || "Pending",
      amount:
        data.paymentAmount != null
          ? `${data.paymentCurrency || "INR"} ${data.paymentAmount}`
          : "Pending Fee Rule",
      gatewayRef: data.transactionReferenceId || "Not Available",
      paymentDate: data.paymentDate || "Not Available"
    },
    registrationFeePaise: data.registrationFeePaise ?? null,
    gatewayFeePaise: data.gatewayFeePaise ?? null,
    gstPaise: data.gstPaise ?? null,
    totalPayablePaise: data.totalPayablePaise ?? null,
    paymentHistory: rawHistory.map((item) => ({
      referenceId: item.referenceId || item.transactionReferenceId || item.id || "—",
      status: item.status || "—",
      amount: item.amount != null ? String(item.amount) : "—",
      date: item.date || item.createdAtIso || "—"
    })),
    students
  };
}

function isFirestorePermissionError(err) {
  const code = String(err?.code || "").toLowerCase();
  const msg = String(err?.message || "").toLowerCase();
  return (
    code === "permission-denied" ||
    code.endsWith("/permission-denied") ||
    msg.includes("insufficient permissions")
  );
}

async function fetchAuthenticatedTeamDocument(
  services,
  uid,
  { fetchViaBackendFallback } = {}
) {
  try {
    const teamRef = doc(services.db, "teams", uid);
    const teamSnap = await getDoc(teamRef);
    if (!teamSnap.exists()) {
      return null;
    }

    let paymentsList = [];
    try {
      const paymentsQuery = query(
        collection(services.db, "teams", uid, "payments"),
        orderBy("createdAt", "desc")
      );
      const paymentsSnap = await getDocs(paymentsQuery);
      paymentsList = paymentsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch {
      // Subcollection may be empty before verified payments exist.
    }

    return normalizeTeamRecord({ uid, ...teamSnap.data() }, paymentsList);
  } catch (err) {
    if (isFirestorePermissionError(err) && typeof fetchViaBackendFallback === "function") {
      return await fetchViaBackendFallback(uid);
    }
    throw err;
  }
}

export function createFirebasePortalBackend({
  fetchImpl = (...args) => globalThis.fetch(...args),
  apiBase = PORTAL_API_BASE
} = {}) {
  const normalizedApiBase = String(apiBase || "/api").replace(/\/+$/, "");

  function notifyRegistrationDatasetChanged() {
    try {
      if (typeof BroadcastChannel !== "undefined") {
        const ch = new BroadcastChannel("vsh_irc_registration_events");
        ch.postMessage({ type: "registration_committed", ts: Date.now() });
        ch.close();
      }
    } catch {
      // Ignore BroadcastChannel errors in restricted contexts.
    }
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("vsh_irc_last_reg_sync", String(Date.now()));
      }
    } catch {
      // Ignore storage errors.
    }
  }

  function subscribeRegistrationDatasetSync(onChanged) {
    if (typeof onChanged !== "function") return () => {};
    let ch = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        ch = new BroadcastChannel("vsh_irc_registration_events");
        ch.onmessage = (evt) => {
          if (evt?.data?.type === "registration_committed") onChanged();
        };
      }
    } catch {
      ch = null;
    }
    const onStorage = (evt) => {
      if (evt?.key === "vsh_irc_last_reg_sync") onChanged();
    };
    if (typeof window !== "undefined") {
      window.addEventListener("storage", onStorage);
    }
    return () => {
      try {
        ch?.close();
      } catch {
        // Ignore close errors.
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", onStorage);
      }
    };
  }

  async function callPortalApi(endpoint, { method = "POST", body = null, idToken = "" } = {}) {
    const headers = {};
    if (body !== null) {
      headers["Content-Type"] = "application/json";
    }
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }

    let response;
    try {
      response = await fetchImpl(`${normalizedApiBase}/${endpoint}`, {
        method,
        cache: "no-store",
        headers,
        body: body !== null ? JSON.stringify(body) : undefined
      });
    } catch (networkErr) {
      console.error(`Portal API request error (${endpoint}):`, networkErr);
      return {
        ok: false,
        apiUnavailable: true,
        code: "unavailable",
        message: "Unable to connect to the registration service right now. Please check your connection and try again."
      };
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.ok === false) {
      const expectedNotFound = response.status === 404 && data?.code === "not-found";
      const apiUnavailable =
        (response.status === 404 && !expectedNotFound) ||
        response.status === 502 ||
        response.status === 503;
      const defaultMsg =
        response.status >= 500 || apiUnavailable
          ? "The registration service is temporarily unavailable. Please try again in a moment."
          : "Unable to complete this request. Please review your details and try again.";
      if (response.status >= 500 || apiUnavailable) {
        console.error(`Portal API HTTP ${response.status} (${endpoint}):`, data?.message || data);
      }
      return {
        ok: false,
        status: response.status,
        apiUnavailable,
        code: data?.code || (response.status === 429 ? "resource-exhausted" : "backend-error"),
        message: sanitizeUserFacingErrorMessage(data?.message, defaultMsg)
      };
    }

    return { ok: true, ...data };
  }

  async function fetchTeamDashboardViaApi(expectedRegistrationId = "") {
    const services = ensureFirebaseServices();
    const user = services.auth.currentUser;
    if (!user) return null;

    const idToken = await user.getIdToken();
    const qs = expectedRegistrationId
      ? `?registrationId=${encodeURIComponent(String(expectedRegistrationId).trim().toUpperCase())}`
      : "";
    const res = await callPortalApi(`team-dashboard${qs}`, {
      method: "GET",
      idToken
    });

    if (!res.ok) {
      if (res.status === 404 || res.code === "not-found") {
        return null;
      }
      throw new Error(res.message || "Missing or insufficient permissions.");
    }

    if (!res.team) return null;
    return normalizeTeamRecord({ uid: user.uid, ...res.team }, res.payments || []);
  }

  async function uploadFileToCloudinary(file, grant) {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("api_key", grant.apiKey);
    formData.append("timestamp", String(grant.timestamp));
    formData.append("signature", grant.signature);
    formData.append("folder", grant.folder);
    formData.append("public_id", grant.publicId);
    formData.append("type", grant.type || "authenticated");

    const response = await fetchImpl(grant.uploadUrl, {
      method: "POST",
      body: formData
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      console.error(`Upload failed (HTTP ${response.status}):`, text);
      const lower = text.toLowerCase();
      if (
        response.status === 420 ||
        response.status === 429 ||
        lower.includes("credit") ||
        lower.includes("quota")
      ) {
        throw new Error("Document upload limit reached. Please try again later or contact support.");
      }
      throw new Error("Unable to upload your documents right now. Please try again.");
    }

    const uploaded = await response.json();
    if (!uploaded?.public_id) {
      console.error("Upload response missing confirmation identifier:", uploaded);
      throw new Error("Unable to verify your uploaded document. Please try again.");
    }

    return {
      publicId: uploaded.public_id,
      resourceType: uploaded.resource_type || grant.resourceType
    };
  }

  async function prepareNormalizedRegistrationInput(payload, reportStatus) {
    const teamName = String(payload.teamName || "")
      .trim()
      .replace(/\s+/g, " ");
    const password = typeof payload.password === "string" ? payload.password : "";
    const confirmPassword =
      typeof payload.confirmPassword === "string" ? payload.confirmPassword : password;

    if (!teamName || teamName.length < 2) {
      return { ok: false, message: "Team Name (Login Username) is required." };
    }
    if (password.length < 8) {
      return { ok: false, message: "Password must be at least 8 characters long." };
    }
    if (confirmPassword !== password) {
      return { ok: false, message: "Confirm Password must match Password." };
    }

    const rawStudentsList = Array.isArray(payload.students) ? payload.students : [];
    if (rawStudentsList.length < 1) {
      return { ok: false, message: "Student 1 (Team Leader) details are required." };
    }
    if (rawStudentsList.length > 4) {
      return { ok: false, message: "Maximum 4 students are allowed per team." };
    }

    const hasAnyFiles = rawStudentsList.some((item) => {
      const f = item?.fields || item;
      return Boolean(f?.passportPhoto?.file || item?.passportPhotoFile || f?.schoolIdPhoto?.file || item?.schoolIdFile);
    });
    if (hasAnyFiles) {
      reportStatus("Preparing documents for upload...");
    }

    const normalizedSlots = await Promise.all(
      [1, 2, 3, 4].map(async (slotNum) => {
        const matched = rawStudentsList.find(
          (item) => Number(item?.studentIndex || item?.slot) === slotNum
        );
        if (!matched) {
          return { slot: slotNum };
        }
        const f = matched.fields || matched;
        const rawPassportFile = f.passportPhoto?.file || matched.passportPhotoFile || null;
        const rawSchoolIdFile = f.schoolIdPhoto?.file || matched.schoolIdFile || null;

        const [passportOpt, schoolIdOpt] = await Promise.all([
          rawPassportFile ? optimizeStudentDocumentFile(rawPassportFile) : Promise.resolve({ file: null }),
          rawSchoolIdFile ? optimizeStudentDocumentFile(rawSchoolIdFile) : Promise.resolve({ file: null })
        ]);

        return {
          slot: slotNum,
          fullName: f.fullName || "",
          grade: f.grade || "",
          contactNumber: f.contactNumber || "",
          parentName: f.parentName || "",
          emailId: f.emailId || "",
          passportFile: passportOpt.file,
          schoolIdFile: schoolIdOpt.file
        };
      })
    );

    const registrationType = rawStudentsList.length === 1 ? "individual" : "team";
    const leaderEmail = String(normalizedSlots[0]?.emailId || "").trim();
    if (!leaderEmail) {
      return { ok: false, message: "Student 1 (Team Leader) Email ID is required." };
    }

    const boardSelection =
      payload.schoolBoardSource === "other"
        ? "OTHER"
        : String(payload.schoolBoardSelection || payload.schoolBoard || "").toUpperCase();

    return {
      ok: true,
      teamName,
      leaderEmail,
      registrationType,
      studentCount: rawStudentsList.length,
      normalizedSlots,
      apiBody: {
        schoolName: payload.schoolName,
        schoolBoardSelection: boardSelection,
        schoolBoard: payload.schoolBoard,
        password,
        confirmPassword,
        teamName,
        students: normalizedSlots.map((st) => ({
          slot: st.slot,
          fullName: st.fullName || "",
          grade: st.grade || "",
          contactNumber: st.contactNumber || "",
          parentName: st.parentName || "",
          emailId: st.emailId || "",
          passportPhoto: st.passportFile
            ? {
                fileName: st.passportFile.name,
                fileType: st.passportFile.type,
                fileSize: st.passportFile.size
              }
            : null,
          schoolIdPhoto: st.schoolIdFile
            ? {
                fileName: st.schoolIdFile.name,
                fileType: st.schoolIdFile.type,
                fileSize: st.schoolIdFile.size
              }
            : null
        }))
      }
    };
  }

  async function uploadNormalizedStudentFiles(normalizedSlots, uploadGrants, reportStatus) {
    const activeSlots = normalizedSlots.filter((st) => st.passportFile || st.schoolIdFile);
    if (activeSlots.length === 0) return [];

    reportStatus("Uploading student photos and documents...");
    return Promise.all(
      activeSlots.map(async (st) => {
        const passportGrant = uploadGrants.find(
          (g) => Number(g.slot) === st.slot && g.kind === "passport"
        );
        const schoolIdGrant = uploadGrants.find(
          (g) => Number(g.slot) === st.slot && g.kind === "school-id"
        );
        if (!passportGrant || !schoolIdGrant) {
          throw new Error(`Missing upload permission for Student ${st.slot}.`);
        }

        const [passportUploaded, schoolIdUploaded] = await Promise.all([
          uploadFileToCloudinary(st.passportFile, passportGrant),
          uploadFileToCloudinary(st.schoolIdFile, schoolIdGrant)
        ]);

        return {
          slot: st.slot,
          passport: passportUploaded,
          schoolId: schoolIdUploaded
        };
      })
    );
  }

  function buildFinalizedRegistrationResult(
    finalized,
    { teamName, leaderEmail, normalizedSlots, registrationType, studentCount }
  ) {
    const resolvedType = finalized.registrationType || registrationType || "team";
    const resolvedLabel =
      finalized.registrationTypeLabel || (resolvedType === "individual" ? "Individual" : "Team");
    return {
      ok: true,
      mode: "firebase",
      registrationId: finalized.registrationId,
      registrationType: resolvedType,
      registrationTypeLabel: resolvedLabel,
      studentCount: Number(finalized.studentCount || studentCount || 1),
      teamName: finalized.teamName || teamName,
      leaderEmail: finalized.leaderEmail || leaderEmail,
      grade: finalized.grade || normalizedSlots[0]?.grade || "",
      paymentStatus: finalized.paymentStatus || "Pending",
      registrationStatus: finalized.registrationStatus || "Submitted",
      emailSent: Boolean(finalized.emailSent),
      emailQueued: Boolean(finalized.emailQueued),
      emailQuotaExceeded: Boolean(finalized.emailQuotaExceeded),
      emailStatusMessage:
        finalized.emailStatusMessage ||
        "Registration saved. Please check your inbox (including spam) for your confirmation email.",
      message:
        resolvedType === "individual"
          ? "Your individual student registration has been successfully completed!"
          : "Your team registration has been successfully completed!"
    };
  }

  async function submitTeamRegistration(payload, onStatus) {
    let services;
    try {
      services = ensureFirebaseServices();
    } catch (initErr) {
      console.error("Registration client initialization error:", initErr);
      return {
        ok: false,
        code: "firebase-config-error",
        message: "The registration service is not configured on this site yet. Please try again later or contact support."
      };
    }
    const reportStatus = typeof onStatus === "function" ? onStatus : () => {};

    const preparedInput = await prepareNormalizedRegistrationInput(payload, reportStatus);
    if (!preparedInput.ok) {
      return { ok: false, message: preparedInput.message };
    }
    const {
      teamName,
      leaderEmail,
      registrationType,
      studentCount,
      normalizedSlots,
      apiBody
    } = preparedInput;

    reportStatus("Validating registration details...");

    const prepResult = await callPortalApi("prepare-registration", {
      method: "POST",
      body: apiBody
    });

    if (!prepResult.ok) {
      return {
        ok: false,
        code: prepResult.code,
        message: prepResult.message || "Unable to submit registration right now. Please try again."
      };
    }

    const { uid, attemptId, customToken, uploadGrants = [] } = prepResult;
    if (!uid || !attemptId || !customToken) {
      console.error("prepare-registration returned incomplete payload:", { uid: Boolean(uid), attemptId: Boolean(attemptId) });
      return {
        ok: false,
        message: "Unable to start your registration right now. Please try again."
      };
    }

    let idToken = "";
    try {
      const cred = await signInWithCustomToken(services.auth, customToken);
      idToken = await cred.user.getIdToken();

      const uploadedFiles = await uploadNormalizedStudentFiles(
        normalizedSlots,
        uploadGrants,
        reportStatus
      );

      reportStatus("Finalizing your registration...");
      const finalized = await callPortalApi("finalize-registration", {
        method: "POST",
        idToken,
        body: {
          attemptId,
          uploadedFiles
        }
      });

      if (!finalized.ok || !finalized.registrationId) {
        throw new Error(finalized.message || "Registration could not be completed. Please try again.");
      }

      await signOut(services.auth);
      notifyRegistrationDatasetChanged();
      return buildFinalizedRegistrationResult(finalized, {
        teamName,
        leaderEmail,
        normalizedSlots,
        registrationType,
        studentCount
      });
    } catch (err) {
      console.error("Registration submission failed:", err);
      if (idToken) {
        await callPortalApi("rollback-registration", {
          method: "POST",
          idToken,
          body: { attemptId }
        }).catch(() => {});
      }
      try {
        await signOut(services.auth);
      } catch {
        // Ignore signOut failure.
      }
      return {
        ok: false,
        message: mapFirebaseError(
          err,
          "Registration could not be completed right now. Please try again."
        ).message
      };
    }
  }

  /**
   * Common Team Login via server-side Team Name + Registration ID + Firebase Auth Password verification.
   */
  async function authenticateParticipant({
    teamName = "",
    password,
    verificationValue,
    registrationId = ""
  }) {
    const services = ensureFirebaseServices();
    const teamNameTrimmed = String(teamName || "").trim();
    const regIdNorm = String(registrationId || "").trim().toUpperCase();
    const secretPassword = String(password !== undefined ? password : verificationValue || "");

    if (!teamNameTrimmed || !secretPassword || !regIdNorm) {
      return {
        ok: false,
        message: "Team Name (Username), Password, and Team Registration ID are all required."
      };
    }

    try {
      const loginRes = await callPortalApi("team-login", {
        method: "POST",
        body: {
          teamName: teamNameTrimmed,
          password: secretPassword,
          registrationId: regIdNorm
        }
      });

      if (!loginRes.ok || !loginRes.customToken) {
        return {
          ok: false,
          code: loginRes.code || "AUTH_FAILED",
          message:
            loginRes.message ||
            "Invalid Team Name, Team Registration ID, or Password. Access Denied."
        };
      }

      const credential = await signInWithCustomToken(services.auth, loginRes.customToken);
      const uid = credential.user.uid;
      const team = await fetchAuthenticatedTeamDocument(services, uid, {
        fetchViaBackendFallback: () => fetchTeamDashboardViaApi(regIdNorm)
      });

      if (!team) {
        await signOut(services.auth);
        return {
          ok: false,
          code: "REGISTRATION_NOT_FOUND",
          message: "Access Denied: No active team registration found for this account."
        };
      }

      const statusLower = String(team.registrationInfo?.status || "").toLowerCase();
      if (statusLower === "inactive" || statusLower === "cancelled") {
        await signOut(services.auth);
        return {
          ok: false,
          code: "REGISTRATION_INACTIVE",
          message: "Access Denied: This team registration is inactive."
        };
      }

      if (
        team.registrationId !== regIdNorm ||
        normalizeTeamName(team.teamName) !== normalizeTeamName(teamNameTrimmed)
      ) {
        await signOut(services.auth);
        return {
          ok: false,
          code: "TEAM_MISMATCH",
          message: "Access Denied: Team details do not match this registration."
        };
      }

      return { ok: true, team };
    } catch (err) {
      const mapped = mapFirebaseError(
        err,
        "Login failed. Verify your Team Name, Password, and Team Registration ID."
      );
      return { ok: false, message: mapped.message };
    }
  }

  async function requestPasswordResetOtp({ email }) {
    ensureFirebaseServices();
    const emailTrimmed = String(email || "").trim();
    if (!emailTrimmed) {
      return { ok: false, message: "Enter your Registered Team Login Email ID." };
    }

    const res = await callPortalApi("password-reset-request-otp", {
      method: "POST",
      body: { email: emailTrimmed }
    });

    if (!res.ok) {
      return {
        ok: false,
        sparkUnavailable: Boolean(res.apiUnavailable || res.code === "failed-precondition"),
        message: res.message
      };
    }

    return {
      ok: true,
      cooldownSeconds: res.cooldownSeconds || 60,
      expiresInSeconds: res.expiresInSeconds || 600,
      message: res.message || "Verification OTP sent to your registered email."
    };
  }

  async function verifyPasswordResetOtp({ email, otpCode }) {
    ensureFirebaseServices();
    const emailTrimmed = String(email || "").trim();
    const otpTrimmed = String(otpCode || "").trim();

    if (!emailTrimmed || !/^\d{6}$/.test(otpTrimmed)) {
      return { ok: false, message: "Enter your email and the 6-digit OTP." };
    }

    return await callPortalApi("password-reset-verify-otp", {
      method: "POST",
      body: { email: emailTrimmed, otpCode: otpTrimmed }
    });
  }

  async function completePasswordResetWithOtp({
    email,
    resetToken,
    newPassword,
    confirmNewPassword
  }) {
    ensureFirebaseServices();
    return await callPortalApi("password-reset-complete", {
      method: "POST",
      body: {
        email: String(email || "").trim(),
        resetToken,
        newPassword,
        confirmNewPassword
      }
    });
  }

  async function sendStandardFirebasePasswordReset({ email }) {
    const services = ensureFirebaseServices();
    const emailTrimmed = String(email || "").trim();
    if (!emailTrimmed) {
      return { ok: false, message: "Enter your Registered Team Login Email ID." };
    }
    try {
      await sendPasswordResetEmail(services.auth, emailTrimmed);
      return {
        ok: true,
        message:
          "If an account exists for this email, Firebase Authentication sent a standard password-reset link."
      };
    } catch (err) {
      const mapped = mapFirebaseError(err, "Unable to send Firebase password reset link.");
      return { ok: false, message: mapped.message };
    }
  }

  async function createRazorpayPaymentOrder() {
    const services = ensureFirebaseServices();
    const currentUser = services.auth.currentUser;
    if (!currentUser) {
      throw new Error("Please log in before making a payment.");
    }
    const idToken = await currentUser.getIdToken();
    return await callPortalApi("payment-create-order", {
      method: "POST",
      idToken,
      body: {}
    });
  }

  async function verifyRazorpayPayment(paymentResponse) {
    const services = ensureFirebaseServices();
    const currentUser = services.auth.currentUser;
    if (!currentUser) {
      throw new Error("Please log in before verifying a payment.");
    }
    const idToken = await currentUser.getIdToken();
    return await callPortalApi("payment-verify", {
      method: "POST",
      idToken,
      body: {
        orderId: paymentResponse?.razorpay_order_id,
        paymentId: paymentResponse?.razorpay_payment_id,
        signature: paymentResponse?.razorpay_signature
      }
    });
  }

  async function markRazorpayPaymentFailed(paymentDetails) {
    const services = ensureFirebaseServices();
    const currentUser = services.auth.currentUser;
    if (!currentUser) {
      throw new Error("Please log in before updating payment status.");
    }
    const idToken = await currentUser.getIdToken();
    return await callPortalApi("payment-failed", {
      method: "POST",
      idToken,
      body: {
        orderId: paymentDetails?.orderId,
        paymentId: paymentDetails?.paymentId,
        reason: paymentDetails?.reason
      }
    });
  }

  async function fetchParticipantDashboard(expectedRegistrationId = null) {
    const services = ensureFirebaseServices();
    const currentUser = services.auth.currentUser;
    if (!currentUser) {
      const msg = "Please log in to view your team dashboard.";
      return { ok: false, message: msg, error: msg };
    }

    try {
      const team = await fetchAuthenticatedTeamDocument(services, currentUser.uid, {
        fetchViaBackendFallback: () => fetchTeamDashboardViaApi(expectedRegistrationId || "")
      });
      if (!team) {
        const msg = "Team dashboard record not found.";
        return { ok: false, message: msg, error: msg };
      }

      const authEmailLower = String(currentUser.email || "").toLowerCase();
      const teamEmailLower = String(team.teamLoginEmail || team.leaderEmail || "").toLowerCase();
      if (authEmailLower && teamEmailLower && authEmailLower !== teamEmailLower) {
        await signOut(services.auth);
        const msg = "Access denied: authenticated email mismatch.";
        return { ok: false, message: msg, error: msg };
      }

      if (expectedRegistrationId && team.registrationId !== expectedRegistrationId) {
        const msg = "Access denied: cannot inspect another team's dashboard.";
        return { ok: false, message: msg, error: msg };
      }

      return { ok: true, team, data: team };
    } catch (err) {
      const mapped = mapFirebaseError(err, "Unable to load team dashboard.");
      return { ok: false, message: mapped.message, error: mapped.message };
    }
  }

  /**
   * Loads private student passport photos or School IDs exclusively via the
   * authenticated `/api/student-asset` proxy after verifying Firebase ID Token.
   */
  async function loadPrivateStudentAssetUrl(assetRefOrDoc) {
    const assetId =
      typeof assetRefOrDoc === "string"
        ? assetRefOrDoc
        : assetRefOrDoc?.publicId || assetRefOrDoc?.storagePath || "";
    if (!assetId) return null;

    const services = ensureFirebaseServices();
    const currentUser = services.auth.currentUser;
    if (!currentUser) return null;

    const validCloudinaryPrefix = `irc-2026/teams/${currentUser.uid}/`;
    const validLegacyPrefix = `team-assets/${currentUser.uid}/`;
    if (!assetId.startsWith(validCloudinaryPrefix) && !assetId.startsWith(validLegacyPrefix)) {
      throw new Error("Access denied to another team's private asset.");
    }

    const idToken = await currentUser.getIdToken();
    const response = await fetchImpl(
      `${normalizedApiBase}/student-asset?publicId=${encodeURIComponent(assetId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${idToken}`
        }
      }
    );

    if (!response.ok) {
      throw new Error(`Unable to fetch private student document (HTTP ${response.status}).`);
    }

    const blob = await response.blob();
    return URL.createObjectURL(blob);
  }

  function subscribeParticipantAuth(callback) {
    if (isDemoMode() || !isFirebaseConfigured()) {
      return () => {};
    }
    const services = ensureFirebaseServices();
    return onAuthStateChanged(services.auth, async (user) => {
      if (!user) {
        callback({ authenticated: false, team: null });
        return;
      }
      try {
        const tokenResult = await getIdTokenResult(user);
        if (tokenResult.claims.admin === true) {
          callback({ authenticated: false, team: null, isAdmin: true });
          return;
        }
        const res = await fetchParticipantDashboard();
        if (res.ok && res.team) {
          callback({ authenticated: true, team: res.team });
          return;
        }
      } catch {
        // Draft/transient session treated as unauthenticated for dashboard.
      }
      callback({ authenticated: false, team: null });
    });
  }

  async function signOutParticipant() {
    if (isDemoMode() || !isFirebaseConfigured()) return;
    const services = ensureFirebaseServices();
    await signOut(services.auth);
  }

  function buildAdminQueryString(filters = {}) {
    const params = new URLSearchParams();
    if (filters.q) params.set("q", String(filters.q).trim());
    if (filters.grade && filters.grade !== "ALL") params.set("grade", String(filters.grade).trim());
    if (filters.registrationStatus && filters.registrationStatus !== "all") {
      params.set("registrationStatus", String(filters.registrationStatus).trim());
    }
    if (filters.paymentStatus && filters.paymentStatus !== "all") {
      params.set("paymentStatus", String(filters.paymentStatus).trim());
    }
    if (filters.emailStatus && filters.emailStatus !== "all") {
      params.set("emailStatus", String(filters.emailStatus).trim());
    }
    if (filters.school && filters.school !== "all") {
      params.set("school", String(filters.school).trim());
    }
    if (filters.dateFrom) params.set("dateFrom", String(filters.dateFrom).trim());
    if (filters.dateTo) params.set("dateTo", String(filters.dateTo).trim());
    const str = params.toString();
    return str ? `?${str}` : "";
  }

  async function requireAdminToken(services) {
    const user = services.auth.currentUser;
    if (!user) {
      throw new Error("Admin authentication required.");
    }
    const tokenResult = await getIdTokenResult(user, true);
    if (tokenResult?.claims?.admin !== true) {
      throw new Error("Access denied: administrator custom claim (admin === true) is required.");
    }
    return tokenResult.token;
  }

  async function requireSuperAdminToken(services) {
    const user = services.auth.currentUser;
    if (!user) {
      throw new Error("Superadmin authentication required.");
    }
    const tokenResult = await getIdTokenResult(user, true);
    if (tokenResult?.claims?.admin !== true || tokenResult?.claims?.adminRole !== "superAdmin") {
      throw new Error("Access denied: Superadmin role is required to manage administrator access.");
    }
    return tokenResult.token;
  }

  async function fetchAdminRegistrations(filters = {}) {
    const services = ensureFirebaseServices();
    const idToken = await requireAdminToken(services);
    const qs = buildAdminQueryString(filters);
    return await callPortalApi(`admin-registrations${qs}`, {
      method: "GET",
      idToken
    });
  }

  async function fetchAdminSettings() {
    const services = ensureFirebaseServices();
    const idToken = await requireAdminToken(services);
    return await callPortalApi("admin-settings", { method: "GET", idToken });
  }

  async function updateAdminSettings(settings) {
    const services = ensureFirebaseServices();
    const idToken = await requireAdminToken(services);
    return await callPortalApi("admin-settings", {
      method: "POST",
      idToken,
      body: settings
    });
  }

  async function fetchAdminUsers() {
    const services = ensureFirebaseServices();
    const idToken = await requireSuperAdminToken(services);
    return await callPortalApi("admin-users", { method: "GET", idToken });
  }

  async function setAdminUserAccess({ action, email = "", uid = "", role = "mainAdmin" }) {
    const services = ensureFirebaseServices();
    const idToken = await requireSuperAdminToken(services);
    return await callPortalApi("admin-users", {
      method: "POST",
      idToken,
      body: { action, email, uid, role }
    });
  }

  async function fetchAdminAuditLogs(limit = 100) {
    const services = ensureFirebaseServices();
    const idToken = await requireAdminToken(services);
    return await callPortalApi(`admin-audit?limit=${encodeURIComponent(limit)}`, {
      method: "GET",
      idToken
    });
  }

  async function reconcileAdminPayment(teamUid) {
    const services = ensureFirebaseServices();
    const idToken = await requireAdminToken(services);
    return await callPortalApi("admin-payment-reconcile", {
      method: "POST",
      idToken,
      body: { teamUid }
    });
  }

  async function fetchPublicPortalStatus() {
    return await callPortalApi("portal-status", { method: "GET" });
  }

  async function authenticateAdmin({ email, password }) {
    const services = ensureFirebaseServices();
    const emailTrimmed = String(email || "").trim();
    const secret = String(password || "");
    if (!emailTrimmed || !secret) {
      return { ok: false, message: "Admin Email ID and Password are required." };
    }

    try {
      const credential = await signInWithEmailAndPassword(
        services.auth,
        emailTrimmed,
        secret
      );
      const tokenResult = await getIdTokenResult(credential.user, true);
      if (tokenResult?.claims?.admin !== true) {
        await signOut(services.auth);
        return {
          ok: false,
          code: "PERMISSION_DENIED",
          message: "Access Denied: this account does not have administrator privileges."
        };
      }

      const dataset = await callPortalApi("admin-registrations", {
        method: "GET",
        idToken: tokenResult.token
      });
      if (!dataset.ok) {
        await signOut(services.auth);
        return {
          ok: false,
          code: dataset.code || "ADMIN_ACCESS_DENIED",
          message: dataset.message || "Unable to verify administrator session on backend."
        };
      }

      return {
        ok: true,
        adminEmail: credential.user.email || emailTrimmed,
        adminRole: tokenResult.claims.adminRole === "superAdmin" ? "superAdmin" : "mainAdmin",
        dataset
      };
    } catch (err) {
      const mapped = mapFirebaseError(err, "Admin authentication failed.");
      return { ok: false, message: mapped.message };
    }
  }

  async function downloadAdminBinaryExport(endpoint, fallbackPrefix, ext, filters = {}) {
    const services = ensureFirebaseServices();
    const idToken = await requireAdminToken(services);
    const qs = buildAdminQueryString(filters);
    const response = await fetchImpl(`${normalizedApiBase}/${endpoint}${qs}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${idToken}`
      }
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData?.message || `Export failed (HTTP ${response.status}).`);
    }

    const disposition = response.headers?.get?.("content-disposition") || "";
    const match = /filename="?([^"]+)"?/i.exec(disposition);
    const filename =
      match?.[1] || `${fallbackPrefix}-${new Date().toISOString().slice(0, 10)}.${ext}`;
    const blob = await response.blob();
    return { ok: true, filename, blob };
  }

  async function downloadAdminRegistrationsCsv(filters = {}) {
    return await downloadAdminBinaryExport(
      "admin-export-csv",
      "vishawayantar-irc-registrations",
      "csv",
      filters
    );
  }

  async function downloadAdminRegistrationsXlsx(filters = {}) {
    return await downloadAdminBinaryExport(
      "admin-export-xlsx",
      "vishawayantar-irc-registrations",
      "xlsx",
      filters
    );
  }

  async function retryAdminConfirmationEmail(registrationId) {
    const services = ensureFirebaseServices();
    const idToken = await requireAdminToken(services);
    return await callPortalApi("admin-retry-email", {
      method: "POST",
      idToken,
      body: { registrationId }
    });
  }

  async function refundAdminPayment({ teamUid, paymentId, amountPaise = 0, reason = "" }) {
    const services = ensureFirebaseServices();
    const idToken = await requireAdminToken(services);
    return await callPortalApi("admin-refund-payment", {
      method: "POST",
      idToken,
      body: {
        teamUid,
        paymentId,
        amountPaise,
        reason
      }
    });
  }

  async function submitAdminManualRegistration(payload, onStatus) {
    const services = ensureFirebaseServices();
    const adminIdToken = await requireAdminToken(services);
    const reportStatus = typeof onStatus === "function" ? onStatus : () => {};

    const preparedInput = await prepareNormalizedRegistrationInput(payload, reportStatus);
    if (!preparedInput.ok) {
      return { ok: false, message: preparedInput.message };
    }
    const { teamName, leaderEmail, normalizedSlots, apiBody } = preparedInput;

    reportStatus("Validating team details & reserving Registration ID via Admin API...");
    const prepResult = await callPortalApi("admin-manual-register", {
      method: "POST",
      idToken: adminIdToken,
      body: {
        action: "prepare",
        payload: apiBody
      }
    });

    if (!prepResult.ok) {
      return {
        ok: false,
        code: prepResult.code,
        message: prepResult.message || "Unable to initiate manual registration."
      };
    }

    const { uid, attemptId, uploadGrants = [] } = prepResult;
    if (!uid || !attemptId) {
      return { ok: false, message: "Backend returned an incomplete manual registration session." };
    }

    try {
      const uploadedFiles = await uploadNormalizedStudentFiles(
        normalizedSlots,
        uploadGrants,
        reportStatus
      );

      reportStatus("Verifying documents, allocating Registration ID & queuing Brevo email...");
      const finalized = await callPortalApi("admin-manual-register", {
        method: "POST",
        idToken: adminIdToken,
        body: {
          action: "finalize",
          uid,
          attemptId,
          uploadedFiles
        }
      });

      if (!finalized.ok || !finalized.registrationId) {
        throw new Error(finalized.message || "Manual registration finalization failed.");
      }

      notifyRegistrationDatasetChanged();
      return buildFinalizedRegistrationResult(finalized, {
        teamName,
        leaderEmail,
        normalizedSlots
      });
    } catch (err) {
      await callPortalApi("admin-manual-register", {
        method: "POST",
        idToken: adminIdToken,
        body: {
          action: "rollback",
          uid,
          attemptId
        }
      }).catch(() => {});

      return {
        ok: false,
        message: mapFirebaseError(
          err,
          "Manual registration failed while uploading documents or saving team record."
        ).message
      };
    }
  }

  async function loadAdminStudentAssetUrl(teamUid, assetRefOrDoc) {
    const assetId =
      typeof assetRefOrDoc === "string"
        ? assetRefOrDoc
        : assetRefOrDoc?.publicId || assetRefOrDoc?.storagePath || "";
    if (!assetId || !teamUid) return null;

    const services = ensureFirebaseServices();
    const idToken = await requireAdminToken(services);
    if (!assetId.startsWith(`irc-2026/teams/${teamUid}/`)) {
      throw new Error("Invalid team asset path.");
    }

    const response = await fetchImpl(
      `${normalizedApiBase}/student-asset?publicId=${encodeURIComponent(assetId)}&teamUid=${encodeURIComponent(teamUid)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${idToken}`
        }
      }
    );

    if (!response.ok) {
      throw new Error(`Unable to fetch student document (HTTP ${response.status}).`);
    }

    const blob = await response.blob();
    return URL.createObjectURL(blob);
  }

  async function reauthenticateAdminUser(services, currentPassword) {
    await requireAdminToken(services);
    const user = services.auth.currentUser;
    if (!user || !user.email) {
      throw new Error("Authenticated organizer email session is required.");
    }
    const secret = String(currentPassword || "");
    if (!secret) {
      throw new Error("Current password is required to verify your identity.");
    }
    const credential = EmailAuthProvider.credential(user.email, secret);
    await reauthenticateWithCredential(user, credential);
    await requireAdminToken(services);
    return user;
  }

  async function changeAdminPassword({
    currentPassword,
    newPassword,
    confirmNewPassword
  } = {}) {
    const services = ensureFirebaseServices();
    const nextSecret = String(newPassword || "");
    const confirmSecret = String(confirmNewPassword || "");

    if (nextSecret.length < 10) {
      return {
        ok: false,
        message: "New organizer password must be at least 10 characters long."
      };
    }
    if (nextSecret !== confirmSecret) {
      return {
        ok: false,
        message: "Confirm New Password must match New Password."
      };
    }
    if (nextSecret === String(currentPassword || "")) {
      return {
        ok: false,
        message: "New password must differ from your current password."
      };
    }

    try {
      const user = await reauthenticateAdminUser(services, currentPassword);
      await updatePassword(user, nextSecret);
      await requireAdminToken(services);
      return {
        ok: true,
        message:
          "Organizer password updated in Firebase Authentication. Your admin custom claim remains active."
      };
    } catch (err) {
      const mapped = mapFirebaseError(err, "Unable to update organizer password.");
      return { ok: false, message: mapped.message };
    }
  }

  async function requestAdminEmailChange({ currentPassword, newEmail } = {}) {
    const services = ensureFirebaseServices();
    const nextEmail = String(newEmail || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(nextEmail)) {
      return { ok: false, message: "Enter a valid new organizer email address." };
    }

    try {
      const user = await reauthenticateAdminUser(services, currentPassword);
      if (String(user.email || "").trim().toLowerCase() === nextEmail.toLowerCase()) {
        return {
          ok: false,
          message: "New email address must be different from your current organizer email."
        };
      }
      await verifyBeforeUpdateEmail(user, nextEmail);
      await requireAdminToken(services);
      return {
        ok: true,
        pendingEmail: nextEmail,
        message: `Verification link sent to ${nextEmail}. Open that link to complete the email update; your admin custom claim on this account is preserved.`
      };
    } catch (err) {
      const mapped = mapFirebaseError(err, "Unable to initiate organizer email verification.");
      return { ok: false, message: mapped.message };
    }
  }

  async function restoreActiveAdminSession() {
    if (isDemoMode() || !isFirebaseConfigured()) {
      return { ok: false, participantDenied: false };
    }
    try {
      const services = ensureFirebaseServices();
      const user = services.auth.currentUser;
      if (!user) return { ok: false, participantDenied: false };
      const tokenResult = await getIdTokenResult(user, false);
      if (tokenResult?.claims?.admin !== true) {
        return {
          ok: false,
          participantDenied: true,
          message:
            "Access Denied: Participant accounts cannot access the Organizer Admin Panel. Please sign in with an authorized organizer account."
        };
      }
      const dataset = await fetchAdminRegistrations();
      if (!dataset.ok) return { ok: false, participantDenied: false };
      return {
        ok: true,
        adminEmail: user.email || "",
        adminRole: tokenResult.claims.adminRole === "superAdmin" ? "superAdmin" : "mainAdmin",
        dataset
      };
    } catch {
      return { ok: false, participantDenied: false };
    }
  }

  async function checkTeamNameAvailability(teamName) {
    const clean = String(teamName || "").trim().replace(/\s+/g, " ");
    if (clean.length < 2) {
      return { ok: true, available: true, normalized: clean.toLowerCase(), message: "" };
    }
    const res = await callPortalApi(
      `portal-status?teamName=${encodeURIComponent(clean)}`,
      { method: "GET" }
    );
    if (!res.ok) {
      return { ok: false, available: true, message: res.message || "" };
    }
    return res;
  }

  return {
    mode: "firebase",
    checkTeamNameAvailability,
    submitTeamRegistration,
    authenticateParticipant,
    requestPasswordResetOtp,
    verifyPasswordResetOtp,
    completePasswordResetWithOtp,
    sendStandardFirebasePasswordReset,
    fetchParticipantDashboard,
    createRazorpayPaymentOrder,
    verifyRazorpayPayment,
    markRazorpayPaymentFailed,
    razorpayKeyId: RAZORPAY_KEY_ID,
    razorpayTestMode: /^rzp_test_/i.test(RAZORPAY_KEY_ID),
    loadPrivateStudentAssetUrl,
    subscribeParticipantAuth,
    signOutParticipant,
    authenticateAdmin,
    fetchAdminRegistrations,
    fetchAdminSettings,
    updateAdminSettings,
    fetchAdminUsers,
    setAdminUserAccess,
    fetchAdminAuditLogs,
    reconcileAdminPayment,
    fetchPublicPortalStatus,
    downloadAdminRegistrationsCsv,
    downloadAdminRegistrationsXlsx,
    retryAdminConfirmationEmail,
    refundAdminPayment,
    submitAdminManualRegistration,
    changeAdminPassword,
    requestAdminEmailChange,
    loadAdminStudentAssetUrl,
    restoreActiveAdminSession,
    subscribeRegistrationDatasetSync
  };
}
