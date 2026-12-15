const { handleError, jsonResponse, parseJsonBody, verifyBearerToken } = require("./_lib/http");
const { getRuntimeContext } = require("./_lib/runtime");
const { PortalError } = require("./_lib/portalHandlers");

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return jsonResponse(405, { ok: false, message: "Method Not Allowed" });
  }
  try {
    const { auth, handlers } = getRuntimeContext();
    const decoded = await verifyBearerToken(event, auth);
    const body = parseJsonBody(event);
    const action = String(body?.action || "prepare").trim().toLowerCase();

    if (action === "prepare") {
      const result = await handlers.adminPrepareManualRegistration(body.payload || body, decoded);
      return jsonResponse(200, result);
    }
    if (action === "finalize") {
      const result = await handlers.adminFinalizeManualRegistration(body, decoded);
      return jsonResponse(200, result);
    }
    if (action === "rollback") {
      const result = await handlers.adminRollbackManualRegistration(body, decoded);
      return jsonResponse(200, result);
    }

    throw new PortalError("invalid-argument", "Unsupported manual registration action.");
  } catch (err) {
    return handleError(err);
  }
};
