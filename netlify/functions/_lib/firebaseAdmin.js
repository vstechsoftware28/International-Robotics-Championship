const { cert, getApp, getApps, initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { readFirebaseAdminConfig } = require("./env");

function getFirebaseAdminServices(env = process.env) {
  const cfg = readFirebaseAdminConfig(env);
  if (!cfg.configured) {
    const err = new Error(
      "Firebase Admin credentials are not configured on the backend. Set FIREBASE_SERVICE_ACCOUNT_JSON (or FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY) in Netlify environment variables."
    );
    err.code = "FIREBASE_ADMIN_UNCONFIGURED";
    throw err;
  }

  const app = getApps().length
    ? getApp()
    : initializeApp({
        credential: cert({
          projectId: cfg.projectId,
          clientEmail: cfg.clientEmail,
          privateKey: cfg.privateKey
        }),
        projectId: cfg.projectId
      });

  return {
    app,
    auth: getAuth(app),
    db: getFirestore(app),
    FieldValue,
    projectId: cfg.projectId
  };
}

module.exports = {
  getFirebaseAdminServices
};
