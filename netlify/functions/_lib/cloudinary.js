const crypto = require("node:crypto");

function signCloudinaryParams(params, apiSecret) {
  const sorted = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== "")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");

  return crypto
    .createHash("sha1")
    .update(`${sorted}${apiSecret}`)
    .digest("hex");
}

function isQuotaOrRateLimitResponse(status, text = "") {
  const lower = String(text || "").toLowerCase();
  return (
    status === 420 ||
    status === 429 ||
    lower.includes("credit") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  );
}

function createSignedUploadGrant({
  cloudName,
  apiKey,
  apiSecret,
  uid,
  slotIndex,
  kind,
  isPdf = false,
  timestampSec = Math.floor(Date.now() / 1000)
}) {
  const folder = `irc-2026/teams/${uid}/student-${slotIndex}/${kind}`;
  const publicId = `${kind}-${timestampSec}-${crypto.randomBytes(4).toString("hex")}`;
  const resourceType = isPdf ? "raw" : "image";
  const deliveryType = "authenticated";

  const paramsToSign = {
    folder,
    public_id: publicId,
    timestamp: timestampSec,
    type: deliveryType
  };

  const signature = signCloudinaryParams(paramsToSign, apiSecret);

  return {
    slot: slotIndex,
    kind,
    cloudName,
    apiKey,
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`,
    resourceType,
    type: deliveryType,
    folder,
    publicId,
    fullPublicId: `${folder}/${publicId}`,
    timestamp: timestampSec,
    signature
  };
}

function buildBasicAuthHeader(apiKey, apiSecret) {
  const encoded = Buffer.from(`${apiKey}:${apiSecret}`).toString("base64");
  return `Basic ${encoded}`;
}

async function verifyUploadedAsset(
  cfg,
  { fullPublicId, resourceType = "image" },
  fetchImpl = globalThis.fetch
) {
  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/resources/${encodeURIComponent(resourceType)}/authenticated/${encodeURIComponent(fullPublicId)}`;
  const res = await fetchImpl(url, {
    method: "GET",
    headers: {
      Authorization: buildBasicAuthHeader(cfg.apiKey, cfg.apiSecret)
    }
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    if (isQuotaOrRateLimitResponse(res.status, bodyText)) {
      const err = new Error(
        "Cloudinary Free monthly credit limit reached (25 credits/month). Stopping safely without upgrading billing."
      );
      err.code = "CLOUDINARY_QUOTA_EXCEEDED";
      throw err;
    }
    return {
      exists: false,
      status: res.status,
      error: bodyText || `Asset not found (${res.status})`
    };
  }

  const data = await res.json();
  return {
    exists: true,
    publicId: data.public_id,
    resourceType: data.resource_type || resourceType,
    deliveryType: data.type || "authenticated",
    format: String(data.format || "").toLowerCase(),
    bytes: Number(data.bytes || 0),
    version: data.version || null
  };
}

function buildSignedPrivateDownloadUrl(
  cfg,
  { fullPublicId, resourceType = "image", format = "", expiresAtSec }
) {
  const exp = expiresAtSec || Math.floor(Date.now() / 1000) + 120;
  const timestamp = Math.floor(Date.now() / 1000);
  const signParams = {
    expires_at: exp,
    public_id: fullPublicId,
    timestamp,
    type: "authenticated"
  };
  if (format) {
    signParams.format = format;
  }

  const signature = signCloudinaryParams(signParams, cfg.apiSecret);
  const query = new URLSearchParams({
    ...Object.fromEntries(Object.entries(signParams).map(([k, v]) => [k, String(v)])),
    api_key: cfg.apiKey,
    signature
  });

  return `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/${encodeURIComponent(resourceType)}/download?${query.toString()}`;
}

async function fetchAuthenticatedAssetBytes(
  cfg,
  { fullPublicId, resourceType = "image", format = "" },
  fetchImpl = globalThis.fetch
) {
  const url = buildSignedPrivateDownloadUrl(cfg, { fullPublicId, resourceType, format });
  const res = await fetchImpl(url, { method: "GET" });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (isQuotaOrRateLimitResponse(res.status, text)) {
      const err = new Error(
        "Cloudinary Free monthly credit limit reached (25 credits/month)."
      );
      err.code = "CLOUDINARY_QUOTA_EXCEEDED";
      throw err;
    }
    throw new Error(`Unable to fetch private student asset (${res.status}).`);
  }

  const arrayBuf = await res.arrayBuffer();
  return {
    contentType: res.headers.get("content-type") || "application/octet-stream",
    buffer: Buffer.from(arrayBuf)
  };
}

async function deleteAssetsByPrefix(cfg, prefix, fetchImpl = globalThis.fetch) {
  const headers = {
    Authorization: buildBasicAuthHeader(cfg.apiKey, cfg.apiSecret)
  };

  for (const resourceType of ["image", "raw"]) {
    const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/resources/${resourceType}/authenticated?prefix=${encodeURIComponent(prefix)}`;
    await fetchImpl(url, { method: "DELETE", headers }).catch(() => {});
  }
}

module.exports = {
  signCloudinaryParams,
  createSignedUploadGrant,
  verifyUploadedAsset,
  buildSignedPrivateDownloadUrl,
  fetchAuthenticatedAssetBytes,
  deleteAssetsByPrefix
};
