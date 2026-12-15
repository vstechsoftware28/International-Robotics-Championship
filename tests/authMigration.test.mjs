import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAuthImportRecords,
  inspectAuthHashConfigStatus,
  parseAuthHashConfig,
  planOrRunAuthMigration,
  summarizeAuthUsersRedacted
} from "../scripts/migration/authMigrationLib.mjs";
import { parseAuthMigrationCliArgs, resolveHashConfig } from "../scripts/migration/migrate-auth.mjs";

function createMockAuthService(initialUsers = []) {
  const usersByUid = new Map(initialUsers.map((u) => [u.uid, { ...u }]));
  let lastImportOptions = null;
  const claimWrites = [];

  return {
    _users: usersByUid,
    _getLastImportOptions: () => lastImportOptions,
    _claimWrites: claimWrites,
    async listUsers() {
      return { users: Array.from(usersByUid.values()), pageToken: undefined };
    },
    async importUsers(records, options) {
      lastImportOptions = options || null;
      for (const rec of records) {
        usersByUid.set(rec.uid, {
          ...rec,
          providerData: [{ providerId: "password" }]
        });
      }
      return { successCount: records.length, failureCount: 0, errors: [] };
    },
    async setCustomUserClaims(uid, claims) {
      claimWrites.push({ uid, claims });
      const existing = usersByUid.get(uid);
      if (existing) existing.customClaims = { ...claims };
    }
  };
}

test("Auth hash config parser validates SCRYPT parameters and decodes signer/salt buffers", () => {
  assert.throws(
    () => parseAuthHashConfig({ algorithm: "BCRYPT", signerKeyBase64: "abc", saltSeparatorBase64: "bw==" }),
    /Unsupported Firebase Auth hash algorithm/
  );
  assert.throws(
    () => parseAuthHashConfig({ algorithm: "SCRYPT", rounds: 8, memoryCost: 14 }),
    /Missing SCRYPT hash parameters/
  );

  const parsed = parseAuthHashConfig({
    algorithm: "SCRYPT",
    signerKeyBase64: Buffer.from("signer-key").toString("base64"),
    saltSeparatorBase64: Buffer.from("sep").toString("base64"),
    rounds: 8,
    memoryCost: 14
  });
  assert.equal(parsed.algorithm, "SCRYPT");
  assert.equal(parsed.rounds, 8);
  assert.equal(parsed.memoryCost, 14);
  assert.ok(Buffer.isBuffer(parsed.key));
  assert.ok(Buffer.isBuffer(parsed.saltSeparator));

  const partialStatus = inspectAuthHashConfigStatus({ base64_signer_key: "abc", rounds: 8 });
  assert.deepEqual(partialStatus, {
    base64_signer_key: true,
    base64_salt_separator: false,
    rounds: true,
    memory_cost: false,
    allValid: false
  });
  assert.deepEqual(resolveHashConfig("", {}, "__nonexistent_hash_config__.json"), null);
  const resolvedFromEnv = resolveHashConfig("", {
    FIREBASE_AUTH_SCRYPT_SIGNER_KEY: "abc",
    FIREBASE_AUTH_SCRYPT_SALT_SEPARATOR: "Bw==",
    FIREBASE_AUTH_SCRYPT_ROUNDS: "8",
    FIREBASE_AUTH_SCRYPT_MEMORY_COST: "14"
  }, "__nonexistent_hash_config__.json");
  assert.equal(inspectAuthHashConfigStatus(resolvedFromEnv).allValid, true);
});

test("Auth migration dry-run preserves UIDs/customClaims, detects conflicts, and blocks password import without SCRYPT config", async () => {
  const sourceUsers = [
    {
      uid: "uid-team-1",
      email: "team1@school.test",
      emailVerified: false,
      disabled: false,
      providerData: [{ providerId: "password" }],
      passwordHash: Buffer.from("hash1").toString("base64"),
      passwordSalt: Buffer.from("salt1").toString("base64"),
      customClaims: { teamRegId: "A1001" }
    },
    {
      uid: "uid-admin-1",
      email: "organizer@vstech.test",
      emailVerified: false,
      disabled: false,
      providerData: [{ providerId: "password" }],
      passwordHash: Buffer.from("hash2").toString("base64"),
      passwordSalt: Buffer.from("salt2").toString("base64"),
      customClaims: { admin: true }
    }
  ];

  const redacted = summarizeAuthUsersRedacted(sourceUsers);
  assert.equal(redacted.totalUsers, 2);
  assert.equal(redacted.customClaimsSummary.adminClaimCount, 1);
  assert.equal(redacted.customClaimsSummary.teamRegIdClaimCount, 1);
  assert.equal(JSON.stringify(redacted).includes("team1@school.test"), false);
  assert.equal(JSON.stringify(redacted).includes("uid-team-1"), false);

  const destAuth = createMockAuthService();

  // Dry run without SCRYPT parameters succeeds read-only and reports readiness=false
  const dryPlanNoHash = await planOrRunAuthMigration({
    sourceUsers,
    destAuth,
    hashConfig: null,
    confirmImport: false
  });
  assert.equal(dryPlanNoHash.dryRun, true);
  assert.equal(dryPlanNoHash.wouldCreateCount, 2);
  assert.equal(dryPlanNoHash.readyToExecuteWithHashes, false);
  assert.equal(destAuth._users.size, 0);

  // Attempting confirmImport=true without SCRYPT parameters throws cleanly
  await assert.rejects(
    () =>
      planOrRunAuthMigration({
        sourceUsers,
        destAuth,
        hashConfig: null,
        confirmImport: true
      }),
    /SCRYPT hash parameters/
  );

  // With valid SCRYPT parameters, confirmImport preserves UID, hashes, and custom claims
  const validHash = {
    algorithm: "SCRYPT",
    signerKeyBase64: Buffer.from("mock-signer-key").toString("base64"),
    saltSeparatorBase64: Buffer.from("Bw==").toString("base64"),
    rounds: 8,
    memoryCost: 14
  };
  const liveRes = await planOrRunAuthMigration({
    sourceUsers,
    destAuth,
    hashConfig: validHash,
    confirmImport: true
  });
  assert.equal(liveRes.ok, true);
  assert.equal(liveRes.dryRun, false);
  assert.equal(liveRes.importedCount, 2);
  assert.equal(destAuth._users.get("uid-team-1")?.customClaims?.teamRegId, "A1001");
  assert.equal(destAuth._users.get("uid-admin-1")?.customClaims?.admin, true);
  assert.equal(destAuth._getLastImportOptions()?.hash?.algorithm, "SCRYPT");
  assert.equal(destAuth._claimWrites.length, 2);

  // CLI defaults to dry-run
  const cli = parseAuthMigrationCliArgs([]);
  assert.equal(cli.confirmImport, false);
  assert.equal(cli.overwriteExisting, false);

  const recs = buildAuthImportRecords(sourceUsers, { includePasswordHashes: true });
  assert.ok(Buffer.isBuffer(recs[0].passwordHash));
  assert.ok(Buffer.isBuffer(recs[0].passwordSalt));
});
