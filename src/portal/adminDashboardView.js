import gsap from "gsap";
import vsLogo from "../assets/vs-tech-horizon-logo.png";
import { createFirebasePortalBackend } from "../services/firebase.js";
import { prefersReducedMotion } from "../utils/webgl.js";
import {
  getAvailableSchools,
  isDemoMode,
  SCHOOL_BOARD_OPTIONS,
  SCHOOL_OTHER_VALUE,
  STUDENT_COUNT,
  STUDENT_FIELD_SCHEMA,
  validateStudentFile
} from "./registrationConfig.js";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString();
}

function formatShortDate(iso) {
  if (!iso) return "—";
  return String(iso).slice(0, 10);
}

function getEmailBadgeClass(status = "") {
  const s = String(status).toLowerCase();
  if (s === "sent") return "is-paid";
  if (s === "failed_permanent") return "is-failed";
  if (s === "pending" || s === "retrying") return "pending";
  return "unconfirmed";
}

function computeLocalAnalytics(teamsList = []) {
  const schoolsMap = new Map();
  const dailyMap = new Map();

  const summary = {
    totalTeams: teamsList.length,
    totalStudents: 0,
    totalSchools: 0,
    gradeACount: 0,
    gradeBCount: 0,
    gradeCCount: 0,
    gradeAStudentsCount: 0,
    gradeBStudentsCount: 0,
    gradeCStudentsCount: 0,
    submittedCount: 0,
    pendingRegistrationsCount: 0,
    inactiveCount: 0,
    paymentPendingCount: 0,
    paymentPaidCount: 0,
    paymentFailedCount: 0,
    paymentRefundedCount: 0,
    totalPaymentAmount: 0,
    totalRefundAmount: 0,
    emailSentCount: 0,
    emailPendingCount: 0,
    emailFailedCount: 0,
    emailNotQueuedCount: 0,
    schoolSummary: [],
    dailyTrends: []
  };

  for (const team of teamsList) {
    const sCount = Number(team.studentCount || 0);
    summary.totalStudents += sCount;

    const prefix = String(team.gradePrefix || team.gradeCategory?.[6] || "").toUpperCase();
    if (prefix === "A") {
      summary.gradeACount += 1;
      summary.gradeAStudentsCount += sCount;
    } else if (prefix === "B") {
      summary.gradeBCount += 1;
      summary.gradeBStudentsCount += sCount;
    } else if (prefix === "C") {
      summary.gradeCCount += 1;
      summary.gradeCStudentsCount += sCount;
    }

    const regLower = String(team.registrationStatus || "").toLowerCase();
    if (regLower === "submitted") summary.submittedCount += 1;
    else if (regLower === "inactive" || regLower === "cancelled") summary.inactiveCount += 1;
    else summary.pendingRegistrationsCount += 1;

    const payLower = String(team.paymentStatus || "Pending").toLowerCase();
    if (payLower === "paid") {
      summary.paymentPaidCount += 1;
      summary.totalPaymentAmount += Number(team.paymentAmount || 0);
    }
    else if (payLower === "failed") summary.paymentFailedCount += 1;
    else if (payLower === "refunded") {
      summary.paymentRefundedCount += 1;
      summary.totalPaymentAmount += Number(team.paymentAmount || 0);
      summary.totalRefundAmount += Number(team.refundAmount || team.paymentAmount || 0);
    }
    else summary.paymentPendingCount += 1;

    const emailLower = String(team.emailStatus || "not_queued").toLowerCase();
    if (emailLower === "sent") summary.emailSentCount += 1;
    else if (emailLower === "failed_permanent") summary.emailFailedCount += 1;
    else if (emailLower === "pending" || emailLower === "retrying") summary.emailPendingCount += 1;
    else summary.emailNotQueuedCount += 1;

    const rawSchool = String(team.schoolName || "").trim();
    if (rawSchool) {
      const key = rawSchool.toLowerCase();
      const cur = schoolsMap.get(key) || {
        schoolName: rawSchool,
        teamCount: 0,
        studentCount: 0,
        gradeACount: 0,
        gradeBCount: 0,
        gradeCCount: 0,
        submittedCount: 0,
        paidCount: 0
      };
      cur.teamCount += 1;
      cur.studentCount += sCount;
      if (prefix === "A") cur.gradeACount += 1;
      else if (prefix === "B") cur.gradeBCount += 1;
      else if (prefix === "C") cur.gradeCCount += 1;
      if (regLower === "submitted") cur.submittedCount += 1;
      if (payLower === "paid") cur.paidCount += 1;
      schoolsMap.set(key, cur);
    }

    const dateKey = String(team.createdAtIso || "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      const curDay = dailyMap.get(dateKey) || { date: dateKey, teamsCount: 0, studentsCount: 0 };
      curDay.teamsCount += 1;
      curDay.studentsCount += sCount;
      dailyMap.set(dateKey, curDay);
    }
  }

  summary.schoolSummary = Array.from(schoolsMap.values()).sort(
    (a, b) => b.teamCount - a.teamCount || b.studentCount - a.studentCount || a.schoolName.localeCompare(b.schoolName)
  );
  summary.totalSchools = summary.schoolSummary.length;
  summary.dailyTrends = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  return summary;
}

function renderSummaryCards(summary = {}) {
  const cards = [
    { label: "Total Registered Teams", value: summary.totalTeams ?? 0, accent: "is-cyan" },
    { label: "Total Participating Students", value: summary.totalStudents ?? 0, accent: "is-blue" },
    { label: "Grade A (Grades 1–3)", value: summary.gradeACount ?? 0, accent: "is-cyan" },
    { label: "Grade B (Grades 4–6)", value: summary.gradeBCount ?? 0, accent: "is-blue" },
    { label: "Grade C (Grades 7–10)", value: summary.gradeCCount ?? 0, accent: "is-violet" },
    { label: "Participating Schools", value: summary.totalSchools ?? 0, accent: "is-cyan" },
    { label: "Completed Registrations", value: summary.submittedCount ?? 0, accent: "is-cyan" },
    { label: "Pending Registrations", value: summary.pendingRegistrationsCount ?? 0, accent: "is-warn" },
    {
      label: "Payments (Paid / Pending)",
      value: `${summary.paymentPaidCount ?? 0} / ${summary.paymentPendingCount ?? 0}`,
      accent: "is-blue"
    },
    {
      label: "Refunded Payments",
      value: summary.paymentRefundedCount ?? 0,
      accent: (summary.paymentRefundedCount ?? 0) > 0 ? "is-warn" : "is-cyan"
    },
    {
      label: "Net Collections",
      value: `₹${Math.max(0, Number(summary.totalPaymentAmount || 0) - Number(summary.totalRefundAmount || 0)).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`,
      accent: "is-cyan"
    },
    {
      label: "Emails (Sent / Queued / Failed)",
      value: `${summary.emailSentCount ?? 0} / ${summary.emailPendingCount ?? 0} / ${summary.emailFailedCount ?? 0}`,
      accent: (summary.emailFailedCount ?? 0) > 0 ? "is-warn" : "is-cyan"
    }
  ];

  return cards
    .map(
      (c) => `
        <article class="portal-card admin-stat-card ${c.accent}">
          <span class="portal-step-code">${escapeHtml(c.label)}</span>
          <strong class="admin-stat-value mono">${escapeHtml(c.value)}</strong>
        </article>
      `
    )
    .join("");
}

function renderHorizontalBars(items = [], emptyText = "No records available yet.") {
  if (!items.length) {
    return `<p class="admin-chart-empty">${escapeHtml(emptyText)}</p>`;
  }
  const maxVal = Math.max(1, ...items.map((i) => Number(i.value || 0)));
  return `
    <div class="admin-bar-list">
      ${items
        .map((item) => {
          const pct = Math.round((Number(item.value || 0) / maxVal) * 100);
          return `
            <div class="admin-bar-row">
              <div class="admin-bar-meta">
                <span class="admin-bar-label" title="${escapeHtml(item.label)}">${escapeHtml(item.label)}</span>
                <strong class="mono">${escapeHtml(item.displayValue ?? item.value)}</strong>
              </div>
              <div class="admin-bar-track">
                <div class="admin-bar-fill ${escapeHtml(item.tone || "is-cyan")}" style="width: ${pct}%"></div>
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderDailyTrendsSvg(trends = []) {
  if (!trends.length) {
    return `<p class="admin-chart-empty">No registration dates recorded in this range.</p>`;
  }
  const width = 560;
  const height = 180;
  const padX = 28;
  const padY = 20;
  const chartW = width - padX * 2;
  const chartH = height - padY * 2;
  const maxTeams = Math.max(1, ...trends.map((d) => Number(d.teamsCount || 0)));
  const barW = Math.max(10, Math.min(36, Math.floor(chartW / trends.length) - 8));

  const bars = trends
    .map((d, idx) => {
      const slotW = chartW / trends.length;
      const x = padX + idx * slotW + (slotW - barW) / 2;
      const h = Math.max(4, Math.round((d.teamsCount / maxTeams) * chartH));
      const y = height - padY - h;
      return `
        <g>
          <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="4" fill="url(#ircBarGrad)">
            <title>${escapeHtml(d.date)}: ${d.teamsCount} team(s), ${d.studentsCount} student(s)</title>
          </rect>
          <text x="${x + barW / 2}" y="${y - 5}" text-anchor="middle" fill="#eaf6ff" font-size="10" font-family="monospace">${d.teamsCount}</text>
          <text x="${x + barW / 2}" y="${height - 4}" text-anchor="middle" fill="#9eb8d9" font-size="9" font-family="monospace">${escapeHtml(d.date.slice(5))}</text>
        </g>
      `;
    })
    .join("");

  return `
    <div class="admin-svg-wrap">
      <svg viewBox="0 0 ${width} ${height}" class="admin-trend-svg" role="img" aria-label="Daily registration trend chart">
        <defs>
          <linearGradient id="ircBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#00f0ff" />
            <stop offset="100%" stop-color="#2c6dff" />
          </linearGradient>
        </defs>
        <line x1="${padX}" y1="${height - padY}" x2="${width - padX}" y2="${height - padY}" stroke="rgba(148,197,255,0.25)" />
        ${bars}
      </svg>
    </div>
  `;
}

function renderTeamTableRows(teams = []) {
  if (!teams.length) {
    return `
      <tr>
        <td colspan="13" class="admin-empty-row">
          No registered teams match the active search or filter criteria.
        </td>
      </tr>
    `;
  }

  return teams
    .map((team) => {
      const regBadge =
        String(team.registrationStatus || "").toLowerCase() === "submitted"
          ? "is-submitted"
          : "pending";
      const payLower = String(team.paymentStatus || "Pending").toLowerCase();
      const payBadge =
        payLower === "paid" ? "is-paid" : payLower === "failed" ? "is-failed" : "unconfirmed";
      const emailBadge = getEmailBadgeClass(team.emailStatus);

      return `
        <tr class="admin-clickable-row" data-open-team-uid="${escapeHtml(team.uid)}">
          <td class="mono accent-cyan">${escapeHtml(team.registrationId)}</td>
          <td><strong>${escapeHtml(team.teamName)}</strong></td>
          <td>${escapeHtml(team.schoolName)}</td>
          <td>${escapeHtml(team.schoolBoard)}</td>
          <td>${escapeHtml(team.gradeCategory)}</td>
          <td>${escapeHtml(team.teamLeaderName || "—")}</td>
          <td class="mono">${escapeHtml(team.teamLeaderEmail || "—")}</td>
          <td class="mono">${escapeHtml(team.studentCount)}</td>
          <td class="mono">${escapeHtml(formatShortDate(team.createdAtIso))}</td>
          <td><span class="status-badge ${regBadge}">${escapeHtml(team.registrationStatus)}</span></td>
          <td><span class="status-badge ${payBadge}">${escapeHtml(team.paymentStatus)}</span></td>
          <td><span class="status-badge ${emailBadge}">${escapeHtml(team.emailStatusLabel || "Not Queued")}</span></td>
          <td>
            <button
              type="button"
              class="portal-ghost-btn admin-view-btn"
              data-open-team-uid="${escapeHtml(team.uid)}"
            >
              View Details
            </button>
          </td>
        </tr>
      `;
    })
    .join("");
}

function renderAdminStudentCard(st) {
  return `
    <div class="dash-student-slot is-enrolled admin-student-card">
      <span class="portal-step-code">STUDENT 0${escapeHtml(st.slot)} · ${escapeHtml(st.role).toUpperCase()}</span>
      <strong>${escapeHtml(st.fullName || `Student ${st.slot}`)}</strong>
      <dl class="dash-student-meta">
        <div>
          <dt>Grade</dt>
          <dd>${escapeHtml(st.grade || "—")}</dd>
        </div>
        <div>
          <dt>Contact Number</dt>
          <dd class="mono">${escapeHtml(st.contactNumber || "—")}</dd>
        </div>
        <div>
          <dt>Parent / Guardian Name</dt>
          <dd>${escapeHtml(st.parentName || "—")}</dd>
        </div>
        <div>
          <dt>Email ID</dt>
          <dd>${escapeHtml(st.emailId || "—")}</dd>
        </div>
      </dl>

      <div class="dash-student-assets">
        <div
          class="dash-asset-box"
          data-admin-asset="passport"
          data-student-slot="${escapeHtml(st.slot)}"
          data-public-id="${escapeHtml(st.passportPhotoDocument?.publicId || "")}"
          data-file-type="${escapeHtml(st.passportPhotoDocument?.fileType || "")}"
          data-file-name="${escapeHtml(st.passportPhotoDocument?.fileName || "")}"
        >
          <span class="dash-asset-label">Passport Photo</span>
          <div class="dash-asset-media">
            <span class="dash-asset-status">${
              st.passportPhotoDocument?.publicId ? "Loading private photo..." : "Not uploaded"
            }</span>
          </div>
        </div>
        <div
          class="dash-asset-box"
          data-admin-asset="school-id"
          data-student-slot="${escapeHtml(st.slot)}"
          data-public-id="${escapeHtml(st.schoolIdDocument?.publicId || "")}"
          data-file-type="${escapeHtml(st.schoolIdDocument?.fileType || "")}"
          data-file-name="${escapeHtml(st.schoolIdDocument?.fileName || "")}"
        >
          <span class="dash-asset-label">School ID Document</span>
          <div class="dash-asset-media">
            <span class="dash-asset-status">${
              st.schoolIdDocument?.publicId ? "Loading private ID..." : "Not uploaded"
            }</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderManualStudentFieldControl(studentIndex, field, isLeader) {
  const fieldId = `admin-manual-student-${studentIndex}-${field.id}`;
  const fieldName = `manual_student_${studentIndex}_${field.id}`;
  const requiredAttr = isLeader ? "required" : "";
  const reqMark = isLeader ? ' <span class="req">*</span>' : "";

  if (field.type === "select") {
    return `
      <div class="portal-field">
        <label for="${fieldId}">${field.label}${reqMark}</label>
        <select
          id="${fieldId}"
          name="${fieldName}"
          ${requiredAttr}
          data-manual-student-field="${field.id}"
        >
          <option value="" disabled selected>${field.placeholder || "Select option"}</option>
          ${(field.options || []).map((opt) => `<option value="${opt}">${opt}</option>`).join("")}
        </select>
      </div>
    `;
  }

  if (field.type === "file") {
    const uploadKey = `${studentIndex}:${field.id}`;
    return `
      <div class="portal-field portal-field-full">
        <label for="${fieldId}">${field.label}${reqMark}</label>
        <div class="id-upload-card ${field.previewVariant === "passport" ? "is-passport-card" : ""}" data-manual-upload-card="${uploadKey}">
          <div class="id-upload-controls">
            <input
              id="${fieldId}"
              class="id-file-input"
              name="${fieldName}"
              type="file"
              accept="${field.accept || ".jpg,.jpeg,.png,.pdf"}"
              ${requiredAttr}
              data-manual-student-file="${studentIndex}"
              data-manual-field-id="${field.id}"
            />
            <label for="${fieldId}" class="portal-ghost-btn id-upload-trigger">
              ${field.buttonLabel || "Choose File"}
            </label>
            <div class="id-upload-meta">
              <strong class="id-file-name" data-manual-file-name="${uploadKey}">No file selected</strong>
              <span class="id-file-status" data-manual-file-status="${uploadKey}">${field.acceptedText || ""}</span>
            </div>
            <button
              type="button"
              class="id-clear-btn"
              data-manual-clear-file="${uploadKey}"
              hidden
            >
              Remove
            </button>
          </div>
          <div class="id-preview-wrap" data-manual-file-preview="${uploadKey}" hidden></div>
        </div>
        ${field.hint ? `<small class="field-hint">${field.hint}</small>` : ""}
      </div>
    `;
  }

  return `
    <div class="portal-field">
      <label for="${fieldId}">${field.label}${reqMark}</label>
      <input
        id="${fieldId}"
        name="${fieldName}"
        type="${field.type || "text"}"
        placeholder="${field.placeholder || ""}"
        ${requiredAttr}
        data-manual-student-field="${field.id}"
      />
      ${field.hint ? `<small class="field-hint">${field.hint}</small>` : ""}
    </div>
  `;
}

function renderManualStudentSections() {
  return Array.from({ length: STUDENT_COUNT }, (_, idx) => {
    const num = idx + 1;
    const isLeader = num === 1;
    return `
      <section class="portal-card portal-form-section admin-manual-student-card" data-manual-student-slot="${num}">
        <div class="portal-section-head">
          <div>
            <span class="portal-step-code">STUDENT 0${num}</span>
            <h4>${isLeader ? 'Student 1 (Team Leader) <span class="req">*</span>' : `Student ${num} Details (Optional)`}</h4>
          </div>
          <span class="section-status-pill">${isLeader ? "Required" : "Optional"}</span>
        </div>
        <div class="student-fields-grid">
          ${STUDENT_FIELD_SCHEMA.map((f) => renderManualStudentFieldControl(num, f, isLeader)).join("")}
        </div>
      </section>
    `;
  }).join("");
}

export function initAdminDashboard({ onClose } = {}) {
  const root = document.querySelector("#admin-portal-root");
  if (!root) return { open: () => {}, close: () => {}, isOpen: () => false };

  const backend = createFirebasePortalBackend();
  const demoBlocked = isDemoMode();
  const schoolList = getAvailableSchools();

  root.innerHTML = `
    <div class="portal-page admin-portal-page" id="admin-portal" hidden>
      <div class="portal-backdrop-glow" aria-hidden="true"></div>

      <header class="portal-topbar">
        <div class="portal-topbar-inner">
          <a href="#home" class="brand portal-brand" id="admin-back-brand">
            <img class="brand-logo" src="${vsLogo}" alt="VS Tech Horizon Logo" />
            <span class="brand-name">VS TECH <b>HORIZON</b></span>
          </a>

          <span class="section-status-pill admin-scope-pill">VISHAWAYANTAR - IRC · ORGANIZER PANEL</span>

          <button type="button" class="portal-exit-btn" id="admin-exit-btn">
            <span>← Back to Website</span>
          </button>
        </div>
      </header>

      <div class="portal-container admin-shell-container">
        <div class="portal-intro">
          <span class="section-tag">ORGANIZER ADMIN PANEL · VISHAWAYANTAR - IRC · VS TECH HORIZON</span>
          <h1>Competition <span class="accent-text">Control Center</span></h1>
          <p>
            Authorized organizer portal with server-verified Main Admin and Superadmin roles.
          </p>
        </div>

        <!-- Admin Sign-In Gate -->
        <div class="login-layout" id="admin-login-gate">
          <div class="portal-card login-card">
            <div class="portal-section-head">
              <div>
                <span class="portal-step-code">ORGANIZER AUTHENTICATION</span>
                <h3>Administrator Sign In</h3>
              </div>
              <span class="section-status-pill">Admin Claim Required</span>
            </div>

            <div class="portal-feedback is-warning" id="admin-participant-denied" role="alert" hidden></div>

            <p class="login-security-note">
              Sign in with your authorized organizer Firebase account. Participant accounts cannot access admin APIs or registration records.
            </p>

            <form class="login-form" id="admin-login-form" novalidate>
              <div class="portal-field">
                <label for="admin-login-email">Admin Email ID <span class="req">*</span></label>
                <input
                  id="admin-login-email"
                  name="email"
                  type="email"
                  autocomplete="email"
                  placeholder="organizer@vstechhorizon.com"
                  required
                />
              </div>

              <div class="portal-field">
                <label for="admin-login-password">Password <span class="req">*</span></label>
                <div class="password-input-wrap">
                  <input
                    id="admin-login-password"
                    name="password"
                    type="password"
                    autocomplete="current-password"
                    placeholder="Enter administrator password"
                    required
                  />
                  <button
                    type="button"
                    class="password-toggle-btn"
                    data-admin-toggle-password="admin-login-password"
                    aria-label="Show password"
                    aria-pressed="false"
                  >
                    Show
                  </button>
                </div>
              </div>

              <div class="portal-feedback" id="admin-login-feedback" role="status" aria-live="polite" hidden></div>

              <div class="login-actions">
                <button type="submit" class="button-primary portal-submit-btn" id="admin-login-submit">
                  <span>Sign In to Admin Panel</span>
                  <svg class="icon-arrow" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M4 12L12 4M12 4H6M12 4V10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                </button>
              </div>
            </form>
          </div>
        </div>

        <!-- Authorized Admin Workspace -->
        <div class="admin-workspace" id="admin-workspace" hidden>
          <div class="dashboard-banner is-verified">
            <div class="banner-copy">
              <span class="section-tag">AUTHENTICATED ORGANIZER SESSION</span>
              <p id="admin-session-label">Signed in with verified admin custom claim.</p>
              <span class="admin-sync-meta mono" id="admin-sync-timestamp">Syncing centralized Firestore dataset...</span>
            </div>
            <div class="banner-actions admin-banner-actions">
              <button type="button" class="portal-ghost-btn admin-mobile-nav-btn" id="admin-mobile-nav-toggle">Menu</button>
              <button type="button" class="portal-ghost-btn" id="admin-refresh-btn">Refresh</button>
              <button type="button" class="portal-ghost-btn" id="admin-open-manual-btn">+ Add New Registration</button>
              <button type="button" class="button-primary" id="admin-export-xlsx-btn"><span>Download Excel (.xlsx)</span></button>
              <button type="button" class="portal-ghost-btn" id="admin-export-csv-btn"><span>Export CSV</span></button>
              <button type="button" class="portal-ghost-btn" id="admin-logout-btn">Logout</button>
            </div>
          </div>

          <div class="portal-feedback is-info admin-loading-banner" id="admin-loading-banner" role="status" aria-live="polite" hidden>
            <span class="admin-spinner" aria-hidden="true"></span>
            <span id="admin-loading-text">Loading live registrations from Firestore...</span>
          </div>

          <div class="portal-feedback is-warning admin-error-banner" id="admin-error-banner" role="alert" hidden>
            <span id="admin-error-message">Unable to load registrations from backend.</span>
            <button type="button" class="portal-ghost-btn admin-view-btn" id="admin-error-retry-btn">Retry Sync</button>
          </div>

          <div class="portal-feedback" id="admin-action-feedback" role="status" aria-live="polite" hidden></div>

          <div class="admin-layout-shell">
            <!-- Sidebar Navigation -->
            <aside class="portal-card admin-sidebar" id="admin-sidebar" aria-label="Admin Navigation">
              <span class="portal-step-code">NAVIGATION</span>
              <nav class="admin-nav-list">
                <button type="button" class="admin-nav-item is-active" data-admin-section="overview">Overview</button>
                <button type="button" class="admin-nav-item" data-admin-section="registrations">All Registrations</button>
                <button type="button" class="admin-nav-item" data-admin-section="analytics">Analytics &amp; Charts</button>
                <button type="button" class="admin-nav-item" data-admin-section="payments">Payment Management</button>
                <button type="button" class="admin-nav-item" data-admin-section="settings">Competition Settings</button>
                <button type="button" class="admin-nav-item" data-admin-section="emails">Email Management</button>
                <button type="button" class="admin-nav-item" data-admin-section="activity">Account Activity</button>
                <button type="button" class="admin-nav-item" data-admin-section="manual-register">+ Add New Registration</button>
                <button type="button" class="admin-nav-item" data-admin-section="admins">Admin Access</button>
                <button type="button" class="admin-nav-item" data-admin-section="audit">Admin Audit Log</button>
                <button type="button" class="admin-nav-item" data-admin-section="security">Account &amp; Security</button>
              </nav>
            </aside>

            <div class="admin-main-content">
              <!-- SECTION 1: OVERVIEW -->
              <section class="admin-panel-section" data-admin-panel="overview">
                <div class="admin-stats-grid" id="admin-stats-grid" aria-label="Live Registration Metrics"></div>
                <div class="admin-overview-charts">
                  <article class="portal-card admin-chart-card">
                    <span class="portal-step-code">GRADE BREAKDOWN</span>
                    <h3>Teams by Grade Category</h3>
                    <div id="admin-overview-grade-bars"></div>
                  </article>
                  <article class="portal-card admin-chart-card">
                    <span class="portal-step-code">TOP SCHOOLS</span>
                    <h3>Top Participating Schools</h3>
                    <div id="admin-overview-school-bars"></div>
                  </article>
                </div>
              </section>

              <!-- SECTION 2: ALL REGISTRATIONS -->
              <section class="admin-panel-section" data-admin-panel="registrations" hidden>
                <section class="portal-card admin-toolbar-card">
                  <div class="admin-filters-grid admin-filters-extended">
                    <div class="portal-field">
                      <label for="admin-search-input">Search Teams / Schools / Leaders / Students</label>
                      <input
                        id="admin-search-input"
                        type="search"
                        placeholder="Search Team Name, ID (A10071), School, Email..."
                      />
                    </div>
                    <div class="portal-field">
                      <label for="admin-grade-filter">Grade Category</label>
                      <select id="admin-grade-filter">
                        <option value="ALL">All Grades</option>
                        <option value="A">Grade A (1–3 Standard)</option>
                        <option value="B">Grade B (4–6 Standard)</option>
                        <option value="C">Grade C (7–10 Standard)</option>
                      </select>
                    </div>
                    <div class="portal-field">
                      <label for="admin-school-filter">School Name</label>
                      <select id="admin-school-filter">
                        <option value="all">All Schools</option>
                      </select>
                    </div>
                    <div class="portal-field">
                      <label for="admin-reg-status-filter">Registration Status</label>
                      <select id="admin-reg-status-filter">
                        <option value="all">All Statuses</option>
                        <option value="Submitted">Submitted</option>
                        <option value="Pending">Pending</option>
                        <option value="Inactive">Inactive</option>
                      </select>
                    </div>
                    <div class="portal-field">
                      <label for="admin-pay-status-filter">Payment Status</label>
                      <select id="admin-pay-status-filter">
                        <option value="all">All Payments</option>
                        <option value="Pending">Pending</option>
                        <option value="Paid">Paid</option>
                        <option value="Failed">Failed</option>
                        <option value="Refunded">Refunded</option>
                      </select>
                    </div>
                    <div class="portal-field">
                      <label for="admin-date-from">Registered From</label>
                      <input id="admin-date-from" type="date" />
                    </div>
                    <div class="portal-field">
                      <label for="admin-date-to">Registered To</label>
                      <input id="admin-date-to" type="date" />
                    </div>
                    <div class="portal-field">
                      <label for="admin-sort-select">Sort By</label>
                      <select id="admin-sort-select">
                        <option value="reg-asc">Reg ID (Ascending)</option>
                        <option value="reg-desc">Reg ID (Descending)</option>
                        <option value="date-desc">Newest First</option>
                        <option value="date-asc">Oldest First</option>
                        <option value="team-asc">Team Name (A–Z)</option>
                        <option value="school-asc">School Name (A–Z)</option>
                        <option value="students-desc">Students (High–Low)</option>
                      </select>
                    </div>
                  </div>
                  <div class="admin-toolbar-footer">
                    <p class="admin-filter-meta" id="admin-filter-meta">Showing 0 teams</p>
                    <div class="admin-pagination-controls">
                      <button type="button" class="portal-ghost-btn admin-view-btn" id="admin-clear-filters-btn">Clear Filters</button>
                      <label class="admin-page-size-label" for="admin-page-size">Rows:</label>
                      <select id="admin-page-size" class="admin-page-size-select">
                        <option value="10">10</option>
                        <option value="25" selected>25</option>
                        <option value="50">50</option>
                      </select>
                      <button type="button" class="portal-ghost-btn admin-view-btn" id="admin-prev-page">← Prev</button>
                      <span class="mono admin-page-indicator" id="admin-page-indicator">Page 1 / 1</span>
                      <button type="button" class="portal-ghost-btn admin-view-btn" id="admin-next-page">Next →</button>
                    </div>
                  </div>
                </section>

                <section class="portal-card admin-table-card">
                  <div class="dash-payment-table-wrap">
                    <table class="dash-payment-table admin-teams-table">
                      <thead>
                        <tr>
                          <th>Reg ID</th>
                          <th>Team Name</th>
                          <th>School Name</th>
                          <th>Board</th>
                          <th>Grade Category</th>
                          <th>Team Leader</th>
                          <th>Leader Email</th>
                          <th>Students</th>
                          <th>Date</th>
                          <th>Reg Status</th>
                          <th>Payment</th>
                          <th>Email</th>
                          <th>Details</th>
                        </tr>
                      </thead>
                      <tbody id="admin-teams-tbody"></tbody>
                    </table>
                  </div>
                </section>
              </section>

              <!-- SECTION 3: ANALYTICS & CHARTS -->
              <section class="admin-panel-section" data-admin-panel="analytics" hidden>
                <div class="portal-card admin-toolbar-card">
                  <div class="admin-analytics-filter-bar">
                    <div>
                      <span class="portal-step-code">DATE-RANGE ANALYTICS</span>
                      <h3>Live Firestore Analytics &amp; Trends</h3>
                    </div>
                    <div class="admin-date-range-inputs">
                      <div class="portal-field">
                        <label for="analytics-date-from">From Date</label>
                        <input id="analytics-date-from" type="date" />
                      </div>
                      <div class="portal-field">
                        <label for="analytics-date-to">To Date</label>
                        <input id="analytics-date-to" type="date" />
                      </div>
                      <button type="button" class="portal-ghost-btn admin-view-btn" id="analytics-reset-range">Reset Range</button>
                    </div>
                  </div>
                </div>

                <div class="admin-charts-grid">
                  <article class="portal-card admin-chart-card">
                    <span class="portal-step-code">GRADE TEAMS</span>
                    <h4>Grade-wise Team Registrations</h4>
                    <div id="chart-grade-teams"></div>
                  </article>
                  <article class="portal-card admin-chart-card">
                    <span class="portal-step-code">GRADE STUDENTS</span>
                    <h4>Grade-wise Student Participation</h4>
                    <div id="chart-grade-students"></div>
                  </article>
                  <article class="portal-card admin-chart-card">
                    <span class="portal-step-code">DAILY TREND</span>
                    <h4>Daily Registration Trends</h4>
                    <div id="chart-daily-trends"></div>
                  </article>
                  <article class="portal-card admin-chart-card">
                    <span class="portal-step-code">STATUS &amp; PAYMENTS</span>
                    <h4>Registration &amp; Payment Status</h4>
                    <div id="chart-status-payment"></div>
                  </article>
                  <article class="portal-card admin-chart-card">
                    <span class="portal-step-code">BREVO DELIVERY</span>
                    <h4>Confirmation Email Statistics</h4>
                    <div id="chart-email-stats"></div>
                  </article>
                  <article class="portal-card admin-chart-card">
                    <span class="portal-step-code">SCHOOL BREAKDOWN</span>
                    <h4>School-wise Teams &amp; Students</h4>
                    <div id="chart-school-counts"></div>
                  </article>
                </div>
              </section>

              <!-- SECTION 4: PAYMENT MANAGEMENT -->
              <section class="admin-panel-section" data-admin-panel="payments" hidden>
                <div class="portal-card admin-toolbar-card">
                  <div class="admin-analytics-filter-bar">
                    <div>
                      <span class="portal-step-code">RAZORPAY TRANSACTIONS</span>
                      <h3>Payment Verification &amp; Entry Pass Status</h3>
                    </div>
                    <div class="portal-field">
                      <label for="admin-payment-status-filter">Filter Payment Status</label>
                      <select id="admin-payment-status-filter">
                        <option value="all">All Payments</option>
                        <option value="Paid">Paid</option>
                        <option value="Pending">Pending</option>
                        <option value="Failed">Failed</option>
                        <option value="Refunded">Refunded</option>
                      </select>
                    </div>
                  </div>
                </div>
                <div class="portal-card admin-table-card">
                  <div class="dash-payment-table-wrap">
                    <table class="dash-payment-table admin-teams-table">
                      <thead>
                        <tr>
                          <th>Reg ID</th>
                          <th>Team Name</th>
                          <th>Payment Status</th>
                          <th>Amount</th>
                          <th>Payment Reference</th>
                          <th>Razorpay Order ID</th>
                          <th>Payment Date</th>
                          <th>Refund ID</th>
                          <th>Latest Note</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody id="admin-payments-tbody"></tbody>
                    </table>
                  </div>
                </div>
              </section>

              <!-- SECTION 5: COMPETITION SETTINGS -->
              <section class="admin-panel-section" data-admin-panel="settings" hidden>
                <form class="portal-card admin-manual-form" id="admin-settings-form" novalidate>
                  <div class="portal-section-head">
                    <div>
                      <span class="portal-step-code">LIVE PORTAL CONFIGURATION</span>
                      <h3>Registration &amp; Competition Settings</h3>
                    </div>
                    <span class="section-status-pill" id="admin-settings-capacity">Loading settings...</span>
                  </div>
                  <div class="admin-filters-grid admin-filters-extended">
                    <div class="portal-field">
                      <label for="admin-registration-open">Registration availability</label>
                      <select id="admin-registration-open" required>
                        <option value="true">Open</option>
                        <option value="false">Paused</option>
                      </select>
                    </div>
                    <div class="portal-field">
                      <label for="admin-pause-reason">Pause reason / public notice</label>
                      <input id="admin-pause-reason" type="text" maxlength="240" />
                    </div>
                    <div class="portal-field">
                      <label for="admin-max-teams">Maximum teams</label>
                      <input id="admin-max-teams" type="number" min="1" max="1000000" required />
                    </div>
                    <div class="portal-field">
                      <label for="admin-registration-opens">Registration opens</label>
                      <input id="admin-registration-opens" type="datetime-local" />
                    </div>
                    <div class="portal-field">
                      <label for="admin-registration-closes">Registration deadline</label>
                      <input id="admin-registration-closes" type="datetime-local" />
                    </div>
                    <div class="portal-field">
                      <label for="admin-entry-fee">Registration fee (INR)</label>
                      <input id="admin-entry-fee" type="number" min="1" max="1000000" step="0.01" required />
                      <small class="field-hint">Gateway charge (2%) and 18% GST on that charge are added during checkout.</small>
                    </div>
                    <div class="portal-field">
                      <label for="admin-competition-title">Competition title</label>
                      <input id="admin-competition-title" type="text" maxlength="120" required />
                    </div>
                    <div class="portal-field">
                      <label for="admin-competition-starts">Competition starts</label>
                      <input id="admin-competition-starts" type="datetime-local" />
                    </div>
                    <div class="portal-field">
                      <label for="admin-competition-ends">Competition ends</label>
                      <input id="admin-competition-ends" type="datetime-local" />
                    </div>
                    <div class="portal-field">
                      <label for="admin-competition-description">Competition description</label>
                      <textarea id="admin-competition-description" rows="3" maxlength="2000"></textarea>
                    </div>
                  </div>
                  <div class="portal-feedback" id="admin-settings-feedback" role="status" aria-live="polite" hidden></div>
                  <div class="submit-actions">
                    <button type="submit" class="button-primary" id="admin-settings-save">
                      Save Registration &amp; Competition Settings
                    </button>
                  </div>
                </form>
              </section>

              <!-- SECTION 6: EMAIL MANAGEMENT -->
              <section class="admin-panel-section" data-admin-panel="emails" hidden>
                <div class="portal-card admin-toolbar-card">
                  <div class="admin-analytics-filter-bar">
                    <div>
                      <span class="portal-step-code">BREVO CONFIRMATION OUTBOX</span>
                      <h3>Confirmation Email Delivery Management</h3>
                    </div>
                    <div class="portal-field">
                      <label for="admin-email-status-filter">Filter Email Status</label>
                      <select id="admin-email-status-filter">
                        <option value="all">All Teams</option>
                        <option value="sent">Sent</option>
                        <option value="pending_or_retrying">Pending / Retrying</option>
                        <option value="failed">Failed</option>
                        <option value="not_queued">Not Queued</option>
                      </select>
                    </div>
                  </div>
                </div>
                <div class="portal-card admin-table-card">
                  <div class="dash-payment-table-wrap">
                    <table class="dash-payment-table admin-teams-table">
                      <thead>
                        <tr>
                          <th>Reg ID</th>
                          <th>Team Name</th>
                          <th>Leader Email (Student 1)</th>
                          <th>Email Status</th>
                          <th>Attempts</th>
                          <th>Sent / Last Update</th>
                          <th>Last Error</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody id="admin-emails-tbody"></tbody>
                    </table>
                  </div>
                </div>
              </section>

              <!-- SECTION 5: ACCOUNT ACTIVITY -->
              <section class="admin-panel-section" data-admin-panel="activity" hidden>
                <div class="portal-card admin-table-card">
                  <div class="portal-section-head">
                    <div>
                      <span class="portal-step-code">SECURITY AUDIT LOG</span>
                      <h3>Team Login &amp; Account Activity</h3>
                    </div>
                    <span class="section-status-pill">No Passwords Exposed</span>
                  </div>
                  <div class="dash-payment-table-wrap">
                    <table class="dash-payment-table admin-teams-table">
                      <thead>
                        <tr>
                          <th>Reg ID</th>
                          <th>Team Name</th>
                          <th>Created Date</th>
                          <th>Last Successful Login</th>
                          <th>Login Count</th>
                          <th>Failure Count</th>
                          <th>Security Status</th>
                          <th>Account Status</th>
                        </tr>
                      </thead>
                      <tbody id="admin-activity-tbody"></tbody>
                    </table>
                  </div>
                </div>
              </section>

              <!-- SECTION 6: MANUAL PARTICIPANT REGISTRATION -->
              <section class="admin-panel-section" data-admin-panel="manual-register" hidden>
                <form class="portal-card admin-manual-form" id="admin-manual-reg-form" novalidate>
                  <div class="portal-section-head">
                    <div>
                      <span class="portal-step-code">ORGANIZER ASSISTED REGISTRATION</span>
                      <h3>Manual Participant Registration (Vishawayantar - IRC)</h3>
                    </div>
                    <span class="section-status-pill">Uses Atomic Sequence (10071+)</span>
                  </div>
                  <p class="login-security-note">
                    Follows the exact same validation, Cloudinary authenticated upload, duplicate prevention, atomic ID allocation, and Student 1 Brevo confirmation email flow as public registration.
                  </p>

                  <div class="portal-field-stack">
                    <div class="portal-field">
                      <label for="admin-manual-school-select">School Name <span class="req">*</span></label>
                      <select id="admin-manual-school-select" required>
                        <option value="" disabled selected>Select School Name</option>
                        ${schoolList.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("")}
                        <option value="${SCHOOL_OTHER_VALUE}">Other (Enter Custom School)</option>
                      </select>
                    </div>

                    <div class="portal-field" id="admin-manual-school-custom-wrap" hidden>
                      <label for="admin-manual-school-custom">Enter School Name <span class="req">*</span></label>
                      <input id="admin-manual-school-custom" type="text" placeholder="Enter Your School Name" />
                    </div>

                    <div class="portal-field">
                      <label for="admin-manual-board-select">School Board <span class="req">*</span></label>
                      <select id="admin-manual-board-select" required>
                        <option value="" disabled selected>Select School Board</option>
                        ${SCHOOL_BOARD_OPTIONS.map((b) => `<option value="${b}">${b}</option>`).join("")}
                      </select>
                    </div>

                    <div class="portal-field" id="admin-manual-board-custom-wrap" hidden>
                      <label for="admin-manual-board-custom">Enter School Board <span class="req">*</span></label>
                      <input id="admin-manual-board-custom" type="text" placeholder="Enter Your School Board" />
                    </div>

                    <div class="portal-field">
                      <label for="admin-manual-team-name">Team Name (Login Username) <span class="req">*</span></label>
                      <input id="admin-manual-team-name" type="text" placeholder="Enter official team name" required />
                    </div>

                    <div class="portal-field-grid">
                      <div class="portal-field">
                        <label for="admin-manual-password">Team Password <span class="req">*</span></label>
                        <input id="admin-manual-password" type="password" minlength="8" placeholder="Minimum 8 characters" required />
                      </div>
                      <div class="portal-field">
                        <label for="admin-manual-confirm-password">Confirm Password <span class="req">*</span></label>
                        <input id="admin-manual-confirm-password" type="password" minlength="8" placeholder="Re-enter password" required />
                      </div>
                    </div>
                  </div>

                  <div class="admin-manual-students-wrap">
                    ${renderManualStudentSections()}
                  </div>

                  <div class="portal-feedback" id="admin-manual-feedback" role="status" aria-live="polite" hidden></div>

                  <div class="submit-actions">
                    <button type="submit" class="button-primary portal-submit-btn" id="admin-manual-submit-btn">
                      <span>Register Team &amp; Allocate ID</span>
                    </button>
                  </div>
                </form>
              </section>

              <!-- SECTION 7: ADMIN ACCESS -->
              <section class="admin-panel-section" data-admin-panel="admins" hidden>
                <form class="portal-card admin-toolbar-card" id="admin-add-user-form" novalidate>
                  <div class="portal-section-head">
                    <div>
                      <span class="portal-step-code">ROLE-BASED ACCESS</span>
                      <h3>Manage Administrator Access</h3>
                    </div>
                    <span class="section-status-pill">Existing Firebase account required</span>
                  </div>
                  <p class="login-security-note">
                    Main Admins can operate the portal but cannot manage administrators. Superadmins can grant, change, and revoke admin roles. Participant-linked accounts are not eligible.
                  </p>
                  <div class="portal-field-grid">
                    <div class="portal-field">
                      <label for="admin-new-user-email">Firebase account email</label>
                      <input id="admin-new-user-email" type="email" autocomplete="off" required />
                    </div>
                    <div class="portal-field">
                      <label for="admin-new-user-role">Administrator role</label>
                      <select id="admin-new-user-role" required>
                        <option value="mainAdmin">Main Admin</option>
                        <option value="superAdmin">Superadmin</option>
                      </select>
                    </div>
                    <div class="portal-field">
                      <label>&nbsp;</label>
                      <button type="submit" class="button-primary" id="admin-add-user-btn">Grant Role</button>
                    </div>
                  </div>
                  <div class="portal-feedback" id="admin-users-feedback" role="status" aria-live="polite" hidden></div>
                </form>
                <div class="portal-card admin-table-card">
                  <div class="dash-payment-table-wrap">
                    <table class="dash-payment-table admin-teams-table">
                      <thead>
                        <tr><th>Admin Name</th><th>Email</th><th>UID</th><th>Role</th><th>Account Status</th><th>Created</th><th>Action</th></tr>
                      </thead>
                      <tbody id="admin-users-tbody"></tbody>
                    </table>
                  </div>
                </div>
              </section>

              <!-- SECTION 8: ADMIN AUDIT -->
              <section class="admin-panel-section" data-admin-panel="audit" hidden>
                <div class="portal-card admin-toolbar-card">
                  <div class="portal-section-head">
                    <div>
                      <span class="portal-step-code">ADMIN ACTION HISTORY</span>
                      <h3>Audit Log</h3>
                    </div>
                    <button type="button" class="portal-ghost-btn admin-view-btn" id="admin-audit-refresh">Refresh Log</button>
                  </div>
                  <p class="login-security-note">Recent settings changes, access grants/revocations, registration actions, email retries, refunds, and payment reconciliation.</p>
                </div>
                <div class="portal-card admin-table-card">
                  <div class="dash-payment-table-wrap">
                    <table class="dash-payment-table admin-teams-table">
                      <thead>
                        <tr><th>Date</th><th>Admin</th><th>Action</th><th>Target</th><th>Details</th></tr>
                      </thead>
                      <tbody id="admin-audit-tbody"></tbody>
                    </table>
                  </div>
                </div>
              </section>

              <!-- SECTION 9: ADMIN CREDENTIAL MANAGEMENT -->
              <section class="admin-panel-section" data-admin-panel="security" hidden>
                <div class="portal-card admin-toolbar-card">
                  <div class="portal-section-head">
                    <div>
                      <span class="portal-step-code">ORGANIZER CREDENTIAL MANAGEMENT</span>
                      <h3>Account &amp; Security Controls</h3>
                    </div>
                    <span class="section-status-pill">Admin Claim Preserved</span>
                  </div>
                  <p class="login-security-note">
                    Credential updates use Firebase Authentication directly with mandatory reauthentication. Passwords are never stored in Firestore or frontend code, and the <code>admin === true</code> custom claim stays bound to your organizer UID.
                  </p>
                  <dl class="dash-kv-list admin-detail-summary">
                    <div>
                      <dt>Current Organizer Email</dt>
                      <dd class="mono" id="admin-security-email">—</dd>
                    </div>
                    <div>
                      <dt>Authorization Claim</dt>
                      <dd class="mono accent-cyan">admin === true (Verified)</dd>
                    </div>
                    <div>
                      <dt>Firebase Project</dt>
                      <dd class="mono">international-robotics-c-39d9c</dd>
                    </div>
                  </dl>
                </div>

                <div class="admin-security-grid">
                  <!-- Change Organizer Password -->
                  <form class="portal-card admin-security-card" id="admin-change-password-form" novalidate>
                    <span class="portal-step-code">FIREBASE AUTH REAUTHENTICATION</span>
                    <h4>Change Organizer Password</h4>
                    <div class="portal-field-stack">
                      <div class="portal-field">
                        <label for="admin-pw-current">Current Password <span class="req">*</span></label>
                        <input id="admin-pw-current" type="password" autocomplete="current-password" placeholder="Enter current password" required />
                      </div>
                      <div class="portal-field">
                        <label for="admin-pw-new">New Password <span class="req">*</span></label>
                        <input id="admin-pw-new" type="password" autocomplete="new-password" minlength="10" placeholder="Minimum 10 characters" required />
                      </div>
                      <div class="portal-field">
                        <label for="admin-pw-confirm">Confirm New Password <span class="req">*</span></label>
                        <input id="admin-pw-confirm" type="password" autocomplete="new-password" minlength="10" placeholder="Re-enter new password" required />
                      </div>
                    </div>
                    <div class="portal-feedback" id="admin-pw-feedback" role="status" aria-live="polite" hidden></div>
                    <div class="submit-actions">
                      <button type="submit" class="button-primary" id="admin-pw-submit-btn">
                        <span>Update Organizer Password</span>
                      </button>
                    </div>
                  </form>

                  <!-- Change Organizer Email (Verified) -->
                  <form class="portal-card admin-security-card" id="admin-change-email-form" novalidate>
                    <span class="portal-step-code">VERIFIED EMAIL UPDATE</span>
                    <h4>Change Organizer Email</h4>
                    <p class="field-hint">
                      Firebase sends a verification link to your new email address. The organizer email changes only after you open that verification link.
                    </p>
                    <div class="portal-field-stack">
                      <div class="portal-field">
                        <label for="admin-email-current-pw">Current Password <span class="req">*</span></label>
                        <input id="admin-email-current-pw" type="password" autocomplete="current-password" placeholder="Verify current password" required />
                      </div>
                      <div class="portal-field">
                        <label for="admin-email-new">New Organizer Email <span class="req">*</span></label>
                        <input id="admin-email-new" type="email" autocomplete="email" placeholder="new-organizer@vstechhorizon.com" required />
                      </div>
                    </div>
                    <div class="portal-feedback" id="admin-email-feedback" role="status" aria-live="polite" hidden></div>
                    <div class="submit-actions">
                      <button type="submit" class="button-primary" id="admin-email-submit-btn">
                        <span>Send Email Verification Link</span>
                      </button>
                    </div>
                  </form>
                </div>

                <div class="portal-card admin-toolbar-card admin-revocation-guide">
                  <span class="portal-step-code">ORGANIZER HANDOVER &amp; REVOCATION</span>
                  <h4>Revoking Access From a Previous Organizer Account</h4>
                  <p class="login-security-note">
                    When replacing an organizer account, assign <code>admin: true</code> to the new organizer UID and revoke both the custom claim and active refresh tokens from the old UID using <code>scripts/admin/set-admin-claim.mjs</code>:
                  </p>
                  <pre class="admin-cli-snippet"><code># 1. Grant admin claim to replacement organizer UID
node --env-file=.env scripts/admin/set-admin-claim.mjs --uid &lt;NEW_UID&gt; --confirm

# 2. Preview revocation on old organizer UID (dry run)
node --env-file=.env scripts/admin/set-admin-claim.mjs --uid &lt;OLD_UID&gt; --revoke

# 3. Revoke admin claim &amp; invalidate old refresh tokens
node --env-file=.env scripts/admin/set-admin-claim.mjs --uid &lt;OLD_UID&gt; --revoke --confirm</code></pre>
                </div>
              </section>
            </div>
          </div>
        </div>

        <!-- Team Details Modal -->
        <div class="admin-detail-overlay" id="admin-detail-overlay" hidden>
          <div class="admin-detail-backdrop" id="admin-detail-backdrop"></div>
          <div class="portal-card admin-detail-modal" role="dialog" aria-modal="true" aria-labelledby="admin-detail-title">
            <div class="portal-section-head">
              <div>
                <span class="portal-step-code" id="admin-detail-code">TEAM RECORD</span>
                <h3 id="admin-detail-title">Team Details</h3>
              </div>
              <button type="button" class="portal-ghost-btn" id="admin-detail-close">Close ×</button>
            </div>
            <div id="admin-detail-body"></div>
          </div>
        </div>

        <!-- Confirmation Modal for Sensitive Actions -->
        <div class="admin-detail-overlay" id="admin-confirm-overlay" hidden>
          <div class="admin-detail-backdrop" id="admin-confirm-backdrop"></div>
          <div class="portal-card admin-confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="admin-confirm-title">
            <span class="portal-step-code">CONFIRM ACTION</span>
            <h3 id="admin-confirm-title">Confirm</h3>
            <p id="admin-confirm-message"></p>
            <div class="admin-confirm-actions">
              <button type="button" class="portal-ghost-btn" id="admin-confirm-cancel">Cancel</button>
              <button type="button" class="button-primary" id="admin-confirm-ok">Confirm</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  const adminPage = root.querySelector("#admin-portal");
  const loginGate = root.querySelector("#admin-login-gate");
  const participantDeniedBox = root.querySelector("#admin-participant-denied");
  const workspace = root.querySelector("#admin-workspace");
  const loginForm = root.querySelector("#admin-login-form");
  const loginFeedback = root.querySelector("#admin-login-feedback");
  const actionFeedback = root.querySelector("#admin-action-feedback");
  const loadingBanner = root.querySelector("#admin-loading-banner");
  const loadingText = root.querySelector("#admin-loading-text");
  const errorBanner = root.querySelector("#admin-error-banner");
  const errorMessageEl = root.querySelector("#admin-error-message");
  const refreshBtn = root.querySelector("#admin-refresh-btn");
  const syncTimestampEl = root.querySelector("#admin-sync-timestamp");
  const sessionLabel = root.querySelector("#admin-session-label");
  const sidebarEl = root.querySelector("#admin-sidebar");

  const statsGrid = root.querySelector("#admin-stats-grid");
  const overviewGradeBars = root.querySelector("#admin-overview-grade-bars");
  const overviewSchoolBars = root.querySelector("#admin-overview-school-bars");
  const teamsTbody = root.querySelector("#admin-teams-tbody");
  const paymentsTbody = root.querySelector("#admin-payments-tbody");
  const adminsTbody = root.querySelector("#admin-users-tbody");
  const auditTbody = root.querySelector("#admin-audit-tbody");
  const emailsTbody = root.querySelector("#admin-emails-tbody");
  const activityTbody = root.querySelector("#admin-activity-tbody");
  const filterMeta = root.querySelector("#admin-filter-meta");
  const pageIndicator = root.querySelector("#admin-page-indicator");

  const searchInput = root.querySelector("#admin-search-input");
  const gradeFilter = root.querySelector("#admin-grade-filter");
  const schoolFilter = root.querySelector("#admin-school-filter");
  const regStatusFilter = root.querySelector("#admin-reg-status-filter");
  const payStatusFilter = root.querySelector("#admin-pay-status-filter");
  const dateFromInput = root.querySelector("#admin-date-from");
  const dateToInput = root.querySelector("#admin-date-to");
  const sortSelect = root.querySelector("#admin-sort-select");
  const pageSizeSelect = root.querySelector("#admin-page-size");
  const paymentStatusFilter = root.querySelector("#admin-payment-status-filter");
  const emailStatusFilter = root.querySelector("#admin-email-status-filter");
  const adminSettingsForm = root.querySelector("#admin-settings-form");
  const adminSettingsFeedback = root.querySelector("#admin-settings-feedback");
  const adminUsersForm = root.querySelector("#admin-add-user-form");
  const adminUsersFeedback = root.querySelector("#admin-users-feedback");

  const analyticsDateFrom = root.querySelector("#analytics-date-from");
  const analyticsDateTo = root.querySelector("#analytics-date-to");

  const detailOverlay = root.querySelector("#admin-detail-overlay");
  const detailCode = root.querySelector("#admin-detail-code");
  const detailTitle = root.querySelector("#admin-detail-title");
  const detailBody = root.querySelector("#admin-detail-body");

  const confirmOverlay = root.querySelector("#admin-confirm-overlay");
  const confirmTitleEl = root.querySelector("#admin-confirm-title");
  const confirmMessageEl = root.querySelector("#admin-confirm-message");
  const confirmOkBtn = root.querySelector("#admin-confirm-ok");
  const confirmCancelBtn = root.querySelector("#admin-confirm-cancel");

  const manualForm = root.querySelector("#admin-manual-reg-form");
  const manualFeedback = root.querySelector("#admin-manual-feedback");
  const manualSchoolSelect = root.querySelector("#admin-manual-school-select");
  const manualSchoolCustomWrap = root.querySelector("#admin-manual-school-custom-wrap");
  const manualSchoolCustomInput = root.querySelector("#admin-manual-school-custom");
  const manualBoardSelect = root.querySelector("#admin-manual-board-select");
  const manualBoardCustomWrap = root.querySelector("#admin-manual-board-custom-wrap");
  const manualBoardCustomInput = root.querySelector("#admin-manual-board-custom");

  const securityEmailEl = root.querySelector("#admin-security-email");
  const changePasswordForm = root.querySelector("#admin-change-password-form");
  const changePasswordFeedback = root.querySelector("#admin-pw-feedback");
  const changeEmailForm = root.querySelector("#admin-change-email-form");
  const changeEmailFeedback = root.querySelector("#admin-email-feedback");

  let activeDataset = null;
  let adminEmail = "";
  let activeAdminRole = "mainAdmin";
  let activeSection = "overview";
  let currentPage = 1;
  let detailRenderToken = 0;
  let isFetchingDataset = false;
  let autoRefreshTimer = null;
  let unsubscribeCrossTabSync = null;
  const adminObjectUrls = [];
  const manualFiles = new Map();

  function setDatasetLoadingState(loading, message = "Loading live registrations from Firestore...") {
    isFetchingDataset = loading;
    if (loadingBanner) loadingBanner.hidden = !loading;
    if (loadingText && message) loadingText.textContent = message;
    if (refreshBtn) {
      refreshBtn.disabled = loading;
      refreshBtn.textContent = loading ? "Syncing..." : "Refresh";
    }
  }

  function showDatasetError(message) {
    if (!errorBanner) return;
    errorBanner.hidden = false;
    if (errorMessageEl) {
      errorMessageEl.textContent =
        message || "Unable to fetch registrations from the backend API.";
    }
  }

  function clearDatasetError() {
    if (errorBanner) errorBanner.hidden = true;
    if (errorMessageEl) errorMessageEl.textContent = "";
  }

  function updateSyncTimestamp(isoString) {
    if (!syncTimestampEl) return;
    const d = isoString ? new Date(isoString) : new Date();
    const label = Number.isNaN(d.getTime()) ? new Date().toLocaleTimeString() : d.toLocaleString();
    syncTimestampEl.textContent = `Last synced from Firestore: ${label}`;
  }

  function showFeedback(el, type, message) {
    if (!el) return;
    el.hidden = false;
    el.className = `portal-feedback is-${type}`;
    el.textContent = message;
  }

  function clearFeedback(el) {
    if (!el) return;
    el.hidden = true;
    el.textContent = "";
  }

  function revokeAdminObjectUrls() {
    while (adminObjectUrls.length) {
      const url = adminObjectUrls.pop();
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore already-revoked object URLs.
      }
    }
  }

  function openConfirmDialog({ title = "Confirm Action", message = "", confirmLabel = "Confirm" }) {
    if (!confirmOverlay) return Promise.resolve(true);
    return new Promise((resolve) => {
      if (confirmTitleEl) confirmTitleEl.textContent = title;
      if (confirmMessageEl) confirmMessageEl.textContent = message;
      if (confirmOkBtn) confirmOkBtn.textContent = confirmLabel;
      confirmOverlay.hidden = false;

      const cleanup = (accepted) => {
        confirmOverlay.hidden = true;
        confirmOkBtn?.removeEventListener("click", onOk);
        confirmCancelBtn?.removeEventListener("click", onCancel);
        root.querySelector("#admin-confirm-backdrop")?.removeEventListener("click", onCancel);
        resolve(accepted);
      };
      const onOk = () => cleanup(true);
      const onCancel = () => cleanup(false);

      confirmOkBtn?.addEventListener("click", onOk);
      confirmCancelBtn?.addEventListener("click", onCancel);
      root.querySelector("#admin-confirm-backdrop")?.addEventListener("click", onCancel);
    });
  }

  function switchSection(sectionId) {
    if (sectionId === "admins" && activeAdminRole !== "superAdmin") {
      sectionId = "overview";
    }
    activeSection = sectionId;
    root.querySelectorAll("[data-admin-section]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.adminSection === sectionId);
    });
    root.querySelectorAll("[data-admin-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.adminPanel !== sectionId;
    });
    sidebarEl?.classList.remove("is-open");
  }

  function getActiveFilters() {
    return {
      q: searchInput?.value.trim() || "",
      grade: gradeFilter?.value || "ALL",
      school: schoolFilter?.value || "all",
      registrationStatus: regStatusFilter?.value || "all",
      paymentStatus: payStatusFilter?.value || "all",
      dateFrom: dateFromInput?.value || "",
      dateTo: dateToInput?.value || ""
    };
  }

  function applyLocalFilters(teams = []) {
    const { q, grade, school, registrationStatus, paymentStatus, dateFrom, dateTo } = getActiveFilters();
    const searchLower = q.toLowerCase();

    const filtered = teams.filter((team) => {
      if (grade !== "ALL") {
        const prefix = String(team.gradePrefix || team.gradeCategory?.[6] || "").toUpperCase();
        if (prefix !== grade) return false;
      }
      if (school && school !== "all") {
        if (String(team.schoolName || "").trim().toLowerCase() !== school.toLowerCase()) return false;
      }
      if (registrationStatus !== "all") {
        if (String(team.registrationStatus || "").toLowerCase() !== registrationStatus.toLowerCase()) {
          return false;
        }
      }
      if (paymentStatus !== "all") {
        if (String(team.paymentStatus || "").toLowerCase() !== paymentStatus.toLowerCase()) {
          return false;
        }
      }
      if (dateFrom || dateTo) {
        const dateKey = String(team.createdAtIso || "").slice(0, 10);
        if (!dateKey) return false;
        if (dateFrom && dateKey < dateFrom) return false;
        if (dateTo && dateKey > dateTo) return false;
      }
      if (searchLower) {
        const fields = [
          team.teamName,
          team.registrationId,
          team.schoolName,
          team.schoolBoard,
          team.gradeCategory,
          team.teamLeaderName,
          team.teamLeaderEmail,
          ...(team.students || []).flatMap((s) => [s.fullName, s.emailId, s.contactNumber, s.parentName])
        ];
        if (!fields.some((f) => String(f || "").toLowerCase().includes(searchLower))) {
          return false;
        }
      }
      return true;
    });

    const sortMode = sortSelect?.value || "reg-asc";
    filtered.sort((a, b) => {
      if (sortMode === "reg-desc") {
        return String(b.registrationId || "").localeCompare(String(a.registrationId || ""), undefined, { numeric: true });
      }
      if (sortMode === "date-desc") {
        return String(b.createdAtIso || "").localeCompare(String(a.createdAtIso || ""));
      }
      if (sortMode === "date-asc") {
        return String(a.createdAtIso || "").localeCompare(String(b.createdAtIso || ""));
      }
      if (sortMode === "team-asc") {
        return String(a.teamName || "").localeCompare(String(b.teamName || ""));
      }
      if (sortMode === "school-asc") {
        return String(a.schoolName || "").localeCompare(String(b.schoolName || ""));
      }
      if (sortMode === "students-desc") {
        return Number(b.studentCount || 0) - Number(a.studentCount || 0);
      }
      return String(a.registrationId || "").localeCompare(String(b.registrationId || ""), undefined, { numeric: true });
    });

    return filtered;
  }

  function populateSchoolFilterOptions(teams = []) {
    if (!schoolFilter) return;
    const prev = schoolFilter.value || "all";
    const schools = Array.from(
      new Set(teams.map((t) => String(t.schoolName || "").trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));
    schoolFilter.innerHTML = `<option value="all">All Schools (${schools.length})</option>${schools
      .map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`)
      .join("")}`;
    if (schools.includes(prev)) {
      schoolFilter.value = prev;
    }
  }

  function renderAnalyticsPanels(teams = []) {
    const fromVal = analyticsDateFrom?.value || "";
    const toVal = analyticsDateTo?.value || "";
    const rangeTeams = teams.filter((t) => {
      if (!fromVal && !toVal) return true;
      const d = String(t.createdAtIso || "").slice(0, 10);
      if (!d) return false;
      if (fromVal && d < fromVal) return false;
      if (toVal && d > toVal) return false;
      return true;
    });

    const stats = computeLocalAnalytics(rangeTeams);

    const gradeTeamBars = [
      { label: "Grade A (Grades 1–3)", value: stats.gradeACount, tone: "is-cyan" },
      { label: "Grade B (Grades 4–6)", value: stats.gradeBCount, tone: "is-blue" },
      { label: "Grade C (Grades 7–10)", value: stats.gradeCCount, tone: "is-violet" }
    ];
    const gradeStudentBars = [
      { label: "Grade A Students", value: stats.gradeAStudentsCount, tone: "is-cyan" },
      { label: "Grade B Students", value: stats.gradeBStudentsCount, tone: "is-blue" },
      { label: "Grade C Students", value: stats.gradeCStudentsCount, tone: "is-violet" }
    ];
    const statusPaymentBars = [
      { label: "Completed (Submitted)", value: stats.submittedCount, tone: "is-cyan" },
      { label: "Pending Registration", value: stats.pendingRegistrationsCount, tone: "is-warn" },
      { label: "Payments Paid", value: stats.paymentPaidCount, tone: "is-cyan" },
      { label: "Payments Pending", value: stats.paymentPendingCount, tone: "is-warn" },
      { label: "Payments Failed", value: stats.paymentFailedCount, tone: "is-danger" }
    ];
    const emailBars = [
      { label: "Confirmation Emails Sent", value: stats.emailSentCount, tone: "is-cyan" },
      { label: "Pending / Retrying", value: stats.emailPendingCount, tone: "is-warn" },
      { label: "Failed Permanent", value: stats.emailFailedCount, tone: "is-danger" },
      { label: "Not Queued", value: stats.emailNotQueuedCount, tone: "is-blue" }
    ];
    const schoolBars = (stats.schoolSummary || []).slice(0, 8).map((s) => ({
      label: s.schoolName,
      value: s.teamCount,
      displayValue: `${s.teamCount} team${s.teamCount === 1 ? "" : "s"} · ${s.studentCount} students`,
      tone: "is-blue"
    }));

    const gradeEl = root.querySelector("#chart-grade-teams");
    const gradeStuEl = root.querySelector("#chart-grade-students");
    const trendsEl = root.querySelector("#chart-daily-trends");
    const statusPayEl = root.querySelector("#chart-status-payment");
    const emailEl = root.querySelector("#chart-email-stats");
    const schoolsEl = root.querySelector("#chart-school-counts");

    if (gradeEl) gradeEl.innerHTML = renderHorizontalBars(gradeTeamBars);
    if (gradeStuEl) gradeStuEl.innerHTML = renderHorizontalBars(gradeStudentBars);
    if (trendsEl) trendsEl.innerHTML = renderDailyTrendsSvg(stats.dailyTrends);
    if (statusPayEl) statusPayEl.innerHTML = renderHorizontalBars(statusPaymentBars);
    if (emailEl) emailEl.innerHTML = renderHorizontalBars(emailBars);
    if (schoolsEl) schoolsEl.innerHTML = renderHorizontalBars(schoolBars, "No school registrations in range.");
  }

  function renderPaymentManagementRows(teams = []) {
    if (!paymentsTbody) return;
    const mode = String(paymentStatusFilter?.value || "all").toLowerCase();
    const rows = teams.filter((team) => {
      if (mode === "all") return true;
      return String(team.paymentStatus || "Pending").toLowerCase() === mode;
    });

    if (!rows.length) {
      paymentsTbody.innerHTML = `<tr><td colspan="10" class="admin-empty-row">No payment records match the selected status.</td></tr>`;
      return;
    }

    paymentsTbody.innerHTML = rows
      .map((team) => {
        const status = String(team.paymentStatus || "Pending").toLowerCase();
        const badge = status === "paid"
          ? "is-paid"
          : status === "failed"
            ? "is-failed"
            : status === "refunded"
              ? "is-refunded"
              : "unconfirmed";
        const amount = team.paymentAmount == null
          ? "—"
          : `${team.paymentCurrency || "INR"} ${Number(team.paymentAmount).toFixed(2)}`;
        return `
          <tr>
            <td class="mono accent-cyan">${escapeHtml(team.registrationId)}</td>
            <td><strong>${escapeHtml(team.teamName)}</strong></td>
            <td><span class="status-badge ${badge}">${escapeHtml(team.paymentStatus || "Pending")}</span></td>
            <td class="mono">${escapeHtml(amount)}</td>
            <td class="mono">${escapeHtml(team.transactionReferenceId || "Not Available")}</td>
            <td class="mono">${escapeHtml(team.paymentOrderId || "Not Available")}</td>
            <td class="mono">${escapeHtml(team.paymentDate ? formatDateTime(team.paymentDate) : "Not Available")}</td>
            <td class="mono">${escapeHtml(team.refundId || "—")}</td>
            <td>${escapeHtml(team.paymentFailureReason || (team.refundAmount != null ? `Refunded ₹${Number(team.refundAmount).toLocaleString("en-IN")}` : "—"))}</td>
            <td>
              ${status === "paid" && team.transactionReferenceId
                ? `<button type="button" class="portal-ghost-btn admin-view-btn" data-refund-team-uid="${escapeHtml(team.uid)}" data-refund-payment-id="${escapeHtml(team.transactionReferenceId)}" data-refund-amount="${escapeHtml(Math.round(Number(team.paymentAmount || 0) * 100))}">Full Refund</button>`
                : ""}
              ${status !== "paid" && status !== "refunded" && team.paymentOrderId
                ? `<button type="button" class="portal-ghost-btn admin-view-btn" data-reconcile-team-uid="${escapeHtml(team.uid)}">Reconcile</button>`
                : ""}
              ${status !== "paid" && status !== "refunded" && !team.paymentOrderId
                ? `<span class="admin-muted-text">No order</span>`
                : ""}
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function toDateTimeLocal(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
  }

  function dateTimeToIso(value) {
    return value ? new Date(value).toISOString() : "";
  }

  async function loadAdminSettings() {
    try {
      const settings = await backend.fetchAdminSettings();
      if (!settings?.ok) throw new Error(settings?.message || "Unable to load admin settings.");
      root.querySelector("#admin-registration-open").value = String(settings.registrationOpen !== false);
      root.querySelector("#admin-pause-reason").value = settings.pauseReason || "";
      root.querySelector("#admin-max-teams").value = String(settings.maxTeamsCap || 1000);
      root.querySelector("#admin-registration-opens").value = toDateTimeLocal(settings.registrationOpensAtIso);
      root.querySelector("#admin-registration-closes").value = toDateTimeLocal(settings.registrationClosesAtIso);
      root.querySelector("#admin-entry-fee").value = (Number(settings.registrationFeePaise || 500000) / 100).toFixed(2);
      root.querySelector("#admin-competition-title").value = settings.competitionTitle || "Vishawayantar - IRC 2026";
      root.querySelector("#admin-competition-description").value = settings.competitionDescription || "";
      root.querySelector("#admin-competition-starts").value = toDateTimeLocal(settings.competitionStartsAtIso);
      root.querySelector("#admin-competition-ends").value = toDateTimeLocal(settings.competitionEndsAtIso);
      const capacity = root.querySelector("#admin-settings-capacity");
      if (capacity) {
        const availability = settings.effectiveRegistrationOpen
          ? "Accepting registrations"
          : "Not accepting registrations";
        capacity.textContent =
          `${settings.totalTeams || 0} / ${settings.maxTeamsCap || 1000} teams · ${availability}`;
      }
    } catch (error) {
      showFeedback(adminSettingsFeedback, "warning", error?.message || "Unable to load admin settings.");
    }
  }

  async function loadAdminUsers() {
    if (!adminsTbody) return;
    try {
      const result = await backend.fetchAdminUsers();
      if (!result?.ok) throw new Error(result?.message || "Unable to load administrator accounts.");
      if (!result.admins?.length) {
        adminsTbody.innerHTML = `<tr><td colspan="7" class="admin-empty-row">No administrator accounts found.</td></tr>`;
        return;
      }
      adminsTbody.innerHTML = result.admins.map((admin) => `
        <tr>
          <td>${escapeHtml(admin.displayName || "—")}</td>
          <td class="mono">${escapeHtml(admin.email || "—")}</td>
          <td class="mono">${escapeHtml(admin.uid)}</td>
          <td>${admin.role === "superAdmin" ? "Superadmin" : "Main Admin"}</td>
          <td>${admin.disabled ? "Disabled" : "Active"}</td>
          <td class="mono">${escapeHtml(admin.createdAt ? formatDateTime(admin.createdAt) : "—")}</td>
          <td>
            <button type="button" class="portal-ghost-btn admin-view-btn" data-set-admin-role="${admin.role === "superAdmin" ? "mainAdmin" : "superAdmin"}" data-admin-uid="${escapeHtml(admin.uid)}">
              Make ${admin.role === "superAdmin" ? "Main Admin" : "Superadmin"}
            </button>
            <button type="button" class="portal-ghost-btn admin-view-btn" data-revoke-admin-uid="${escapeHtml(admin.uid)}">Revoke</button>
          </td>
        </tr>
      `).join("");
    } catch (error) {
      showFeedback(adminUsersFeedback, "warning", error?.message || "Unable to load administrator accounts.");
    }
  }

  async function loadAdminAuditLogs() {
    if (!auditTbody) return;
    try {
      const result = await backend.fetchAdminAuditLogs(100);
      if (!result?.ok) throw new Error(result?.message || "Unable to load admin audit log.");
      if (!result.events?.length) {
        auditTbody.innerHTML = `<tr><td colspan="5" class="admin-empty-row">No administrator actions recorded yet.</td></tr>`;
        return;
      }
      auditTbody.innerHTML = result.events.map((event) => `
        <tr>
          <td class="mono">${escapeHtml(event.createdAtMs ? formatDateTime(new Date(event.createdAtMs).toISOString()) : "—")}</td>
          <td>${escapeHtml(event.actorEmail || event.actorUid || "—")}</td>
          <td class="mono">${escapeHtml(event.action || "—")}</td>
          <td class="mono">${escapeHtml(event.targetId || "—")}</td>
          <td>${escapeHtml(JSON.stringify(event.details || {}))}</td>
        </tr>
      `).join("");
    } catch (error) {
      auditTbody.innerHTML = `<tr><td colspan="5" class="admin-empty-row">${escapeHtml(error?.message || "Unable to load admin audit log.")}</td></tr>`;
    }
  }

  function renderEmailManagementRows(teams = []) {
    if (!emailsTbody) return;
    const mode = emailStatusFilter?.value || "all";
    const rows = teams.filter((t) => {
      const st = String(t.emailStatus || "not_queued").toLowerCase();
      if (mode === "all") return true;
      if (mode === "pending_or_retrying") return st === "pending" || st === "retrying";
      if (mode === "failed") return st === "failed_permanent";
      return st === mode;
    });

    if (!rows.length) {
      emailsTbody.innerHTML = `<tr><td colspan="8" class="admin-empty-row">No confirmation email records match the selected status.</td></tr>`;
      return;
    }

    emailsTbody.innerHTML = rows
      .map((t) => {
        const badge = getEmailBadgeClass(t.emailStatus);
        const canRetry = Boolean(t.emailRetryAvailable);
        return `
          <tr>
            <td class="mono accent-cyan">${escapeHtml(t.registrationId)}</td>
            <td><strong>${escapeHtml(t.teamName)}</strong></td>
            <td class="mono">${escapeHtml(t.teamLeaderEmail || "—")}</td>
            <td><span class="status-badge ${badge}">${escapeHtml(t.emailStatusLabel || "Not Queued")}</span></td>
            <td class="mono">${escapeHtml(t.emailAttempts ?? 0)}</td>
            <td class="mono">${escapeHtml(formatDateTime(t.emailSentAtIso || t.createdAtIso))}</td>
            <td>${escapeHtml(t.emailLastError || "—")}</td>
            <td>
              ${
                canRetry
                  ? `<button type="button" class="portal-ghost-btn admin-view-btn" data-retry-email-reg="${escapeHtml(t.registrationId)}">Retry Email</button>`
                  : `<span class="admin-muted-text">Delivered</span>`
              }
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function renderAccountActivityRows(teams = []) {
    if (!activityTbody) return;
    if (!teams.length) {
      activityTbody.innerHTML = `<tr><td colspan="8" class="admin-empty-row">No team accounts found.</td></tr>`;
      return;
    }

    activityTbody.innerHTML = teams
      .map((t) => {
        const failures = Number(t.loginFailureCount || 0);
        const secBadge = t.accountLocked
          ? `<span class="status-badge is-failed">Locked (${failures} failures)</span>`
          : failures > 0
            ? `<span class="status-badge pending">${failures} Failure(s)</span>`
            : `<span class="status-badge is-paid">Normal</span>`;
        const regLower = String(t.registrationStatus || "").toLowerCase();
        const acctBadge =
          regLower === "inactive" || regLower === "cancelled"
            ? `<span class="status-badge is-failed">Inactive</span>`
            : `<span class="status-badge is-submitted">Active</span>`;

        return `
          <tr>
            <td class="mono accent-cyan">${escapeHtml(t.registrationId)}</td>
            <td><strong>${escapeHtml(t.teamName)}</strong></td>
            <td class="mono">${escapeHtml(formatDateTime(t.createdAtIso))}</td>
            <td class="mono">${escapeHtml(t.lastLoginAtIso ? formatDateTime(t.lastLoginAtIso) : "Not recorded")}</td>
            <td class="mono">${escapeHtml(t.loginCount ?? 0)}</td>
            <td class="mono">${escapeHtml(failures)}</td>
            <td>${secBadge}</td>
            <td>${acctBadge}</td>
          </tr>
        `;
      })
      .join("");
  }

  function renderDataset() {
    if (!activeDataset) return;
    const allTeams = activeDataset.teams || [];
    const summary = activeDataset.summary || computeLocalAnalytics(allTeams);

    if (statsGrid) {
      statsGrid.innerHTML = renderSummaryCards(summary);
    }
    if (overviewGradeBars) {
      overviewGradeBars.innerHTML = renderHorizontalBars([
        { label: "Grade A (Grades 1–3)", value: summary.gradeACount ?? 0, tone: "is-cyan" },
        { label: "Grade B (Grades 4–6)", value: summary.gradeBCount ?? 0, tone: "is-blue" },
        { label: "Grade C (Grades 7–10)", value: summary.gradeCCount ?? 0, tone: "is-violet" }
      ]);
    }
    if (overviewSchoolBars) {
      overviewSchoolBars.innerHTML = renderHorizontalBars(
        (summary.schoolSummary || []).slice(0, 6).map((s) => ({
          label: s.schoolName,
          value: s.teamCount,
          displayValue: `${s.teamCount} team${s.teamCount === 1 ? "" : "s"} (${s.studentCount} students)`,
          tone: "is-blue"
        })),
        "No registered schools yet."
      );
    }

    populateSchoolFilterOptions(allTeams);

    const filtered = applyLocalFilters(allTeams);
    const pageSize = Math.max(1, Number(pageSizeSelect?.value || 25));
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;
    const startIdx = (currentPage - 1) * pageSize;
    const pageTeams = filtered.slice(startIdx, startIdx + pageSize);

    if (teamsTbody) {
      teamsTbody.innerHTML = renderTeamTableRows(pageTeams);
    }
    if (filterMeta) {
      const total = summary.totalTeams ?? allTeams.length;
      filterMeta.textContent = `Showing ${pageTeams.length} (${filtered.length} matched) of ${total} registered teams`;
    }
    if (pageIndicator) {
      pageIndicator.textContent = `Page ${currentPage} / ${totalPages}`;
    }

    renderAnalyticsPanels(allTeams);
    renderPaymentManagementRows(allTeams);
    renderEmailManagementRows(allTeams);
    renderAccountActivityRows(allTeams);
  }

  function showWorkspace(dataset, email, role = "mainAdmin") {
    activeDataset = dataset;
    adminEmail = email;
    activeAdminRole = role === "superAdmin" ? "superAdmin" : "mainAdmin";
    clearDatasetError();
    if (participantDeniedBox) participantDeniedBox.hidden = true;
    if (sessionLabel) {
      const roleLabel = activeAdminRole === "superAdmin" ? "Superadmin" : "Main Admin";
      sessionLabel.textContent = `Signed in as ${roleLabel} (${email}) · Project: international-robotics-c-39d9c.`;
    }
    const adminAccessNav = root.querySelector('[data-admin-section="admins"]');
    const adminAccessPanel = root.querySelector('[data-admin-panel="admins"]');
    if (adminAccessNav) adminAccessNav.hidden = activeAdminRole !== "superAdmin";
    if (adminAccessPanel && activeAdminRole !== "superAdmin") adminAccessPanel.hidden = true;
    if (securityEmailEl) {
      securityEmailEl.textContent = email || "—";
    }
    updateSyncTimestamp(dataset?.fetchedAtIso);
    if (loginGate) loginGate.hidden = true;
    if (workspace) workspace.hidden = false;
    renderDataset();
    startAutoSyncListeners();
  }

  function stopAutoSyncListeners() {
    if (autoRefreshTimer) {
      clearInterval(autoRefreshTimer);
      autoRefreshTimer = null;
    }
    if (typeof unsubscribeCrossTabSync === "function") {
      unsubscribeCrossTabSync();
      unsubscribeCrossTabSync = null;
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("focus", handleWindowSyncEvent);
      document.removeEventListener("visibilitychange", handleVisibilitySyncEvent);
    }
  }

  function handleWindowSyncEvent() {
    if (!adminPage.hidden && activeDataset && document.visibilityState === "visible") {
      refreshAdminDataset("", { silent: true }).catch(() => {});
    }
  }

  function handleVisibilitySyncEvent() {
    if (document.visibilityState === "visible") {
      handleWindowSyncEvent();
    }
  }

  function startAutoSyncListeners() {
    stopAutoSyncListeners();
    if (typeof window === "undefined") return;

    autoRefreshTimer = setInterval(() => {
      if (!adminPage.hidden && activeDataset && document.visibilityState === "visible") {
        refreshAdminDataset("", { silent: true }).catch(() => {});
      }
    }, 30_000);

    window.addEventListener("focus", handleWindowSyncEvent);
    document.addEventListener("visibilitychange", handleVisibilitySyncEvent);

    if (typeof backend.subscribeRegistrationDatasetSync === "function") {
      unsubscribeCrossTabSync = backend.subscribeRegistrationDatasetSync(() => {
        if (!adminPage.hidden && activeDataset) {
          refreshAdminDataset("", { silent: true }).catch(() => {});
        }
      });
    }
  }

  function clearAdminWorkspace() {
    stopAutoSyncListeners();
    activeDataset = null;
    adminEmail = "";
    activeAdminRole = "mainAdmin";
    currentPage = 1;
    detailRenderToken += 1;
    revokeAdminObjectUrls();
    setDatasetLoadingState(false);
    clearDatasetError();
    if (detailOverlay) detailOverlay.hidden = true;
    if (detailBody) detailBody.innerHTML = "";
    if (teamsTbody) teamsTbody.innerHTML = "";
    if (paymentsTbody) paymentsTbody.innerHTML = "";
    if (emailsTbody) emailsTbody.innerHTML = "";
    if (activityTbody) activityTbody.innerHTML = "";
    if (statsGrid) statsGrid.innerHTML = "";
    if (workspace) workspace.hidden = true;
    if (loginGate) loginGate.hidden = false;
    changePasswordForm?.reset();
    changeEmailForm?.reset();
    clearFeedback(changePasswordFeedback);
    clearFeedback(changeEmailFeedback);
    if (securityEmailEl) securityEmailEl.textContent = "—";
  }

  async function populateDetailAssets(team, token) {
    if (!detailBody || !team) return;
    const boxes = detailBody.querySelectorAll("[data-admin-asset]");
    for (const box of boxes) {
      if (token !== detailRenderToken) return;
      const kind = box.dataset.adminAsset;
      const publicId = box.dataset.publicId || "";
      const fileType = (box.dataset.fileType || "").toLowerCase();
      const fileName = box.dataset.fileName || "Document";
      const mediaEl = box.querySelector(".dash-asset-media");
      if (!mediaEl || !publicId) continue;

      try {
        const url = await backend.loadAdminStudentAssetUrl(team.uid, publicId);
        if (token !== detailRenderToken) return;
        if (!url) {
          mediaEl.innerHTML = `<span class="dash-asset-status">Unavailable</span>`;
          continue;
        }
        adminObjectUrls.push(url);
        if (fileType === "application/pdf") {
          mediaEl.innerHTML = `<a class="dash-pdf-link" href="${url}" target="_blank" rel="noopener noreferrer">Open Private PDF (${escapeHtml(fileName)})</a>`;
        } else {
          const cls = kind === "passport" ? "dash-asset-thumb is-passport" : "dash-asset-thumb";
          mediaEl.innerHTML = `<img class="${cls}" src="${url}" alt="${escapeHtml(fileName)}" />`;
        }
      } catch {
        if (token !== detailRenderToken) return;
        mediaEl.innerHTML = `<span class="dash-asset-status">Unable to load private document.</span>`;
      }
    }
  }

  function openTeamDetailModal(uid) {
    const team = (activeDataset?.teams || []).find((t) => t.uid === uid);
    if (!team || !detailOverlay || !detailBody) return;

    detailRenderToken += 1;
    const token = detailRenderToken;
    revokeAdminObjectUrls();

    if (detailCode) detailCode.textContent = `${team.registrationId} · ${team.gradeCategory}`;
    if (detailTitle) detailTitle.textContent = team.teamName;

    detailBody.innerHTML = `
      <dl class="dash-kv-list admin-detail-summary">
        <div><dt>Registration ID</dt><dd class="mono">${escapeHtml(team.registrationId)}</dd></div>
        <div><dt>School Name</dt><dd>${escapeHtml(team.schoolName)}</dd></div>
        <div><dt>School Board</dt><dd>${escapeHtml(team.schoolBoard)}</dd></div>
        <div><dt>Team Leader Email</dt><dd class="mono">${escapeHtml(team.teamLeaderEmail)}</dd></div>
        <div><dt>Registration Date</dt><dd class="mono">${escapeHtml(formatDateTime(team.createdAtIso))}</dd></div>
        <div><dt>Last Successful Login</dt><dd class="mono">${escapeHtml(team.lastLoginAtIso ? formatDateTime(team.lastLoginAtIso) : "Not recorded")}</dd></div>
        <div><dt>Registration Status</dt><dd>${escapeHtml(team.registrationStatus)}</dd></div>
        <div><dt>Payment Status</dt><dd>${escapeHtml(team.paymentStatus)}</dd></div>
        <div><dt>Confirmation Email</dt><dd>${escapeHtml(team.emailStatusLabel || "Not Queued")}</dd></div>
      </dl>
      <div class="dash-students-grid admin-students-grid">
        ${(team.students || []).map((st) => renderAdminStudentCard(st)).join("")}
      </div>
    `;

    detailOverlay.hidden = false;
    populateDetailAssets(team, token);
  }

  function closeTeamDetailModal() {
    detailRenderToken += 1;
    revokeAdminObjectUrls();
    if (detailOverlay) detailOverlay.hidden = true;
    if (detailBody) detailBody.innerHTML = "";
  }

  async function refreshAdminDataset(successMsg = "", { silent = false } = {}) {
    if (isFetchingDataset) return;
    if (!silent) {
      clearDatasetError();
      setDatasetLoadingState(true, "Refreshing centralized Firestore registration dataset...");
    }
    try {
      const dataset = await backend.fetchAdminRegistrations();
      if (dataset?.ok) {
        showWorkspace(dataset, adminEmail, activeAdminRole);
        if (successMsg) showFeedback(actionFeedback, "success", successMsg);
      } else {
        const errMsg = dataset?.message || "Unable to refresh registration dataset from backend.";
        showDatasetError(errMsg);
        if (!silent) showFeedback(actionFeedback, "warning", errMsg);
      }
    } catch (err) {
      const errMsg = err?.message || "Unable to reach backend admin API.";
      showDatasetError(errMsg);
      if (!silent) showFeedback(actionFeedback, "warning", errMsg);
    } finally {
      if (!silent) setDatasetLoadingState(false);
    }
  }

  async function triggerExport(kind) {
    clearFeedback(actionFeedback);
    try {
      const filters = getActiveFilters();
      const res =
        kind === "xlsx"
          ? await backend.downloadAdminRegistrationsXlsx(filters)
          : await backend.downloadAdminRegistrationsCsv(filters);
      const url = URL.createObjectURL(res.blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showFeedback(actionFeedback, "success", `Exported ${res.filename}`);
    } catch (err) {
      showFeedback(actionFeedback, "warning", err.message || "Export failed.");
    }
  }

  // Sidebar & navigation wiring
  root.querySelectorAll("[data-admin-section]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const section = btn.dataset.adminSection;
      switchSection(section);
      if (section === "settings") await loadAdminSettings();
      if (section === "admins") await loadAdminUsers();
      if (section === "audit") await loadAdminAuditLogs();
    });
  });
  root.querySelector("#admin-mobile-nav-toggle")?.addEventListener("click", () => {
    sidebarEl?.classList.toggle("is-open");
  });
  root.querySelector("#admin-open-manual-btn")?.addEventListener("click", () => {
    switchSection("manual-register");
  });

  root.querySelectorAll("[data-admin-toggle-password]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = root.querySelector(`#${btn.dataset.adminTogglePassword}`);
      if (!input) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.textContent = show ? "Hide" : "Show";
      btn.setAttribute("aria-pressed", String(show));
    });
  });

  loginForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearFeedback(loginFeedback);
    if (participantDeniedBox) participantDeniedBox.hidden = true;

    if (demoBlocked) {
      showFeedback(
        loginFeedback,
        "warning",
        "Admin Panel requires Firebase Production mode (disabled in Frontend Demo Mode)."
      );
      return;
    }

    const email = root.querySelector("#admin-login-email")?.value.trim() || "";
    const password = root.querySelector("#admin-login-password")?.value || "";
    const submitBtn = root.querySelector("#admin-login-submit");
    if (submitBtn) submitBtn.disabled = true;

    try {
      const res = await backend.authenticateAdmin({ email, password });
      if (res.ok && res.dataset) {
        loginForm.reset();
        switchSection("overview");
        showWorkspace(res.dataset, res.adminEmail, res.adminRole);
      } else {
        showFeedback(loginFeedback, "warning", res.message || "Admin authentication failed.");
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  [searchInput, gradeFilter, schoolFilter, regStatusFilter, payStatusFilter, dateFromInput, dateToInput, sortSelect, pageSizeSelect].forEach((el) => {
    el?.addEventListener("input", () => {
      currentPage = 1;
      renderDataset();
    });
    el?.addEventListener("change", () => {
      currentPage = 1;
      renderDataset();
    });
  });

  root.querySelector("#admin-clear-filters-btn")?.addEventListener("click", () => {
    if (searchInput) searchInput.value = "";
    if (gradeFilter) gradeFilter.value = "ALL";
    if (schoolFilter) schoolFilter.value = "all";
    if (regStatusFilter) regStatusFilter.value = "all";
    if (payStatusFilter) payStatusFilter.value = "all";
    if (dateFromInput) dateFromInput.value = "";
    if (dateToInput) dateToInput.value = "";
    if (sortSelect) sortSelect.value = "reg-asc";
    currentPage = 1;
    renderDataset();
  });

  root.querySelector("#admin-prev-page")?.addEventListener("click", () => {
    if (currentPage > 1) {
      currentPage -= 1;
      renderDataset();
    }
  });
  root.querySelector("#admin-next-page")?.addEventListener("click", () => {
    currentPage += 1;
    renderDataset();
  });

  [analyticsDateFrom, analyticsDateTo].forEach((el) => {
    el?.addEventListener("change", () => renderAnalyticsPanels(activeDataset?.teams || []));
  });
  root.querySelector("#analytics-reset-range")?.addEventListener("click", () => {
    if (analyticsDateFrom) analyticsDateFrom.value = "";
    if (analyticsDateTo) analyticsDateTo.value = "";
    renderAnalyticsPanels(activeDataset?.teams || []);
  });

  paymentStatusFilter?.addEventListener("change", () => {
    renderPaymentManagementRows(activeDataset?.teams || []);
  });

  emailStatusFilter?.addEventListener("change", () => {
    renderEmailManagementRows(activeDataset?.teams || []);
  });

  teamsTbody?.addEventListener("click", (e) => {
    const rowOrBtn = e.target.closest("[data-open-team-uid]");
    if (!rowOrBtn) return;
    openTeamDetailModal(rowOrBtn.dataset.openTeamUid);
  });

  paymentsTbody?.addEventListener("click", async (e) => {
    const refundBtn = e.target.closest("[data-refund-payment-id]");
    const reconcileBtn = e.target.closest("[data-reconcile-team-uid]");
    if (!refundBtn && !reconcileBtn) return;

    if (reconcileBtn) {
      const teamUid = reconcileBtn.dataset.reconcileTeamUid;
      const confirmed = await openConfirmDialog({
        title: "Reconcile Razorpay Payment",
        message: "Check Razorpay for a captured payment. Only a Razorpay-confirmed captured payment can unlock the Entry Pass.",
        confirmLabel: "Check Razorpay"
      });
      if (!confirmed) return;
      reconcileBtn.disabled = true;
      clearFeedback(actionFeedback);
      try {
        const result = await backend.reconcileAdminPayment(teamUid);
        showFeedback(actionFeedback, result.reconciled ? "success" : "info",
          result.message || "Payment reconciliation completed.");
        if (result.reconciled) await refreshAdminDataset();
        await loadAdminAuditLogs();
      } catch (error) {
        showFeedback(actionFeedback, "warning", error?.message || "Payment reconciliation failed.");
      } finally {
        reconcileBtn.disabled = false;
      }
      return;
    }

    const teamUid = refundBtn.dataset.refundTeamUid;
    const paymentId = refundBtn.dataset.refundPaymentId;
    const amountPaise = Number(refundBtn.dataset.refundAmount);
    const amount = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(amountPaise / 100);
    const confirmed = await openConfirmDialog({
      title: "Refund Razorpay Payment",
      message: `Issue a full ₹${amount} refund for payment ${paymentId}? The Entry Pass will be locked after confirmation.`,
      confirmLabel: "Refund Payment"
    });
    if (!confirmed) return;

    refundBtn.disabled = true;
    clearFeedback(actionFeedback);
    try {
      const res = await backend.refundAdminPayment({
        teamUid,
        paymentId,
        amountPaise,
        reason: "Organizer requested full refund"
      });
      if (res.ok) {
        await refreshAdminDataset(res.message || `Refund ${res.refundId} processed.`);
        await loadAdminAuditLogs();
      } else {
        showFeedback(actionFeedback, "warning", res.message || "Unable to process refund.");
      }
    } catch (err) {
      showFeedback(actionFeedback, "warning", err.message || "Refund failed.");
    } finally {
      refundBtn.disabled = false;
    }
  });

  adminSettingsForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearFeedback(adminSettingsFeedback);
    const saveButton = root.querySelector("#admin-settings-save");
    if (saveButton) saveButton.disabled = true;
    try {
      const result = await backend.updateAdminSettings({
        registrationOpen: root.querySelector("#admin-registration-open").value === "true",
        pauseReason: root.querySelector("#admin-pause-reason").value.trim(),
        maxTeamsCap: Number(root.querySelector("#admin-max-teams").value),
        registrationOpensAtIso: dateTimeToIso(root.querySelector("#admin-registration-opens").value),
        registrationClosesAtIso: dateTimeToIso(root.querySelector("#admin-registration-closes").value),
        registrationFeeRupees: Number(root.querySelector("#admin-entry-fee").value),
        competitionTitle: root.querySelector("#admin-competition-title").value.trim(),
        competitionDescription: root.querySelector("#admin-competition-description").value.trim(),
        competitionStartsAtIso: dateTimeToIso(root.querySelector("#admin-competition-starts").value),
        competitionEndsAtIso: dateTimeToIso(root.querySelector("#admin-competition-ends").value)
      });
      if (!result?.ok) throw new Error(result?.message || "Unable to update settings.");
      showFeedback(adminSettingsFeedback, "success", "Competition and registration settings saved.");
      await loadAdminSettings();
      await loadAdminAuditLogs();
    } catch (error) {
      showFeedback(adminSettingsFeedback, "warning", error?.message || "Unable to update settings.");
    } finally {
      if (saveButton) saveButton.disabled = false;
    }
  });

  adminUsersForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearFeedback(adminUsersFeedback);
    const emailInput = root.querySelector("#admin-new-user-email");
    const email = emailInput?.value.trim() || "";
    const role = root.querySelector("#admin-new-user-role")?.value || "mainAdmin";
    if (!email) return;
    const confirmed = await openConfirmDialog({
      title: `Grant ${role === "superAdmin" ? "Superadmin" : "Main Admin"} Access`,
      message: `Grant ${role === "superAdmin" ? "Superadmin" : "Main Admin"} permissions to ${email}?`,
      confirmLabel: "Grant Access"
    });
    if (!confirmed) return;

    const grantButton = root.querySelector("#admin-add-user-btn");
    if (grantButton) grantButton.disabled = true;
    try {
      const result = await backend.setAdminUserAccess({ action: "grant", email, role });
      if (!result?.ok) throw new Error(result?.message || "Unable to grant admin access.");
      showFeedback(adminUsersFeedback, "success", result.message || "Admin access granted.");
      adminUsersForm.reset();
      await loadAdminUsers();
      await loadAdminAuditLogs();
    } catch (error) {
      showFeedback(adminUsersFeedback, "warning", error?.message || "Unable to grant admin access.");
    } finally {
      if (grantButton) grantButton.disabled = false;
    }
  });

  adminsTbody?.addEventListener("click", async (e) => {
    const roleButton = e.target.closest("[data-set-admin-role]");
    if (roleButton) {
      const uid = roleButton.dataset.adminUid;
      const role = roleButton.dataset.setAdminRole;
      const roleLabel = role === "superAdmin" ? "Superadmin" : "Main Admin";
      const confirmed = await openConfirmDialog({
        title: `Change Role to ${roleLabel}`,
        message: `Change this administrator's role to ${roleLabel}?`,
        confirmLabel: "Change Role"
      });
      if (!confirmed) return;
      roleButton.disabled = true;
      try {
        const result = await backend.setAdminUserAccess({ action: "grant", uid, role });
        if (!result?.ok) throw new Error(result?.message || "Unable to change administrator role.");
        showFeedback(adminUsersFeedback, "success", result.message || "Administrator role updated.");
        await loadAdminUsers();
        await loadAdminAuditLogs();
      } catch (error) {
        showFeedback(adminUsersFeedback, "warning", error?.message || "Unable to change administrator role.");
      } finally {
        roleButton.disabled = false;
      }
      return;
    }

    const revokeButton = e.target.closest("[data-revoke-admin-uid]");
    if (!revokeButton) return;
    const uid = revokeButton.dataset.revokeAdminUid;
    const confirmed = await openConfirmDialog({
      title: "Revoke Admin Access",
      message: "Remove this account's admin permission and invalidate its active refresh tokens?",
      confirmLabel: "Revoke Access"
    });
    if (!confirmed) return;
    revokeButton.disabled = true;
    try {
      const result = await backend.setAdminUserAccess({ action: "revoke", uid });
      if (!result?.ok) throw new Error(result?.message || "Unable to revoke admin access.");
      showFeedback(adminUsersFeedback, "success", result.message || "Admin access revoked.");
      await loadAdminUsers();
      await loadAdminAuditLogs();
    } catch (error) {
      showFeedback(adminUsersFeedback, "warning", error?.message || "Unable to revoke admin access.");
    } finally {
      revokeButton.disabled = false;
    }
  });

  root.querySelector("#admin-audit-refresh")?.addEventListener("click", loadAdminAuditLogs);

  emailsTbody?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-retry-email-reg]");
    if (!btn) return;
    const regId = btn.dataset.retryEmailReg;
    const confirmed = await openConfirmDialog({
      title: "Retry Confirmation Email",
      message: `Send the queued Vishawayantar - IRC confirmation email to Student 1 (Team Leader) for ${regId} using the idempotent Brevo queue?`,
      confirmLabel: "Send Confirmation Email"
    });
    if (!confirmed) return;

    btn.disabled = true;
    clearFeedback(actionFeedback);
    try {
      const res = await backend.retryAdminConfirmationEmail(regId);
      if (res.ok) {
        await refreshAdminDataset(res.message || `Email status updated for ${regId}.`);
      } else {
        showFeedback(actionFeedback, "warning", res.message || "Unable to retry confirmation email.");
      }
    } catch (err) {
      showFeedback(actionFeedback, "warning", err.message || "Email retry failed.");
    } finally {
      btn.disabled = false;
    }
  });

  root.querySelector("#admin-detail-close")?.addEventListener("click", closeTeamDetailModal);
  root.querySelector("#admin-detail-backdrop")?.addEventListener("click", closeTeamDetailModal);

  root.querySelector("#admin-refresh-btn")?.addEventListener("click", async () => {
    clearFeedback(actionFeedback);
    await refreshAdminDataset("Dataset refreshed from Firestore.");
  });

  root.querySelector("#admin-error-retry-btn")?.addEventListener("click", async () => {
    clearFeedback(actionFeedback);
    await refreshAdminDataset("Dataset synced from Firestore.");
  });

  root.querySelector("#admin-export-xlsx-btn")?.addEventListener("click", () => triggerExport("xlsx"));
  root.querySelector("#admin-export-csv-btn")?.addEventListener("click", () => triggerExport("csv"));

  root.querySelector("#admin-logout-btn")?.addEventListener("click", async () => {
    const confirmed = await openConfirmDialog({
      title: "Sign Out of Admin Panel",
      message: "Are you sure you want to end your organizer session?",
      confirmLabel: "Logout"
    });
    if (!confirmed) return;
    clearFeedback(actionFeedback);
    await backend.signOutParticipant();
    clearAdminWorkspace();
  });

  // Manual Registration Form wiring (exact same validation + file handling as public form)
  manualSchoolSelect?.addEventListener("change", () => {
    const isOther = manualSchoolSelect.value === SCHOOL_OTHER_VALUE;
    if (manualSchoolCustomWrap) manualSchoolCustomWrap.hidden = !isOther;
    if (manualSchoolCustomInput) manualSchoolCustomInput.required = isOther;
  });
  manualBoardSelect?.addEventListener("change", () => {
    const isOther = manualBoardSelect.value === "OTHER";
    if (manualBoardCustomWrap) manualBoardCustomWrap.hidden = !isOther;
    if (manualBoardCustomInput) manualBoardCustomInput.required = isOther;
  });

  function clearManualFileSlot(uploadKey) {
    manualFiles.delete(uploadKey);
    const [slotStr, fieldId] = uploadKey.split(":");
    const inputEl = manualForm?.querySelector(
      `input[data-manual-student-file="${slotStr}"][data-manual-field-id="${fieldId}"]`
    );
    if (inputEl) inputEl.value = "";
    const nameEl = manualForm?.querySelector(`[data-manual-file-name="${uploadKey}"]`);
    const statusEl = manualForm?.querySelector(`[data-manual-file-status="${uploadKey}"]`);
    const clearBtn = manualForm?.querySelector(`[data-manual-clear-file="${uploadKey}"]`);
    const previewEl = manualForm?.querySelector(`[data-manual-file-preview="${uploadKey}"]`);
    const fieldSchema = STUDENT_FIELD_SCHEMA.find((f) => f.id === fieldId);
    if (nameEl) nameEl.textContent = "No file selected";
    if (statusEl) statusEl.textContent = fieldSchema?.acceptedText || "";
    if (clearBtn) clearBtn.hidden = true;
    if (previewEl) {
      previewEl.hidden = true;
      previewEl.innerHTML = "";
    }
  }

  manualForm?.querySelectorAll("[data-manual-student-file]").forEach((input) => {
    input.addEventListener("change", () => {
      const slot = input.dataset.manualStudentFile;
      const fieldId = input.dataset.manualFieldId;
      const uploadKey = `${slot}:${fieldId}`;
      const file = input.files?.[0];
      if (!file) {
        clearManualFileSlot(uploadKey);
        return;
      }
      const schema = STUDENT_FIELD_SCHEMA.find((f) => f.id === fieldId);
      const valid = validateStudentFile(file, schema);
      const statusEl = manualForm.querySelector(`[data-manual-file-status="${uploadKey}"]`);
      const nameEl = manualForm.querySelector(`[data-manual-file-name="${uploadKey}"]`);
      const clearBtn = manualForm.querySelector(`[data-manual-clear-file="${uploadKey}"]`);
      if (!valid.ok) {
        clearManualFileSlot(uploadKey);
        if (statusEl) statusEl.textContent = valid.message;
        return;
      }
      manualFiles.set(uploadKey, file);
      if (nameEl) nameEl.textContent = file.name;
      if (statusEl) statusEl.textContent = `${Math.round(file.size / 1024)} KB · Ready`;
      if (clearBtn) clearBtn.hidden = false;
    });
  });

  manualForm?.querySelectorAll("[data-manual-clear-file]").forEach((btn) => {
    btn.addEventListener("click", () => clearManualFileSlot(btn.dataset.manualClearFile));
  });

  manualForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearFeedback(manualFeedback);

    const schoolSelection = manualSchoolSelect?.value || "";
    const schoolName =
      schoolSelection === SCHOOL_OTHER_VALUE
        ? manualSchoolCustomInput?.value.trim() || ""
        : schoolSelection.trim();
    const boardSel = manualBoardSelect?.value || "";
    const schoolBoard =
      boardSel === "OTHER" ? manualBoardCustomInput?.value.trim() || "" : boardSel;
    const teamName = root.querySelector("#admin-manual-team-name")?.value.trim() || "";
    const password = root.querySelector("#admin-manual-password")?.value || "";
    const confirmPassword = root.querySelector("#admin-manual-confirm-password")?.value || "";

    if (!schoolName) {
      showFeedback(manualFeedback, "warning", "School Name is required.");
      return;
    }
    if (!schoolBoard) {
      showFeedback(manualFeedback, "warning", "School Board is required.");
      return;
    }
    if (!teamName || teamName.length < 2) {
      showFeedback(manualFeedback, "warning", "Team Name is required.");
      return;
    }
    if (password.length < 8 || password !== confirmPassword) {
      showFeedback(
        manualFeedback,
        "warning",
        "Password must be at least 8 characters and match Confirm Password."
      );
      return;
    }

    const students = [];
    for (let slot = 1; slot <= STUDENT_COUNT; slot += 1) {
      const card = manualForm.querySelector(`[data-manual-student-slot="${slot}"]`);
      const fields = {};
      card?.querySelectorAll("[data-manual-student-field]").forEach((el) => {
        fields[el.dataset.manualStudentField] = el.value?.trim() || "";
      });
      const passportFile = manualFiles.get(`${slot}:passportPhoto`) || null;
      const schoolIdFile = manualFiles.get(`${slot}:schoolIdPhoto`) || null;
      const hasAny =
        Object.values(fields).some(Boolean) || Boolean(passportFile) || Boolean(schoolIdFile);

      if (slot === 1 || hasAny) {
        if (
          !fields.fullName ||
          !fields.grade ||
          !fields.contactNumber ||
          !fields.parentName ||
          !fields.emailId ||
          !passportFile ||
          !schoolIdFile
        ) {
          showFeedback(
            manualFeedback,
            "warning",
            `Complete all fields, Passport Photo, and School ID for Student ${slot}.`
          );
          return;
        }
        students.push({
          studentIndex: slot,
          fields: {
            ...fields,
            passportPhoto: { file: passportFile },
            schoolIdPhoto: { file: schoolIdFile }
          }
        });
      }
    }

    const confirmed = await openConfirmDialog({
      title: "Confirm Manual Team Registration",
      message: `Register team "${teamName}" (${students.length} student(s)) and send a confirmation email to Student 1 (${students[0].fields.emailId})?`,
      confirmLabel: "Confirm & Register"
    });
    if (!confirmed) return;

    const submitBtn = root.querySelector("#admin-manual-submit-btn");
    if (submitBtn) submitBtn.disabled = true;

    try {
      const res = await backend.submitAdminManualRegistration(
        {
          schoolName,
          schoolBoardSelection: boardSel,
          schoolBoardSource: boardSel === "OTHER" ? "other" : "select",
          schoolBoard,
          teamName,
          password,
          confirmPassword,
          students
        },
        (statusMsg) => showFeedback(manualFeedback, "info", statusMsg)
      );

      if (!res.ok) {
        showFeedback(manualFeedback, "warning", res.message || "Manual registration failed.");
        return;
      }

      manualForm.reset();
      manualFiles.clear();
      manualForm.querySelectorAll("[data-manual-clear-file]").forEach((b) => clearManualFileSlot(b.dataset.manualClearFile));
      if (manualSchoolCustomWrap) manualSchoolCustomWrap.hidden = true;
      if (manualBoardCustomWrap) manualBoardCustomWrap.hidden = true;

      showFeedback(
        manualFeedback,
        "success",
        `Registered ${res.teamName} · ID: ${res.registrationId} · ${res.emailStatusMessage}`
      );
      await refreshAdminDataset(
        `Manual registration completed: ${res.registrationId} (${res.emailStatusMessage})`
      );
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  changePasswordForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearFeedback(changePasswordFeedback);

    const currentPassword = root.querySelector("#admin-pw-current")?.value || "";
    const newPassword = root.querySelector("#admin-pw-new")?.value || "";
    const confirmNewPassword = root.querySelector("#admin-pw-confirm")?.value || "";

    if (!currentPassword || newPassword.length < 10 || newPassword !== confirmNewPassword) {
      showFeedback(
        changePasswordFeedback,
        "warning",
        "Enter your current password and a matching new password (minimum 10 characters)."
      );
      return;
    }

    const confirmed = await openConfirmDialog({
      title: "Update Organizer Password",
      message:
        "Reauthenticate with Firebase Authentication and update your organizer password? Your admin custom claim will be preserved.",
      confirmLabel: "Update Password"
    });
    if (!confirmed) return;

    const btn = root.querySelector("#admin-pw-submit-btn");
    if (btn) btn.disabled = true;
    try {
      const res = await backend.changeAdminPassword({
        currentPassword,
        newPassword,
        confirmNewPassword
      });
      if (res.ok) {
        changePasswordForm.reset();
        showFeedback(changePasswordFeedback, "success", res.message);
      } else {
        showFeedback(changePasswordFeedback, "warning", res.message);
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  changeEmailForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearFeedback(changeEmailFeedback);

    const currentPassword = root.querySelector("#admin-email-current-pw")?.value || "";
    const newEmail = root.querySelector("#admin-email-new")?.value.trim() || "";

    if (!currentPassword || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(newEmail)) {
      showFeedback(
        changeEmailFeedback,
        "warning",
        "Enter your current password and a valid new organizer email address."
      );
      return;
    }

    const confirmed = await openConfirmDialog({
      title: "Verify & Change Organizer Email",
      message: `Send a Firebase verification link to ${newEmail}? Your organizer email will update only after you click the verification link, and admin access stays preserved on your UID.`,
      confirmLabel: "Send Verification Link"
    });
    if (!confirmed) return;

    const btn = root.querySelector("#admin-email-submit-btn");
    if (btn) btn.disabled = true;
    try {
      const res = await backend.requestAdminEmailChange({
        currentPassword,
        newEmail
      });
      if (res.ok) {
        changeEmailForm.reset();
        showFeedback(changeEmailFeedback, "success", res.message);
      } else {
        showFeedback(changeEmailFeedback, "warning", res.message);
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  async function open() {
    adminPage.hidden = false;
    document.body.classList.add("portal-active");
    window.scrollTo({ top: 0, behavior: "auto" });

    if (!prefersReducedMotion()) {
      gsap.fromTo(adminPage, { opacity: 0 }, { opacity: 1, duration: 0.35, ease: "power2.out" });
    }

    if (!demoBlocked) {
      if (activeDataset) {
        await refreshAdminDataset("", { silent: false });
      } else {
        setDatasetLoadingState(true, "Verifying organizer session & fetching Firestore registrations...");
        try {
          const restored = await backend.restoreActiveAdminSession();
          if (restored.ok && restored.dataset) {
            showWorkspace(restored.dataset, restored.adminEmail, restored.adminRole);
          } else if (restored.participantDenied) {
            clearAdminWorkspace();
            showFeedback(
              participantDeniedBox,
              "warning",
              restored.message ||
                "Access Denied: Participant accounts cannot access the Organizer Admin Panel."
            );
          }
        } finally {
          setDatasetLoadingState(false);
        }
      }
    }
  }

  function close() {
    stopAutoSyncListeners();
    closeTeamDetailModal();
    if (adminPage.hidden) return;
    adminPage.hidden = true;
    document.body.classList.remove("portal-active");
    if (typeof onClose === "function") onClose();
  }

  root.querySelector("#admin-exit-btn")?.addEventListener("click", close);
  root.querySelector("#admin-back-brand")?.addEventListener("click", (e) => {
    e.preventDefault();
    close();
  });

  return {
    open,
    close,
    isOpen: () => !adminPage.hidden
  };
}
