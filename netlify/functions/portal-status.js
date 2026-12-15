const { handleError, jsonResponse, parseJsonBody } = require("./_lib/http");
const { getRuntimeContext } = require("./_lib/runtime");
const { PortalError } = require("./_lib/portalHandlers");

exports.handler = async (event) => {
  try {
    const { handlers } = getRuntimeContext();

    if (event.httpMethod === "GET") {
      const teamNameQuery = event?.queryStringParameters?.teamName;
      if (typeof teamNameQuery === "string" && teamNameQuery.trim().length > 0) {
        const result = await handlers.checkTeamNameAvailability(teamNameQuery);
        return jsonResponse(200, result);
      }
      const status = await handlers.getPortalStatus();
      return jsonResponse(200, status);
    }

    if (event.httpMethod === "POST") {
      const adminSecret = String(process.env.CRON_SECRET || "").trim();
      const provided =
        event?.headers?.["x-cron-secret"] ||
        event?.headers?.["X-Cron-Secret"] ||
        "";
      if (!adminSecret || String(provided).trim() !== adminSecret) {
        throw new PortalError("permission-denied", "Unauthorized portal status update.");
      }
      const body = parseJsonBody(event);
      const updated = await handlers.setPortalStatus({
        registrationOpen: body.registrationOpen,
        pauseReason: body.pauseReason,
        maxTeamsCap: body.maxTeamsCap
      });
      return jsonResponse(200, updated);
    }

    return jsonResponse(405, { ok: false, message: "Method Not Allowed" });
  } catch (err) {
    return handleError(err);
  }
};
