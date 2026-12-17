const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const nodemailer = require("nodemailer");
const { createPortalHandlers, PortalError } = require("./handlers");

initializeApp();

const smtpHostSecret = defineSecret("SMTP_HOST");
const smtpPortSecret = defineSecret("SMTP_PORT");
const smtpUserSecret = defineSecret("SMTP_USER");
const smtpPassSecret = defineSecret("SMTP_PASS");
const smtpFromSecret = defineSecret("SMTP_FROM");

const SMTP_SECRETS = [
  smtpHostSecret,
  smtpPortSecret,
  smtpUserSecret,
  smtpPassSecret,
  smtpFromSecret
];

function readSmtpConfig() {
  const host = smtpHostSecret.value() || process.env.SMTP_HOST || "";
  const port = Number(smtpPortSecret.value() || process.env.SMTP_PORT || 587);
  const user = smtpUserSecret.value() || process.env.SMTP_USER || "";
  const pass = smtpPassSecret.value() || process.env.SMTP_PASS || "";
  const from = smtpFromSecret.value() || process.env.SMTP_FROM || "";
  return {
    host: host.trim(),
    port: Number.isFinite(port) ? port : 587,
    secure: port === 465,
    user: user.trim(),
    pass,
    from: from.trim()
  };
}

function createMailer(smtp) {
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: {
      user: smtp.user,
      pass: smtp.pass
    }
  });
}

function getHandlers() {
  return createPortalHandlers({
    db: getFirestore(),
    auth: getAuth(),
    storageBucket: getStorage().bucket(),
    FieldValue,
    createMailer,
    readSmtpConfig
  });
}

function wrapCallable(handlerFn) {
  return async (request) => {
    try {
      return await handlerFn(request.data, request.auth || null);
    } catch (err) {
      if (err instanceof PortalError) {
        throw new HttpsError(err.code || "internal", err.message, err.details);
      }
      console.error("Unhandled portal Cloud Function error:", err);
      throw new HttpsError("internal", err?.message || "Unexpected backend error.");
    }
  };
}

const CALLABLE_OPTIONS = {
  region: "us-central1",
  cors: true
};

exports.prepareTeamRegistration = onCall(CALLABLE_OPTIONS, (req) =>
  wrapCallable((data) => getHandlers().prepareTeamRegistration(data))(req)
);

exports.finalizeTeamRegistration = onCall(
  {
    ...CALLABLE_OPTIONS,
    secrets: SMTP_SECRETS
  },
  (req) => wrapCallable((data, auth) => getHandlers().finalizeTeamRegistration(data, auth))(req)
);

exports.rollbackDraftRegistration = onCall(CALLABLE_OPTIONS, (req) =>
  wrapCallable((data, auth) => getHandlers().rollbackDraftRegistration(data, auth))(req)
);

exports.requestLoginOtp = onCall(
  {
    ...CALLABLE_OPTIONS,
    secrets: SMTP_SECRETS
  },
  (req) => wrapCallable((data) => getHandlers().requestLoginOtp(data))(req)
);

exports.verifyLoginOtp = onCall(CALLABLE_OPTIONS, (req) =>
  wrapCallable((data) => getHandlers().verifyLoginOtp(data))(req)
);

exports.requestPasswordResetOtp = onCall(
  {
    ...CALLABLE_OPTIONS,
    secrets: SMTP_SECRETS
  },
  (req) => wrapCallable((data) => getHandlers().requestPasswordResetOtp(data))(req)
);

exports.verifyPasswordResetOtp = onCall(CALLABLE_OPTIONS, (req) =>
  wrapCallable((data) => getHandlers().verifyPasswordResetOtp(data))(req)
);

exports.completePasswordResetWithOtp = onCall(CALLABLE_OPTIONS, (req) =>
  wrapCallable((data) => getHandlers().completePasswordResetWithOtp(data))(req)
);

exports.verifyEntryPassPublic = onRequest(
  {
    region: "us-central1",
    cors: true
  },
  async (req, res) => {
    try {
      const token = req.query.token || req.body?.token || "";
      const registrationId = req.query.registrationId || req.body?.registrationId || "";
      const result = await getHandlers().verifyEntryPassPublic({ token, registrationId });
      res.status(result.valid ? 200 : 404).json(result);
    } catch (err) {
      if (err instanceof PortalError) {
        res.status(400).json({ valid: false, message: err.message });
        return;
      }
      console.error("verifyEntryPassPublic error:", err);
      res.status(500).json({ valid: false, message: "Verification service error." });
    }
  }
);
