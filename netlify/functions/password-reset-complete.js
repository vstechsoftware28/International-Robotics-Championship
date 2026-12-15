const { handleError, jsonResponse, parseJsonBody } = require("./_lib/http");
const { getRuntimeContext } = require("./_lib/runtime");

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return jsonResponse(405, { ok: false, message: "Method Not Allowed" });
  }
  try {
    const body = parseJsonBody(event);
    const { handlers } = getRuntimeContext();
    const result = await handlers.completePasswordResetWithOtp(body);
    return jsonResponse(200, result);
  } catch (err) {
    return handleError(err);
  }
};
