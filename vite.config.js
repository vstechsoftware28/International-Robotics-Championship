import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { defineConfig } from "vite";

function loadServerEnvOnce() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

let cachedApiHandler = null;

async function getLocalApiHandler() {
  if (!cachedApiHandler) {
    const require = createRequire(import.meta.url);
    const mod = require(path.resolve(process.cwd(), "api", "[endpoint].js"));
    cachedApiHandler = mod.default || mod;
  }
  return cachedApiHandler;
}

function localApiBridgePlugin() {
  const attachMiddleware = (middlewares) => {
    middlewares.use((req, res, next) => {
      if (!req.url || !req.url.startsWith("/api/")) {
        next();
        return;
      }
      loadServerEnvOnce();
      getLocalApiHandler()
        .then((apiHandler) => apiHandler(req, res))
        .catch((err) => {
          console.error("Local Vite API bridge error:", err);
          if (!res.headersSent) {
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
        });
    });
  };

  return {
    name: "local-api-bridge",
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    }
  };
}

export default defineConfig({
  plugins: [localApiBridgePlugin()],
  build: {
    chunkSizeWarningLimit: 650
  },
  server: {
    host: "127.0.0.1"
  }
});
