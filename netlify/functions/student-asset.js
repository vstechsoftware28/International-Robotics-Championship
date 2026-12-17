const { handleError, jsonResponse, verifyBearerToken } = require("./_lib/http");
const { getRuntimeContext } = require("./_lib/runtime");

exports.handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return jsonResponse(405, { ok: false, message: "Method Not Allowed" });
  }
  try {
    const { auth, handlers } = getRuntimeContext();
    const decoded = await verifyBearerToken(event, auth);
    const publicId = event.queryStringParameters?.publicId || "";
    const teamUid = event.queryStringParameters?.teamUid || "";
    const asset = await handlers.getStudentAsset({ publicId, teamUid }, decoded);

    return {
      statusCode: 200,
      headers: {
        "Content-Type": asset.contentType,
        "Content-Disposition": `inline; filename="${asset.fileName.replace(/"/g, "")}"`,
        "Cache-Control": "private, no-store"
      },
      body: asset.buffer.toString("base64"),
      isBase64Encoded: true
    };
  } catch (err) {
    return handleError(err);
  }
};
