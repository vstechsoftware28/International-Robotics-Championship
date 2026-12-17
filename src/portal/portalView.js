import gsap from "gsap";
import vsLogo from "../assets/vs-tech-horizon-logo.png";
import { createFirebasePortalBackend } from "../services/firebase.js";
import { prefersReducedMotion } from "../utils/webgl.js";
import { createDemoPortalBackend } from "./demoStore.js";
import {
  calculateRegistrationProgress,
  createEmptyDashboardTemplate,
  DUPLICATE_TEAM_NAME_MESSAGE,
  getAvailableSchools,
  isDemoMode,
  REGISTRATION_STEPS,
  SCHOOL_BOARD_OPTIONS,
  SCHOOL_OTHER_VALUE,
  STUDENT_COUNT,
  STUDENT_FIELD_SCHEMA,
  validateStudentFile
} from "./registrationConfig.js";
import { buildPassVerificationPayload, renderDigitalPassQR } from "./qrCode.js";
import { downloadEntryPassPdf } from "./entryPassPdf.js";
import { downloadRegistrationFormPdf } from "./registrationFormPdf.js";
import { createTeamSessionManager } from "./teamSession.js";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getFeeBreakdown(data = {}) {
  const registrationFeePaise = Number(data.registrationFeePaise);
  const gatewayFeePaise = Number(data.gatewayFeePaise);
  const gstPaise = Number(data.gstPaise);
  const totalPayablePaise = Number(data.totalPayablePaise ?? data.chargeAmountPaise);
  if (
    ![registrationFeePaise, gatewayFeePaise, gstPaise, totalPayablePaise].every(Number.isSafeInteger) ||
    registrationFeePaise < 100 ||
    gatewayFeePaise < 0 ||
    gstPaise < 0 ||
    totalPayablePaise !== registrationFeePaise + gatewayFeePaise + gstPaise
  ) {
    return null;
  }
  return { registrationFeePaise, gatewayFeePaise, gstPaise, totalPayablePaise };
}

function formatRupees(paise) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(paise / 100);
}

function renderStudentFieldControl(studentIndex, field, isLeader) {
  const fieldId = `student-${studentIndex}-${field.id}`;
  const fieldName = `student_${studentIndex}_${field.id}`;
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
          data-student-field="${field.id}"
          data-progress-field="student-${studentIndex}"
        >
          <option value="" disabled selected>${field.placeholder || "Select option"}</option>
          ${(field.options || [])
            .map((opt) => `<option value="${opt}">${opt}</option>`)
            .join("")}
        </select>
      </div>
    `;
  }

  if (field.type === "file") {
    const uploadKey = `${studentIndex}:${field.id}`;
    const triggerLabel = field.buttonLabel || "Choose File";
    const acceptedText = field.acceptedText || "Accepted: JPG, JPEG, PNG, PDF";
    return `
      <div class="portal-field portal-field-full">
        <label for="${fieldId}">${field.label}${reqMark}</label>
        <div class="id-upload-card ${field.previewVariant === "passport" ? "is-passport-card" : ""}" data-upload-card="${uploadKey}">
          <div class="id-upload-controls">
            <input
              id="${fieldId}"
              class="id-file-input"
              name="${fieldName}"
              type="file"
              accept="${field.accept || ".jpg,.jpeg,.png,.pdf"}"
              ${requiredAttr}
              data-student-field="${field.id}"
              data-student-file="${studentIndex}"
              data-field-id="${field.id}"
              data-progress-field="student-${studentIndex}"
            />
            <label for="${fieldId}" class="portal-ghost-btn id-upload-trigger" data-upload-trigger="${uploadKey}">
              ${triggerLabel}
            </label>
            <div class="id-upload-meta">
              <strong class="id-file-name" data-file-name="${uploadKey}">No file selected</strong>
              <span class="id-file-status" data-file-status="${uploadKey}">${acceptedText}</span>
            </div>
            <button
              type="button"
              class="id-clear-btn"
              data-clear-file="${uploadKey}"
              hidden
              aria-label="Remove ${field.label} for Student ${studentIndex}"
            >
              Remove
            </button>
          </div>
          <div class="id-preview-wrap" data-file-preview="${uploadKey}" hidden></div>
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
        data-student-field="${field.id}"
        data-progress-field="student-${studentIndex}"
      />
      ${field.hint ? `<small class="field-hint">${field.hint}</small>` : ""}
    </div>
  `;
}

function renderStudentSectionFields(studentIndex) {
  const isLeader = studentIndex === 1;

  return `
    <div class="student-fields-grid" data-student-slot="${studentIndex}">
      ${STUDENT_FIELD_SCHEMA.map((field) =>
        renderStudentFieldControl(studentIndex, field, isLeader)
      ).join("")}
    </div>
  `;
}

function renderStudentSections() {
  return Array.from({ length: STUDENT_COUNT }, (_, idx) => {
    const num = idx + 1;
    const isLeader = num === 1;
    const code = String(num + 1).padStart(2, "0");
    return `
      <section class="portal-card portal-form-section" id="portal-step-student-${num}" data-step-id="student-${num}">
        <div class="portal-section-head">
          <div>
            <span class="portal-step-code">STEP ${code}</span>
            <h3>${isLeader ? 'Student 1 (Team Leader) <span class="req">*</span>' : `Student ${num} Details`}</h3>
          </div>
          <span class="section-status-pill" data-step-pill="student-${num}">${isLeader ? "Required" : "Optional"}</span>
        </div>
        ${renderStudentSectionFields(num)}
      </section>
    `;
  }).join("");
}

function renderStepperItems() {
  return REGISTRATION_STEPS.map(
    (step, idx) => `
      <button
        type="button"
        class="stepper-item ${idx === 0 ? "is-current" : ""}"
        data-stepper-item="${step.id}"
        data-target="${step.targetSelector}"
      >
        <span class="stepper-node" aria-hidden="true">
          <span class="stepper-num">${step.code}</span>
          <svg class="stepper-check" viewBox="0 0 16 16" fill="none">
            <path d="M3.5 8.5L6.5 11.5L12.5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </span>
        <span class="stepper-text">
          <strong>${step.title}${step.required ? ' <span class="req">*</span>' : ""}</strong>
          <small>${step.subtitle}</small>
        </span>
      </button>
    `
  ).join("");
}

function renderStudentProfileCard(st) {
  const isLeader = st.index === 1;
  if (!st.enrolled) {
    return `
      <div class="dash-student-slot is-empty">
        <span class="portal-step-code">STUDENT 0${st.index}${isLeader ? " · TEAM LEADER" : ""}</span>
        <strong>${isLeader ? "Student 1 (Team Leader)" : `Student ${st.index}`}</strong>
        <p>${escapeHtml(st.status || "Not Registered (Optional)")}</p>
      </div>
    `;
  }

  return `
    <div class="dash-student-slot is-enrolled">
      <span class="portal-step-code">STUDENT 0${st.index} · ${escapeHtml(st.role || "Member").toUpperCase()}</span>
      <strong>${escapeHtml(st.fullName || `Student ${st.index}`)}</strong>
      <dl class="dash-student-meta">
        <div>
          <dt>Grade</dt>
          <dd>${escapeHtml(st.grade || "—")}</dd>
        </div>
        <div>
          <dt>Contact</dt>
          <dd class="mono">${escapeHtml(st.contactNumber || "—")}</dd>
        </div>
        <div>
          <dt>Parent / Guardian</dt>
          <dd>${escapeHtml(st.parentName || "—")}</dd>
        </div>
        <div>
          <dt>Email ID</dt>
          <dd>${escapeHtml(st.emailId || "—")}</dd>
        </div>
        <div>
          <dt>Passport Photo</dt>
          <dd>${
            st.passportPhotoDocument
              ? `${escapeHtml(st.passportPhotoDocument.fileName)} (${
                  st.passportPhotoDocument.storageMode === "local-demo"
                    ? "Local Demo — Not Uploaded"
                    : "Private Storage"
                })`
              : "Not Uploaded"
          }</dd>
        </div>
        <div>
          <dt>School ID</dt>
          <dd>${
            st.schoolIdDocument
              ? `${escapeHtml(st.schoolIdDocument.fileName)} (${
                  st.schoolIdDocument.storageMode === "local-demo"
                    ? "Local Demo — Not Uploaded"
                    : "Private Storage"
                })`
              : "Not Uploaded"
          }</dd>
        </div>
      </dl>
      ${
        st.passportPhotoDocument || st.schoolIdDocument
          ? `
            <div class="dash-student-assets">
              <div
                class="dash-asset-box"
                data-dash-asset="passport"
                data-student-index="${st.index}"
                ${
                  st.passportPhotoDocument?.publicId || st.passportPhotoDocument?.storagePath
                    ? `data-storage-path="${escapeHtml(st.passportPhotoDocument.publicId || st.passportPhotoDocument.storagePath)}"`
                    : ""
                }
                data-file-type="${escapeHtml(st.passportPhotoDocument?.fileType || st.passportPhotoDocument?.contentType || "")}"
                data-file-name="${escapeHtml(st.passportPhotoDocument?.fileName || "")}"
              >
                <span class="dash-asset-label">Passport Photo</span>
                <div class="dash-asset-media">
                  <span class="dash-asset-status">${
                    st.passportPhotoDocument?.publicId || st.passportPhotoDocument?.storagePath
                      ? "Loading private photo..."
                      : "Stored locally"
                  }</span>
                </div>
              </div>
              <div
                class="dash-asset-box"
                data-dash-asset="school-id"
                data-student-index="${st.index}"
                ${
                  st.schoolIdDocument?.publicId || st.schoolIdDocument?.storagePath
                    ? `data-storage-path="${escapeHtml(st.schoolIdDocument.publicId || st.schoolIdDocument.storagePath)}"`
                    : ""
                }
                data-file-type="${escapeHtml(st.schoolIdDocument?.fileType || st.schoolIdDocument?.contentType || "")}"
                data-file-name="${escapeHtml(st.schoolIdDocument?.fileName || "")}"
              >
                <span class="dash-asset-label">School ID</span>
                <div class="dash-asset-media">
                  <span class="dash-asset-status">${
                    st.schoolIdDocument?.publicId || st.schoolIdDocument?.storagePath
                      ? "Loading private ID..."
                      : "Stored locally"
                  }</span>
                </div>
              </div>
            </div>
          `
          : ""
      }
    </div>
  `;
}

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.querySelector("script[data-razorpay-checkout]");
    if (existing) {
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("Unable to load Razorpay checkout.")),
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.dataset.razorpayCheckout = "true";
    script.addEventListener("load", resolve, { once: true });
    script.addEventListener(
      "error",
      () => reject(new Error("Unable to load Razorpay checkout.")),
      { once: true }
    );
    document.head.appendChild(script);
  });
}

function renderDashboardMarkup(dashboard, razorpayTestMode = false) {
  const passId = dashboard.registrationId || "VSH-2026-PENDING";
  const isVerified = Boolean(dashboard.isVerifiedSession);
  const isDemo = Boolean(dashboard.isDemoRecord);
  const fee = getFeeBreakdown(dashboard);
  const statusBadgeClass = isVerified ? "is-verified" : "is-unverified";
  const qrPayload = buildPassVerificationPayload(dashboard);
  const paymentState = dashboard.paymentStatus?.state || "Pending";
  const paymentPaid = paymentState === "Paid";
  const paymentBadgeClass =
    paymentState === "Paid"
      ? "is-paid"
      : paymentState === "Failed"
        ? "is-failed"
        : "unconfirmed";

  return `
    <div class="dashboard-shell">
      <div class="dashboard-banner ${statusBadgeClass}">
        <div class="banner-copy">
          <span class="section-tag">
            ${
              isVerified
                ? `${isDemo ? "DEMO TEAM SESSION" : "VERIFIED TEAM SESSION"} · ${escapeHtml(passId)}`
                : "DASHBOARD STRUCTURE · AUTHENTICATION REQUIRED"
            }
          </span>
          <p>
            ${
              isVerified
                ? isDemo
                  ? `Frontend Demo Mode (localStorage) for ${escapeHtml(dashboard.teamName)}. Showing only this team's local demo records — not stored on a server.`
                  : `Authenticated exclusively for ${escapeHtml(dashboard.teamName)}. Only your team's private records and entry pass are accessible.`
                : "Template preview only. Live team records, payment confirmation, and downloadable entry passes unlock after authentication."
            }
          </p>
        </div>
        <div class="banner-actions">
          ${
            isVerified
              ? `<button type="button" class="portal-ghost-btn" id="dashboard-logout-btn">Logout</button>`
              : `<button type="button" class="portal-ghost-btn" id="dashboard-back-login">← Back to Login</button>`
          }
        </div>
      </div>

      <div class="dashboard-grid">
        <!-- Team Details -->
        <article class="portal-card dashboard-card">
          <span class="portal-step-code">01 / TEAM DETAILS</span>
          <h3>Team Profile</h3>
          <dl class="dash-kv-list">
            <div>
              <dt>Team Name</dt>
              <dd id="dash-team-name">${escapeHtml(dashboard.teamName)}</dd>
            </div>
            <div>
              <dt>Unique Registration ID</dt>
              <dd class="mono" id="dash-reg-id">${escapeHtml(passId)}</dd>
            </div>
            <div>
              <dt>School Name</dt>
              <dd id="dash-school-name">${escapeHtml(dashboard.schoolName || "—")}</dd>
            </div>
            <div>
              <dt>School Board</dt>
              <dd id="dash-school-board">${escapeHtml(dashboard.schoolBoard || "—")}</dd>
            </div>
            <div>
              <dt>Team Leader Email ID</dt>
              <dd id="dash-team-email">${escapeHtml(dashboard.leaderEmail || dashboard.teamLoginEmail || "—")}</dd>
            </div>
          </dl>
          ${
            isVerified && !isDemo && !paymentPaid
              ? `
                <button type="button" class="button-primary payment-pay-btn" id="pay-registration-btn">
                  ${fee ? `Pay ₹${formatRupees(fee.totalPayablePaise)} &amp; Unlock Entry Pass` : "Continue to Payment &amp; Unlock Entry Pass"}
                </button>
                <p class="payment-fee-note" id="payment-fee-note">
                  ${fee
                    ? `₹${formatRupees(fee.registrationFeePaise)} registration fee + ₹${formatRupees(fee.gatewayFeePaise)} gateway charge (incl. ₹${formatRupees(fee.gstPaise)} GST). <strong>₹${formatRupees(fee.totalPayablePaise)} total payable</strong>`
                    : "The registration fee and applicable charges will be shown before checkout."}
                  ${razorpayTestMode ? '<span class="status-badge unconfirmed">Razorpay Test Mode</span>' : ""}
                </p>
              `
              : ""
          }
        </article>

        <!-- Registration Details -->
        <article class="portal-card dashboard-card">
          <span class="portal-step-code">02 / REGISTRATION DETAILS</span>
          <h3>Registration Information</h3>
          <dl class="dash-kv-list">
            <div>
              <dt>Competition / Grade Category</dt>
              <dd><span id="dashboard-competition-title">Vishawayantar - IRC 2026</span> · ${escapeHtml(dashboard.registrationInfo?.competitionCategory || "Pending")}</dd>
            </div>
            <div>
              <dt>Competition Details</dt>
              <dd id="dashboard-competition-description">Competition information will appear here.</dd>
            </div>
            <div>
              <dt>Competition Dates</dt>
              <dd id="dashboard-competition-dates">To be announced</dd>
            </div>
            <div>
              <dt>Registration Status</dt>
              <dd><span class="status-badge pending">${escapeHtml(dashboard.registrationInfo?.status || "Submitted")}</span></dd>
            </div>
            <div>
              <dt>Registration Date</dt>
              <dd>${escapeHtml(dashboard.registrationInfo?.submittedAt || "Pending")}</dd>
            </div>
            <div>
              <dt>Access Scope</dt>
              <dd>${escapeHtml(dashboard.registrationInfo?.portalMode || "Team-Scoped Session")}</dd>
            </div>
          </dl>
        </article>

        <!-- Payment Details -->
        <article class="portal-card dashboard-card">
          <span class="portal-step-code">03 / PAYMENT DETAILS</span>
          <h3>Payment Status</h3>
          <dl class="dash-kv-list">
            <div>
              <dt>Payment Status</dt>
              <dd><span class="status-badge ${paymentBadgeClass}">${escapeHtml(paymentState)}</span></dd>
            </div>
            <div>
              <dt>Payment Amount</dt>
              <dd>${escapeHtml(dashboard.paymentStatus?.amount || "Pending Fee Rule")}</dd>
            </div>
            <div>
              <dt>Fee Breakdown</dt>
              <dd id="payment-fee-breakdown">${
                fee
                  ? `₹${formatRupees(fee.registrationFeePaise)} registration + ₹${formatRupees(fee.gatewayFeePaise)} gateway charge, including ₹${formatRupees(fee.gstPaise)} GST`
                  : "Fee shown before checkout"
              }</dd>
            </div>
            <div>
              <dt>Transaction / Reference ID</dt>
              <dd class="mono">${escapeHtml(dashboard.paymentStatus?.gatewayRef || "Not Available")}</dd>
            </div>
            <div>
              <dt>Payment Date</dt>
              <dd>${escapeHtml(dashboard.paymentStatus?.paymentDate || "Not Available")}</dd>
            </div>
          </dl>
        </article>

        <!-- Professional Digital Entry Pass + PDF Download -->
        <article class="portal-card dashboard-pass-card digital-entry-pass">
          <div class="pass-meta">
            <div class="pass-brand-header">
              <img class="pass-brand-logo" src="${vsLogo}" alt="VS Tech Horizon Logo" />
              <div>
                <span class="portal-step-code">${
                  isDemo
                    ? "VS TECH HORIZON · DEMO ENTRY PASS (LOCAL PREVIEW)"
                    : "VS TECH HORIZON · OFFICIAL ENTRY PASS"
                }</span>
                <h3>International Robotics Championship</h3>
              </div>
            </div>

            <div class="pass-details-grid">
              <div class="pass-detail-item">
                <small>TEAM NAME</small>
                <strong id="pass-team-name">${escapeHtml(dashboard.teamName)}</strong>
              </div>
              <div class="pass-detail-item">
                <small>UNIQUE REGISTRATION ID</small>
                <strong class="mono accent-cyan" id="pass-reg-id">${escapeHtml(passId)}</strong>
              </div>
              <div class="pass-detail-item">
                <small>SCHOOL NAME</small>
                <strong id="pass-school-name">${escapeHtml(dashboard.schoolName || "—")}</strong>
              </div>
              <div class="pass-detail-item">
                <small>REGISTRATION STATUS</small>
                <strong id="pass-reg-status">${escapeHtml(dashboard.registrationInfo?.status || "Submitted")}</strong>
              </div>
            </div>

            <div class="pass-actions-row">
              <button
                type="button"
                class="button-primary pass-download-btn"
                id="download-entry-pass-btn"
                ${isVerified && (isDemo || paymentPaid) ? "" : "disabled"}
              >
                <span>Download Entry Pass (PDF)</span>
                <svg class="icon-arrow" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M8 2.5V10.5M8 10.5L4.5 7M8 10.5L11.5 7M3 13.5H13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </button>
              <button
                type="button"
                class="portal-ghost-btn pass-download-btn"
                id="download-registration-form-btn"
                ${isVerified ? "" : "disabled"}
              >
                <span>Download Full Registration Form</span>
                <svg class="icon-arrow" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M8 2.5V10.5M8 10.5L4.5 7M8 10.5L11.5 7M3 13.5H13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </button>
              <span class="pass-notice">
                ${
                  isVerified
                    ? isDemo || paymentPaid
                      ? "Download your A5 Entry Pass or complete A4 Team Registration Form PDF (authenticated team data only)."
                      : "Complete the payment shown above to unlock your official Entry Pass."
                    : "Sign in as a registered team to download your official Entry Pass and Full Registration Form."
                }
              </span>
            </div>
            <div class="portal-feedback" id="pass-download-feedback" role="status" aria-live="polite" hidden></div>
          </div>

            <div class="pass-qr-box">
            ${renderDigitalPassQR(qrPayload)}
            <span class="qr-caption">${isDemo ? "DEMO VERIFICATION QR" : "TEAM VERIFICATION QR"}</span>
            <small class="qr-id-tag mono">${escapeHtml(passId)}</small>
          </div>
        </article>

        <!-- Student Details (1–4) -->
        <article class="portal-card dashboard-wide-card">
          <div class="portal-section-head">
            <div>
              <span class="portal-step-code">04 / STUDENT DETAILS</span>
              <h3>Team Members (Students 1–4)</h3>
            </div>
            <span class="section-status-pill">${
              dashboard.students.filter((s) => s.enrolled).length
            } Registered</span>
          </div>
          <div class="dash-students-grid">
            ${dashboard.students.map((st) => renderStudentProfileCard(st)).join("")}
          </div>
        </article>

        <!-- Payment History -->
        <article class="portal-card dashboard-wide-card">
          <div class="portal-section-head">
            <div>
              <span class="portal-step-code">05 / PAYMENT HISTORY</span>
              <h3>Transaction Ledger</h3>
            </div>
            <span class="section-status-pill">${dashboard.paymentHistory.length} Records</span>
          </div>
          ${
            dashboard.paymentHistory.length === 0
              ? `<p class="dash-empty-ledger">No confirmed payment transactions recorded yet. Verified gateway receipts will appear here after payment confirmation.</p>`
              : `
                <div class="dash-payment-table-wrap">
                  <table class="dash-payment-table">
                    <thead>
                      <tr>
                        <th>Reference ID</th>
                        <th>Status</th>
                        <th>Amount</th>
                        <th>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${dashboard.paymentHistory
                        .map(
                          (item) => `
                            <tr>
                              <td class="mono">${escapeHtml(item.referenceId)}</td>
                              <td>${escapeHtml(item.status)}</td>
                              <td>${escapeHtml(item.amount)}</td>
                              <td>${escapeHtml(item.date)}</td>
                            </tr>
                          `
                        )
                        .join("")}
                    </tbody>
                  </table>
                </div>
              `
          }
        </article>
      </div>
    </div>
  `;
}

export function initRegistrationPortal({ onClose }) {
  const root = document.querySelector("#registration-portal-root");
  if (!root) return { open: () => {}, close: () => {} };

  const demoMode = isDemoMode();
  const portalBackend = demoMode
    ? createDemoPortalBackend()
    : createFirebasePortalBackend();

  root.innerHTML = `
    <div class="portal-page" id="registration-portal" hidden>
      <div class="portal-backdrop-glow" aria-hidden="true"></div>

      <header class="portal-topbar">
        <div class="portal-topbar-inner">
          <a href="#home" class="brand portal-brand" id="portal-back-brand">
            <img class="brand-logo" src="${vsLogo}" alt="VS Tech Horizon Logo" />
            <span class="brand-name">VS TECH <b>HORIZON</b></span>
          </a>

          <div class="portal-mode-switch" role="tablist" aria-label="Registration Portal Mode">
            <button
              type="button"
              class="portal-mode-btn is-active"
              role="tab"
              aria-selected="true"
              data-portal-tab="register"
            >
              New Registration
            </button>
            <button
              type="button"
              class="portal-mode-btn"
              role="tab"
              aria-selected="false"
              data-portal-tab="login"
            >
              Participant Login
            </button>
          </div>

          <button type="button" class="portal-exit-btn" id="portal-exit-btn">
            <span>← Back to Website</span>
          </button>
        </div>
      </header>

      <div class="portal-container">
        <div class="portal-intro">
          <span class="section-tag">${
            demoMode ? "REGISTRATION PORTAL · FRONTEND DEMO MODE" : "REGISTRATION PORTAL · 2026"
          }</span>
          <h1 id="portal-heading">Team Registration <span class="accent-text">Portal</span></h1>
          <p id="portal-subheading">
            ${
              demoMode
                ? "Frontend Demo Mode active: submissions and logins are saved locally in browser localStorage for preview only (no Firebase or backend server)."
                : "Enroll your robotics team for the International Robotics Championship or sign in to access your participant dashboard."
            }
          </p>
          <div class="portal-competition-banner" id="portal-competition-banner" hidden>
            <div class="portal-competition-banner-meta">
              <span>Selected Competition</span>
              <strong id="portal-competition-name"></strong>
            </div>
            <button type="button" class="portal-competition-clear" id="portal-competition-clear">
              Clear Selection
            </button>
          </div>
        </div>

        <div class="portal-entry-view" id="portal-view-entry">
          <div class="portal-entry-card">
            <div class="portal-entry-copy">
              <span class="portal-entry-kicker">REGISTRATION · IRC 2026</span>
              <h2>Enter the <span class="accent-text">Championship</span></h2>
              <p>
                Register your robotics team, add up to four students, upload the required
                documents, and receive your official team registration details.
              </p>
              <div class="portal-entry-actions">
                <button type="button" class="portal-entry-primary" data-portal-action="register">
                  Start Team Registration
                  <span aria-hidden="true">→</span>
                </button>
                <button type="button" class="portal-entry-secondary" data-portal-action="login">
                  Participant Login
                </button>
              </div>
            </div>

            <div class="portal-entry-steps" aria-label="Registration steps">
              <article>
                <span>01</span>
                <div>
                  <strong>Team Details</strong>
                  <p>Add your team, school, and leader information.</p>
                </div>
              </article>
              <article>
                <span>02</span>
                <div>
                  <strong>Student Profiles</strong>
                  <p>Register one to four participating students.</p>
                </div>
              </article>
              <article>
                <span>03</span>
                <div>
                  <strong>Documents & Submit</strong>
                  <p>Upload documents and complete secure registration.</p>
                </div>
              </article>
            </div>
          </div>
        </div>

        <!-- VIEW 1: NEW REGISTRATION (Default) -->
        <div class="portal-view" id="portal-view-register">
          <div class="registration-workspace">
            <form class="registration-form" id="team-registration-form" novalidate>
              <!-- School Name & Team Name Section -->
              <section class="portal-card portal-form-section is-focused" id="portal-step-team" data-step-id="team">
                <div class="portal-section-head">
                  <div>
                    <span class="portal-step-code">STEP 01</span>
                    <h3>Team Details</h3>
                  </div>
                  <span class="section-status-pill" data-step-pill="team">In Progress</span>
                </div>

                <div class="portal-field-stack">
                  <!-- Mandatory Searchable School Name Dropdown ABOVE Team Name -->
                  <div class="portal-field">
                    <label for="school-search-input">School Name <span class="req">*</span></label>
                    <div class="school-combobox" id="school-combobox">
                      <div class="school-input-wrap">
                        <input
                          id="school-search-input"
                          type="text"
                          role="combobox"
                          aria-autocomplete="list"
                          aria-expanded="false"
                          aria-controls="school-dropdown-list"
                          autocomplete="off"
                          placeholder="Search or select your school"
                          required
                        />
                        <button
                          type="button"
                          class="school-dropdown-toggle"
                          id="school-dropdown-toggle"
                          aria-label="Toggle school list"
                        >
                          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                            <path d="M4 6L8 10L12 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
                          </svg>
                        </button>
                      </div>
                      <div class="school-dropdown-menu" id="school-dropdown-menu" hidden>
                        <ul class="school-dropdown-list" id="school-dropdown-list" role="listbox" aria-label="Available Schools"></ul>
                      </div>
                    </div>
                    <small class="field-hint">Applies to your entire team and all four student profiles.</small>
                  </div>

                  <!-- Dynamic Custom School Name Input when "Other" is selected -->
                  <div class="portal-field school-custom-wrap" id="school-custom-wrap" hidden>
                    <label for="school-custom-input">Enter Your School Name <span class="req">*</span></label>
                    <input
                      id="school-custom-input"
                      name="customSchoolName"
                      type="text"
                      placeholder="Enter Your School Name"
                    />
                  </div>

                  <!-- Mandatory School Board Dropdown BELOW School Name and ABOVE Team Name -->
                  <div class="portal-field">
                    <label for="school-board-select">School Board <span class="req">*</span></label>
                    <select id="school-board-select" name="schoolBoard" required>
                      <option value="" disabled selected>Select School Board</option>
                      ${SCHOOL_BOARD_OPTIONS.map(
                        (board) => `<option value="${board}">${board}</option>`
                      ).join("")}
                    </select>
                  </div>

                  <!-- Dynamic Custom School Board Input when "OTHER" is selected -->
                  <div class="portal-field school-board-custom-wrap" id="school-board-custom-wrap" hidden>
                    <label for="school-board-custom-input">Enter Your School Board <span class="req">*</span></label>
                    <input
                      id="school-board-custom-input"
                      name="customSchoolBoard"
                      type="text"
                      placeholder="Enter Your School Board"
                    />
                  </div>

                  <!-- Team Name (Login Username) + Password Fields -->
                  <div class="portal-field">
                    <label for="team-name">Team Name (Login Username) <span class="req">*</span></label>
                    <input
                      id="team-name"
                      name="teamName"
                      type="text"
                      autocomplete="username"
                      placeholder="Enter your official team name"
                      required
                      data-progress-field="team"
                    />
                    <small class="field-hint">This Team Name will be your team's login username and will appear on your profile and Digital Entry Pass.</small>
                  </div>

                  <div class="portal-field-grid">
                    <div class="portal-field">
                      <label for="team-password">Create Password <span class="req">*</span></label>
                      <div class="password-input-wrap">
                        <input
                          id="team-password"
                          name="teamPassword"
                          type="password"
                          autocomplete="new-password"
                          minlength="8"
                          placeholder="Minimum 8 characters"
                          required
                          data-progress-field="team"
                        />
                        <button
                          type="button"
                          class="password-toggle-btn"
                          data-toggle-password="team-password"
                          aria-label="Show password"
                          aria-pressed="false"
                        >
                          Show
                        </button>
                      </div>
                      <small class="field-hint">Minimum 8 characters. Used for common team login.</small>
                    </div>

                    <div class="portal-field">
                      <label for="team-confirm-password">Confirm Password <span class="req">*</span></label>
                      <div class="password-input-wrap">
                        <input
                          id="team-confirm-password"
                          name="confirmTeamPassword"
                          type="password"
                          autocomplete="new-password"
                          minlength="8"
                          placeholder="Re-enter your password"
                          required
                          data-progress-field="team"
                        />
                        <button
                          type="button"
                          class="password-toggle-btn"
                          data-toggle-password="team-confirm-password"
                          aria-label="Show confirm password"
                          aria-pressed="false"
                        >
                          Show
                        </button>
                      </div>
                      <small class="field-hint">Must match Create Password exactly.</small>
                    </div>
                  </div>
                </div>
              </section>

              <!-- Student 1–4 Details Sections -->
              ${renderStudentSections()}

              <!-- Review & Submit Section -->
              <section class="portal-card portal-form-section portal-submit-card" id="portal-step-submit" data-step-id="submit">
                <div class="portal-section-head">
                  <div>
                    <span class="portal-step-code">STEP 06</span>
                    <h3>Review &amp; Submit</h3>
                  </div>
                  <span class="section-status-pill" data-step-pill="submit">Awaiting Completion</span>
                </div>

                <p class="submit-note">
                  ${
                    demoMode
                      ? "Frontend Demo Mode: Submitting saves your team locally in browser localStorage and generates a Demo Registration ID. Not a real server registration."
                      : "Review your details and click Submit Registration to complete your registration."
                  }
                </p>

                <div class="portal-feedback" id="register-feedback" role="status" aria-live="polite" hidden></div>

                <div class="submit-actions">
                  <button type="submit" class="button-primary portal-submit-btn">
                    <span>Submit Registration</span>
                    <svg class="icon-arrow" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path d="M4 12L12 4M12 4H6M12 4V10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                  </button>
                  <button type="button" class="portal-ghost-btn" data-switch-to="login">
                    Already Registered? Participant Login →
                  </button>
                </div>
              </section>
            </form>

            <!-- Live Vertical Progress Stepper -->
            <aside class="stepper-sidebar" aria-label="Registration Progress">
              <div class="portal-card stepper-panel">
                <div class="stepper-header">
                  <div>
                    <span class="portal-step-code">LIVE PROGRESS</span>
                    <h4>Registration Status</h4>
                  </div>
                  <strong class="stepper-percent" id="stepper-percent">0%</strong>
                </div>

                <div class="stepper-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="stepper-progressbar">
                  <div class="stepper-fill" id="stepper-fill" style="width: 0%;"></div>
                </div>

                <p class="stepper-caption" id="stepper-caption">
                  Complete the sections below. Reaches 100% only after confirmed submission.
                </p>

                <nav class="stepper-list" aria-label="Form Steps">
                  ${renderStepperItems()}
                </nav>
              </div>
            </aside>
          </div>
        </div>

        <!-- VIEW 2: PARTICIPANT LOGIN + DASHBOARD STRUCTURE -->
        <div class="portal-view" id="portal-view-login" hidden>
          <div class="login-layout" id="portal-login-panel">
            <div class="portal-card login-card" id="common-login-card">
              <div class="portal-section-head">
                <div>
                  <span class="portal-step-code">${demoMode ? "FRONTEND DEMO MODE" : "TEAM PORTAL ACCESS"}</span>
                  <h3>Participant Login</h3>
                </div>
                <span class="section-status-pill">${demoMode ? "Demo Mode" : "Team Credentials"}</span>
              </div>

              <p class="login-security-note">
                ${
                  demoMode
                    ? "Demo Mode: Sign in with your Team Name (Username), Password, and Team Registration ID saved in browser localStorage."
                    : "Sign in using your team's <strong>Team Name (Username)</strong>, <strong>Password</strong>, and <strong>Team Registration ID</strong>."
                }
              </p>
              <p class="login-security-note" id="login-email-spam-notice">
                Your Team Name, Email ID and Password have already been sent to your registered email address. If you face any problem while logging in, please check your email inbox once, including your spam folder.
              </p>

              <form class="login-form" id="participant-login-form" novalidate>
                <div class="portal-field">
                  <label for="login-team-name">Team Name (Username) <span class="req">*</span></label>
                  <input
                    id="login-team-name"
                    name="teamName"
                    type="text"
                    autocomplete="username"
                    placeholder="Enter your Team Name"
                    required
                  />
                </div>

                <div class="portal-field">
                  <label for="login-password">Password <span class="req">*</span></label>
                  <div class="password-input-wrap">
                    <input
                      id="login-password"
                      name="password"
                      type="password"
                      autocomplete="current-password"
                      placeholder="Enter your team password"
                      required
                    />
                    <button
                      type="button"
                      class="password-toggle-btn"
                      data-toggle-password="login-password"
                      aria-label="Show password"
                      aria-pressed="false"
                    >
                      Show
                    </button>
                  </div>
                </div>

                <div class="portal-field">
                  <label for="login-reg-id">Team Registration ID <span class="req">*</span></label>
                  <input
                    id="login-reg-id"
                    name="registrationId"
                    type="text"
                    autocomplete="off"
                    placeholder="e.g. A1001, B1001, C1001"
                    required
                  />
                </div>

                <div class="portal-feedback" id="login-feedback" role="status" aria-live="polite" hidden></div>

                <div class="login-actions">
                  <button type="submit" class="button-primary portal-submit-btn">
                    <span>${demoMode ? "Login (Demo Mode)" : "Login to Team Dashboard"}</span>
                    <svg class="icon-arrow" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path d="M4 12L12 4M12 4H6M12 4V10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                  </button>

                  <button type="button" class="portal-ghost-btn" id="forgot-password-btn">
                    Forgot Password?
                  </button>

                  ${
                    demoMode
                      ? `<button type="button" class="portal-ghost-btn" id="preview-dashboard-btn">
                          Inspect Dashboard Structure
                        </button>`
                      : ""
                  }
                </div>
              </form>
            </div>

            <!-- Forgot Password with 6-Digit Email OTP Verification Panel -->
            <div class="portal-card login-card forgot-password-panel" id="forgot-password-panel" hidden>
              <div class="portal-section-head">
                <div>
                  <span class="portal-step-code">PASSWORD RECOVERY · EMAIL OTP</span>
                  <h3>Reset Team Password</h3>
                </div>
                <button type="button" class="portal-ghost-btn" id="fp-back-login-btn">
                  ← Back to Login
                </button>
              </div>

              <p class="login-security-note">
                Enter your registered <strong>Team Leader Email ID</strong> (Student 1) to receive a single-use 6-digit verification OTP via Brevo (expires in 10 minutes).
              </p>

              <div class="fp-step-box">
                <div class="portal-field">
                  <label for="fp-email">Registered Team Leader Email ID <span class="req">*</span></label>
                  <div class="otp-row">
                    <input
                      id="fp-email"
                      name="fpEmail"
                      type="email"
                      autocomplete="email"
                      placeholder="team.leader@example.com"
                      required
                    />
                    <button type="button" class="portal-ghost-btn otp-send-btn" id="fp-send-otp-btn">
                      Send Verification OTP
                    </button>
                  </div>
                </div>

                <div class="portal-field" id="fp-otp-step">
                  <label for="fp-otp">6-Digit Verification OTP <span class="req">*</span></label>
                  <div class="otp-row">
                    <input
                      id="fp-otp"
                      name="fpOtp"
                      type="text"
                      inputmode="numeric"
                      maxlength="6"
                      placeholder="Enter 6-digit OTP"
                    />
                    <button type="button" class="portal-ghost-btn otp-send-btn" id="fp-verify-otp-btn">
                      Verify OTP
                    </button>
                  </div>
                </div>

                <form class="fp-reset-form" id="fp-reset-password-form" hidden novalidate>
                  <div class="portal-field">
                    <label for="fp-new-password">New Password <span class="req">*</span></label>
                    <div class="password-input-wrap">
                      <input
                        id="fp-new-password"
                        name="fpNewPassword"
                        type="password"
                        autocomplete="new-password"
                        minlength="8"
                        placeholder="Minimum 8 characters"
                        required
                      />
                      <button
                        type="button"
                        class="password-toggle-btn"
                        data-toggle-password="fp-new-password"
                        aria-label="Show new password"
                        aria-pressed="false"
                      >
                        Show
                      </button>
                    </div>
                  </div>

                  <div class="portal-field">
                    <label for="fp-confirm-password">Confirm New Password <span class="req">*</span></label>
                    <div class="password-input-wrap">
                      <input
                        id="fp-confirm-password"
                        name="fpConfirmPassword"
                        type="password"
                        autocomplete="new-password"
                        minlength="8"
                        placeholder="Re-enter new password"
                        required
                      />
                      <button
                        type="button"
                        class="password-toggle-btn"
                        data-toggle-password="fp-confirm-password"
                        aria-label="Show confirm new password"
                        aria-pressed="false"
                      >
                        Show
                      </button>
                    </div>
                  </div>

                  <button type="submit" class="button-primary portal-submit-btn" id="fp-reset-submit-btn">
                    <span>Update Team Password</span>
                    <svg class="icon-arrow" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path d="M4 12L12 4M12 4H6M12 4V10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                  </button>
                </form>

                <div class="portal-feedback" id="fp-feedback" role="status" aria-live="polite" hidden></div>

                <div class="fp-spark-fallback" id="fp-spark-fallback" hidden>
                  <p class="field-hint">
                    Custom 6-digit OTP email delivery is unavailable on the Firebase Spark Free plan without a deployed backend email provider. To reset your password immediately without paid billing, you can use Firebase Auth's built-in reset link:
                  </p>
                  <button type="button" class="portal-ghost-btn" id="fp-firebase-link-btn">
                    Send Standard Firebase Reset Link
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div id="portal-dashboard-mount" hidden></div>
        </div>
      </div>
    </div>
  `;

  const portalPage = root.querySelector("#registration-portal");
  const modeButtons = root.querySelectorAll("[data-portal-tab]");
  const viewRegister = root.querySelector("#portal-view-register");
  const viewEntry = root.querySelector("#portal-view-entry");
  const viewLogin = root.querySelector("#portal-view-login");
  const portalHeading = root.querySelector("#portal-heading");
  const portalSubheading = root.querySelector("#portal-subheading");

  const form = root.querySelector("#team-registration-form");
  const registerFeedback = root.querySelector("#register-feedback");
  const stepperPercent = root.querySelector("#stepper-percent");
  const stepperFill = root.querySelector("#stepper-fill");
  const stepperBar = root.querySelector("#stepper-progressbar");
  const stepperCaption = root.querySelector("#stepper-caption");

  // Searchable School Name dropdown state & elements
  const schoolCombobox = root.querySelector("#school-combobox");
  const schoolSearchInput = root.querySelector("#school-search-input");
  const schoolDropdownToggle = root.querySelector("#school-dropdown-toggle");
  const schoolDropdownMenu = root.querySelector("#school-dropdown-menu");
  const schoolDropdownList = root.querySelector("#school-dropdown-list");
  const schoolCustomWrap = root.querySelector("#school-custom-wrap");
  const schoolCustomInput = root.querySelector("#school-custom-input");
  const schoolBoardSelect = root.querySelector("#school-board-select");
  const schoolBoardCustomWrap = root.querySelector("#school-board-custom-wrap");
  const schoolBoardCustomInput = root.querySelector("#school-board-custom-input");

  let availableSchools = getAvailableSchools();
  let selectedSchoolValue = "";
  let isSchoolMenuOpen = false;

  function getResolvedSchoolName() {
    if (selectedSchoolValue === SCHOOL_OTHER_VALUE) {
      return schoolCustomInput?.value.trim() || "";
    }
    return selectedSchoolValue.trim();
  }

  function getResolvedSchoolBoard() {
    const selectedBoard = schoolBoardSelect?.value || "";
    if (selectedBoard === "OTHER") {
      return schoolBoardCustomInput?.value.trim() || "";
    }
    return selectedBoard;
  }

  schoolBoardSelect?.addEventListener("change", () => {
    const isOtherBoard = schoolBoardSelect.value === "OTHER";
    if (schoolBoardCustomWrap) schoolBoardCustomWrap.hidden = !isOtherBoard;
    if (schoolBoardCustomInput) {
      schoolBoardCustomInput.required = isOtherBoard;
      if (isOtherBoard) {
        schoolBoardCustomInput.focus();
      } else {
        schoolBoardCustomInput.value = "";
      }
    }
    isSubmitted = false;
    clearFeedback(registerFeedback);
    evaluateStepCompletion();
  });

  function renderSchoolOptions(filterText = "") {
    if (!schoolDropdownList) return;
    const query = filterText.trim().toLowerCase();
    const filtered = availableSchools.filter((name) => name.toLowerCase().includes(query));

    const itemsMarkup = filtered
      .map((name) => {
        const isSelected = selectedSchoolValue === name;
        return `
          <li role="option" aria-selected="${isSelected}">
            <button
              type="button"
              class="school-option ${isSelected ? "is-selected" : ""}"
              data-school-option="${name.replace(/"/g, "&quot;")}"
            >
              <span>${name}</span>
            </button>
          </li>
        `;
      })
      .join("");

    const emptyNotice =
      availableSchools.length === 0
        ? `<li class="school-empty-note">No schools configured yet. Select Other below to enter your school name.</li>`
        : filtered.length === 0
          ? `<li class="school-empty-note">No matching school found. Select Other below to enter manually.</li>`
          : "";

    const isOtherSelected = selectedSchoolValue === SCHOOL_OTHER_VALUE;
    const otherMarkup = `
      <li role="option" aria-selected="${isOtherSelected}" class="school-other-row">
        <button
          type="button"
          class="school-option is-other ${isOtherSelected ? "is-selected" : ""}"
          data-school-option="${SCHOOL_OTHER_VALUE}"
        >
          <span>Other</span>
          <small>Enter manually</small>
        </button>
      </li>
    `;

    schoolDropdownList.innerHTML = `${itemsMarkup}${emptyNotice}${otherMarkup}`;
  }

  function openSchoolMenu(showAll = false) {
    if (!schoolDropdownMenu || !schoolSearchInput) return;
    renderSchoolOptions(showAll ? "" : schoolSearchInput.value);
    schoolDropdownMenu.hidden = false;
    isSchoolMenuOpen = true;
    schoolSearchInput.setAttribute("aria-expanded", "true");
  }

  function closeSchoolMenu() {
    if (!schoolDropdownMenu || !schoolSearchInput) return;
    schoolDropdownMenu.hidden = true;
    isSchoolMenuOpen = false;
    schoolSearchInput.setAttribute("aria-expanded", "false");
  }

  function selectSchool(value) {
    selectedSchoolValue = value;
    isSubmitted = false;
    clearFeedback(registerFeedback);

    if (value === SCHOOL_OTHER_VALUE) {
      if (schoolSearchInput) schoolSearchInput.value = "Other";
      if (schoolCustomWrap) schoolCustomWrap.hidden = false;
      if (schoolCustomInput) {
        schoolCustomInput.required = true;
        schoolCustomInput.focus();
      }
    } else {
      if (schoolSearchInput) schoolSearchInput.value = value;
      if (schoolCustomWrap) schoolCustomWrap.hidden = true;
      if (schoolCustomInput) {
        schoolCustomInput.required = false;
        schoolCustomInput.value = "";
      }
    }

    closeSchoolMenu();
    evaluateStepCompletion();
  }

  schoolSearchInput?.addEventListener("focus", () => {
    const matchesCurrent =
      selectedSchoolValue === SCHOOL_OTHER_VALUE ||
      (selectedSchoolValue && schoolSearchInput.value === selectedSchoolValue);
    openSchoolMenu(Boolean(matchesCurrent));
  });

  schoolSearchInput?.addEventListener("input", () => {
    if (
      selectedSchoolValue &&
      schoolSearchInput.value !== selectedSchoolValue &&
      !(selectedSchoolValue === SCHOOL_OTHER_VALUE && schoolSearchInput.value === "Other")
    ) {
      selectedSchoolValue = "";
      if (schoolCustomWrap) schoolCustomWrap.hidden = true;
      if (schoolCustomInput) schoolCustomInput.required = false;
    }
    openSchoolMenu(false);
    evaluateStepCompletion();
  });

  schoolSearchInput?.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeSchoolMenu();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isSchoolMenuOpen) openSchoolMenu(true);
      const firstBtn = schoolDropdownList?.querySelector(".school-option");
      firstBtn?.focus();
    }
  });

  schoolDropdownToggle?.addEventListener("click", () => {
    if (isSchoolMenuOpen) {
      closeSchoolMenu();
    } else {
      openSchoolMenu(true);
      schoolSearchInput?.focus();
    }
  });

  schoolDropdownList?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-school-option]");
    if (!btn) return;
    selectSchool(btn.dataset.schoolOption);
  });

  schoolDropdownList?.addEventListener("keydown", (e) => {
    const options = Array.from(schoolDropdownList.querySelectorAll(".school-option"));
    const idx = options.indexOf(document.activeElement);
    if (e.key === "ArrowDown" && idx >= 0 && idx < options.length - 1) {
      e.preventDefault();
      options[idx + 1].focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (idx > 0) options[idx - 1].focus();
      else schoolSearchInput?.focus();
    } else if (e.key === "Escape") {
      closeSchoolMenu();
      schoolSearchInput?.focus();
    }
  });

  document.addEventListener("click", (e) => {
    if (isSchoolMenuOpen && schoolCombobox && !schoolCombobox.contains(e.target)) {
      closeSchoolMenu();
    }
  });

  const loginPanel = root.querySelector("#portal-login-panel");
  const commonLoginCard = root.querySelector("#common-login-card");
  const forgotPasswordPanel = root.querySelector("#forgot-password-panel");
  const dashboardMount = root.querySelector("#portal-dashboard-mount");
  const loginForm = root.querySelector("#participant-login-form");
  const loginFeedback = root.querySelector("#login-feedback");
  const forgotPasswordBtn = root.querySelector("#forgot-password-btn");
  const fpBackLoginBtn = root.querySelector("#fp-back-login-btn");
  const fpEmailInput = root.querySelector("#fp-email");
  const fpOtpInput = root.querySelector("#fp-otp");
  const fpSendOtpBtn = root.querySelector("#fp-send-otp-btn");
  const fpVerifyOtpBtn = root.querySelector("#fp-verify-otp-btn");
  const fpResetForm = root.querySelector("#fp-reset-password-form");
  const fpNewPasswordInput = root.querySelector("#fp-new-password");
  const fpConfirmPasswordInput = root.querySelector("#fp-confirm-password");
  const fpFeedback = root.querySelector("#fp-feedback");
  const fpSparkFallback = root.querySelector("#fp-spark-fallback");
  const fpFirebaseLinkBtn = root.querySelector("#fp-firebase-link-btn");
  const previewDashboardBtn = root.querySelector("#preview-dashboard-btn");

  const sessionManager = createTeamSessionManager(portalBackend);
  let redirectTimerId = null;
  let otpCooldownIntervalId = null;
  let verifiedResetToken = "";
  let verifiedResetEmail = "";
  let dashboardRenderToken = 0;
  const dashboardObjectUrls = [];

  function cancelPendingRedirect() {
    if (redirectTimerId) {
      clearTimeout(redirectTimerId);
      redirectTimerId = null;
    }
  }

  function revokeDashboardObjectUrls() {
    while (dashboardObjectUrls.length) {
      const url = dashboardObjectUrls.pop();
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore already-revoked object URLs.
      }
    }
  }

  function startOtpCooldown(seconds = 60) {
    if (!fpSendOtpBtn) return;
    if (otpCooldownIntervalId) {
      clearInterval(otpCooldownIntervalId);
      otpCooldownIntervalId = null;
    }
    let remaining = Math.max(1, Number(seconds) || 60);
    fpSendOtpBtn.disabled = true;
    fpSendOtpBtn.textContent = `Resend in ${remaining}s`;

    otpCooldownIntervalId = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(otpCooldownIntervalId);
        otpCooldownIntervalId = null;
        fpSendOtpBtn.disabled = false;
        fpSendOtpBtn.textContent = "Send Verification OTP";
      } else {
        fpSendOtpBtn.textContent = `Resend in ${remaining}s`;
      }
    }, 1000);
  }

  function openForgotPasswordView(prefillEmail = "") {
    verifiedResetToken = "";
    verifiedResetEmail = "";
    if (fpResetForm) {
      fpResetForm.reset();
      fpResetForm.hidden = true;
    }
    if (fpOtpInput) fpOtpInput.value = "";
    if (fpSparkFallback) fpSparkFallback.hidden = true;
    clearFeedback(fpFeedback);
    if (fpEmailInput && prefillEmail) fpEmailInput.value = prefillEmail;
    if (commonLoginCard) commonLoginCard.hidden = true;
    if (forgotPasswordPanel) forgotPasswordPanel.hidden = false;
    fpEmailInput?.focus({ preventScroll: true });
  }

  function closeForgotPasswordView() {
    verifiedResetToken = "";
    verifiedResetEmail = "";
    if (fpResetForm) {
      fpResetForm.reset();
      fpResetForm.hidden = true;
    }
    if (fpSparkFallback) fpSparkFallback.hidden = true;
    clearFeedback(fpFeedback);
    if (forgotPasswordPanel) forgotPasswordPanel.hidden = true;
    if (commonLoginCard) commonLoginCard.hidden = false;
  }

  function clearDashboardView() {
    dashboardRenderToken += 1;
    revokeDashboardObjectUrls();
    if (dashboardMount) {
      dashboardMount.innerHTML = "";
      dashboardMount.hidden = true;
    }
    if (loginPanel) loginPanel.hidden = false;
  }

  async function populateDashboardPrivateAssets(teamRecord, renderToken) {
    if (!dashboardMount || !teamRecord?.isVerifiedSession) return;
    const assetBoxes = dashboardMount.querySelectorAll("[data-dash-asset]");

    for (const box of assetBoxes) {
      if (renderToken !== dashboardRenderToken) return;
      const kind = box.dataset.dashAsset;
      const studentIndex = Number(box.dataset.studentIndex);
      const storagePath = box.dataset.storagePath || "";
      const studentMatch = (teamRecord.students || []).find((s) => s.index === studentIndex);
      const docMeta =
        kind === "passport"
          ? studentMatch?.passportPhotoDocument
          : studentMatch?.schoolIdDocument;
      const fileType = (
        box.dataset.fileType ||
        docMeta?.fileType ||
        docMeta?.contentType ||
        ""
      ).toLowerCase();
      const fileName = box.dataset.fileName || docMeta?.fileName || "Document";
      const mediaEl = box.querySelector(".dash-asset-media");
      if (!mediaEl) continue;

      let assetUrl = docMeta?.previewDataUrl || "";
      const assetKey = docMeta?.publicId || docMeta?.storagePath || storagePath;
      if (
        !assetUrl &&
        assetKey &&
        typeof portalBackend.loadPrivateStudentAssetUrl === "function"
      ) {
        try {
          assetUrl = (await portalBackend.loadPrivateStudentAssetUrl(assetKey)) || "";
          if (assetUrl && assetUrl.startsWith("blob:")) {
            dashboardObjectUrls.push(assetUrl);
          }
        } catch {
          if (renderToken !== dashboardRenderToken) return;
          mediaEl.innerHTML = `<span class="dash-asset-status">Unable to load private document.</span>`;
          continue;
        }
      }

      if (renderToken !== dashboardRenderToken) return;

      if (!assetUrl) {
        mediaEl.innerHTML = `<span class="dash-asset-status">Uploaded metadata verified (${escapeHtml(fileName)})</span>`;
        continue;
      }

      if (fileType === "application/pdf") {
        mediaEl.innerHTML = `
          <a
            class="dash-pdf-link"
            href="${assetUrl}"
            target="_blank"
            rel="noopener noreferrer"
          >
            View Private PDF (${escapeHtml(fileName)})
          </a>
        `;
      } else {
        const cls = kind === "passport" ? "dash-asset-thumb is-passport" : "dash-asset-thumb";
        mediaEl.innerHTML = `<img class="${cls}" src="${assetUrl}" alt="Student ${studentIndex} ${escapeHtml(kind)}" />`;
      }
    }
  }

  function renderActiveDashboard(teamRecord) {
    if (!dashboardMount || !loginPanel) return;

    dashboardRenderToken += 1;
    const currentRenderToken = dashboardRenderToken;
    revokeDashboardObjectUrls();

    dashboardMount.innerHTML = renderDashboardMarkup(teamRecord, portalBackend.razorpayTestMode);
    dashboardMount.hidden = false;
    loginPanel.hidden = true;

    populateDashboardPrivateAssets(teamRecord, currentRenderToken);

    const logoutBtn = dashboardMount.querySelector("#dashboard-logout-btn");
    const backLoginBtn = dashboardMount.querySelector("#dashboard-back-login");
    const downloadPassBtn = dashboardMount.querySelector("#download-entry-pass-btn");
    const downloadFullFormBtn = dashboardMount.querySelector("#download-registration-form-btn");
    const payRegistrationBtn = dashboardMount.querySelector("#pay-registration-btn");
    const passFeedback = dashboardMount.querySelector("#pass-download-feedback");
    const lockedFee = getFeeBreakdown(teamRecord);
    let payableAmountPaise = lockedFee?.totalPayablePaise || 0;
    const getPayButtonLabel = () =>
      payableAmountPaise > 0
        ? `Pay ₹${formatRupees(payableAmountPaise)} & Unlock Entry Pass`
        : "Continue to Payment & Unlock Entry Pass";
    const updatePaymentFeeDisplay = (fee) => {
      payableAmountPaise = fee.totalPayablePaise;
      if (payRegistrationBtn) {
        payRegistrationBtn.textContent = getPayButtonLabel();
      }
      const feeNote = dashboardMount.querySelector("#payment-fee-note");
      if (feeNote) {
        feeNote.innerHTML =
          `₹${formatRupees(fee.registrationFeePaise)} registration fee + ₹${formatRupees(fee.gatewayFeePaise)} gateway charge` +
          ` (incl. ₹${formatRupees(fee.gstPaise)} GST). <strong>₹${formatRupees(fee.totalPayablePaise)} total payable</strong>` +
          `${portalBackend.razorpayTestMode ? ' <span class="status-badge unconfirmed">Razorpay Test Mode</span>' : ""}`;
      }
      const feeBreakdown = dashboardMount.querySelector("#payment-fee-breakdown");
      if (feeBreakdown) {
        feeBreakdown.textContent =
          `₹${formatRupees(fee.registrationFeePaise)} registration + ₹${formatRupees(fee.gatewayFeePaise)} gateway charge, including ₹${formatRupees(fee.gstPaise)} GST`;
      }
    };

    if (payRegistrationBtn && typeof portalBackend.fetchPublicPortalStatus === "function") {
      if (lockedFee) updatePaymentFeeDisplay(lockedFee);
      portalBackend.fetchPublicPortalStatus().then((settings) => {
        if (currentRenderToken !== dashboardRenderToken || !settings?.ok) return;
        const fee = lockedFee || getFeeBreakdown(settings);
        if (!fee) {
          throw new Error("The current registration fee settings are invalid.");
        }
        updatePaymentFeeDisplay(fee);
        const formatDate = (value) => {
          const date = value ? new Date(value) : null;
          return date && !Number.isNaN(date.getTime())
            ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date)
            : "";
        };
        const competitionTitle = dashboardMount.querySelector("#dashboard-competition-title");
        const competitionDescription = dashboardMount.querySelector("#dashboard-competition-description");
        const competitionDates = dashboardMount.querySelector("#dashboard-competition-dates");
        if (competitionTitle && settings.competitionTitle) {
          competitionTitle.textContent = settings.competitionTitle;
        }
        if (competitionDescription) {
          competitionDescription.textContent = settings.competitionDescription || "Competition information will appear here.";
        }
        if (competitionDates) {
          const start = formatDate(settings.competitionStartsAtIso);
          const end = formatDate(settings.competitionEndsAtIso);
          competitionDates.textContent = start && end ? `${start} – ${end}` : start || end || "To be announced";
        }
      }).catch((error) => {
        if (currentRenderToken === dashboardRenderToken) {
          showFeedback(passFeedback, "warning", error?.message || "Unable to load current payment amount.");
        }
      });
    }

    logoutBtn?.addEventListener("click", async () => {
      await sessionManager.logout();
      loginForm?.reset();
      clearFeedback(loginFeedback);
      clearDashboardView();
    });

    backLoginBtn?.addEventListener("click", () => {
      clearDashboardView();
    });

    payRegistrationBtn?.addEventListener("click", async () => {
      const currentTeam = sessionManager.getActiveTeam();
      if (!currentTeam || !currentTeam.isVerifiedSession) {
        showFeedback(passFeedback, "warning", "Please log in before making a payment.");
        return;
      }
      if (!portalBackend.razorpayKeyId) {
        showFeedback(
          passFeedback,
          "warning",
          "Razorpay checkout is not configured yet. Please contact support."
        );
        return;
      }

      payRegistrationBtn.disabled = true;
      payRegistrationBtn.textContent = "Preparing secure payment...";
      try {
        const order = await portalBackend.createRazorpayPaymentOrder();
        if (!order?.ok || !order.orderId) {
          throw new Error(order?.message || "Unable to start payment.");
        }
        if (!Number.isSafeInteger(Number(order.amountPaise)) || Number(order.amountPaise) < 100) {
          throw new Error("Payment order returned an invalid amount.");
        }
        payableAmountPaise = Number(order.amountPaise);
        payRegistrationBtn.textContent = getPayButtonLabel();

        await loadRazorpayCheckout();
        const checkout = new window.Razorpay({
          key: portalBackend.razorpayKeyId,
          amount: order.amountPaise,
          currency: order.currency,
          name: "VS Tech Horizon",
          description: `IRC 2026 Registration - ${order.registrationId}`,
          order_id: order.orderId,
          prefill: {
            name: currentTeam.teamName,
            email: currentTeam.teamLoginEmail || currentTeam.leaderEmail || ""
          },
          theme: {
            color: "#00f0ff"
          },
          handler: async (paymentResponse) => {
            try {
              const verified = await portalBackend.verifyRazorpayPayment(paymentResponse);
              if (!verified?.ok || verified.paymentStatus !== "Paid") {
                throw new Error(verified?.message || "Payment verification failed.");
              }
              const refreshed = await sessionManager.refreshCurrentTeam();
              if (refreshed?.ok) {
                renderActiveDashboard(refreshed.team);
              }
              showFeedback(
                passFeedback,
                "success",
                "Payment verified. Your official Entry Pass is now unlocked."
              );
            } catch (error) {
              showFeedback(
                passFeedback,
                "warning",
                error?.message || "Payment verification failed. Please contact support."
              );
            }
          },
          modal: {
            ondismiss: () => {
              payRegistrationBtn.disabled = false;
              payRegistrationBtn.textContent = getPayButtonLabel();
            }
          }
        });
        checkout.on("payment.failed", async (response) => {
          const reason = response?.error?.description || "Payment failed";
          try {
            await portalBackend.markRazorpayPaymentFailed({
              orderId: order.orderId,
              paymentId: response?.error?.metadata?.payment_id,
              reason
            });
          } catch {
            // Razorpay failure remains visible to the participant; webhook reconciliation can retry.
          }
          showFeedback(passFeedback, "warning", `${reason}. Please try again.`);
          payRegistrationBtn.disabled = false;
          payRegistrationBtn.textContent = getPayButtonLabel();
        });
        checkout.open();
      } catch (error) {
        showFeedback(
          passFeedback,
          "warning",
          error?.message || "Unable to start payment. Please try again."
        );
        payRegistrationBtn.disabled = false;
        payRegistrationBtn.textContent = getPayButtonLabel();
      }
    });

    downloadPassBtn?.addEventListener("click", async () => {
      const currentTeam = sessionManager.getActiveTeam();
      if (!currentTeam || !currentTeam.isVerifiedSession) {
        showFeedback(
          passFeedback,
          "warning",
          "Authenticated team session required to download the PDF entry pass."
        );
        return;
      }
      if (!currentTeam.isDemoRecord && currentTeam.paymentStatus?.state !== "Paid") {
        showFeedback(
          passFeedback,
          "warning",
          "Complete the payment shown above to unlock the official Entry Pass."
        );
        return;
      }

      downloadPassBtn.disabled = true;
      try {
        const res = await downloadEntryPassPdf(currentTeam, vsLogo);
        showFeedback(passFeedback, "success", `Downloaded ${res.filename}`);
      } catch {
        showFeedback(
          passFeedback,
          "warning",
          "Unable to generate PDF entry pass. Please try again."
        );
      } finally {
        downloadPassBtn.disabled = false;
      }
    });

    downloadFullFormBtn?.addEventListener("click", async () => {
      const currentTeam = sessionManager.getActiveTeam();
      if (!currentTeam || !currentTeam.isVerifiedSession) {
        showFeedback(
          passFeedback,
          "warning",
          "Authenticated team session required to download your Full Registration Form."
        );
        return;
      }

      downloadFullFormBtn.disabled = true;
      showFeedback(passFeedback, "info", "Generating Full Registration Form PDF...");
      const tempBlobUrls = [];

      try {
        let latestTeam = currentTeam;
        if (typeof portalBackend.fetchParticipantDashboard === "function") {
          const fresh = await portalBackend.fetchParticipantDashboard(currentTeam.registrationId);
          const freshTeam = fresh?.team || fresh?.data;
          if (fresh?.ok && freshTeam?.registrationId === currentTeam.registrationId) {
            latestTeam = freshTeam;
          }
        }

        const res = await downloadRegistrationFormPdf(latestTeam, {
          logoSrc: vsLogo,
          assetLoader: async (storagePath) => {
            if (typeof portalBackend.loadPrivateStudentAssetUrl !== "function") return "";
            const url = await portalBackend.loadPrivateStudentAssetUrl(storagePath);
            if (url && url.startsWith("blob:")) {
              tempBlobUrls.push(url);
            }
            return url;
          }
        });

        showFeedback(passFeedback, "success", `Downloaded ${res.filename}`);
      } catch {
        showFeedback(
          passFeedback,
          "warning",
          "Unable to generate Full Registration Form PDF. Please try again."
        );
      } finally {
        for (const blobUrl of tempBlobUrls) {
          try {
            URL.revokeObjectURL(blobUrl);
          } catch {
            // Ignore cleanup errors.
          }
        }
        downloadFullFormBtn.disabled = false;
      }
    });

    if (!prefersReducedMotion()) {
      gsap.fromTo(
        dashboardMount,
        { y: 18, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.45, ease: "power3.out" }
      );
    }
  }

  let activeTab = "register";
  let currentStepId = "team";
  let isSubmitted = false;
  let isSubmitting = false;
  let duplicateTeamNameBlocked = "";

  function normalizeTeamNameClient(value = "") {
    return String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
  }

  async function verifyTeamNameUnique(rawName) {
    const norm = normalizeTeamNameClient(rawName);
    if (!norm || norm.length < 2) {
      duplicateTeamNameBlocked = "";
      return { ok: true, available: true };
    }
    if (typeof portalBackend.checkTeamNameAvailability !== "function") {
      return { ok: true, available: true };
    }
    const check = await portalBackend.checkTeamNameAvailability(rawName);
    const currentNorm = normalizeTeamNameClient(root.querySelector("#team-name")?.value || "");
    if (currentNorm !== norm) {
      return { ok: true, available: true };
    }
    if (check.ok && check.available === false) {
      duplicateTeamNameBlocked = norm;
      showFeedback(registerFeedback, "warning", check.message || DUPLICATE_TEAM_NAME_MESSAGE);
      evaluateStepCompletion();
      return { ok: false, available: false, message: check.message || DUPLICATE_TEAM_NAME_MESSAGE };
    }
    duplicateTeamNameBlocked = "";
    return { ok: true, available: true };
  }

  root.querySelector("#team-name")?.addEventListener("blur", () => {
    const val = root.querySelector("#team-name")?.value || "";
    if (normalizeTeamNameClient(val).length >= 2) {
      verifyTeamNameUnique(val);
    }
  });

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

  const selectedFiles = new Map();
  const previewObjectUrls = new Map();

  function isValidPhone(value) {
    const cleaned = value.trim();
    if (!/^[+\d][\d\s()-]{8,19}$/.test(cleaned)) return false;
    const digits = cleaned.replace(/\D/g, "");
    return digits.length >= 10 && digits.length <= 15;
  }

  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
  }

  function clearStudentFile(studentIndex, fieldId) {
    const field = STUDENT_FIELD_SCHEMA.find((f) => f.id === fieldId);
    const uploadKey = `${studentIndex}:${fieldId}`;
    const fileInput = root.querySelector(`#student-${studentIndex}-${fieldId}`);
    const triggerEl = root.querySelector(`[data-upload-trigger="${uploadKey}"]`);
    const nameEl = root.querySelector(`[data-file-name="${uploadKey}"]`);
    const statusEl = root.querySelector(`[data-file-status="${uploadKey}"]`);
    const previewEl = root.querySelector(`[data-file-preview="${uploadKey}"]`);
    const clearBtn = root.querySelector(`[data-clear-file="${uploadKey}"]`);
    const cardEl = root.querySelector(`[data-upload-card="${uploadKey}"]`);

    const prevUrl = previewObjectUrls.get(uploadKey);
    if (prevUrl) {
      URL.revokeObjectURL(prevUrl);
      previewObjectUrls.delete(uploadKey);
    }

    selectedFiles.delete(uploadKey);
    if (fileInput) fileInput.value = "";
    if (triggerEl && field?.buttonLabel) triggerEl.textContent = field.buttonLabel;
    if (nameEl) nameEl.textContent = "No file selected";
    if (statusEl) {
      statusEl.textContent = field?.acceptedText || "Accepted: JPG, JPEG, PNG, PDF";
      statusEl.className = "id-file-status";
    }
    if (previewEl) {
      previewEl.hidden = true;
      previewEl.innerHTML = "";
    }
    if (clearBtn) clearBtn.hidden = true;
    cardEl?.classList.remove("has-file", "has-error");
  }

  function handleStudentFileChange(studentIndex, fieldId, file) {
    const field = STUDENT_FIELD_SCHEMA.find((f) => f.id === fieldId);
    if (!field) return;

    const uploadKey = `${studentIndex}:${fieldId}`;
    const triggerEl = root.querySelector(`[data-upload-trigger="${uploadKey}"]`);
    const nameEl = root.querySelector(`[data-file-name="${uploadKey}"]`);
    const statusEl = root.querySelector(`[data-file-status="${uploadKey}"]`);
    const previewEl = root.querySelector(`[data-file-preview="${uploadKey}"]`);
    const clearBtn = root.querySelector(`[data-clear-file="${uploadKey}"]`);
    const cardEl = root.querySelector(`[data-upload-card="${uploadKey}"]`);

    if (!file) {
      clearStudentFile(studentIndex, fieldId);
      evaluateStepCompletion();
      return;
    }

    const validation = validateStudentFile(file, field);
    if (!validation.ok) {
      clearStudentFile(studentIndex, fieldId);
      if (statusEl) {
        statusEl.textContent = validation.message;
        statusEl.className = "id-file-status is-error";
      }
      cardEl?.classList.add("has-error");
      showFeedback(
        registerFeedback,
        "warning",
        `Student ${studentIndex} ${field.label}: ${validation.message}`
      );
      evaluateStepCompletion();
      return;
    }

    const prevUrl = previewObjectUrls.get(uploadKey);
    if (prevUrl) URL.revokeObjectURL(prevUrl);

    selectedFiles.set(uploadKey, file);
    cardEl?.classList.remove("has-error");
    cardEl?.classList.add("has-file");

    if (triggerEl && field.changeButtonLabel) {
      triggerEl.textContent = field.changeButtonLabel;
    }

    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    if (nameEl) nameEl.textContent = file.name;
    if (statusEl) {
      statusEl.textContent = demoMode
        ? `Selected (${sizeKb} KB) — Ready for local demo`
        : `Selected (${sizeKb} KB) — Ready for private upload`;
      statusEl.className = "id-file-status is-ready";
    }
    if (clearBtn) clearBtn.hidden = false;

    if (previewEl) {
      const isImage =
        file.type.startsWith("image/") || /\.(jpg|jpeg|png)$/i.test(file.name);
      if (isImage) {
        const objectUrl = URL.createObjectURL(file);
        previewObjectUrls.set(uploadKey, objectUrl);
        const previewClass =
          field.previewVariant === "passport" ? "passport-preview-img" : "id-preview-img";
        previewEl.innerHTML = `
          <img class="${previewClass}" src="${objectUrl}" alt="Student ${studentIndex} ${escapeHtml(field.label)} Preview" />
        `;
      } else {
        previewEl.innerHTML = `
          <div class="id-pdf-badge">
            <span class="portal-step-code">PDF DOCUMENT</span>
            <span>${escapeHtml(file.name)}</span>
          </div>
        `;
      }
      previewEl.hidden = false;
    }

    clearFeedback(registerFeedback);
    evaluateStepCompletion();
  }

  root.querySelectorAll("[data-student-file]").forEach((input) => {
    input.addEventListener("change", () => {
      const idx = Number(input.dataset.studentFile);
      const fieldId = input.dataset.fieldId;
      handleStudentFileChange(idx, fieldId, input.files?.[0] || null);
    });
  });

  root.querySelectorAll("[data-clear-file]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [idxStr, fieldId] = (btn.dataset.clearFile || "").split(":");
      const idx = Number(idxStr);
      if (idx && fieldId) {
        clearStudentFile(idx, fieldId);
        evaluateStepCompletion();
      }
    });
  });

  function inspectStudentSection(studentIndex) {
    const values = {};
    let filledCount = 0;
    let validCount = 0;
    let firstInvalidField = null;
    let firstInvalidMessage = "";

    for (const field of STUDENT_FIELD_SCHEMA) {
      const el = root.querySelector(`#student-${studentIndex}-${field.id}`);
      if (field.type === "file") {
        const uploadKey = `${studentIndex}:${field.id}`;
        const file = selectedFiles.get(uploadKey) || el?.files?.[0] || null;
        values[field.id] = file
          ? { name: file.name, type: file.type, size: file.size, file }
          : null;
        if (file) {
          filledCount += 1;
          const validation = validateStudentFile(file, field);
          if (validation.ok) {
            validCount += 1;
          } else if (!firstInvalidField) {
            firstInvalidField = el;
            firstInvalidMessage = `Student ${studentIndex}: ${field.label} — ${validation.message}`;
          }
        } else if (!firstInvalidField) {
          firstInvalidField = el;
          firstInvalidMessage = `Student ${studentIndex}: Please upload ${field.label}.`;
        }
        continue;
      }

      const val = el?.value.trim() || "";
      values[field.id] = val;

      if (val.length > 0) {
        filledCount += 1;
        if (field.id === "contactNumber" && !isValidPhone(val)) {
          if (!firstInvalidField) {
            firstInvalidField = el;
            firstInvalidMessage = `Student ${studentIndex}: Please enter a valid WhatsApp / contact phone number (10–15 digits).`;
          }
        } else if (field.id === "emailId" && !isValidEmail(val)) {
          if (!firstInvalidField) {
            firstInvalidField = el;
            firstInvalidMessage = `Student ${studentIndex}: Please enter a valid Email ID.`;
          }
        } else {
          validCount += 1;
        }
      } else if (!firstInvalidField) {
        firstInvalidField = el;
        firstInvalidMessage = `Student ${studentIndex}: Please complete ${field.label}.`;
      }
    }

    const total = STUDENT_FIELD_SCHEMA.length;
    const isStarted = filledCount > 0;
    const isComplete = filledCount === total && validCount === total;

    return {
      studentIndex,
      values,
      filledCount,
      validCount,
      total,
      isStarted,
      isComplete,
      firstInvalidField,
      firstInvalidMessage
    };
  }

  function evaluateStepCompletion() {
    const stepStates = {};
    const sections = ["team", "student-1", "student-2", "student-3", "student-4"];

    let completedCount = 0;
    let teamValidCount = 0;
    let leaderValidCount = 0;
    let teamComplete = false;
    let leaderComplete = false;

    sections.forEach((stepId) => {
      let hasFields = true;
      let allFilled = false;
      let isStarted = false;

      if (stepId === "team") {
        const teamNameValue = root.querySelector("#team-name")?.value.trim() || "";
        const schoolNameValue = getResolvedSchoolName();
        const schoolBoardValue = getResolvedSchoolBoard();
        const teamPasswordValue = root.querySelector("#team-password")?.value || "";
        const teamConfirmValue = root.querySelector("#team-confirm-password")?.value || "";

        const teamNameOk =
          teamNameValue.length >= 2 &&
          normalizeTeamNameClient(teamNameValue) !== duplicateTeamNameBlocked;
        const hasValidPassword = teamPasswordValue.length >= 8;
        const hasMatchingConfirm =
          hasValidPassword && teamConfirmValue === teamPasswordValue;

        if (schoolNameValue.length > 0) teamValidCount += 1;
        if (schoolBoardValue.length > 0) teamValidCount += 1;
        if (teamNameOk) teamValidCount += 1;
        if (hasValidPassword) teamValidCount += 1;
        if (hasMatchingConfirm) teamValidCount += 1;

        allFilled =
          teamNameOk &&
          schoolNameValue.length > 0 &&
          schoolBoardValue.length > 0 &&
          hasValidPassword &&
          hasMatchingConfirm;
        teamComplete = allFilled;
      } else {
        const studentIndex = Number(stepId.replace("student-", ""));
        const info = inspectStudentSection(studentIndex);
        isStarted = info.isStarted;
        allFilled = info.isComplete;

        if (studentIndex === 1) {
          leaderValidCount = info.validCount;
          leaderComplete = info.isComplete;
        }
      }

      stepStates[stepId] = { hasFields, completed: allFilled };
      if (allFilled) completedCount += 1;

      const isOptionalStudent =
        stepId === "student-2" || stepId === "student-3" || stepId === "student-4";
      const pill = root.querySelector(`[data-step-pill="${stepId}"]`);
      if (pill) {
        if (allFilled) {
          pill.textContent = "Completed";
          pill.className = "section-status-pill is-complete";
        } else if (isOptionalStudent) {
          pill.textContent = isStarted || currentStepId === stepId ? "In Progress" : "Optional";
          pill.className = "section-status-pill";
        } else {
          pill.textContent = currentStepId === stepId ? "In Progress" : "Required";
          pill.className = "section-status-pill";
        }
      }
    });

    const progress = calculateRegistrationProgress({
      teamValidCount,
      leaderValidCount,
      teamComplete,
      leaderComplete,
      isSubmitted
    });

    stepStates.submit = {
      hasFields: true,
      completed: Boolean(isSubmitted)
    };

    const rawPercent = progress.percent;

    if (stepperPercent) stepperPercent.textContent = `${rawPercent}%`;
    if (stepperFill) stepperFill.style.width = `${rawPercent}%`;
    if (stepperBar) stepperBar.setAttribute("aria-valuenow", String(rawPercent));

    if (stepperCaption) {
      stepperCaption.textContent = isSubmitted
        ? "Registration confirmed."
        : progress.allRequiredComplete
          ? "All required information is completed and valid — ready to submit!"
          : rawPercent === 0
            ? "Complete the required sections below."
            : `${completedCount} of ${sections.length} registration sections completed (${progress.completedRequiredFields} of ${progress.totalRequiredFields} required fields).`;
    }

    root.querySelectorAll("[data-stepper-item]").forEach((btn) => {
      const id = btn.dataset.stepperItem;
      const state = stepStates[id] || { completed: false };
      btn.classList.toggle("is-complete", Boolean(state.completed));
      btn.classList.toggle("is-current", id === currentStepId && !state.completed);
    });
  }

  function setCurrentStep(stepId) {
    currentStepId = stepId;
    root.querySelectorAll(".portal-form-section").forEach((sec) => {
      sec.classList.toggle("is-focused", sec.dataset.stepId === stepId);
    });
    evaluateStepCompletion();
  }

  // Track live field edits & focus across the form (input + change for select/file)
  const handleFieldActivity = (e) => {
    isSubmitted = false;
    if (!isSubmitting && submitBtn?.textContent?.includes("Retry")) {
      setSubmitButtonState({ submitting: false });
    }
    if (e?.target?.id === "team-name") {
      duplicateTeamNameBlocked = "";
    }
    clearFeedback(registerFeedback);
    evaluateStepCompletion();
  };
  form?.addEventListener("input", handleFieldActivity);
  form?.addEventListener("change", handleFieldActivity);

  form?.addEventListener("focusin", (e) => {
    const sec = e.target.closest("[data-step-id]");
    if (sec?.dataset.stepId) {
      setCurrentStep(sec.dataset.stepId);
    }
  });

  root.querySelectorAll(".portal-form-section").forEach((sec) => {
    sec.addEventListener("click", () => {
      if (sec.dataset.stepId) setCurrentStep(sec.dataset.stepId);
    });
  });

  // Clicking a vertical stepper step jumps smoothly to that section
  root.querySelectorAll("[data-stepper-item]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = root.querySelector(btn.dataset.target);
      setCurrentStep(btn.dataset.stepperItem);
      if (target) {
        target.scrollIntoView({
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          block: "center"
        });
        const firstInput = target.querySelector("input, select, textarea");
        if (firstInput) firstInput.focus({ preventScroll: true });
      }
    });
  });

  const submitBtn = form?.querySelector(".portal-submit-btn");
  const DEFAULT_SUBMIT_BTN_HTML = submitBtn?.innerHTML || '<span>Submit Registration</span>';

  function setSubmitButtonState({ submitting = false, retry = false } = {}) {
    if (!submitBtn) return;
    if (submitting) {
      submitBtn.disabled = true;
      submitBtn.setAttribute("aria-busy", "true");
      submitBtn.classList.add("is-submitting");
      submitBtn.innerHTML =
        '<span class="submit-spinner" aria-hidden="true"></span><span>Submitting Registration...</span>';
      return;
    }
    submitBtn.disabled = false;
    submitBtn.removeAttribute("aria-busy");
    submitBtn.classList.remove("is-submitting");
    if (retry) {
      submitBtn.innerHTML = DEFAULT_SUBMIT_BTN_HTML.replace(
        "Submit Registration",
        "Retry Registration"
      );
    } else {
      submitBtn.innerHTML = DEFAULT_SUBMIT_BTN_HTML;
    }
  }

  function showSubmissionErrorWithRetry(message) {
    if (!registerFeedback) return;
    registerFeedback.hidden = false;
    registerFeedback.className = "portal-feedback is-warning";
    registerFeedback.innerHTML = `
      <span>${escapeHtml(
        message || "Unable to submit registration right now. Please try again."
      )}</span>
      <div class="portal-feedback-retry-row">
        <button type="button" class="portal-retry-btn" id="register-retry-btn">Try Again</button>
      </div>
    `;
    const retryBtn = registerFeedback.querySelector("#register-retry-btn");
    retryBtn?.addEventListener("click", () => {
      if (isSubmitting) return;
      if (typeof form?.requestSubmit === "function") {
        form.requestSubmit();
      } else {
        submitBtn?.click();
      }
    });
  }

  // Submit registration form -> Firebase integration layer
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    setCurrentStep("submit");

    const resolvedSchoolName = getResolvedSchoolName();
    const selectedBoardOption = schoolBoardSelect?.value || "";
    const resolvedSchoolBoard = getResolvedSchoolBoard();
    const teamPasswordInput = root.querySelector("#team-password");
    const teamConfirmInput = root.querySelector("#team-confirm-password");
    const teamInput = root.querySelector("#team-name");

    const password = teamPasswordInput?.value || "";
    const confirmPassword = teamConfirmInput?.value || "";
    const teamName = teamInput?.value.trim() || "";

    if (!selectedSchoolValue) {
      setCurrentStep("team");
      openSchoolMenu(true);
      schoolSearchInput?.focus();
      showFeedback(
        registerFeedback,
        "warning",
        "Please select your School Name or choose Other to enter it manually."
      );
      return;
    }

    if (selectedSchoolValue === SCHOOL_OTHER_VALUE && !resolvedSchoolName) {
      setCurrentStep("team");
      schoolCustomInput?.focus();
      showFeedback(registerFeedback, "warning", "Please enter your school name.");
      return;
    }

    if (!selectedBoardOption) {
      setCurrentStep("team");
      schoolBoardSelect?.focus();
      showFeedback(registerFeedback, "warning", "Please select your School Board.");
      return;
    }

    if (selectedBoardOption === "OTHER" && !resolvedSchoolBoard) {
      setCurrentStep("team");
      schoolBoardCustomInput?.focus();
      showFeedback(registerFeedback, "warning", "Please enter your school board.");
      return;
    }

    if (teamName.length < 2) {
      setCurrentStep("team");
      teamInput?.focus();
      showFeedback(
        registerFeedback,
        "warning",
        "Please enter your Team Name (Login Username) before submitting."
      );
      return;
    }

    if (duplicateTeamNameBlocked && normalizeTeamNameClient(teamName) === duplicateTeamNameBlocked) {
      setCurrentStep("team");
      teamInput?.focus();
      showFeedback(registerFeedback, "warning", DUPLICATE_TEAM_NAME_MESSAGE);
      return;
    }

    if (password.length < 8) {
      setCurrentStep("team");
      teamPasswordInput?.focus();
      showFeedback(
        registerFeedback,
        "warning",
        "Create Password must be at least 8 characters long."
      );
      return;
    }

    if (confirmPassword !== password) {
      setCurrentStep("team");
      teamConfirmInput?.focus();
      showFeedback(
        registerFeedback,
        "warning",
        "Confirm Password must match Create Password."
      );
      return;
    }

    // Validate compulsory Student 1 (Team Leader) and any started optional students (2–4)
    const studentPayloads = [];
    for (let num = 1; num <= STUDENT_COUNT; num++) {
      const inspection = inspectStudentSection(num);
      const mustValidate = num === 1 || inspection.isStarted;

      if (mustValidate && !inspection.isComplete) {
        const stepKey = `student-${num}`;
        setCurrentStep(stepKey);
        inspection.firstInvalidField?.focus();
        showFeedback(
          registerFeedback,
          "warning",
          num === 1
            ? `Student 1 (Team Leader) is mandatory — ${inspection.firstInvalidMessage}`
            : `${inspection.firstInvalidMessage} (Or clear Student ${num} fields if not registering this member.)`
        );
        return;
      }

      if (num === 1 || inspection.isStarted) {
        studentPayloads.push({
          studentIndex: num,
          role: num === 1 ? "Team Leader" : "Member",
          schoolName: resolvedSchoolName,
          schoolBoard: resolvedSchoolBoard,
          fields: inspection.values
        });
      }
    }

    if (studentPayloads.length < 1 || studentPayloads.length > STUDENT_COUNT) {
      setCurrentStep("student-1");
      showFeedback(
        registerFeedback,
        "warning",
        "Registration must include between 1 and 4 students."
      );
      return;
    }

    const registrationType = studentPayloads.length === 1 ? "individual" : "team";

    isSubmitting = true;
    clearFeedback(registerFeedback);
    setSubmitButtonState({ submitting: true });

    let result;
    try {
      result = await portalBackend.submitTeamRegistration({
        schoolName: resolvedSchoolName,
        schoolSource: selectedSchoolValue === SCHOOL_OTHER_VALUE ? "other" : "directory",
        schoolBoard: resolvedSchoolBoard,
        schoolBoardSource: selectedBoardOption === "OTHER" ? "other" : "preset",
        password,
        confirmPassword,
        teamName,
        registrationType,
        students: studentPayloads
      });
    } catch (unexpectedErr) {
      console.error("Unexpected registration submission error:", unexpectedErr);
      result = {
        ok: false,
        message: "Unable to complete registration right now. Please try again."
      };
    } finally {
      isSubmitting = false;
    }

    if (result?.ok) {
      setSubmitButtonState({ submitting: false });
      isSubmitted = true;
      evaluateStepCompletion();

      const resolvedTypeLabel =
        result.registrationType === "individual" || studentPayloads.length === 1
          ? "Individual Student"
          : "Team Registration";

      if (registerFeedback) {
        registerFeedback.hidden = false;
        registerFeedback.className = "portal-feedback is-success";
        registerFeedback.innerHTML = demoMode
          ? `
            <strong>${escapeHtml(result.message)}</strong><br />
            <span>Demo Registration ID: <strong class="mono">${escapeHtml(result.registrationId)}</strong> · Type: <strong>${escapeHtml(resolvedTypeLabel)}</strong> · Saved locally in demo mode (${escapeHtml(result.emailStatusMessage || "no confirmation email sent")}). Redirecting to Participant Login...</span>
          `
          : `
            <strong>${escapeHtml(result.message)}</strong><br />
            <span>Registration ID: <strong class="mono">${escapeHtml(result.registrationId)}</strong> · Type: <strong>${escapeHtml(resolvedTypeLabel)}</strong> · Username: <strong>${escapeHtml(result.teamName || teamName)}</strong> · Email: <strong>${escapeHtml(result.leaderEmail || "")}</strong></span><br />
            <span>${escapeHtml(result.emailStatusMessage || "")} Redirecting to Participant Login...</span>
          `;
      }

      if (teamPasswordInput) teamPasswordInput.value = "";
      if (teamConfirmInput) teamConfirmInput.value = "";

      const loginTeamNameInput = root.querySelector("#login-team-name");
      const loginRegIdInput = root.querySelector("#login-reg-id");
      const loginPasswordInput = root.querySelector("#login-password");
      if (loginTeamNameInput) loginTeamNameInput.value = result.teamName || teamName;
      if (loginRegIdInput) loginRegIdInput.value = result.registrationId || "";
      if (loginPasswordInput) loginPasswordInput.value = "";

      cancelPendingRedirect();
      redirectTimerId = setTimeout(() => {
        redirectTimerId = null;
        if (portalPage.hidden) return;
        switchTab("login");
        closeForgotPasswordView();
        window.scrollTo({
          top: 0,
          behavior: prefersReducedMotion() ? "auto" : "smooth"
        });
        showFeedback(
          loginFeedback,
          "info",
          `Registration successful! Registration ID: ${result.registrationId}. Enter your Team Name, Password, and Team Registration ID to log in.`
        );
        root.querySelector("#login-password")?.focus({ preventScroll: true });
      }, 1700);
    } else {
      setSubmitButtonState({ submitting: false, retry: true });
      isSubmitted = false;
      evaluateStepCompletion();
      if (result?.code === "already-exists" && result?.message === DUPLICATE_TEAM_NAME_MESSAGE) {
        duplicateTeamNameBlocked = normalizeTeamNameClient(teamName);
        setCurrentStep("team");
        teamInput?.focus();
      }
      showSubmissionErrorWithRetry(
        result?.message || "Unable to complete registration right now. Please try again."
      );
    }
  });

  // Switch between New Registration & Participant Login
  function switchTab(tab) {
    cancelPendingRedirect();
    activeTab = tab === "login" ? "login" : tab === "entry" ? "entry" : "register";

    modeButtons.forEach((btn) => {
      const isSelected = btn.dataset.portalTab === activeTab;
      btn.classList.toggle("is-active", isSelected);
      btn.setAttribute("aria-selected", String(isSelected));
    });

    if (viewEntry) viewEntry.hidden = activeTab !== "entry";
    if (viewRegister) viewRegister.hidden = activeTab !== "register";
    if (viewLogin) viewLogin.hidden = activeTab !== "login";

    if (activeTab === "login") {
      const currentTeam = sessionManager.getActiveTeam();
      if (currentTeam && currentTeam.isVerifiedSession) {
        renderActiveDashboard(currentTeam);
      } else {
        clearDashboardView();
      }
    }

    if (portalHeading && portalSubheading) {
      if (activeTab === "entry") {
        portalHeading.innerHTML = 'Registration <span class="accent-text">Entry</span>';
        portalSubheading.textContent =
          "Begin your team registration or sign in to access your participant dashboard.";
      } else if (activeTab === "register") {
        portalHeading.innerHTML = 'Team Registration <span class="accent-text">Portal</span>';
        portalSubheading.textContent =
          "Enroll your robotics team for the International Robotics Championship or switch to Participant Login anytime.";
      } else {
        portalHeading.innerHTML = 'Participant <span class="accent-text">Portal</span>';
        portalSubheading.textContent =
          "Sign in with your Team Name (Username), Password, and Team Registration ID to access your team dashboard.";
      }
    }

    if (!prefersReducedMotion()) {
      const targetPanel =
        activeTab === "entry" ? viewEntry : activeTab === "register" ? viewRegister : viewLogin;
      if (targetPanel) {
        gsap.fromTo(
          targetPanel,
          { y: 18, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.45, ease: "power3.out" }
        );
      }
    }
  }

  modeButtons.forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.portalTab));
  });

  root.querySelectorAll("[data-switch-to]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.switchTo));
  });

  root.querySelectorAll("[data-portal-action]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.portalAction));
  });

  // Show / Hide password toggles across Registration, Login, and Recovery forms
  root.querySelectorAll("[data-toggle-password]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.togglePassword;
      const input = root.querySelector(`#${targetId}`);
      if (!input) return;
      const nextShow = input.type === "password";
      input.type = nextShow ? "text" : "password";
      btn.textContent = nextShow ? "Hide" : "Show";
      btn.setAttribute("aria-pressed", String(nextShow));
      btn.setAttribute("aria-label", nextShow ? "Hide password" : "Show password");
    });
  });

  // Team Login (Team Name + Password + Team Registration ID)
  loginForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearFeedback(loginFeedback);
    clearDashboardView();

    const teamName = root.querySelector("#login-team-name")?.value.trim() || "";
    const password = root.querySelector("#login-password")?.value || "";
    const registrationId = root.querySelector("#login-reg-id")?.value.trim().toUpperCase() || "";

    if (teamName.length < 2) {
      root.querySelector("#login-team-name")?.focus();
      showFeedback(loginFeedback, "warning", "Please enter your Team Name (Username).");
      return;
    }
    if (!password) {
      root.querySelector("#login-password")?.focus();
      showFeedback(loginFeedback, "warning", "Please enter your team password.");
      return;
    }
    if (!registrationId) {
      root.querySelector("#login-reg-id")?.focus();
      showFeedback(loginFeedback, "warning", "Please enter your Team Registration ID.");
      return;
    }

    const loginBtn = loginForm.querySelector(".portal-submit-btn");
    if (loginBtn) loginBtn.disabled = true;

    let result;
    try {
      result = await sessionManager.login({
        teamName,
        password,
        registrationId
      });
    } finally {
      if (loginBtn) loginBtn.disabled = false;
    }

    if (result.ok && result.team) {
      loginForm.reset();
      renderActiveDashboard(result.team);
    } else {
      showFeedback(loginFeedback, "warning", result.message);
    }
  });

  // Forgot Password Navigation & Custom Email OTP Flow
  forgotPasswordBtn?.addEventListener("click", () => {
    openForgotPasswordView("");
  });

  fpBackLoginBtn?.addEventListener("click", () => {
    closeForgotPasswordView();
  });

  fpSendOtpBtn?.addEventListener("click", async () => {
    clearFeedback(fpFeedback);
    if (fpSparkFallback) fpSparkFallback.hidden = true;
    verifiedResetToken = "";
    if (fpResetForm) fpResetForm.hidden = true;

    const email = fpEmailInput?.value.trim() || "";
    if (!isValidEmail(email)) {
      fpEmailInput?.focus();
      showFeedback(fpFeedback, "warning", "Enter a valid Registered Team Login Email ID.");
      return;
    }

    if (typeof portalBackend.requestPasswordResetOtp !== "function") {
      showFeedback(
        fpFeedback,
        "warning",
        "Custom OTP password reset requires a backend email provider."
      );
      if (!demoMode && fpSparkFallback) fpSparkFallback.hidden = false;
      return;
    }

    fpSendOtpBtn.disabled = true;
    fpSendOtpBtn.textContent = "Sending OTP...";
    const res = await portalBackend.requestPasswordResetOtp({ email });
    if (res.ok) {
      showFeedback(fpFeedback, "info", res.message);
      startOtpCooldown(res.cooldownSeconds || 60);
      fpOtpInput?.focus();
    } else {
      fpSendOtpBtn.disabled = false;
      fpSendOtpBtn.textContent = "Send Verification OTP";
      showFeedback(fpFeedback, "warning", res.message);
      if (res.sparkUnavailable && fpSparkFallback) {
        fpSparkFallback.hidden = false;
      }
    }
  });

  fpVerifyOtpBtn?.addEventListener("click", async () => {
    clearFeedback(fpFeedback);
    const email = fpEmailInput?.value.trim() || "";
    const otpCode = fpOtpInput?.value.trim() || "";

    if (!isValidEmail(email) || !/^\d{6}$/.test(otpCode)) {
      showFeedback(fpFeedback, "warning", "Enter your Registered Team Email ID and 6-digit OTP.");
      return;
    }

    if (typeof portalBackend.verifyPasswordResetOtp !== "function") {
      showFeedback(fpFeedback, "warning", "OTP verification backend is unavailable.");
      return;
    }

    fpVerifyOtpBtn.disabled = true;
    fpVerifyOtpBtn.textContent = "Verifying...";
    try {
      const res = await portalBackend.verifyPasswordResetOtp({ email, otpCode });
      if (res.ok && res.resetToken) {
        verifiedResetToken = res.resetToken;
        verifiedResetEmail = email;
        if (fpResetForm) fpResetForm.hidden = false;
        showFeedback(fpFeedback, "success", res.message);
        fpNewPasswordInput?.focus();
      } else {
        verifiedResetToken = "";
        showFeedback(fpFeedback, "warning", res.message || "Invalid or expired OTP.");
      }
    } finally {
      fpVerifyOtpBtn.disabled = false;
      fpVerifyOtpBtn.textContent = "Verify OTP";
    }
  });

  fpResetForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearFeedback(fpFeedback);

    const newPassword = fpNewPasswordInput?.value || "";
    const confirmNewPassword = fpConfirmPasswordInput?.value || "";

    if (!verifiedResetToken || !verifiedResetEmail) {
      showFeedback(fpFeedback, "warning", "Please verify your OTP before resetting password.");
      return;
    }
    if (newPassword.length < 8) {
      fpNewPasswordInput?.focus();
      showFeedback(fpFeedback, "warning", "New password must be at least 8 characters long.");
      return;
    }
    if (confirmNewPassword !== newPassword) {
      fpConfirmPasswordInput?.focus();
      showFeedback(
        fpFeedback,
        "warning",
        "Confirm New Password must match New Password."
      );
      return;
    }

    const submitResetBtn = root.querySelector("#fp-reset-submit-btn");
    if (submitResetBtn) submitResetBtn.disabled = true;

    try {
      const res = await portalBackend.completePasswordResetWithOtp({
        email: verifiedResetEmail,
        resetToken: verifiedResetToken,
        newPassword,
        confirmNewPassword
      });

      if (res.ok) {
        verifiedResetToken = "";
        showFeedback(fpFeedback, "success", res.message);
        const recoveredEmail = verifiedResetEmail;
        setTimeout(() => {
          closeForgotPasswordView();
          const loginTeamNameEl = root.querySelector("#login-team-name");
          if (loginTeamNameEl) loginTeamNameEl.value = "";
          showFeedback(
            loginFeedback,
            "success",
            "Password Reset Successful! Please log in with your Team Name, new Password, and Team Registration ID."
          );
          root.querySelector("#login-team-name")?.focus();
        }, 1200);
      } else {
        showFeedback(fpFeedback, "warning", res.message);
      }
    } finally {
      if (submitResetBtn) submitResetBtn.disabled = false;
    }
  });

  fpFirebaseLinkBtn?.addEventListener("click", async () => {
    clearFeedback(fpFeedback);
    const email = fpEmailInput?.value.trim() || "";
    if (!isValidEmail(email)) {
      fpEmailInput?.focus();
      showFeedback(fpFeedback, "warning", "Enter your Registered Team Login Email ID.");
      return;
    }
    if (typeof portalBackend.sendStandardFirebasePasswordReset !== "function") {
      showFeedback(fpFeedback, "warning", "Standard Firebase reset is unavailable in demo mode.");
      return;
    }
    fpFirebaseLinkBtn.disabled = true;
    try {
      const res = await portalBackend.sendStandardFirebasePasswordReset({ email });
      showFeedback(fpFeedback, res.ok ? "success" : "warning", res.message);
    } finally {
      fpFirebaseLinkBtn.disabled = false;
    }
  });

  previewDashboardBtn?.addEventListener("click", () => {
    // Only render the unauthenticated template structure in Demo Mode
    if (!demoMode) return;
    if (sessionManager.isAuthenticated()) {
      renderActiveDashboard(sessionManager.getActiveTeam());
    } else {
      renderActiveDashboard(createEmptyDashboardTemplate());
    }
  });

  if (!demoMode && typeof portalBackend.subscribeParticipantAuth === "function") {
    portalBackend.subscribeParticipantAuth(async ({ authenticated, isAdmin }) => {
      if (isAdmin) {
        sessionManager.clearLocalSession();
        clearDashboardView();
        return;
      }
      if (authenticated) {
        const refreshed = await sessionManager.refreshCurrentTeam();
        if (refreshed.ok && refreshed.team && activeTab === "login" && !portalPage.hidden) {
          renderActiveDashboard(refreshed.team);
        }
      } else if (sessionManager.isAuthenticated()) {
        await sessionManager.logout();
        clearDashboardView();
      }
    });
  }

  const competitionBanner = root.querySelector("#portal-competition-banner");
  const competitionNameEl = root.querySelector("#portal-competition-name");
  const competitionClearBtn = root.querySelector("#portal-competition-clear");

  function applySelectedCompetition(competition = null) {
    if (!competitionBanner || !competitionNameEl) return;
    if (!competition || !competition.title) {
      competitionBanner.hidden = true;
      competitionNameEl.textContent = "";
      return;
    }

    const subtitle = competition.gradeCategory || competition.level || "";
    competitionNameEl.textContent = subtitle
      ? `${competition.title} · ${subtitle}`
      : competition.title;
    competitionBanner.hidden = false;

    const leaderGradeSelect = root.querySelector("#student-1-grade");
    if (
      leaderGradeSelect &&
      !leaderGradeSelect.value &&
      competition.gradeCategory &&
      Array.from(leaderGradeSelect.options).some((opt) => opt.value === competition.gradeCategory)
    ) {
      leaderGradeSelect.value = competition.gradeCategory;
      leaderGradeSelect.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  competitionClearBtn?.addEventListener("click", () => {
    applySelectedCompetition(null);
  });

  function open(initialTab = "register", options = {}) {
    portalPage.hidden = false;
    document.body.classList.add("portal-active");
    if (options && "competition" in options) {
      applySelectedCompetition(options.competition);
    }
    switchTab(initialTab);
    evaluateStepCompletion();
    window.scrollTo({ top: 0, behavior: "auto" });

    if (!prefersReducedMotion()) {
      gsap.fromTo(
        portalPage,
        { opacity: 0 },
        { opacity: 1, duration: 0.35, ease: "power2.out" }
      );
    }
  }

  function close() {
    cancelPendingRedirect();
    if (portalPage.hidden) return;
    portalPage.hidden = true;
    document.body.classList.remove("portal-active");
    if (typeof onClose === "function") onClose();
  }

  root.querySelector("#portal-exit-btn")?.addEventListener("click", close);
  root.querySelector("#portal-back-brand")?.addEventListener("click", (e) => {
    e.preventDefault();
    close();
  });

  evaluateStepCompletion();

  return {
    open,
    close,
    isOpen: () => !portalPage.hidden,
    setAvailableSchools(adminSchools) {
      availableSchools = getAvailableSchools(adminSchools);
      if (isSchoolMenuOpen) renderSchoolOptions(schoolSearchInput?.value || "");
    }
  };
}
