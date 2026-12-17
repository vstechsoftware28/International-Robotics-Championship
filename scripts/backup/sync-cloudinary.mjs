import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { readCloudinaryConfig } = require("../../netlify/functions/_lib/env.js");
const cloudinary = require("../../netlify/functions/_lib/cloudinary.js");

async function main() {
  const cfg = readCloudinaryConfig(process.env);
  if (!cfg.configured) {
    throw new Error("Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.");
  }

  const authHeader = `Basic ${Buffer.from(`${cfg.apiKey}:${cfg.apiSecret}`).toString("base64")}`;
  const outRoot = path.resolve("backups", "cloudinary");
  fs.mkdirSync(outRoot, { recursive: true });

  let downloaded = 0;
  let skippedExisting = 0;

  for (const resourceType of ["image", "raw"]) {
    let nextCursor = "";
    do {
      const url = new URL(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/resources/${resourceType}/authenticated`
      );
      url.searchParams.set("prefix", "irc-2026/teams/");
      url.searchParams.set("max_results", "200");
      if (nextCursor) url.searchParams.set("next_cursor", nextCursor);

      const res = await fetch(url.toString(), {
        headers: { Authorization: authHeader }
      });
      if (!res.ok) {
        throw new Error(`Cloudinary list failed for ${resourceType} (HTTP ${res.status}).`);
      }

      const data = await res.json();
      for (const item of data.resources || []) {
        const ext = item.format ? `.${item.format}` : resourceType === "raw" ? ".pdf" : ".jpg";
        const safeRel = `${item.public_id.replace(/[^a-zA-Z0-9/_-]/g, "_")}${ext}`;
        const destPath = path.join(outRoot, safeRel);
        if (fs.existsSync(destPath)) {
          skippedExisting += 1;
          continue;
        }
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        const asset = await cloudinary.fetchAuthenticatedAssetBytes(cfg, {
          fullPublicId: item.public_id,
          resourceType,
          format: item.format || ""
        });
        fs.writeFileSync(destPath, asset.buffer);
        downloaded += 1;
      }

      nextCursor = data.next_cursor || "";
    } while (nextCursor);
  }

  console.log(JSON.stringify({ ok: true, downloaded, skippedExisting, outRoot }));
}

main().catch((err) => {
  console.error("Cloudinary backup sync failed:", err.message);
  process.exit(1);
});
