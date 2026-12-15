import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const {
  ALLOWED_PROJECT_ID,
  readFirebaseAdminConfig
} = require("../../netlify/functions/_lib/env.js");
const { getFirebaseAdminServices } = require("../../netlify/functions/_lib/firebaseAdmin.js");

export function assertAdminProjectAllowed(projectId) {
  const clean = String(projectId || "").trim();
  if (
    !clean ||
    clean.toLowerCase().includes("inventorymanage") ||
    clean !== ALLOWED_PROJECT_ID
  ) {
    throw new Error(
      `Security block: Admin claim assignment is restricted exclusively to "${ALLOWED_PROJECT_ID}" (got "${clean}").`
    );
  }
}

export function parseAdminCliArgs(argv = []) {
  let uid = "";
  let confirm = false;
  let revoke = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i] || "").trim();
    if (arg === "--confirm") {
      confirm = true;
      continue;
    }
    if (arg === "--revoke") {
      revoke = true;
      continue;
    }
    if (arg === "--uid") {
      uid = String(argv[i + 1] || "").trim();
      i += 1;
      continue;
    }
    if (arg.startsWith("--uid=")) {
      uid = arg.slice("--uid=".length).trim();
    }
  }

  return revoke ? { uid, confirm, revoke: true } : { uid, confirm };
}

/**
 * Safely assigns `{ admin: true }` to a verified organizer Firebase Auth UID
 * while preserving unrelated custom claims and refusing any UID linked to a team registration.
 * Defaults to dry-run preview unless `confirm === true` is explicitly passed.
 */
export async function grantAdminClaimSafely({
  projectId,
  uid,
  confirm = false,
  auth,
  db
}) {
  assertAdminProjectAllowed(projectId);

  const cleanUid = String(uid || "").trim();
  if (!cleanUid || cleanUid.length > 128 || /[\s/\\]/.test(cleanUid)) {
    throw new Error("A valid organizer Firebase UID must be supplied via --uid <UID>.");
  }

  // 1. Verify organizer UID exists in Firebase Authentication
  let userRecord;
  try {
    userRecord = await auth.getUser(cleanUid);
  } catch (err) {
    if (err?.code === "auth/user-not-found") {
      throw new Error(`Firebase Auth user not found for UID "${cleanUid}".`);
    }
    throw err;
  }

  const existingClaims =
    userRecord?.customClaims && typeof userRecord.customClaims === "object"
      ? { ...userRecord.customClaims }
      : {};

  // 2. Reject any UID associated with a team/student registration
  if (existingClaims.teamRegId) {
    throw new Error(
      "Safety block: Refusing admin claim because this UID holds a team registration claim (teamRegId)."
    );
  }

  const [teamSnap, draftSnap, regIdMatch] = await Promise.all([
    db.collection("teams").doc(cleanUid).get(),
    db.collection("draftRegistrations").doc(cleanUid).get(),
    db.collection("registrationIds").where("uid", "==", cleanUid).limit(1).get()
  ]);

  if (teamSnap.exists || draftSnap.exists || !regIdMatch.empty) {
    throw new Error(
      "Safety block: Refusing admin claim because this UID is associated with a student/team registration."
    );
  }

  const nextClaims = {
    ...existingClaims,
    admin: true
  };

  if (existingClaims.admin === true) {
    return {
      ok: true,
      dryRun: false,
      alreadyAdmin: true,
      projectId,
      uid: cleanUid,
      claimKeys: Object.keys(nextClaims),
      message: "Organizer UID already has admin: true claim configured."
    };
  }

  if (!confirm) {
    return {
      ok: true,
      dryRun: true,
      alreadyAdmin: false,
      projectId,
      uid: cleanUid,
      claimKeys: Object.keys(nextClaims),
      message:
        "Dry run only: verified project & organizer eligibility. Re-run with --confirm to assign admin: true."
    };
  }

  await auth.setCustomUserClaims(cleanUid, nextClaims);

  return {
    ok: true,
    dryRun: false,
    alreadyAdmin: false,
    projectId,
    uid: cleanUid,
    claimKeys: Object.keys(nextClaims),
    message: `Assigned admin: true safely to organizer UID ${cleanUid} on ${projectId}.`
  };
}

/**
 * Safely revokes `{ admin: true }` from a former organizer Firebase Auth UID
 * while preserving unrelated claims and invalidating existing refresh tokens.
 * Defaults to dry-run preview unless `confirm === true` is explicitly passed.
 */
export async function revokeAdminClaimSafely({
  projectId,
  uid,
  confirm = false,
  auth
}) {
  assertAdminProjectAllowed(projectId);

  const cleanUid = String(uid || "").trim();
  if (!cleanUid || cleanUid.length > 128 || /[\s/\\]/.test(cleanUid)) {
    throw new Error("A valid organizer Firebase UID must be supplied via --uid <UID>.");
  }

  let userRecord;
  try {
    userRecord = await auth.getUser(cleanUid);
  } catch (err) {
    if (err?.code === "auth/user-not-found") {
      throw new Error(`Firebase Auth user not found for UID "${cleanUid}".`);
    }
    throw err;
  }

  const existingClaims =
    userRecord?.customClaims && typeof userRecord.customClaims === "object"
      ? { ...userRecord.customClaims }
      : {};

  if (existingClaims.admin !== true) {
    return {
      ok: true,
      dryRun: false,
      alreadyRevoked: true,
      projectId,
      uid: cleanUid,
      claimKeys: Object.keys(existingClaims),
      message: "UID does not currently hold admin: true."
    };
  }

  const nextClaims = { ...existingClaims };
  delete nextClaims.admin;
  const payload = Object.keys(nextClaims).length > 0 ? nextClaims : null;

  if (!confirm) {
    return {
      ok: true,
      dryRun: true,
      alreadyRevoked: false,
      projectId,
      uid: cleanUid,
      claimKeys: payload ? Object.keys(payload) : [],
      message:
        "Dry run only: verified project & current admin claim. Re-run with --revoke --confirm to remove admin access."
    };
  }

  await auth.setCustomUserClaims(cleanUid, payload);
  if (typeof auth.revokeRefreshTokens === "function") {
    await auth.revokeRefreshTokens(cleanUid);
  }

  return {
    ok: true,
    dryRun: false,
    alreadyRevoked: false,
    projectId,
    uid: cleanUid,
    claimKeys: payload ? Object.keys(payload) : [],
    tokensRevoked: typeof auth.revokeRefreshTokens === "function",
    message: `Revoked admin: true and invalidated refresh tokens for UID ${cleanUid} on ${projectId}.`
  };
}

async function runCli() {
  const { uid, confirm, revoke } = parseAdminCliArgs(process.argv.slice(2));
  const cfg = readFirebaseAdminConfig(process.env);
  if (!cfg.configured) {
    throw new Error(
      "Firebase Admin credentials are missing. Configure FIREBASE_SERVICE_ACCOUNT_JSON for international-robotics-c-39d9c before running."
    );
  }

  const { auth, db, projectId } = getFirebaseAdminServices(process.env);
  const result = revoke
    ? await revokeAdminClaimSafely({ projectId, uid, confirm, auth })
    : await grantAdminClaimSafely({ projectId, uid, confirm, auth, db });

  // Never log secrets, private keys, service account JSON, or student data
  console.log(JSON.stringify(result, null, 2));
}

const isDirectExecution =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  runCli().catch((err) => {
    console.error("Admin claim setup aborted:", err.message);
    process.exit(1);
  });
}
