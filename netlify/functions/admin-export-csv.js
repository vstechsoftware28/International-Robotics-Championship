const { handleError, jsonResponse, verifyBearerToken } = require("./_lib/http");
const { getRuntimeContext } = require("./_lib/runtime");

exports.handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return jsonResponse(405, { ok: false, message: "Method Not Allowed" });
  }
  try {
    const { auth, handlers } = getRuntimeContext();
    const decoded = await verifyBearerToken(event, auth);
    const exported = await handlers.exportAdminRegistrationsCsv(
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
      body: exported.csv
    };
  } catch (err) {
    return handleError(err);
  }
};
