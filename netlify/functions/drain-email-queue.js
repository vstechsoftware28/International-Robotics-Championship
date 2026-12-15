const { handleError, jsonResponse, parseJsonBody } = require("./_lib/http");
const { getRuntimeContext } = require("./_lib/runtime");
const { PortalError } = require("./_lib/portalHandlers");

function assertCronAuthorized(event) {
  const configuredSecret = String(process.env.CRON_SECRET || "").trim();
  if (!configuredSecret) {
    throw new PortalError(
      "failed-precondition",
      "CRON_SECRET is not configured on the backend."
    );
  }
  const provided =
    event?.headers?.["x-cron-secret"] ||
    event?.headers?.["X-Cron-Secret"] ||
    "";
  if (String(provided).trim() !== configuredSecret) {
    throw new PortalError("permission-denied", "Unauthorized cron request.");
  }
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return jsonResponse(405, { ok: false, message: "Method Not Allowed" });
  }
  try {
    assertCronAuthorized(event);
    const body = parseJsonBody(event);
    const { handlers } = getRuntimeContext();
    const result = await handlers.drainEmailQueue({
      batchSize: Math.min(25, Math.max(1, Number(body?.batchSize || 10))),
      registrationId: typeof body?.registrationId === "string" ? body.registrationId : "",
      ignoreBackoff: body?.ignoreBackoff === true,
      includeFailedPermanent: body?.includeFailedPermanent === true,
      dryRun: body?.dryRun === true
    });
    return jsonResponse(200, result);
  } catch (err) {
    return handleError(err);
  }
};
