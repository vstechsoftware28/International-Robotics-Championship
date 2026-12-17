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
    throw new PortalError("permission-denied", "Unauthorized stale-draft cleanup request.");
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
    const maxAgeMs = Math.max(
      60 * 60 * 1000,
      Number(body?.maxAgeHours || 24) * 60 * 60 * 1000
    );
    const limit = Math.min(50, Math.max(1, Number(body?.limit || 25)));
    const result = await handlers.cleanupStaleDrafts({ maxAgeMs, limit });
    return jsonResponse(200, result);
  } catch (err) {
    return handleError(err);
  }
};
