const { PortalError } = require("./portalHandlers");

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};

function mapStatusFromPortalError(code) {
  switch (code) {
    case "invalid-argument":
      return 400;
    case "unauthenticated":
      return 401;
    case "permission-denied":
      return 403;
    case "not-found":
      return 404;
    case "already-exists":
      return 409;
    case "deadline-exceeded":
      return 410;
    case "failed-precondition":
      return 412;
    case "resource-exhausted":
      return 429;
    case "unavailable":
      return 503;
    default:
      return 500;
  }
}

function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: JSON_HEADERS,
    body: JSON.stringify(payload)
  };
}

function parseJsonBody(event) {
  if (!event || !event.body) return {};
  try {
    return JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body);
  } catch {
    throw new PortalError("invalid-argument", "Request body must be valid JSON.");
  }
}

async function verifyBearerToken(event, auth) {
  const header = event?.headers?.authorization || event?.headers?.Authorization || "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) {
    throw new PortalError("unauthenticated", "Missing Authorization Bearer token.");
  }
  try {
    return await auth.verifyIdToken(match[1]);
  } catch {
    throw new PortalError("unauthenticated", "Invalid or expired Firebase ID token.");
  }
}

function handleError(err) {
  if (err instanceof PortalError) {
    return jsonResponse(mapStatusFromPortalError(err.code), {
      ok: false,
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {})
    });
  }
  if (err?.code === "FIREBASE_ADMIN_UNCONFIGURED") {
    return jsonResponse(503, {
      ok: false,
      code: "failed-precondition",
      message: err.message
    });
  }
  console.error("Unhandled Netlify portal function error:", err);
  return jsonResponse(500, {
    ok: false,
    code: "internal",
    message: "Something went wrong on our end. Please try again."
  });
}

module.exports = {
  jsonResponse,
  parseJsonBody,
  verifyBearerToken,
  handleError
};
