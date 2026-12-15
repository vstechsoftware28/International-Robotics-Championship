import assert from "node:assert/strict";
import test from "node:test";
import { GeoPoint, Timestamp } from "firebase-admin/firestore";
import {
  assertSeparateMigrationCredentials,
  decodeFirestoreValue,
  encodeFirestoreValue,
  exportAllFirestoreData,
  planOrRunFirestoreMigration
} from "../scripts/migration/firestoreMigrationLib.mjs";
import { parseMigrationCliArgs } from "../scripts/migration/migrate-firestore.mjs";

function createMockMigrationDb() {
  const store = new Map(); // path -> raw doc object

  function getDocSnap(docPath) {
    const exists = store.has(docPath);
    const id = docPath.split("/").pop();
    return {
      id,
      exists,
      ref: makeDocRef(docPath),
      data: () => (exists ? store.get(docPath) : undefined)
    };
  }

  function makeColRef(colPath) {
    const id = colPath.split("/").pop();
    const depth = colPath.split("/").length;
    return {
      id,
      path: colPath,
      async get() {
        const docs = [];
        for (const [docPath] of store.entries()) {
          const parts = docPath.split("/");
          if (parts.length === depth + 1 && parts.slice(0, -1).join("/") === colPath) {
            docs.push(getDocSnap(docPath));
          }
        }
        return { size: docs.length, docs };
      }
    };
  }

  function makeDocRef(docPath) {
    const id = docPath.split("/").pop();
    return {
      id,
      path: docPath,
      collection(subName) {
        return makeColRef(`${docPath}/${subName}`);
      },
      async get() {
        return getDocSnap(docPath);
      },
      async set(data) {
        store.set(docPath, data);
      },
      async listCollections() {
        const prefix = `${docPath}/`;
        const seen = new Set();
        const out = [];
        for (const key of store.keys()) {
          if (key.startsWith(prefix)) {
            const rest = key.slice(prefix.length).split("/")[0];
            if (rest && !seen.has(rest)) {
              seen.add(rest);
              out.push(makeColRef(`${docPath}/${rest}`));
            }
          }
        }
        return out;
      }
    };
  }

  return {
    _store: store,
    doc(docPath) {
      return makeDocRef(docPath);
    },
    collection(colName) {
      return makeColRef(colName);
    },
    async listCollections() {
      const seen = new Set();
      const out = [];
      for (const key of store.keys()) {
        const root = key.split("/")[0];
        if (root && !seen.has(root)) {
          seen.add(root);
          out.push(makeColRef(root));
        }
      }
      return out;
    },
    collectionGroup(subId) {
      return {
        async get() {
          const docs = [];
          for (const key of store.keys()) {
            const parts = key.split("/");
            if (parts.length >= 4 && parts[parts.length - 2] === subId) {
              docs.push(getDocSnap(key));
            }
          }
          return { size: docs.length, docs };
        }
      };
    }
  };
}

test("Separate source and destination credentials guard enforces distinct service accounts", () => {
  const validSource = {
    project_id: "international-robotics-comp",
    client_email: "svc@international-robotics-comp.iam.gserviceaccount.com",
    private_key: "key-src"
  };
  const validDest = {
    project_id: "international-robotics-c-39d9c",
    client_email: "svc@international-robotics-c-39d9c.iam.gserviceaccount.com",
    private_key: "key-dst"
  };

  assert.doesNotThrow(() =>
    assertSeparateMigrationCredentials({ sourceCred: validSource, destCred: validDest })
  );
  assert.throws(
    () =>
      assertSeparateMigrationCredentials({
        sourceCred: validDest,
        destCred: validDest
      }),
    /Security block/
  );
  assert.throws(
    () =>
      assertSeparateMigrationCredentials({
        sourceCred: { ...validSource, project_id: "inventorymanage-19139" },
        destCred: validDest
      }),
    /Security block/
  );
  assert.throws(
    () =>
      assertSeparateMigrationCredentials({
        sourceCred: validSource,
        destCred: { ...validDest, client_email: validSource.client_email }
      }),
    /separate service account/i
  );
});

test("Lossless Firestore encoding/decoding preserves Timestamps, GeoPoints, DocumentReferences, Bytes, maps & arrays", () => {
  const srcDb = createMockMigrationDb();
  const dstDb = createMockMigrationDb();
  const sample = {
    createdAt: new Timestamp(1770000000, 123000000),
    location: new GeoPoint(18.1506, 74.5772),
    teamRef: srcDb.doc("teams/uid-1"),
    blob: Buffer.from("irc-bytes", "utf8"),
    nested: {
      __fbType: "literal-field-name-test",
      tags: ["Grade A", 1001, true, null]
    }
  };

  const jsonRoundtrip = JSON.parse(JSON.stringify(encodeFirestoreValue(sample)));
  const decoded = decodeFirestoreValue(jsonRoundtrip, dstDb);

  assert.ok(decoded.createdAt instanceof Timestamp);
  assert.equal(decoded.createdAt.seconds, 1770000000);
  assert.equal(decoded.createdAt.nanoseconds, 123000000);
  assert.ok(decoded.location instanceof GeoPoint);
  assert.equal(decoded.location.latitude, 18.1506);
  assert.equal(decoded.teamRef.path, "teams/uid-1");
  assert.equal(Buffer.from(decoded.blob).toString("utf8"), "irc-bytes");
  assert.equal(decoded.nested.__fbType, "literal-field-name-test");
  assert.deepEqual(decoded.nested.tags, ["Grade A", 1001, true, null]);
});

test("Export captures all collections & nested subcollections and dry-run/safe-import prevents unintended overwrites", async () => {
  const srcDb = createMockMigrationDb();
  const dstDb = createMockMigrationDb();

  await srcDb.doc("teams/uid-1").set({
    registrationId: "A1001",
    createdAt: new Timestamp(1770000100, 0)
  });
  await srcDb.doc("teams/uid-1/payments/pay-1").set({
    amount: 500,
    status: "Paid"
  });
  await srcDb.doc("paymentOrders/order-1").set({
    amount: 500,
    teamUid: "uid-1"
  });
  await srcDb.doc("counters/grade_A").set({ nextSeq: 10072 });

  // Pre-seed one conflicting doc on destination to verify overwrite protection
  await dstDb.doc("counters/grade_A").set({ nextSeq: 10099 });

  const snapshot = await exportAllFirestoreData({
    sourceDb: srcDb,
    exportedAtIso: "2026-12-14T12:00:00.000Z"
  });

  assert.equal(snapshot.topLevelCollectionsCount, 3);
  assert.equal(snapshot.topLevelDocumentCount, 3);
  assert.equal(snapshot.nestedDocumentCount, 1);
  assert.equal(snapshot.nestedSubcollectionCounts["teams/*/payments"], 1);
  assert.equal(snapshot.totalDocuments, 4);

  // Dry run (default): writes nothing and flags existing conflict
  const dryPlan = await planOrRunFirestoreMigration({
    destDb: dstDb,
    backupSnapshot: snapshot,
    confirmImport: false
  });
  assert.equal(dryPlan.dryRun, true);
  assert.equal(dryPlan.writtenCount, 0);
  assert.equal(dryPlan.wouldCreateCount, 3);
  assert.equal(dryPlan.existingConflictCount, 1);
  assert.deepEqual(dryPlan.existingConflictPaths, ["counters/grade_A"]);
  assert.equal(dstDb._store.has("teams/uid-1"), false);

  // Safe import without overwriteExisting: writes new docs and preserves existing counters/grade_A
  const safeImport = await planOrRunFirestoreMigration({
    destDb: dstDb,
    backupSnapshot: snapshot,
    confirmImport: true,
    overwriteExisting: false
  });
  assert.equal(safeImport.dryRun, false);
  assert.equal(safeImport.writtenCount, 3);
  assert.equal(safeImport.skippedCount, 1);
  assert.equal(safeImport.overwrittenCount, 0);
  assert.equal(dstDb._store.get("counters/grade_A").nextSeq, 10099);
  assert.equal(dstDb._store.get("teams/uid-1/payments/pay-1").amount, 500);
  assert.ok(dstDb._store.get("teams/uid-1").createdAt instanceof Timestamp);

  // CLI defaults to dry-run without overwriting
  const cliDefaults = parseMigrationCliArgs([]);
  assert.equal(cliDefaults.confirmImport, false);
  assert.equal(cliDefaults.overwriteExisting, false);
});
