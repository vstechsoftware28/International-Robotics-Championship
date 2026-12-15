const {
  readCloudinaryConfig,
  readBrevoConfig,
  readFirebaseWebApiKey,
  readRazorpayConfig
} = require("./env");
const { getFirebaseAdminServices } = require("./firebaseAdmin");
const cloudinary = require("./cloudinary");
const { sendEmailViaBrevo } = require("./mailer");
const { createNetlifyPortalHandlers } = require("./portalHandlers");

function createFirebasePasswordVerifier(webApiKey, fetchImpl = globalThis.fetch) {
  return async function verifyFirebasePassword(email, password) {
    if (!webApiKey) {
      return {
        ok: false,
        reason: "WEB_API_KEY_UNCONFIGURED",
        message: "FIREBASE_WEB_API_KEY is not configured on the backend."
      };
    }

    const response = await fetchImpl(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(webApiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          returnSecureToken: false
        })
      }
    );

    const data = await response.json().catch(() => ({}));
    if (response.ok && data?.localId) {
      return { ok: true, uid: data.localId };
    }

    const errCode = String(data?.error?.message || "");
    if (errCode.includes("TOO_MANY_ATTEMPTS_TRY_LATER")) {
      return {
        ok: false,
        rateLimited: true,
        message: "Too many failed login attempts. Please wait a few minutes and try again."
      };
    }

    return {
      ok: false,
      rateLimited: false,
      message: "Invalid Team Name, Team Registration ID, or Password."
    };
  };
}

function getRuntimeContext(env = process.env) {
  const { auth, db, FieldValue } = getFirebaseAdminServices(env);
  const cloudinaryConfig = readCloudinaryConfig(env);
  const brevoConfig = readBrevoConfig(env);
  const firebaseWebApiKey = readFirebaseWebApiKey(env);
  const razorpayConfig = readRazorpayConfig(env);
  const verifyFirebasePassword = createFirebasePasswordVerifier(firebaseWebApiKey);

  const handlers = createNetlifyPortalHandlers({
    db,
    auth,
    FieldValue,
    cloudinary,
    cloudinaryConfig,
    sendEmail: sendEmailViaBrevo,
    brevoConfig,
    razorpayConfig,
    fetchImpl: globalThis.fetch,
    verifyFirebasePassword
  });

  return { auth, db, handlers };
}

module.exports = {
  getRuntimeContext,
  createFirebasePasswordVerifier
};
