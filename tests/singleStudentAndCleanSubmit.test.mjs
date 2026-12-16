import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import { createDemoPortalBackend } from "../src/portal/demoStore.js";
import { createTeamSessionManager } from "../src/portal/teamSession.js";
import { createFirebasePortalBackend, normalizeTeamRecord } from "../src/services/firebase.js";

const require = createRequire(import.meta.url);
const cloudinary = require("../netlify/functions/_lib/cloudinary.js");
const { createNetlifyPortalHandlers, PortalError } = require("../netlify/functions/_lib/portalHandlers.js");
const { handleError } = require("../netlify/functions/_lib/http.js");

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function createMockDb() {
  const cols = new Map();
  function col(name) {
    if (!cols.has(name)) cols.set(name, new Map());
    return cols.get(name);
  }
  function snap(id, data) {
    return {
      id,
      exists: data !== undefined,
      data: () => (data !== undefined ? structuredClone(data) : undefined)
    };
  }
  function docRef(c, id) {
    return {
      async get() {
        return snap(id, col(c).get(id));
      },
      async set(d) {
        col(c).set(id, structuredClone(d));
      },
      async update(p) {
        if (!col(c).has(id)) throw new Error(`Missing ${c}/${id}`);
        col(c).set(id, { ...col(c).get(id), ...structuredClone(p) });
      },
      async delete() {
        col(c).delete(id);
      }
    };
  }
  return {
    collection(c) {
      return {
        doc: (id) => docRef(c, id),
        where(field, op, val) {
          let lim = Infinity;
          return {
            limit(n) {
              lim = n;
              return this;
            },
            async get() {
              const out = [];
              for (const [id, data] of col(c).entries()) {
                const matched =
                  (op === "==" && data?.[field] === val) ||
                  (op === "<" && Number(data?.[field]) < Number(val));
                if (matched) {
                  out.push(snap(id, data));
                  if (out.length >= lim) break;
                }
              }
              return { empty: out.length === 0, docs: out };
            }
          };
        },
        async get() {
          return {
            empty: col(c).size === 0,
            docs: Array.from(col(c).entries()).map(([id, data]) => snap(id, data))
          };
        }
      };
    },
    async runTransaction(fn) {
      const ops = [];
      const tx = {
        get: (r) => r.get(),
        set: (r, d) => ops.push({ t: "set", r, d }),
        update: (r, p) => ops.push({ t: "update", r, p }),
        delete: (r) => ops.push({ t: "delete", r })
      };
      const res = await fn(tx);
      for (const op of ops) {
        if (op.t === "set") await op.r.set(op.d);
        if (op.t === "update") await op.r.update(op.p);
        if (op.t === "delete") await op.r.delete();
      }
      return res;
    },
    _dump: col
  };
}

function createMockAuth() {
  const users = new Map();
  const byEmail = new Map();
  let seq = 1;
  return {
    async getUser(uid) {
      const u = users.get(uid);
      if (!u) {
        const err = new Error("User not found");
        err.code = "auth/user-not-found";
        throw err;
      }
      return structuredClone(u);
    },
    async getUserByEmail(email) {
      const uid = byEmail.get(email.toLowerCase());
      if (!uid) {
        const err = new Error("User not found");
        err.code = "auth/user-not-found";
        throw err;
      }
      return structuredClone(users.get(uid));
    },
    async createUser({ email, password, displayName, emailVerified }) {
      const uid = `u-reg-${seq++}`;
      const rec = {
        uid,
        email,
        password,
        displayName,
        emailVerified: Boolean(emailVerified),
        customClaims: {}
      };
      users.set(uid, rec);
      byEmail.set(email.toLowerCase(), uid);
      return structuredClone(rec);
    },
    async updateUser(uid, patch) {
      const u = users.get(uid);
      if (u) Object.assign(u, patch);
    },
    async setCustomUserClaims(uid, claims) {
      const u = users.get(uid);
      if (u) u.customClaims = { ...(u.customClaims || {}), ...claims };
    },
    async createCustomToken(uid, claims = {}) {
      return JSON.stringify({ uid, claims });
    }
  };
}

function makeBackendStudent(slot, grade = "Grade B (4–6 Standard)") {
  return {
    slot,
    fullName: `Student ${slot}`,
    grade,
    contactNumber: `980000100${slot}`,
    parentName: `Parent ${slot}`,
    emailId: `student${slot}@school.test`,
    passportPhoto: { fileName: `p${slot}.jpg`, fileType: "image/jpeg", fileSize: 22000 },
    schoolIdPhoto: { fileName: `id${slot}.jpg`, fileType: "image/jpeg", fileSize: 24000 }
  };
}

test("Single (1) and Team (2, 3, 4) registrations store registrationType, enforce uniqueness, queue email, and log in cleanly", async () => {
  const db = createMockDb();
  const auth = createMockAuth();
  const sentEmails = [];
  const originalFetch = globalThis.fetch;

  const handlers = createNetlifyPortalHandlers({
    db,
    auth,
    FieldValue: { serverTimestamp: () => "TS" },
    cloudinary: {
      ...cloudinary,
      verifyUploadedAsset: async (_cfg, { fullPublicId, resourceType }) => ({
        exists: true,
        publicId: fullPublicId,
        resourceType,
        deliveryType: "authenticated",
        bytes: 22000,
        format: "jpg"
      })
    },
    cloudinaryConfig: { configured: true, cloudName: "demo-cloud", apiKey: "key", apiSecret: "sec" },
    sendEmail: async (_cfg, payload) => {
      sentEmails.push(payload);
      return { sent: true, id: `msg-${sentEmails.length}` };
    },
    brevoConfig: {
      configured: true,
      apiKey: "brevo-key",
      senderEmail: "noreply@vstech.test",
      senderName: "VS Tech Horizon",
      portalLoginUrl: "https://example.test/#/portal/login"
    },
    verifyFirebasePassword: async (email, password) => {
      const u = await auth.getUserByEmail(email);
      return { ok: u.password === password, uid: u.uid };
    },
    now: () => 1_770_100_000_000
  });

  try {
    const generatedIds = new Set();

    for (const count of [1, 2, 3, 4]) {
      const students = Array.from({ length: count }, (_, idx) => ({
        ...makeBackendStudent(idx + 1, count === 1 ? "Grade A (1–3 Standard)" : "Grade C (7–10 Standard)"),
        emailId: `leader-${count}-${idx + 1}@school.test`
      }));

      const prep = await handlers.prepareTeamRegistration({
        schoolName: `School ${count}`,
        schoolBoardSelection: "CBSE",
        schoolBoard: "CBSE",
        teamName: `Squad-${count}`,
        password: "Password#123",
        confirmPassword: "Password#123",
        students
      });
      assert.equal(prep.ok, true);
      assert.equal(prep.uploadGrants.length, count * 2);

      // Duplicate submission in-flight while active draft lock is held must be prevented
      await assert.rejects(
        () =>
          handlers.prepareTeamRegistration({
            schoolName: `School ${count}`,
            schoolBoardSelection: "CBSE",
            schoolBoard: "CBSE",
            teamName: `Squad-${count}`,
            password: "Password#123",
            confirmPassword: "Password#123",
            students
          }),
        (err) => err instanceof PortalError && err.code === "already-exists"
      );

      const uploadedFiles = students.map((st) => {
        const pg = prep.uploadGrants.find((g) => g.slot === st.slot && g.kind === "passport");
        const sg = prep.uploadGrants.find((g) => g.slot === st.slot && g.kind === "school-id");
        return {
          slot: st.slot,
          passport: { publicId: pg.fullPublicId, resourceType: pg.resourceType },
          schoolId: { publicId: sg.fullPublicId, resourceType: sg.resourceType }
        };
      });

      const finalized = await handlers.finalizeTeamRegistration(
        { attemptId: prep.attemptId, uploadedFiles },
        { uid: prep.uid }
      );
      assert.equal(finalized.ok, true);
      assert.equal(finalized.registrationType, count === 1 ? "individual" : "team");
      assert.equal(finalized.registrationTypeLabel, count === 1 ? "Individual" : "Team");
      assert.equal(finalized.studentCount, count);
      assert.equal(finalized.emailSent, true);
      assert.equal(generatedIds.has(finalized.registrationId), false);
      generatedIds.add(finalized.registrationId);

      // Idempotent retry on same attemptId returns identical Registration ID cleanly
      const idempotentRetry = await handlers.finalizeTeamRegistration(
        { attemptId: prep.attemptId, uploadedFiles },
        { uid: prep.uid }
      );
      assert.equal(idempotentRetry.ok, true);
      assert.equal(idempotentRetry.idempotentRetry, true);
      assert.equal(idempotentRetry.registrationId, finalized.registrationId);

      // Participant login + dashboard work for both Individual (1) and Team (2-4)
      const loginRes = await handlers.teamLogin({
        teamName: `squad-${count}`,
        password: "Password#123",
        registrationId: finalized.registrationId
      });
      assert.equal(loginRes.ok, true);
      assert.ok(loginRes.customToken);

      const dashRes = await handlers.getAuthenticatedTeamDashboard(
        { registrationId: finalized.registrationId },
        {
          uid: prep.uid,
          email: `leader-${count}-1@school.test`,
          teamRegId: finalized.registrationId
        }
      );
      assert.equal(dashRes.ok, true);
      assert.equal(dashRes.team.registrationType, count === 1 ? "individual" : "team");
      assert.equal(dashRes.team.studentCount, count);
      const clientTeam = normalizeTeamRecord(dashRes.team, dashRes.payments);
      assert.equal(clientTeam.registrationType, count === 1 ? "individual" : "team");
      assert.equal(clientTeam.registrationInfo.portalMode, "Online Portal");
    }

    assert.equal(sentEmails.length, 4, "Confirmation email sent once per 1..4 student registration");

    // Missing required Student 1 fields rejected cleanly
    await assert.rejects(
      () =>
        handlers.prepareTeamRegistration({
          schoolName: "Missing Student School",
          schoolBoardSelection: "CBSE",
          schoolBoard: "CBSE",
          teamName: "MissingStudentTeam",
          password: "Password#123",
          confirmPassword: "Password#123",
          students: []
        }),
      (err) => err instanceof PortalError && err.code === "invalid-argument"
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Clean submission UI strips Vercel/Netlify/API/HTTP/stack errors and preserves retry + single-form structure", async () => {
  const httpRes = handleError(new Error("FUNCTION_INVOCATION_FAILED at /vercel/path/index.js:42"));
  const parsedHttpBody = JSON.parse(httpRes.body);
  assert.equal(httpRes.statusCode, 500);
  assert.equal(/vercel|function_invocation|index\.js/i.test(parsedHttpBody.message), false);

  // Simulated failed API responses through frontend firebase client must never expose Vercel/Netlify/API/HTTP details
  const apiFailBackend = createFirebasePortalBackend({
    fetchImpl: async () => ({
      ok: false,
      status: 502,
      json: async () => ({
        ok: false,
        message: "Vercel FUNCTION_INVOCATION_FAILED: Netlify endpoint /api/prepare-registration crashed"
      })
    })
  });
  const failCheck = await apiFailBackend.checkTeamNameAvailability("Valid Team");
  assert.equal(failCheck.ok, false);
  assert.equal(/vercel|netlify|function_invocation|\/api\/|502/i.test(failCheck.message), false);

  const originalConsoleError = console.error;
  const loggedErrors = [];
  console.error = (...args) => loggedErrors.push(args);
  try {
    const notFoundBackend = createFirebasePortalBackend({
      fetchImpl: async () => ({
        ok: false,
        status: 404,
        json: async () => ({
          ok: false,
          code: "not-found",
          message: "Team registration record not found."
        })
      })
    });
    const missingTeam = await notFoundBackend.checkTeamNameAvailability("Missing Team");
    assert.equal(missingTeam.ok, false);
    assert.deepEqual(loggedErrors, []);
  } finally {
    console.error = originalConsoleError;
  }

  const networkFailBackend = createFirebasePortalBackend({
    fetchImpl: async () => {
      throw new TypeError("Failed to fetch https://example.vercel.app/api/team-login");
    }
  });
  const netResetRes = await networkFailBackend.checkTeamNameAvailability("Solar Sparks");
  assert.equal(netResetRes.ok, false);
  assert.equal(/vercel|fetch|\/api\//i.test(netResetRes.message), false);

  // Demo mode records individual (1 student) and team (2 students) accurately
  const demo = createDemoPortalBackend(createMemoryStorage());
  const session = createTeamSessionManager(demo);
  const demoSolo = await demo.submitTeamRegistration({
    schoolName: "Solo Demo School",
    schoolBoard: "CBSE",
    teamName: "Solo Racer",
    password: "Password#123",
    students: [
      {
        studentIndex: 1,
        role: "Team Leader",
        fields: {
          fullName: "Asha Rao",
          grade: "Grade A (1–3 Standard)",
          contactNumber: "9812345678",
          parentName: "Meena Rao",
          emailId: "asha@solo.test",
          passportPhoto: { name: "p.jpg", type: "image/jpeg", size: 22000 },
          schoolIdPhoto: { name: "id.jpg", type: "image/jpeg", size: 22000 }
        }
      }
    ]
  });
  assert.equal(demoSolo.ok, true);
  assert.equal(demoSolo.registrationType, "individual");
  const demoLogin = await session.login({
    teamName: "Solo Racer",
    password: "Password#123",
    registrationId: demoSolo.registrationId
  });
  assert.equal(demoLogin.ok, true);
  assert.equal(session.getActiveTeam().registrationType, "individual");

  // Verify portalView.js preserves single form structure, has isSubmitting guard, clean button state, retry button, and no technical status messages
  const portalViewSrc = fs.readFileSync(path.resolve("src/portal/portalView.js"), "utf8");
  const firebaseSrc = fs.readFileSync(path.resolve("src/services/firebase.js"), "utf8");
  const dashboardRenderer = portalViewSrc.slice(
    portalViewSrc.indexOf("function renderDashboardMarkup"),
    portalViewSrc.indexOf("export function initRegistrationPortal")
  );

  assert.ok(dashboardRenderer.includes("razorpayTestMode = false"));
  assert.equal(dashboardRenderer.includes("portalBackend."), false);
  assert.ok(portalViewSrc.includes("renderDashboardMarkup(teamRecord, portalBackend.razorpayTestMode)"));
  assert.ok(firebaseSrc.includes("tokenResult.claims.admin === true"));
  assert.ok(portalViewSrc.includes("let isSubmitting = false;"));
  assert.ok(portalViewSrc.includes("if (isSubmitting) return;"));
  assert.ok(portalViewSrc.includes("Submitting Registration..."));
  assert.ok(portalViewSrc.includes("Retry Registration"));
  assert.ok(portalViewSrc.includes('id="register-retry-btn"'));
  assert.equal(portalViewSrc.includes("saved to Firestore upon submission"), false);
  const submitBlock = portalViewSrc.slice(portalViewSrc.indexOf('form?.addEventListener("submit"'));
  assert.equal(submitBlock.includes("verifyTeamNameUnique"), false, "Submit must not repeat pre-submit team name API check");
  assert.equal(firebaseSrc.includes("getIdToken(true)"), false, "Submit must not force redundant token refresh after signInWithCustomToken");
  assert.equal(firebaseSrc.includes("Netlify Functions backend endpoint"), false);
  assert.equal(firebaseSrc.includes("Backend endpoint (/api/"), false);
  assert.equal(firebaseSrc.includes("Optimizing Student"), false);
  assert.equal(firebaseSrc.includes("Uploading Student"), false);
});

test("Vercel & Vite /api/[endpoint] dispatcher routes portal endpoints cleanly and rejects unknown routes", async () => {
  const apiMod = require("../api/[endpoint].js");
  const apiDispatch = apiMod.default || apiMod;
  const supported = apiMod.getSupportedApiEndpoints();
  const apiPkg = JSON.parse(fs.readFileSync(path.resolve("api/package.json"), "utf8"));
  assert.equal(apiPkg.type, "commonjs");
  for (const name of [
    "prepare-registration",
    "finalize-registration",
    "rollback-registration",
    "portal-status",
    "admin-settings",
    "admin-users",
    "admin-audit",
    "admin-payment-reconcile",
    "team-login",
    "team-dashboard"
  ]) {
    assert.ok(supported.includes(name), `Missing endpoint mapping for ${name}`);
  }

  function makeMockRes() {
    const headers = {};
    let bodyBuf = Buffer.alloc(0);
    return {
      statusCode: 200,
      headers,
      setHeader(k, v) {
        headers[String(k).toLowerCase()] = v;
      },
      end(chunk) {
        if (chunk) {
          bodyBuf = Buffer.concat([bodyBuf, Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))]);
        }
      },
      json() {
        return JSON.parse(bodyBuf.toString("utf8"));
      }
    };
  }

  // Rejects unknown or traversal paths cleanly with 404
  const res404 = makeMockRes();
  await apiDispatch({ method: "GET", url: "/api/../../secret", query: {} }, res404);
  assert.equal(res404.statusCode, 404);
  assert.equal(res404.json().ok, false);

  // Method check passes through to real prepare-registration handler (GET -> 405 Method Not Allowed)
  const res405 = makeMockRes();
  await apiDispatch({ method: "GET", url: "/api/prepare-registration", query: { endpoint: "prepare-registration" } }, res405);
  assert.equal(res405.statusCode, 405);
  assert.equal(res405.json().ok, false);

  // vite.config.js mounts localApiBridgePlugin
  const viteSrc = fs.readFileSync(path.resolve("vite.config.js"), "utf8");
  assert.ok(viteSrc.includes("localApiBridgePlugin"));
  assert.ok(viteSrc.includes('/api/'));

  // vercel.json includes netlify/functions/** for serverless bundling
  const vercelCfg = JSON.parse(fs.readFileSync(path.resolve("vercel.json"), "utf8"));
  assert.equal(vercelCfg?.functions?.["api/[endpoint].js"]?.includeFiles, "netlify/functions/**");

  // env.js handles quoted JSON, missing .json filename cleanly, and Vercel production URL fallback
  const { readFirebaseAdminConfig, readBrevoConfig } = require("../netlify/functions/_lib/env.js");
  assert.throws(
    () => readFirebaseAdminConfig({ FIREBASE_SERVICE_ACCOUNT_JSON: "missing-service-account.json" }),
    (err) => err.code === "FIREBASE_ADMIN_UNCONFIGURED"
  );
  const brevoFromVercel = readBrevoConfig({
    BREVO_API_KEY: "x",
    BREVO_SENDER_EMAIL: "irc@vstechhorizon.com",
    VERCEL_PROJECT_PRODUCTION_URL: "irc.vstechhorizon.com"
  });
  assert.equal(brevoFromVercel.portalLoginUrl, "https://irc.vstechhorizon.com/#/portal/login");

  // submitTeamRegistration returns structured error instead of throwing when VITE_FIREBASE_* env vars are absent in Node
  const unconfiguredClient = createFirebasePortalBackend();
  const clientInitFail = await unconfiguredClient.submitTeamRegistration({
    schoolName: "Test School",
    schoolBoard: "CBSE",
    teamName: "Solo Bot",
    password: "Password#123",
    students: [{ studentIndex: 1, fields: { fullName: "Student 1", emailId: "s1@test.com" } }]
  });
  assert.equal(clientInitFail.ok, false);
  assert.equal(clientInitFail.code, "firebase-config-error");
});
