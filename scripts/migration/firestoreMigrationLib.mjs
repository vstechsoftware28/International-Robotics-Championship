import { GeoPoint, Timestamp } from "firebase-admin/firestore";

export const EXPECTED_SOURCE_PROJECT = "international-robotics-comp";
export const EXPECTED_DEST_PROJECT = "international-robotics-c-39d9c";
const FORBIDDEN_PROJECT_SUBSTRING = "inventorymanage";

/**
 * Validates that source and destination Firebase Admin SDK credentials are
 * completely distinct service accounts bound strictly to their allowed projects.
 */
export function assertSeparateMigrationCredentials({ sourceCred, destCred }) {
  if (!sourceCred || typeof sourceCred !== "object") {
    throw new Error("Source Firebase Admin service account JSON is missing.");
  }
  if (!destCred || typeof destCred !== "object") {
    throw new Error("Destination Firebase Admin service account JSON is missing.");
  }

  const srcProject = String(sourceCred.project_id || "").trim();
  const dstProject = String(destCred.project_id || "").trim();
  const srcEmail = String(sourceCred.client_email || "").trim().toLowerCase();
  const dstEmail = String(destCred.client_email || "").trim().toLowerCase();

  if (
    srcProject.toLowerCase().includes(FORBIDDEN_PROJECT_SUBSTRING) ||
    dstProject.toLowerCase().includes(FORBIDDEN_PROJECT_SUBSTRING)
  ) {
    throw new Error("Security block: Refusing operation involving inventorymanage project.");
  }
  if (srcProject !== EXPECTED_SOURCE_PROJECT) {
    throw new Error(
      `Security block: Source service account must belong to "${EXPECTED_SOURCE_PROJECT}" (got "${srcProject}").`
    );
  }
  if (dstProject !== EXPECTED_DEST_PROJECT) {
    throw new Error(
      `Security block: Destination service account must belong to "${EXPECTED_DEST_PROJECT}" (got "${dstProject}").`
    );
  }
  if (!sourceCred.private_key || !srcEmail) {
    throw new Error("Source service account JSON is missing client_email or private_key.");
  }
  if (!destCred.private_key || !dstEmail) {
    throw new Error("Destination service account JSON is missing client_email or private_key.");
  }
  if (srcEmail === dstEmail) {
    throw new Error(
      "Security block: Source and destination must use separate service account credentials."
    );
  }
}

function isFirestoreTimestampLike(value) {
  return (
    value instanceof Timestamp ||
    (value &&
      typeof value === "object" &&
      typeof value.seconds === "number" &&
      typeof value.nanoseconds === "number" &&
      typeof value.toDate === "function")
  );
}

function isGeoPointLike(value) {
  return (
    value instanceof GeoPoint ||
    (value &&
      typeof value === "object" &&
      value.constructor?.name === "GeoPoint" &&
      typeof value.latitude === "number" &&
      typeof value.longitude === "number")
  );
}

function isDocRefLike(value) {
  return Boolean(
    value &&
      typeof value === "object" &&
      typeof value.path === "string" &&
      typeof value.id === "string" &&
      typeof value.collection === "function"
  );
}

/**
 * Encodes Firestore native types losslessly into JSON-safe tagged envelopes
 * so document IDs, Timestamps, GeoPoints, References, Bytes, maps, and arrays
 * survive disk backup and restore with exact field types.
 */
export function encodeFirestoreValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Date) {
    const ts = Timestamp.fromDate(value);
    return { __fbType: "Timestamp", seconds: ts.seconds, nanoseconds: ts.nanoseconds };
  }
  if (isFirestoreTimestampLike(value)) {
    return { __fbType: "Timestamp", seconds: value.seconds, nanoseconds: value.nanoseconds };
  }
  if (isGeoPointLike(value)) {
    return { __fbType: "GeoPoint", latitude: value.latitude, longitude: value.longitude };
  }
  if (isDocRefLike(value)) {
    return { __fbType: "DocumentReference", path: value.path };
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return { __fbType: "Bytes", base64: Buffer.from(value).toString("base64") };
  }
  if (Array.isArray(value)) {
    return value.map((item) => encodeFirestoreValue(item));
  }
  if (typeof value === "object") {
    const encodedMap = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      encodedMap[k] = encodeFirestoreValue(v);
    }
    if (Object.prototype.hasOwnProperty.call(encodedMap, "__fbType")) {
      return { __fbType: "EscapedMap", entries: encodedMap };
    }
    return encodedMap;
  }
  return String(value);
}

/**
 * Decodes JSON-safe envelopes back into native Firestore field types bound to destDb.
 */
export function decodeFirestoreValue(value, destDb) {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => decodeFirestoreValue(item, destDb));
  }
  if (typeof value === "object") {
    const fbType = value.__fbType;
    if (fbType === "Timestamp") {
      return new Timestamp(Number(value.seconds || 0), Number(value.nanoseconds || 0));
    }
    if (fbType === "GeoPoint") {
      return new GeoPoint(Number(value.latitude || 0), Number(value.longitude || 0));
    }
    if (fbType === "DocumentReference") {
      if (!destDb || typeof destDb.doc !== "function") {
        throw new Error("Destination Firestore instance is required to reconstruct DocumentReference.");
      }
      return destDb.doc(String(value.path || ""));
    }
    if (fbType === "Bytes") {
      return Buffer.from(String(value.base64 || ""), "base64");
    }
    if (fbType === "EscapedMap") {
      const out = {};
      for (const [k, v] of Object.entries(value.entries || {})) {
        out[k] = decodeFirestoreValue(v, destDb);
      }
      return out;
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = decodeFirestoreValue(v, destDb);
    }
    return out;
  }
  return value;
}

/**
 * Recursively exports all top-level collections and nested subcollections
 * (such as teams/{teamId}/payments) without mutating any source data.
 */
export async function exportAllFirestoreData({
  sourceDb,
  sourceProjectId = EXPECTED_SOURCE_PROJECT,
  exportedAtIso = new Date().toISOString()
}) {
  if (sourceProjectId !== EXPECTED_SOURCE_PROJECT) {
    throw new Error(`Expected source project "${EXPECTED_SOURCE_PROJECT}", got "${sourceProjectId}".`);
  }

  const records = [];
  const seenPaths = new Set();
  const topLevelCounts = {};
  const nestedSubcollectionCounts = {};

  async function crawlCollection(colRef, depth = 0, rootCollectionId = colRef.id) {
    const snap = await colRef.get();
    if (depth === 0) {
      topLevelCounts[colRef.id] = snap.size;
    }
    for (const docSnap of snap.docs || []) {
      const docPath = docSnap.ref?.path || `${colRef.path}/${docSnap.id}`;
      if (!seenPaths.has(docPath)) {
        seenPaths.add(docPath);
        records.push({
          path: docPath,
          collectionPath: colRef.path || colRef.id,
          rootCollection: rootCollectionId,
          docId: docSnap.id,
          depth,
          data: encodeFirestoreValue(docSnap.data() || {})
        });
        if (depth > 0) {
          const patternKey = `${rootCollectionId}/*/${colRef.id}`;
          nestedSubcollectionCounts[patternKey] =
            (nestedSubcollectionCounts[patternKey] || 0) + 1;
        }
      }

      if (docSnap.ref && typeof docSnap.ref.listCollections === "function") {
        const subCols = await docSnap.ref.listCollections();
        for (const subCol of subCols || []) {
          await crawlCollection(subCol, depth + 1, rootCollectionId);
        }
      }
    }
  }

  const topCollections = await sourceDb.listCollections();
  const sortedTop = [...(topCollections || [])].sort((a, b) => a.id.localeCompare(b.id));
  for (const colRef of sortedTop) {
    await crawlCollection(colRef, 0, colRef.id);
  }

  // Fallback sweep for payments collectionGroup in case any subcollection doc has a deleted parent
  if (typeof sourceDb.collectionGroup === "function") {
    const paymentGroup = await sourceDb.collectionGroup("payments").get();
    for (const paySnap of paymentGroup.docs || []) {
      const payPath = paySnap.ref?.path || "";
      if (payPath && !seenPaths.has(payPath)) {
        seenPaths.add(payPath);
        const parts = payPath.split("/");
        const colPath = parts.slice(0, -1).join("/");
        records.push({
          path: payPath,
          collectionPath: colPath,
          rootCollection: parts[0] || "teams",
          docId: paySnap.id,
          depth: Math.max(1, Math.floor((parts.length - 2) / 2)),
          data: encodeFirestoreValue(paySnap.data() || {})
        });
        nestedSubcollectionCounts["teams/*/payments"] =
          (nestedSubcollectionCounts["teams/*/payments"] || 0) + 1;
      }
    }
  }

  const topLevelDocumentCount = Object.values(topLevelCounts).reduce((a, b) => a + b, 0);
  const nestedDocumentCount = records.length - topLevelDocumentCount;

  return {
    version: 2,
    sourceProjectId,
    exportedAtIso,
    topLevelCollectionsCount: sortedTop.length,
    topLevelCounts,
    nestedSubcollectionCounts,
    topLevelDocumentCount,
    nestedDocumentCount,
    totalDocuments: records.length,
    records
  };
}

/**
 * Inspects destination Firestore non-destructively (dry run by default).
 * Never overwrites existing destination documents unless overwriteExisting === true
 * AND confirmImport === true are both explicitly supplied.
 */
export async function planOrRunFirestoreMigration({
  destDb,
  destProjectId = EXPECTED_DEST_PROJECT,
  backupSnapshot,
  confirmImport = false,
  overwriteExisting = false
}) {
  if (destProjectId !== EXPECTED_DEST_PROJECT) {
    throw new Error(`Expected destination project "${EXPECTED_DEST_PROJECT}", got "${destProjectId}".`);
  }
  if (!backupSnapshot || backupSnapshot.sourceProjectId !== EXPECTED_SOURCE_PROJECT) {
    throw new Error("Invalid backup snapshot: sourceProjectId mismatch.");
  }

  const records = Array.isArray(backupSnapshot.records) ? backupSnapshot.records : [];
  const createCandidates = [];
  const existingConflicts = [];

  for (const rec of records) {
    const ref = destDb.doc(rec.path);
    const existingSnap = await ref.get();
    if (existingSnap.exists) {
      existingConflicts.push(rec);
    } else {
      createCandidates.push(rec);
    }
  }

  if (!confirmImport) {
    return {
      ok: true,
      dryRun: true,
      destProjectId,
      totalSourceDocuments: records.length,
      wouldCreateCount: createCandidates.length,
      existingConflictCount: existingConflicts.length,
      wouldOverwriteCount: overwriteExisting ? existingConflicts.length : 0,
      wouldSkipCount: overwriteExisting ? 0 : existingConflicts.length,
      existingConflictPaths: existingConflicts.map((r) => r.path),
      writtenCount: 0,
      skippedCount: 0,
      overwrittenCount: 0
    };
  }

  let writtenCount = 0;
  let overwrittenCount = 0;
  const skippedCount = overwriteExisting ? 0 : existingConflicts.length;

  for (const rec of createCandidates) {
    const ref = destDb.doc(rec.path);
    const decoded = decodeFirestoreValue(rec.data, destDb);
    await ref.set(decoded);
    writtenCount += 1;
  }

  if (overwriteExisting) {
    for (const rec of existingConflicts) {
      const ref = destDb.doc(rec.path);
      const decoded = decodeFirestoreValue(rec.data, destDb);
      await ref.set(decoded);
      overwrittenCount += 1;
    }
  }

  return {
    ok: true,
    dryRun: false,
    destProjectId,
    totalSourceDocuments: records.length,
    writtenCount,
    overwrittenCount,
    skippedCount,
    existingConflictCount: existingConflicts.length
  };
}
