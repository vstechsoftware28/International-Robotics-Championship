const { handleError, jsonResponse, parseJsonBody, verifyBearerToken } = require("./_lib/http");
const { getRuntimeContext } = require("./_lib/runtime");

exports.handler = async (event) => {
  try {
    const { auth, handlers } = getRuntimeContext();
    const decoded = await verifyBearerToken(event, auth);
    if (event.httpMethod === "GET") {
      return jsonResponse(200, await handlers.getAdminSettings(decoded));
    }
    if (event.httpMethod === "POST") {
      return jsonResponse(200, await handlers.updateAdminSettings(parseJsonBody(event), decoded));
    }
    return jsonResponse(405, { ok: false, message: "Method Not Allowed" });
  } catch (err) {
    return handleError(err);
  }
};
