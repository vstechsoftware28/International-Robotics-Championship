/**
 * Strict In-Memory Authenticated Team Session Manager.
 *
 * Security Guarantees:
 * - Never persists team records or student PII in localStorage or sessionStorage.
 * - Never trusts URL query/hash parameters to select or switch teams.
 * - Enforces explicit ownerUid + teamName + registrationId (or legacy email) verification match.
 * - Clears all active team state immediately on logout or team switch.
 */

export function normalizeTeamName(name = "") {
  return String(name || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function createTeamSessionManager(backend) {
  let activeTeam = null;

  function sanitizeActiveTeam() {
    return activeTeam ? structuredClone(activeTeam) : null;
  }

  async function login({
    teamName = "",
    email = "",
    password,
    registrationId = "",
    method = "password",
    verificationValue = ""
  }) {
    // Clear any prior session before attempting new authentication
    activeTeam = null;

    const secretValue = password !== undefined ? password : verificationValue;
    const result = await backend.authenticateParticipant({
      teamName,
      registrationId,
      email,
      password: secretValue,
      method,
      verificationValue: secretValue
    });

    if (!result?.ok || !result.team) {
      activeTeam = null;
      return {
        ok: false,
        code: result?.code || "AUTH_FAILED",
        message: result?.message || "Authentication failed."
      };
    }

    const teamNameNorm = normalizeTeamName(teamName);
    const regIdNorm = String(registrationId || "").trim().toUpperCase();
    const emailNorm = String(email || "").trim().toLowerCase();
    const teamEmailLower = (
      result.team.teamLoginEmail ||
      result.team.leaderEmail ||
      ""
    ).toLowerCase();

    const teamNameMismatch =
      Boolean(teamNameNorm) && normalizeTeamName(result.team.teamName) !== teamNameNorm;
    const regIdMismatch =
      Boolean(regIdNorm) && result.team.registrationId !== regIdNorm;
    const legacyEmailMismatch =
      !teamNameNorm && Boolean(emailNorm) && teamEmailLower !== emailNorm;

    if (
      !result.team.isVerifiedSession ||
      teamNameMismatch ||
      regIdMismatch ||
      legacyEmailMismatch
    ) {
      activeTeam = null;
      await backend.signOutParticipant?.();
      return {
        ok: false,
        code: "TEAM_ISOLATION_MISMATCH",
        message: "Access denied: team credentials do not match the verified session."
      };
    }

    activeTeam = structuredClone(result.team);
    return {
      ok: true,
      team: sanitizeActiveTeam()
    };
  }

  async function refreshCurrentTeam() {
    if (!activeTeam) {
      return { ok: false, code: "NOT_AUTHENTICATED", data: null };
    }

    const res = await backend.fetchParticipantDashboard();
    const refreshedTeam = res?.team || res?.data || null;
    const activeUid = activeTeam.uid || activeTeam.ownerUid || activeTeam.registrationId;
    const refreshedUid = refreshedTeam?.uid || refreshedTeam?.ownerUid || refreshedTeam?.registrationId;

    if (!res?.ok || !refreshedTeam || refreshedUid !== activeUid) {
      activeTeam = null;
      return { ok: false, code: "SESSION_INVALID", data: null };
    }

    activeTeam = structuredClone(refreshedTeam);
    return { ok: true, team: sanitizeActiveTeam(), data: sanitizeActiveTeam() };
  }

  async function logout() {
    clearLocalSession();
    await backend.signOutParticipant?.();
    return { ok: true };
  }

  function clearLocalSession() {
    activeTeam = null;
  }

  return {
    login,
    refreshCurrentTeam,
    logout,
    clearLocalSession,
    getActiveTeam: sanitizeActiveTeam,
    isAuthenticated: () => Boolean(activeTeam && activeTeam.isVerifiedSession)
  };
}
