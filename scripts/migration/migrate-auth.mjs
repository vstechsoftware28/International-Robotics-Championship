import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { cert, deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import {
  assertSeparateMigrationCredentials,
  EXPECTED_DEST_PROJECT,
  EXPECTED_SOURCE_PROJECT,
  listAllFirebaseAuthUsers,
  planOrRunAuthMigration,
  summarizeAuthUsersRedacted
} from "./authMigrationLib.mjs";

export function parseAuthMigrationCliArgs(argv = []) {
  const defaultSourceKey = path.join(
    os.homedir(),
    "Downloads",
    "international-robotics-comp-firebase-adminsdk-fbsvc-015f696268.json"
  );
  const defaultDestKey = path.resolve(
    "international-robotics-c-39d9c-firebase-adminsdk-fbsvc-221e5cdd16.json"
  );

  let sourceKeyPath = process.env.SOURCE_FIREBASE_SERVICE_ACCOUNT_PATH || defaultSourceKey;
  let destKeyPath = process.env.DEST_FIREBASE_SERVICE_ACCOUNT_PATH || defaultDestKey;
  let hashConfigFile = process.env.FIREBASE_AUTH_HASH_CONFIG_FILE || "";
  let confirmImport = false;
  let overwriteExisting = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i] || "").trim();
    if (arg === "--confirm-import") {
      confirmImport = true;
    } else if (arg === "--overwrite-existing") {
      overwriteExisting = true;
    } else if (arg === "--source-key") {
      sourceKeyPath = path.resolve(String(argv[i + 1] || ""));
      i += 1;
    } else if (arg.startsWith("--source-key=")) {
      sourceKeyPath = path.resolve(arg.slice("--source-key=".length));
    } else if (arg === "--dest-key") {
      destKeyPath = path.resolve(String(argv[i + 1] || ""));
      i += 1;
    } else if (arg.startsWith("--dest-key=")) {
      destKeyPath = path.resolve(arg.slice("--dest-key=".length));
    } else if (arg === "--hash-config-file") {
      hashConfigFile = path.resolve(String(argv[i + 1] || ""));
      i += 1;
    } else if (arg.startsWith("--hash-config-file=")) {
      hashConfigFile = path.resolve(arg.slice("--hash-config-file=".length));
    }
  }

  return {
    sourceKeyPath,
    destKeyPath,
    hashConfigFile,
    confirmImport,
    overwriteExisting
  };
}

function readJsonFile(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`${label} JSON file not found at: ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function readEnvFileIntoProcess(envPath = path.resolve(".env")) {
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

export function resolveHashConfig(
  hashConfigFile,
  env = process.env,
  defaultHashFile = path.resolve("backups", "auth-hash-config.json")
) {
  const candidateFile =
    hashConfigFile || (defaultHashFile && fs.existsSync(defaultHashFile) ? defaultHashFile : "");
  if (candidateFile) {
    const raw = readJsonFile(candidateFile, "Auth hash config");
    return raw.hashConfig || raw.hash_config || raw;
  }

  const signerKeyBase64 =
    env.FIREBASE_AUTH_SCRYPT_SIGNER_KEY || env.base64_signer_key || "";
  const saltSeparatorBase64 =
    env.FIREBASE_AUTH_SCRYPT_SALT_SEPARATOR || env.base64_salt_separator || "";
  const rounds = env.FIREBASE_AUTH_SCRYPT_ROUNDS || env.rounds || "";
  const memoryCost = env.FIREBASE_AUTH_SCRYPT_MEMORY_COST || env.memory_cost || "";

  if (signerKeyBase64 || saltSeparatorBase64 || rounds || memoryCost) {
    return {
      algorithm: "SCRYPT",
      signerKeyBase64,
      saltSeparatorBase64,
      rounds: Number(rounds),
      memoryCost: Number(memoryCost)
    };
  }
  return null;
}

async function runCli() {
  readEnvFileIntoProcess();
  const opts = parseAuthMigrationCliArgs(process.argv.slice(2));
  const sourceCred = readJsonFile(opts.sourceKeyPath, "Source service account");
  const destCred = readJsonFile(opts.destKeyPath, "Destination service account");

  assertSeparateMigrationCredentials({ sourceCred, destCred });

  const hashConfig = resolveHashConfig(opts.hashConfigFile, process.env);
  const srcApp = initializeApp(
    { credential: cert(sourceCred), projectId: EXPECTED_SOURCE_PROJECT },
    `auth-mig-src-${Date.now()}`
  );
  const dstApp = initializeApp(
    { credential: cert(destCred), projectId: EXPECTED_DEST_PROJECT },
    `auth-mig-dst-${Date.now()}`
  );

  try {
    const sourceAuth = getAuth(srcApp);
    const destAuth = getAuth(dstApp);

    const sourceUsers = await listAllFirebaseAuthUsers(sourceAuth);
    const redactedAudit = summarizeAuthUsersRedacted(sourceUsers);
    const result = await planOrRunAuthMigration({
      sourceUsers,
      destAuth,
      destProjectId: EXPECTED_DEST_PROJECT,
      hashConfig,
      confirmImport: opts.confirmImport,
      overwriteExisting: opts.overwriteExisting
    });

    // Strict security: never print emails, UIDs, password hashes, salts, signer keys, or credentials.
    console.log(
      JSON.stringify(
        {
          ok: result.ok,
          sourceProjectId: EXPECTED_SOURCE_PROJECT,
          destProjectId: EXPECTED_DEST_PROJECT,
          sourceAudit: redactedAudit,
          migrationPlanOrResult: result
        },
        null,
        2
      )
    );
  } finally {
    await Promise.all([deleteApp(srcApp), deleteApp(dstApp)]);
  }
}

const isDirectExecution =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  runCli().catch((err) => {
    console.error("Firebase Auth migration tool error:", err.message);
    process.exit(1);
  });
}
