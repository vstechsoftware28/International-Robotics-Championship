function createInternationalAwardsProgram() {
  return {
    badge: "Awards & International Exposure",
    summary:
      "Medals, certificates, and a five-day international Philippines experience awarded to top qualifying teams:",
    highlights: [
      {
        icon: "medal",
        title: "Top 30 Team Honors",
        text: "Top 30 teams will receive Medals and Certificates."
      },
      {
        icon: "globe",
        title: "Philippines Visit – 5 Days",
        text: "Qualifying winners earn a five-day international robotics, institutional, and cultural visit in the Philippines."
      }
    ],
    itineraryHeading: "Philippines Visit – 5 Days Itinerary",
    itinerary: [
      { day: "Day 1", title: "Competition Day", icon: "medal" },
      { day: "Day 2", title: "Meetup with the Education Minister", icon: "lecture" },
      { day: "Day 3", title: "Educational School Visit", icon: "certificate" },
      { day: "Day 4", title: "University Visit", icon: "scientist" },
      { day: "Day 5", title: "Cultural Experience", icon: "globe" }
    ]
  };
}

export const COMPETITIONS_DATA = [
  {
    id: "maze",
    number: "01",
    level: "LEVEL 1 · GRADES 1–3",
    title: "Maze Solver",
    tagline: "Navigate the path. Think ahead. Find the solution.",
    detail:
      "Autonomous pathfinding rovers map intersections and solve dynamic grid labyrinths in record time.",
    metrics: ["Pathfinding Logic", "Infrared Sensing", "Time-Trial Format"],
    theme: "cyan",
    gradeCategory: "Grade A (1–3 Standard)",
    overview: {
      eligibleGrades: "Grades 1–3 (Grade A Category)",
      date: "17 January 2027",
      venue: "Dnyansagar School, Baramati",
      duration: "10:00 AM to 5:00 PM"
    },
    prizes: {
      badge: "Awards & Scientist Interaction",
      summary:
        "Recognition, scientific lectures, and special mentorship opportunities awarded to Maze Solver participants:",
      highlights: [
        {
          icon: "medal",
          title: "Top 10 Team Honors",
          text: "Top 10 teams will receive Medals and Certificates."
        },
        {
          icon: "lecture",
          title: "National & International Lectures",
          text: "Participants will get the opportunity to attend lectures by National and International Scientists."
        },
        {
          icon: "scientist",
          title: "Meet & Interact with Scientist",
          text: "Participants will get an opportunity to meet and interact with Scientist Mr. Pratik Mungekar."
        },
        {
          icon: "certificate",
          title: "Participation Recognition",
          text: "Every participant will receive a Certificate of Participation."
        }
      ]
    },
    hideSpecs: true,
    specs: [],
    rulebook: {
<<<<<<< HEAD
      available: false,
      pdfUrl: null,
      statusLabel: "Rule Book Coming Soon",
      note: "The dedicated Maze Solver official PDF rulebook is not yet published and will be released ahead of the competition."
=======
      available: true,
      pdfUrl: "/rules/Maze-Solver-Rulebook.pdf",
      statusLabel: "Official PDF Available",
      note: "Download the official Maze Solver Level 1 PDF rulebook covering eligibility, robot specifications, inspection, match rules, and tie-break procedures."
>>>>>>> master
    }
  },
  {
    id: "obstacle",
    number: "02",
    level: "LEVEL 1 · GRADES 4–6",
    title: "Escape Through the Obstacle",
    tagline: "Build a robot that senses, adapts and moves forward.",
    detail:
      "Ultrasonic and LiDAR-equipped machines scan shifting barriers and weave through high-speed slalom zones.",
    metrics: ["Real-Time LiDAR", "Adaptive Steering", "Dynamic Course"],
    theme: "blue",
    gradeCategory: "Grade B (4–6 Standard)",
    overview: {
      eligibleGrades: "Grades 4–6 (Grade B Category)",
      date: "17 January 2027",
      venue: "Dnyansagar School, Baramati",
      duration: "10:00 AM to 5:00 PM"
    },
    prizes: createInternationalAwardsProgram(),
    hideSpecs: true,
    specs: [],
    rulebook: {
<<<<<<< HEAD
      available: false,
      pdfUrl: null,
      statusLabel: "Rule Book Coming Soon",
      note: "The dedicated Escape Through the Obstacle official PDF rulebook is not yet published and will be released ahead of the competition."
=======
      available: true,
      pdfUrl: "/rules/Escape-Through-the-Obstacle-Rulebook.pdf",
      statusLabel: "Official PDF Available",
      note: "Download the official Escape Through the Obstacle Level 1 PDF rulebook covering eligibility, robot specifications, inspection, match rules, and tie-break procedures."
>>>>>>> master
    }
  },
  {
    id: "soccer",
    number: "03",
    level: "LEVEL 1 · GRADES 7–10",
    title: "Clash Arena",
    tagline: "Strategy meets robotics on the competition field.",
    detail:
      "High-agility autonomous strikers coordinate positioning, ball tracking, and precision kicks in head-to-head matches.",
    metrics: ["Multi-Bot Tactics", "Optical Ball Lock", "2v2 Arena Pitch"],
    theme: "violet",
    gradeCategory: "Grade C (7–10 Standard)",
    overview: {
      eligibleGrades: "Grades 7–10 (Grade C Category)",
      date: "17 January 2027",
      venue: "Dnyansagar School, Baramati",
      duration: "10:00 AM to 5:00 PM"
    },
    prizes: createInternationalAwardsProgram(),
    hideSpecs: true,
    specs: [],
    rulebook: {
<<<<<<< HEAD
      available: false,
      pdfUrl: null,
      statusLabel: "Rule Book Coming Soon",
      note: "The dedicated Clash Arena official PDF rulebook is not yet published and will be released ahead of the competition."
=======
      available: true,
      pdfUrl: "/rules/Clash-Arena-Rulebook.pdf",
      statusLabel: "Official PDF Available",
      note: "Download the official Clash Arena Level 1 PDF rulebook covering eligibility, robot specifications, inspection, match rules, and tie-break procedures."
>>>>>>> master
    }
  }
];

export function getCompetitionById(id) {
  const normalized = String(id || "")
    .trim()
    .toLowerCase();
  return COMPETITIONS_DATA.find((item) => item.id === normalized) || null;
}

export function parseCompetitionHash(hash = "") {
  const match = String(hash || "")
    .trim()
    .match(/^#\/competitions\/([a-z0-9-]+)\/?$/i);
  if (!match) return null;
  return getCompetitionById(match[1]);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderValuePill(value) {
  const text = String(value || "To Be Announced");
  const isTba = text.startsWith("To Be Announced");
  return isTba
    ? `<span class="tba-pill">${escapeHtml(text)}</span>`
    : `<span class="spec-value-text">${escapeHtml(text)}</span>`;
}

function renderAwardHighlightIcon(kind) {
  if (kind === "medal") {
    return `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="14" r="5" stroke="currentColor" stroke-width="1.7"/><path d="M8.5 3.5L10.5 9.5M15.5 3.5L13.5 9.5M9.5 3.5H14.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  if (kind === "lecture") {
    return `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M8 20L12 16L16 20M8.5 10H15.5M10.5 8V12" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  if (kind === "scientist") {
    return `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="8" r="3.5" stroke="currentColor" stroke-width="1.7"/><path d="M5.5 19.5C6.5 15.8 9.2 14 12 14C14.8 14 17.5 15.8 18.5 19.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M18 4L19 6.5L21.5 7.5L19 8.5L18 11L17 8.5L14.5 7.5L17 6.5L18 4Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
  }
  if (kind === "globe") {
    return `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><ellipse cx="12" cy="12" rx="4.2" ry="9" stroke="currentColor" stroke-width="1.5"/><path d="M3.5 9.5H20.5M3.5 14.5H20.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="4" width="16" height="14" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M8 9H16M8 13H13M15.5 18V21.5L17.5 20.2L19.5 21.5V18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

export function renderCompetitionDetailsMarkup(competition) {
  if (!competition) return "";

<<<<<<< HEAD
=======
  const rulebookFilename = competition.rulebook?.pdfUrl
    ? String(competition.rulebook.pdfUrl).split("/").pop() || "rulebook.pdf"
    : "rulebook.pdf";

>>>>>>> master
  const rulebookActionMarkup =
    competition.rulebook?.available && competition.rulebook?.pdfUrl
      ? `
        <a
          class="button-primary comp-rulebook-btn"
          href="${escapeHtml(competition.rulebook.pdfUrl)}"
<<<<<<< HEAD
          download
          target="_blank"
          rel="noopener noreferrer"
=======
          download="${escapeHtml(rulebookFilename)}"
>>>>>>> master
        >
          <svg class="icon-btn-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M10 3.5V12.5M10 12.5L6.5 9M10 12.5L13.5 9M4 15.5H16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <span>Download Rule Book (PDF)</span>
        </a>
      `
      : `
        <button
          type="button"
          class="button-secondary comp-rulebook-btn is-coming-soon"
          disabled
          aria-label="Download Rule Book (PDF) — Rule Book Coming Soon"
        >
          <svg class="icon-btn-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M6 3.5H11.5L15.5 7.5V16.5C15.5 17.0523 15.0523 17.5 14.5 17.5H6C5.44772 17.5 5 17.0523 5 16.5V4.5C5 3.94772 5.44772 3.5 6 3.5Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
            <path d="M11 3.5V8H15.5" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
          </svg>
          <span>Download Rule Book (PDF) · ${escapeHtml(competition.rulebook?.statusLabel || "Rule Book Coming Soon")}</span>
        </button>
      `;

  return `
    <div class="portal-page comp-detail-page theme-${escapeHtml(competition.theme)}" data-competition-detail="${escapeHtml(competition.id)}">
      <div class="portal-backdrop-glow" aria-hidden="true"></div>

      <header class="portal-topbar comp-detail-topbar">
        <div class="portal-topbar-inner">
          <button type="button" class="button-secondary comp-back-btn" id="comp-back-btn">
            <svg class="icon-arrow-left" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M13 8H3M3 8L7 4M3 8L7 12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            <span>Back to Championships</span>
          </button>

          <div class="comp-topbar-brand">
            <span class="arena-index">${escapeHtml(competition.number)}</span>
            <span class="comp-topbar-title">Vishawayantar - IRC · ${escapeHtml(competition.title)}</span>
          </div>

          <button type="button" class="button-primary comp-register-top-btn" data-register-competition="${escapeHtml(competition.id)}">
            <span>Register for This Competition</span>
            <svg class="icon-arrow" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 12L12 4M12 4H6M12 4V10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
        </div>
      </header>

      <div class="comp-detail-shell" role="main">
        <!-- A. Competition Overview -->
        <section class="comp-detail-hero portal-card" aria-labelledby="comp-detail-heading">
          <div class="comp-detail-hero-head">
            <div class="comp-detail-title-group">
              <span class="section-tag">${escapeHtml(competition.level)}</span>
              <h1 id="comp-detail-heading">${escapeHtml(competition.title)}</h1>
              <p class="comp-detail-tagline">${escapeHtml(competition.tagline)}</p>
              <p class="comp-detail-description">${escapeHtml(competition.detail)}</p>
            </div>
            <div class="comp-detail-badges">
              <ul class="showcase-metrics comp-detail-metrics">
                ${competition.metrics.map((metric) => `<li>${escapeHtml(metric)}</li>`).join("")}
              </ul>
            </div>
          </div>

          <div class="comp-overview-grid" aria-label="Competition Overview">
            <article class="comp-overview-item">
              <span class="comp-meta-label">Eligible Grades</span>
              <strong class="comp-meta-value">${escapeHtml(competition.overview.eligibleGrades)}</strong>
            </article>
            <article class="comp-overview-item">
              <span class="comp-meta-label">Competition Date</span>
              <strong class="comp-meta-value">${renderValuePill(competition.overview.date)}</strong>
            </article>
            <article class="comp-overview-item">
              <span class="comp-meta-label">Competition Venue</span>
              <strong class="comp-meta-value">${renderValuePill(competition.overview.venue)}</strong>
            </article>
            <article class="comp-overview-item">
              <span class="comp-meta-label">Competition Duration</span>
              <strong class="comp-meta-value">${renderValuePill(competition.overview.duration)}</strong>
            </article>
          </div>
        </section>

        <!-- B. Competition Prizes and Awards -->
        <section class="comp-detail-section portal-card" aria-labelledby="comp-prizes-heading">
          <div class="comp-section-header">
            <div>
              <span class="portal-step-code">SECTION B · PRIZES &amp; RECOGNITION</span>
              <h2 id="comp-prizes-heading">Competition Prizes and Awards</h2>
            </div>
            ${
              Array.isArray(competition.prizes?.highlights)
                ? `<span class="section-status-pill is-complete">${escapeHtml(competition.prizes.badge || "Awards & Recognition")}</span>`
                : `<span class="tba-pill">To Be Announced</span>`
            }
          </div>
          <p class="comp-section-lead">${escapeHtml(competition.prizes.summary)}</p>

          ${
            Array.isArray(competition.prizes?.highlights)
              ? `
            <div class="comp-highlights-grid">
              ${competition.prizes.highlights
                .map(
                  (item) => `
                <article class="comp-highlight-card">
                  <div class="comp-highlight-icon">${renderAwardHighlightIcon(item.icon)}</div>
                  <div class="comp-highlight-copy">
                    ${item.title ? `<h3>${escapeHtml(item.title)}</h3>` : ""}
                    <p>${escapeHtml(item.text)}</p>
                  </div>
                </article>
              `
                )
                .join("")}
            </div>
            ${
              Array.isArray(competition.prizes.itinerary) && competition.prizes.itinerary.length > 0
                ? `
              <div class="comp-itinerary-section" aria-label="Five-day Philippines Visit Itinerary">
                <div class="comp-itinerary-header">
                  <span class="comp-meta-label">${escapeHtml(competition.prizes.itineraryHeading || "Philippines Visit – 5 Days")}</span>
                </div>
                <ol class="comp-itinerary-grid">
                  ${competition.prizes.itinerary
                    .map(
                      (stop) => `
                    <li class="comp-itinerary-card">
                      <div class="comp-itinerary-top">
                        <span class="comp-itinerary-day">${escapeHtml(stop.day)}</span>
                        <span class="comp-itinerary-icon">${renderAwardHighlightIcon(stop.icon)}</span>
                      </div>
                      <p class="comp-itinerary-title">${escapeHtml(stop.title)}</p>
                    </li>
                  `
                    )
                    .join("")}
                </ol>
              </div>
            `
                : ""
            }
          `
              : `
            <div class="comp-prizes-grid">
              ${competition.prizes.tiers
                .map(
                  (tier, index) => `
                <article class="comp-prize-card comp-prize-rank-${index + 1}">
                  <div class="comp-prize-top">
                    <span class="comp-prize-rank">${escapeHtml(tier.rank)}</span>
                    <span class="tba-pill">${escapeHtml(tier.award)}</span>
                  </div>
                  <p class="comp-prize-desc">${escapeHtml(tier.details)}</p>
                </article>
              `
                )
                .join("")}
            </div>

            <div class="comp-awards-note">
              <span class="comp-meta-label">Certificates, Trophies &amp; Medals</span>
              <p>${escapeHtml(competition.prizes.additionalAwards)}</p>
            </div>
          `
          }
        </section>

        ${
          !competition.hideSpecs && Array.isArray(competition.specs) && competition.specs.length > 0
            ? `
        <!-- C. Competition Rules and Technical Specifications -->
        <section class="comp-detail-section portal-card" aria-labelledby="comp-specs-heading">
          <div class="comp-section-header">
            <div>
              <span class="portal-step-code">SECTION C · SPECIFICATIONS &amp; FORMAT</span>
              <h2 id="comp-specs-heading">Competition Rules and Technical Specifications</h2>
            </div>
            <span class="section-status-pill">${escapeHtml(competition.title)} Only</span>
          </div>

          <div class="comp-specs-grid">
            ${competition.specs
              .map(
                (spec) => `
              <article class="comp-spec-item">
                <span class="comp-spec-label">${escapeHtml(spec.label)}</span>
                <div class="comp-spec-val">${renderValuePill(spec.value)}</div>
              </article>
            `
              )
              .join("")}
          </div>
        </section>
        `
            : ""
        }

        <!-- D & E. Download Rule Book + Registration CTA -->
        <div class="comp-actions-grid">
          <section class="comp-detail-section portal-card comp-action-card" aria-labelledby="comp-rulebook-heading">
            <span class="portal-step-code">SECTION D · OFFICIAL DOCUMENTATION</span>
            <h2 id="comp-rulebook-heading">Download Rule Book</h2>
            <p class="comp-section-lead">${escapeHtml(competition.rulebook.note)}</p>
            <div class="comp-action-row">
              ${rulebookActionMarkup}
            </div>
          </section>

          <section class="comp-detail-section portal-card comp-action-card comp-register-card" aria-labelledby="comp-register-heading">
            <span class="portal-step-code">SECTION E · TEAM ENROLLMENT</span>
            <h2 id="comp-register-heading">Ready to Compete in ${escapeHtml(competition.title)}?</h2>
            <p class="comp-section-lead">
              Proceed to the Vishawayantar - IRC Registration Portal with <strong>${escapeHtml(competition.title)}</strong> (${escapeHtml(competition.gradeCategory)}) selected for your team.
            </p>
            <div class="comp-action-row">
              <button type="button" class="button-primary comp-register-cta" data-register-competition="${escapeHtml(competition.id)}">
                <span>Register for This Competition</span>
                <svg class="icon-arrow" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M4 12L12 4M12 4H6M12 4V10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </button>
              <button type="button" class="button-secondary comp-back-btn-inline">
                <span>Back to Championships</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  `;
}

export function initCompetitionDetails({ rootEl, onBack, onRegister } = {}) {
  let activeCompetition = null;

  function isOpen() {
    return Boolean(activeCompetition);
  }

  function close() {
    if (!rootEl) return;
    activeCompetition = null;
    rootEl.innerHTML = "";
    rootEl.hidden = true;
    document.body.classList.remove("competition-detail-active");
  }

  function open(competitionOrId) {
    const comp =
      typeof competitionOrId === "string"
        ? getCompetitionById(competitionOrId)
        : competitionOrId?.id
          ? getCompetitionById(competitionOrId.id)
          : null;
    if (!comp || !rootEl) return false;

    activeCompetition = comp;
    rootEl.hidden = false;
    rootEl.innerHTML = renderCompetitionDetailsMarkup(comp);
    document.body.classList.add("competition-detail-active");
    window.scrollTo({ top: 0, behavior: "auto" });

    rootEl.querySelectorAll("#comp-back-btn, .comp-back-btn-inline").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof onBack === "function") onBack(comp);
      });
    });

    rootEl.querySelectorAll("[data-register-competition]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof onRegister === "function") onRegister(comp);
      });
    });

    return true;
  }

  return {
    open,
    close,
    isOpen,
    getActiveCompetition: () => activeCompetition
  };
}
