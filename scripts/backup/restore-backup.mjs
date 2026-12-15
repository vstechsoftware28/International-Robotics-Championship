import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { decryptBackupBuffer, restoreBackupSnapshot } from "./backupLib.mjs";

const require = createRequire(import.meta.url);
const { getFirebaseAdminServices } = require("../../netlify/functions/_lib/firebaseAdmin.js");

async function main() {
  const args = process.argv.slice(2);
  const archiveArg = args.find((a) => !a.startsWith("--"));
  const confirmRestore = args.includes("--confirm-restore");
  const encryptionKey = process.env.BACKUP_ENCRYPTION_KEY || "";

  if (!archiveArg || encryptionKey.trim().length < 16) {
    throw new Error(
      "Usage: node scripts/backup/restore-backup.mjs <path-to-archive.backup.enc> [--confirm-restore] with BACKUP_ENCRYPTION_KEY set."
    );
  }

  const encrypted = fs.readFileSync(path.resolve(archiveArg));
  const decrypted = decryptBackupBuffer(encrypted, encryptionKey);
  const snapshot = JSON.parse(decrypted.toString("utf8"));

  const { db, projectId } = getFirebaseAdminServices(process.env);
  const result = await restoreBackupSnapshot({
    projectId,
    db,
    snapshot,
    confirmRestore
  });

  console.log(JSON.stringify(result));
}

main().catch((err) => {
  console.error("Restore failed:", err.message);
  process.exit(1);
});
