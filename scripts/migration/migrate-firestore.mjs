import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { cert, deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import {
  assertSeparateMigrationCredentials,
  EXPECTED_DEST_PROJECT,
  EXPECTED_SOURCE_PROJECT,
  exportAllFirestoreData,
  planOrRunFirestoreMigration
} from "./firestoreMigrationLib.mjs";

export function parseMigrationCliArgs(argv = []) {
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
  let backupFile = "";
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
    } else if (arg === "--backup-file") {
      backupFile = path.resolve(String(argv[i + 1] || ""));
      i += 1;
    } else if (arg.startsWith("--backup-file=")) {
      backupFile = path.resolve(arg.slice("--backup-file=".length));
    }
  }

  return {
    sourceKeyPath,
    destKeyPath,
    backupFile,
    confirmImport,
    overwriteExisting
  };
}

function readServiceAccountFile(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`${label} service account file not found at: ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

async function runCli() {
  const opts = parseMigrationCliArgs(process.argv.slice(2));
  const sourceCred = readServiceAccountFile(opts.sourceKeyPath, "Source");
  const destCred = readServiceAccountFile(opts.destKeyPath, "Destination");

  assertSeparateMigrationCredentials({ sourceCred, destCred });

  const srcApp = initializeApp(
    { credential: cert(sourceCred), projectId: EXPECTED_SOURCE_PROJECT },
    `mig-src-${Date.now()}`
  );
  const dstApp = initializeApp(
    { credential: cert(destCred), projectId: EXPECTED_DEST_PROJECT },
    `mig-dst-${Date.now()}`
  );

  try {
    const sourceDb = getFirestore(srcApp);
    const destDb = getFirestore(dstApp);

    let snapshot;
    let resolvedBackupPath = opts.backupFile;

    if (resolvedBackupPath && fs.existsSync(resolvedBackupPath)) {
      snapshot = JSON.parse(fs.readFileSync(resolvedBackupPath, "utf8"));
    } else {
      snapshot = await exportAllFirestoreData({
        sourceDb,
        sourceProjectId: EXPECTED_SOURCE_PROJECT
      });
      const stamp = snapshot.exportedAtIso.replace(/[:.]/g, "-");
      const backupDir = path.resolve("backups", `migration-${EXPECTED_SOURCE_PROJECT}-${stamp}`);
      fs.mkdirSync(backupDir, { recursive: true });
      resolvedBackupPath = path.join(backupDir, "firestore-backup.json");
      fs.writeFileSync(resolvedBackupPath, JSON.stringify(snapshot, null, 2), "utf8");
    }

    const migrationResult = await planOrRunFirestoreMigration({
      destDb,
      destProjectId: EXPECTED_DEST_PROJECT,
      backupSnapshot: snapshot,
      confirmImport: opts.confirmImport,
      overwriteExisting: opts.overwriteExisting
    });

    // Safe summary only — never output credentials, private keys, or document PII
    console.log(
      JSON.stringify(
        {
          ok: true,
          sourceProjectId: EXPECTED_SOURCE_PROJECT,
          destProjectId: EXPECTED_DEST_PROJECT,
          backupLocation: resolvedBackupPath,
          topLevelCollectionsCount: snapshot.topLevelCollectionsCount,
          collectionCounts: snapshot.topLevelCounts,
          nestedSubcollectionCounts: snapshot.nestedSubcollectionCounts,
          topLevelDocumentCount: snapshot.topLevelDocumentCount,
          nestedDocumentCount: snapshot.nestedDocumentCount,
          totalDocuments: snapshot.totalDocuments,
          migrationPlanOrResult: migrationResult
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
    console.error("Firestore migration tool error:", err.message);
    process.exit(1);
  });
}
