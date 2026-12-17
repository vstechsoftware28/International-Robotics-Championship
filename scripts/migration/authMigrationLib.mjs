import {
  assertSeparateMigrationCredentials,
  EXPECTED_DEST_PROJECT,
  EXPECTED_SOURCE_PROJECT
} from "./firestoreMigrationLib.mjs";

export { assertSeparateMigrationCredentials, EXPECTED_DEST_PROJECT, EXPECTED_SOURCE_PROJECT };

/**
 * Returns non-sensitive presence/validity booleans for each required SCRYPT parameter.
 */
export function inspectAuthHashConfigStatus(rawConfig = null) {
  if (!rawConfig || typeof rawConfig !== "object") {
    return {
      base64_signer_key: false,
      base64_salt_separator: false,
      rounds: false,
      memory_cost: false,
      allValid: false
    };
  }
  const algorithm = String(rawConfig.algorithm || rawConfig.hash_algorithm || "SCRYPT")
    .trim()
    .toUpperCase();
  const signerKeyB64 = String(
    rawConfig.signerKeyBase64 ||
      rawConfig.base64_signer_key ||
      rawConfig.hash_key ||
      rawConfig.signerKey ||
      ""
  ).trim();
  const saltSeparatorB64 = String(
    rawConfig.saltSeparatorBase64 ||
      rawConfig.base64_salt_separator ||
      rawConfig.salt_separator ||
      rawConfig.saltSeparator ||
      ""
  ).trim();
  const roundsNum = Number(rawConfig.rounds);
  const memoryCostNum = Number(rawConfig.memoryCost ?? rawConfig.memory_cost);

  const hasSigner = Boolean(signerKeyB64);
  const hasSalt = Boolean(saltSeparatorB64);
  const validRounds = Number.isInteger(roundsNum) && roundsNum > 0;
  const validMemory = Number.isInteger(memoryCostNum) && memoryCostNum > 0;

  return {
    base64_signer_key: hasSigner,
    base64_salt_separator: hasSalt,
    rounds: validRounds,
    memory_cost: validMemory,
    allValid: algorithm === "SCRYPT" && hasSigner && hasSalt && validRounds && validMemory
  };
}

/**
 * Validates Firebase Auth modified SCRYPT parameters required by Admin SDK
 * `auth.importUsers(users, { hash })` so imported password hashes continue verifying.
 */
export function parseAuthHashConfig(rawConfig = {}) {
  const algorithm = String(rawConfig.algorithm || rawConfig.hash_algorithm || "SCRYPT")
    .trim()
    .toUpperCase();
  const signerKeyB64 = String(
    rawConfig.signerKeyBase64 ||
      rawConfig.base64_signer_key ||
      rawConfig.hash_key ||
      rawConfig.signerKey ||
      ""
  ).trim();
  const saltSeparatorB64 = String(
    rawConfig.saltSeparatorBase64 ||
      rawConfig.base64_salt_separator ||
      rawConfig.salt_separator ||
      rawConfig.saltSeparator ||
      ""
  ).trim();
  const rounds = Number(rawConfig.rounds);
  const memoryCost = Number(rawConfig.memoryCost ?? rawConfig.memory_cost);

  if (algorithm !== "SCRYPT") {
    throw new Error(`Unsupported Firebase Auth hash algorithm "${algorithm}". Expected "SCRYPT".`);
  }
  if (!signerKeyB64 || !saltSeparatorB64) {
    throw new Error(
      "Missing SCRYPT hash parameters: base64 signerKey and saltSeparator are required."
    );
  }
  if (!Number.isInteger(rounds) || rounds <= 0 || !Number.isInteger(memoryCost) || memoryCost <= 0) {
    throw new Error("Invalid SCRYPT rounds or memoryCost parameters.");
  }

  return {
    algorithm: "SCRYPT",
    key: Buffer.from(signerKeyB64, "base64"),
    saltSeparator: Buffer.from(saltSeparatorB64, "base64"),
    rounds,
    memoryCost
  };
}

/**
 * Lists all Firebase Auth users paginated safely without returning raw secrets in summaries.
 */
export async function listAllFirebaseAuthUsers(auth) {
  const users = [];
  let nextPageToken;
  do {
    const page = await auth.listUsers(1000, nextPageToken);
    users.push(...(page.users || []));
    nextPageToken = page.pageToken;
  } while (nextPageToken);
  return users;
}

/**
 * Builds a redacted, non-PII summary of source users, providers, custom claims, and hash readiness.
 */
export function summarizeAuthUsersRedacted(users = []) {
  let adminClaimCount = 0;
  let teamRegIdClaimCount = 0;
  let emptyClaimsCount = 0;
  let passwordUsersCount = 0;
  let usersWithHashCount = 0;
  let usersWithSaltCount = 0;
  let disabledCount = 0;
  let emailVerifiedCount = 0;

  const redactedProfiles = users.map((u, index) => {
    const claims = u?.customClaims && typeof u.customClaims === "object" ? u.customClaims : {};
    const claimKeys = Object.keys(claims);
    if (claims.admin === true) adminClaimCount += 1;
    if (typeof claims.teamRegId === "string" && claims.teamRegId.trim()) teamRegIdClaimCount += 1;
    if (claimKeys.length === 0) emptyClaimsCount += 1;

    const providers = Array.isArray(u?.providerData)
      ? u.providerData.map((p) => p?.providerId).filter(Boolean)
      : [];
    if (providers.includes("password")) passwordUsersCount += 1;
    if (u?.passwordHash) usersWithHashCount += 1;
    if (u?.passwordSalt) usersWithSaltCount += 1;
    if (u?.disabled) disabledCount += 1;
    if (u?.emailVerified) emailVerifiedCount += 1;

    return {
      index: index + 1,
      uidPreservedLength: String(u?.uid || "").length,
      providers,
      emailVerified: Boolean(u?.emailVerified),
      disabled: Boolean(u?.disabled),
      hasPasswordHash: Boolean(u?.passwordHash),
      hasPasswordSalt: Boolean(u?.passwordSalt),
      customClaimSummary: {
        admin: claims.admin === true,
        hasTeamRegId: Boolean(typeof claims.teamRegId === "string" && claims.teamRegId.trim()),
        otherClaimKeys: claimKeys.filter((k) => k !== "admin" && k !== "teamRegId")
      }
    };
  });

  return {
    totalUsers: users.length,
    passwordUsersCount,
    usersWithHashCount,
    usersWithSaltCount,
    disabledCount,
    emailVerifiedCount,
    customClaimsSummary: {
      adminClaimCount,
      teamRegIdClaimCount,
      emptyClaimsCount
    },
    redactedProfiles
  };
}

/**
 * Converts Firebase Auth UserRecords into Admin SDK `UserImportRecord` payloads,
 * preserving UIDs, profile metadata, custom claims, and optionally password hashes/salts.
 */
export function buildAuthImportRecords(sourceUsers = [], { includePasswordHashes = false } = {}) {
  return sourceUsers.map((u) => {
    const record = {
      uid: u.uid,
      email: u.email || undefined,
      emailVerified: Boolean(u.emailVerified),
      displayName: u.displayName || undefined,
      phoneNumber: u.phoneNumber || undefined,
      photoURL: u.photoURL || undefined,
      disabled: Boolean(u.disabled)
    };

    if (u.metadata?.creationTime || u.metadata?.lastSignInTime) {
      record.metadata = {
        ...(u.metadata.creationTime ? { creationTime: u.metadata.creationTime } : {}),
        ...(u.metadata.lastSignInTime ? { lastSignInTime: u.metadata.lastSignInTime } : {})
      };
    }

    if (u.customClaims && Object.keys(u.customClaims).length > 0) {
      record.customClaims = { ...u.customClaims };
    }

    if (includePasswordHashes && u.passwordHash) {
      record.passwordHash = Buffer.isBuffer(u.passwordHash)
        ? u.passwordHash
        : Buffer.from(String(u.passwordHash), "base64");
      if (u.passwordSalt) {
        record.passwordSalt = Buffer.isBuffer(u.passwordSalt)
          ? u.passwordSalt
          : Buffer.from(String(u.passwordSalt), "base64");
      }
    }

    return record;
  });
}

/**
 * Inspects destination Firebase Auth non-destructively (dry run by default).
 * Never creates or modifies destination users unless confirmImport === true.
 * Refuses password-hash import unless verified SCRYPT hashConfig parameters are provided.
 */
export async function planOrRunAuthMigration({
  sourceUsers = [],
  destAuth,
  destProjectId = EXPECTED_DEST_PROJECT,
  hashConfig = null,
  confirmImport = false,
  overwriteExisting = false
}) {
  if (destProjectId !== EXPECTED_DEST_PROJECT) {
    throw new Error(
      `Expected destination project "${EXPECTED_DEST_PROJECT}", got "${destProjectId}".`
    );
  }

  const existingDestUsers = await listAllFirebaseAuthUsers(destAuth);
  const existingUids = new Set(existingDestUsers.map((u) => u.uid));
  const existingEmails = new Set(
    existingDestUsers.map((u) => String(u.email || "").trim().toLowerCase()).filter(Boolean)
  );

  const createCandidates = [];
  const conflictCandidates = [];

  for (const user of sourceUsers) {
    const emailLower = String(user.email || "").trim().toLowerCase();
    const hasConflict =
      existingUids.has(user.uid) || (Boolean(emailLower) && existingEmails.has(emailLower));
    if (hasConflict) {
      conflictCandidates.push(user);
    } else {
      createCandidates.push(user);
    }
  }

  const hashParameterStatus = inspectAuthHashConfigStatus(hashConfig);
  const parsedHashOptions = hashConfig && hashParameterStatus.allValid
    ? parseAuthHashConfig(hashConfig)
    : hashConfig && confirmImport
      ? parseAuthHashConfig(hashConfig)
      : null;
  const anySourceHasPasswordHash = sourceUsers.some((u) => Boolean(u.passwordHash));

  if (!confirmImport) {
    const summary = summarizeAuthUsersRedacted(sourceUsers);
    return {
      ok: true,
      dryRun: true,
      destProjectId,
      sourceUserCount: sourceUsers.length,
      existingDestUserCount: existingDestUsers.length,
      wouldCreateCount: createCandidates.length,
      existingConflictCount: conflictCandidates.length,
      wouldSkipCount: overwriteExisting ? 0 : conflictCandidates.length,
      wouldOverwriteCount: overwriteExisting ? conflictCandidates.length : 0,
      uidPreservationSupported: true,
      customClaimsPreservationSupported: true,
      customClaimsSummary: summary.customClaimsSummary,
      passwordHashAlgorithm: anySourceHasPasswordHash ? "SCRYPT" : "none",
      hashParameterStatus,
      hashParametersProvided: Boolean(parsedHashOptions),
      readyToExecuteWithHashes: !anySourceHasPasswordHash || Boolean(parsedHashOptions),
      importedCount: 0,
      skippedCount: 0,
      failedCount: 0
    };
  }

  if (anySourceHasPasswordHash && !parsedHashOptions) {
    throw new Error(
      "Cannot import users with password hashes without source SCRYPT hash parameters (signerKey, saltSeparator, rounds, memoryCost)."
    );
  }

  const targetUsers = overwriteExisting
    ? [...createCandidates, ...conflictCandidates]
    : createCandidates;
  const skippedCount = overwriteExisting ? 0 : conflictCandidates.length;

  const importRecords = buildAuthImportRecords(targetUsers, {
    includePasswordHashes: Boolean(parsedHashOptions)
  });

  let importedCount = 0;
  let failedCount = 0;
  const errors = [];

  // Firebase Auth importUsers accepts up to 1,000 records per request
  for (let i = 0; i < importRecords.length; i += 1000) {
    const batch = importRecords.slice(i, i + 1000);
    const importRes = parsedHashOptions
      ? await destAuth.importUsers(batch, { hash: parsedHashOptions })
      : await destAuth.importUsers(batch);

    importedCount += Number(importRes?.successCount || 0);
    failedCount += Number(importRes?.failureCount || 0);
    for (const errItem of importRes?.errors || []) {
      errors.push({
        index: i + Number(errItem.index || 0),
        message: errItem?.error?.message || "Unknown import error"
      });
    }

    // Explicitly verify & synchronize custom claims for each successfully imported user in batch
    const failedIndexes = new Set((importRes?.errors || []).map((e) => Number(e.index)));
    for (let j = 0; j < batch.length; j += 1) {
      if (failedIndexes.has(j)) continue;
      const rec = batch[j];
      if (rec.customClaims && Object.keys(rec.customClaims).length > 0) {
        if (typeof destAuth.setCustomUserClaims === "function") {
          await destAuth.setCustomUserClaims(rec.uid, rec.customClaims);
        }
      }
    }
  }

  return {
    ok: failedCount === 0,
    dryRun: false,
    destProjectId,
    sourceUserCount: sourceUsers.length,
    importedCount,
    skippedCount,
    failedCount,
    errors
  };
}
