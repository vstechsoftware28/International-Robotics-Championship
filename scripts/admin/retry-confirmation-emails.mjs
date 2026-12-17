import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const {
  ALLOWED_PROJECT_ID,
  readBrevoConfig,
  readFirebaseAdminConfig
} = require("../../netlify/functions/_lib/env.js");
const { getFirebaseAdminServices } = require("../../netlify/functions/_lib/firebaseAdmin.js");
const { sendEmailViaBrevo } = require("../../netlify/functions/_lib/mailer.js");
const { drainConfirmationOutbox } = require("../../netlify/functions/_lib/emailQueue.js");

export function parseRetryCliArgs(argv = []) {
  let regId = "";
  let confirm = false;
  let ignoreBackoff = false;
  let includeFailedPermanent = false;
  let limit = 10;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i] || "").trim();
    if (arg === "--confirm") {
      confirm = true;
    } else if (arg === "--ignore-backoff") {
      ignoreBackoff = true;
    } else if (arg === "--include-failed") {
      includeFailedPermanent = true;
    } else if (arg === "--reg-id") {
      regId = String(argv[i + 1] || "").trim().toUpperCase();
      i += 1;
    } else if (arg.startsWith("--reg-id=")) {
      regId = arg.slice("--reg-id=".length).trim().toUpperCase();
    } else if (arg === "--limit") {
      limit = Math.min(25, Math.max(1, Number(argv[i + 1] || 10)));
      i += 1;
    } else if (arg.startsWith("--limit=")) {
      limit = Math.min(25, Math.max(1, Number(arg.slice("--limit=".length) || 10)));
    }
  }

  return { regId, confirm, ignoreBackoff, includeFailedPermanent, limit };
}

export function assertRetryProjectAllowed(projectId) {
  const clean = String(projectId || "").trim();
  if (
    !clean ||
    clean.toLowerCase().includes("inventorymanage") ||
    clean !== ALLOWED_PROJECT_ID
  ) {
    throw new Error(
      `Security block: Outbox retry is restricted exclusively to "${ALLOWED_PROJECT_ID}" (got "${clean}").`
    );
  }
}

async function runCli() {
  const opts = parseRetryCliArgs(process.argv.slice(2));
  const fbCfg = readFirebaseAdminConfig(process.env);
  if (!fbCfg.configured) {
    throw new Error("Firebase Admin credentials are missing in .env.");
  }
  assertRetryProjectAllowed(fbCfg.projectId);

  const brevoCfg = readBrevoConfig(process.env);
  const { db, FieldValue, projectId } = getFirebaseAdminServices(process.env);
  assertRetryProjectAllowed(projectId);

  if (opts.confirm && !brevoCfg.configured) {
    throw new Error(
      "Brevo is not configured (BREVO_API_KEY and BREVO_SENDER_EMAIL are required in .env)."
    );
  }

  // Dry-run by default; never logs API keys, passwords, OTPs, or student/team PII.
  const result = await drainConfirmationOutbox({
    db,
    sendEmail: sendEmailViaBrevo,
    brevoConfig: brevoCfg,
    FieldValue,
    batchSize: opts.limit,
    registrationId: opts.regId,
    ignoreBackoff: opts.ignoreBackoff,
    includeFailedPermanent: opts.includeFailedPermanent,
    dryRun: !opts.confirm
  });

  console.log(JSON.stringify({ projectId, ...result }, null, 2));
}

const isDirectExecution =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  runCli().catch((err) => {
    console.error("Outbox retry aborted:", err.message);
    process.exit(1);
  });
}
