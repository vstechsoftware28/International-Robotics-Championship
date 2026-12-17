const { handleError, jsonResponse, verifyBearerToken } = require("./_lib/http");
const { getRuntimeContext } = require("./_lib/runtime");

exports.handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return jsonResponse(405, { ok: false, message: "Method Not Allowed" });
  }
  try {
    const { auth, handlers } = getRuntimeContext();
    const decoded = await verifyBearerToken(event, auth);
    const exported = await handlers.exportAdminRegistrationsXlsx(
      event.queryStringParameters || {},
      decoded
    );
    return {
      statusCode: 200,
      headers: {
        "Content-Type": exported.contentType,
        "Content-Disposition": `attachment; filename="${exported.filename}"`,
        "Cache-Control": "private, no-store"
      },
      body: exported.buffer.toString("base64"),
      isBase64Encoded: true
    };
  } catch (err) {
    return handleError(err);
  }
};
