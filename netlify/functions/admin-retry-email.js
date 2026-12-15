const { handleError, jsonResponse, parseJsonBody, verifyBearerToken } = require("./_lib/http");
const { getRuntimeContext } = require("./_lib/runtime");

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return jsonResponse(405, { ok: false, message: "Method Not Allowed" });
  }
  try {
    const { auth, handlers } = getRuntimeContext();
    const decoded = await verifyBearerToken(event, auth);
    const body = parseJsonBody(event);
    const result = await handlers.adminRetryConfirmationEmail(body, decoded);
    return jsonResponse(200, result);
  } catch (err) {
    return handleError(err);
  }
};
