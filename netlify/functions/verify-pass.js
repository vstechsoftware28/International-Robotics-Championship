const { handleError, jsonResponse, parseJsonBody } = require("./_lib/http");
const { getRuntimeContext } = require("./_lib/runtime");

exports.handler = async (event) => {
  if (event.httpMethod !== "GET" && event.httpMethod !== "POST") {
    return jsonResponse(405, { valid: false, message: "Method Not Allowed" });
  }
  try {
    const body = event.httpMethod === "POST" ? parseJsonBody(event) : {};
    const token = event.queryStringParameters?.token || body.token || "";
    const registrationId =
      event.queryStringParameters?.registrationId || body.registrationId || "";

    const { handlers } = getRuntimeContext();
    const result = await handlers.verifyEntryPassPublic({ token, registrationId });
    return jsonResponse(result.valid ? 200 : 404, result);
  } catch (err) {
    return handleError(err);
  }
};
