import crypto from "node:crypto";

const BACKUP_COLLECTIONS = [
  "teams",
  "counters",
  "registrationIds",
  "passVerifications",
  "emailOutbox",
  "dailyEmailLedger",
  "monthlyEmailLedger",
  "systemConfig"
];

export function assertBackupProjectAllowed(projectId) {
  const clean = String(projectId || "").trim();
  if (!clean || clean !== "international-robotics-c-39d9c") {
    throw new Error(
      `Security block: Backup/restore may only operate on "international-robotics-c-39d9c" (got "${clean}").`
    );
  }
}

export function encryptBackupBuffer(plainBuffer, passphrase) {
  const secret = String(passphrase || "").trim();
  if (secret.length < 16) {
    throw new Error("BACKUP_ENCRYPTION_KEY must be at least 16 characters long.");
  }
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(secret, salt, 32);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from("VSHBAK1"), salt, iv, tag, encrypted]);
}

export function decryptBackupBuffer(encryptedBuffer, passphrase) {
  const secret = String(passphrase || "").trim();
  const header = encryptedBuffer.subarray(0, 7).toString("utf8");
  if (header !== "VSHBAK1") {
    throw new Error("Invalid backup archive header.");
  }
  const salt = encryptedBuffer.subarray(7, 23);
  const iv = encryptedBuffer.subarray(23, 35);
  const tag = encryptedBuffer.subarray(35, 51);
  const payload = encryptedBuffer.subarray(51);
  const key = crypto.scryptSync(secret, salt, 32);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(payload), decipher.final()]);
}

export async function serializeBackupSnapshot({
  projectId,
  db,
  listAuthUsers = async () => [],
  exportedAtIso = new Date().toISOString()
}) {
  assertBackupProjectAllowed(projectId);

  const collections = {};
  for (const colName of BACKUP_COLLECTIONS) {
    const snap = await db.collection(colName).get();
    const docs = {};
    for (const d of snap.docs || []) {
      docs[d.id] = d.data();
    }
    collections[colName] = docs;
  }

  // Export subcollection `teams/{uid}/payments` non-destructively
  const paymentsByTeam = {};
  for (const uid of Object.keys(collections.teams || {})) {
    const paySnap = await db.collection(`teams/${uid}/payments`).get();
    const payDocs = {};
    for (const pd of paySnap.docs || []) {
      payDocs[pd.id] = pd.data();
    }
    if (Object.keys(payDocs).length > 0) {
      paymentsByTeam[uid] = payDocs;
    }
  }

  const rawUsers = await listAuthUsers();
  const authUsers = rawUsers.map((u) => ({
    uid: u.uid,
    email: u.email || "",
    displayName: u.displayName || "",
    emailVerified: Boolean(u.emailVerified),
    customClaims: u.customClaims || {}
  }));

  return {
    version: 1,
    projectId,
    exportedAtIso,
    collections,
    paymentsByTeam,
    authUsers
  };
}

export async function restoreBackupSnapshot({
  projectId,
  db,
  snapshot,
  confirmRestore = false
}) {
  assertBackupProjectAllowed(projectId);
  if (!snapshot || snapshot.projectId !== projectId) {
    throw new Error("Backup snapshot projectId mismatch.");
  }

  const collections = snapshot.collections || {};
  const paymentsByTeam = snapshot.paymentsByTeam || {};

  let plannedWrites = 0;
  for (const colName of BACKUP_COLLECTIONS) {
    plannedWrites += Object.keys(collections[colName] || {}).length;
  }
  for (const payDocs of Object.values(paymentsByTeam)) {
    plannedWrites += Object.keys(payDocs || {}).length;
  }

  if (!confirmRestore) {
    return {
      ok: true,
      dryRun: true,
      plannedWrites,
      message: "Dry run only: pass confirmRestore=true (--confirm-restore) to write records."
    };
  }

  let written = 0;
  for (const colName of BACKUP_COLLECTIONS) {
    const docs = collections[colName] || {};
    for (const [docId, docData] of Object.entries(docs)) {
      const ref = db.collection(colName).doc(docId);

      // Protect monotonic Grade counters from ever rolling backwards
      if (colName === "counters") {
        const existingSnap = await ref.get();
        if (existingSnap.exists) {
          const liveNextSeq = Number(existingSnap.data()?.nextSeq || 1001);
          const backupNextSeq = Number(docData?.nextSeq || 1001);
          await ref.set({
            ...docData,
            nextSeq: Math.max(liveNextSeq, backupNextSeq)
          });
          written += 1;
          continue;
        }
      }

      await ref.set(docData);
      written += 1;
    }
  }

  for (const [uid, payDocs] of Object.entries(paymentsByTeam)) {
    for (const [payId, payData] of Object.entries(payDocs || {})) {
      await db.collection(`teams/${uid}/payments`).doc(payId).set(payData);
      written += 1;
    }
  }

  return {
    ok: true,
    dryRun: false,
    plannedWrites,
    written
  };
}
