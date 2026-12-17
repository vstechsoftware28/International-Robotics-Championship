import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { encryptBackupBuffer, serializeBackupSnapshot } from "./backupLib.mjs";

const require = createRequire(import.meta.url);
const { getFirebaseAdminServices } = require("../../netlify/functions/_lib/firebaseAdmin.js");

async function listAllAuthUsers(auth) {
  const users = [];
  let nextPageToken;
  do {
    const page = await auth.listUsers(1000, nextPageToken);
    users.push(...page.users);
    nextPageToken = page.pageToken;
  } while (nextPageToken);
  return users;
}

async function main() {
  const encryptionKey = process.env.BACKUP_ENCRYPTION_KEY || "";
  if (encryptionKey.trim().length < 16) {
    throw new Error("Set BACKUP_ENCRYPTION_KEY (>= 16 chars) before running encrypted backup.");
  }

  const { auth, db, projectId } = getFirebaseAdminServices(process.env);
  const snapshot = await serializeBackupSnapshot({
    projectId,
    db,
    listAuthUsers: () => listAllAuthUsers(auth)
  });

  const stamp = snapshot.exportedAtIso.replace(/[:.]/g, "-");
  const outDir = path.resolve("backups");
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `irc-firestore-${stamp}.backup.enc`);

  const encrypted = encryptBackupBuffer(Buffer.from(JSON.stringify(snapshot), "utf8"), encryptionKey);
  fs.writeFileSync(outFile, encrypted);

  console.log(
    JSON.stringify({
      ok: true,
      projectId,
      teamsExported: Object.keys(snapshot.collections.teams || {}).length,
      authUsersExported: snapshot.authUsers.length,
      encryptedArchive: outFile
    })
  );
}

main().catch((err) => {
  console.error("Backup export failed:", err.message);
  process.exit(1);
});
