const HANDLERS = {
  "admin-export-csv": require("../netlify/functions/admin-export-csv.js"),
  "admin-export-xlsx": require("../netlify/functions/admin-export-xlsx.js"),
  "admin-manual-register": require("../netlify/functions/admin-manual-register.js"),
  "admin-settings": require("../netlify/functions/admin-settings.js"),
  "admin-users": require("../netlify/functions/admin-users.js"),
  "admin-audit": require("../netlify/functions/admin-audit.js"),
  "admin-payment-reconcile": require("../netlify/functions/admin-payment-reconcile.js"),
  "admin-registrations": require("../netlify/functions/admin-registrations.js"),
  "admin-retry-email": require("../netlify/functions/admin-retry-email.js"),
  "cleanup-stale-drafts": require("../netlify/functions/cleanup-stale-drafts.js"),
  "payment-failed": require("../netlify/functions/payment-failed.js"),
  "admin-refund-payment": require("../netlify/functions/admin-refund-payment.js"),
  "drain-email-queue": require("../netlify/functions/drain-email-queue.js"),
  "finalize-registration": require("../netlify/functions/finalize-registration.js"),
  "password-reset-complete": require("../netlify/functions/password-reset-complete.js"),
  "password-reset-request-otp": require("../netlify/functions/password-reset-request-otp.js"),
  "password-reset-verify-otp": require("../netlify/functions/password-reset-verify-otp.js"),
  "payment-create-order": require("../netlify/functions/payment-create-order.js"),
  "payment-verify": require("../netlify/functions/payment-verify.js"),
  "portal-status": require("../netlify/functions/portal-status.js"),
  "prepare-registration": require("../netlify/functions/prepare-registration.js"),
  "rollback-registration": require("../netlify/functions/rollback-registration.js"),
  "student-asset": require("../netlify/functions/student-asset.js"),
  "team-dashboard": require("../netlify/functions/team-dashboard.js"),
  "team-login": require("../netlify/functions/team-login.js"),
  "verify-pass": require("../netlify/functions/verify-pass.js")
};

function resolveEndpointName(req) {
  const fromQuery = req?.query?.endpoint;
  if (typeof fromQuery === "string" && fromQuery.trim()) {
    return fromQuery.trim().replace(/^\/+|\/+$/g, "");
  }
  if (Array.isArray(fromQuery) && fromQuery.length > 0) {
    return String(fromQuery[0] || "").trim();
  }
  try {
    const parsedUrl = new URL(req?.url || "/", "http://127.0.0.1");
    const match = /^\/api\/([a-z0-9-]+)\/?$/i.exec(parsedUrl.pathname);
    return match ? match[1] : "";
  } catch {
    return "";
  }
}

function buildQueryParams(req) {
  const params = {};
  try {
    const parsedUrl = new URL(req?.url || "/", "http://127.0.0.1");
    for (const [k, v] of parsedUrl.searchParams.entries()) {
      params[k] = v;
    }
  } catch {
    // Ignore malformed URL query.
  }
  if (req?.query && typeof req.query === "object") {
    for (const [k, v] of Object.entries(req.query)) {
      if (k === "endpoint") continue;
      if (Array.isArray(v)) {
        params[k] = v[0];
      } else if (v !== undefined) {
        params[k] = String(v);
      }
    }
  }
  return params;
}

async function readRawRequestBody(req) {
  if (req?.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") return req.body;
    if (Buffer.isBuffer(req.body)) return req.body.toString("utf8");
    if (typeof req.body === "object") return JSON.stringify(req.body);
  }
  const method = String(req?.method || "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") {
    return "";
  }
  if (!req || typeof req[Symbol.asyncIterator] !== "function") {
    return "";
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function normalizeHeaders(headers = {}) {
  const normalized = {};
  for (const [key, value] of Object.entries(headers || {})) {
    if (Array.isArray(value)) {
      normalized[key] = value.join(", ");
    } else if (value !== undefined) {
      normalized[key] = String(value);
    }
  }
  return normalized;
}

function getSupportedApiEndpoints() {
  return Object.keys(HANDLERS);
}

async function handler(req, res) {
  const endpoint = resolveEndpointName(req);
  const mod = HANDLERS[endpoint];

  if (!mod || typeof mod.handler !== "function") {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ ok: false, code: "not-found", message: "Endpoint not found." }));
    return;
  }

  try {
    const body = await readRawRequestBody(req);
    const event = {
      httpMethod: String(req?.method || "GET").toUpperCase(),
      headers: normalizeHeaders(req?.headers),
      queryStringParameters: buildQueryParams(req),
      body: body || undefined,
      isBase64Encoded: false
    };

    const result = await mod.handler(event, {});
    const statusCode = Number(result?.statusCode || 200);
    const outHeaders = result?.headers || {};

    for (const [headerName, headerValue] of Object.entries(outHeaders)) {
      if (headerValue !== undefined) {
        res.setHeader(headerName, String(headerValue));
      }
    }

    res.statusCode = statusCode;
    if (result?.isBase64Encoded && typeof result?.body === "string") {
      res.end(Buffer.from(result.body, "base64"));
      return;
    }
    res.end(result?.body ?? "");
  } catch (err) {
    console.error(`API dispatcher error (${endpoint}):`, err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify({
        ok: false,
        code: "internal",
        message: "Something went wrong on our end. Please try again."
      })
    );
  }
}

module.exports = handler;
module.exports.default = handler;
module.exports.getSupportedApiEndpoints = getSupportedApiEndpoints;
