const fs = require("node:fs");
const path = require("node:path");

const ALLOWED_PROJECT_ID = "international-robotics-c-39d9c";
const FORBIDDEN_PROJECT_SUBSTRING = "inventorymanage";

function readEnvString(env, key) {
  return typeof env?.[key] === "string" ? env[key].trim() : "";
}

function unwrapOuterQuotes(value) {
  if (
    (value.startsWith("'") && value.endsWith("'")) ||
    (value.startsWith('"') && value.endsWith('"'))
  ) {
    return value.slice(1, -1).trim();
  }
  return value;
}

/**
 * Validates and normalizes Firebase Admin credentials from server environment variables.
 * Rejects any attempt to bind the unrelated Inventory Management Firebase project.
 */
function readFirebaseAdminConfig(env = process.env) {
  const jsonRawInput = unwrapOuterQuotes(readEnvString(env, "FIREBASE_SERVICE_ACCOUNT_JSON"));
  let projectId = readEnvString(env, "FIREBASE_PROJECT_ID") || ALLOWED_PROJECT_ID;
  let clientEmail = readEnvString(env, "FIREBASE_CLIENT_EMAIL");
  let privateKey = readEnvString(env, "FIREBASE_PRIVATE_KEY").replace(/\\n/g, "\n");

  if (jsonRawInput) {
    let jsonText = jsonRawInput;
    if (!jsonText.startsWith("{") && jsonText.toLowerCase().endsWith(".json")) {
      const candidatePath = path.resolve(process.cwd(), jsonText);
      if (fs.existsSync(candidatePath)) {
        jsonText = fs.readFileSync(candidatePath, "utf8").trim();
      } else {
        const err = new Error(
          "FIREBASE_SERVICE_ACCOUNT_JSON must contain the complete service-account JSON string (the local .json file is not present in serverless deployment)."
        );
        err.code = "FIREBASE_ADMIN_UNCONFIGURED";
        throw err;
      }
    }

    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      const err = new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.");
      err.code = "FIREBASE_ADMIN_UNCONFIGURED";
      throw err;
    }
    projectId = readEnvString(parsed, "project_id") || projectId;
    clientEmail = readEnvString(parsed, "client_email") || clientEmail;
    privateKey = (readEnvString(parsed, "private_key") || privateKey).replace(/\\n/g, "\n");
  }

  if (
    projectId.toLowerCase().includes(FORBIDDEN_PROJECT_SUBSTRING) ||
    projectId !== ALLOWED_PROJECT_ID
  ) {
    throw new Error(
      `Security block: Backend must target Firebase project "${ALLOWED_PROJECT_ID}" only.`
    );
  }

  return {
    configured: Boolean(projectId && clientEmail && privateKey),
    projectId,
    clientEmail,
    privateKey
  };
}

function readCloudinaryConfig(env = process.env) {
  const cloudName = readEnvString(env, "CLOUDINARY_CLOUD_NAME");
  const apiKey = readEnvString(env, "CLOUDINARY_API_KEY");
  const apiSecret = readEnvString(env, "CLOUDINARY_API_SECRET");
  return {
    configured: Boolean(cloudName && apiKey && apiSecret),
    cloudName,
    apiKey,
    apiSecret
  };
}

function readBrevoConfig(env = process.env) {
  const apiKey = readEnvString(env, "BREVO_API_KEY");
  const senderEmail = readEnvString(env, "BREVO_SENDER_EMAIL");
  const senderName =
    readEnvString(env, "BREVO_SENDER_NAME") || "VS Tech Horizon IRC";
  const explicitLoginUrl = readEnvString(env, "PORTAL_LOGIN_URL");
  const siteUrl = readEnvString(env, "URL");
  const vercelHost =
    readEnvString(env, "VERCEL_PROJECT_PRODUCTION_URL") ||
    readEnvString(env, "VERCEL_URL");
  const portalLoginUrl = explicitLoginUrl
    ? explicitLoginUrl
    : siteUrl
      ? `${siteUrl.replace(/\/+$/, "")}/#/portal/login`
      : vercelHost
        ? `https://${vercelHost.replace(/^https?:\/\//i, "").replace(/\/+$/, "")}/#/portal/login`
        : "https://irc.vstechhorizon.com/#/portal/login";

  return {
    configured: Boolean(apiKey && senderEmail),
    apiKey,
    senderEmail,
    senderName,
    portalLoginUrl
  };
}

function readFirebaseWebApiKey(env = process.env) {
  return (
    readEnvString(env, "FIREBASE_WEB_API_KEY") ||
    readEnvString(env, "VITE_FIREBASE_API_KEY")
  );
}

function readRazorpayConfig(env = process.env) {
  const keyId = readEnvString(env, "RAZORPAY_KEY_ID");
  const keySecret = readEnvString(env, "RAZORPAY_KEY_SECRET");
  const testMode = /^rzp_test_/i.test(keyId);
  const baseAmountPaise = 500000;
  const gatewayFeePaise = Math.round(baseAmountPaise * 0.02);
  const gstPaise = Math.round(gatewayFeePaise * 0.18);

  return {
    configured: Boolean(keyId && keySecret),
    keyId,
    keySecret,
    testMode,
    baseAmountPaise,
    gatewayFeePaise,
    gstPaise,
    chargeAmountPaise: baseAmountPaise + gatewayFeePaise + gstPaise,
    currency: "INR"
  };
}

module.exports = {
  ALLOWED_PROJECT_ID,
  readFirebaseAdminConfig,
  readCloudinaryConfig,
  readBrevoConfig,
  readFirebaseWebApiKey,
  readRazorpayConfig
};
