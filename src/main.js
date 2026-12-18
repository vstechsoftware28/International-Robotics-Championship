import "./style.css";
import "./portal/portal.css";
import vsLogo from "./assets/vs-tech-horizon-logo.png";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { renderJourneyDockMarkup } from "./scenes/competitionJourneysData.js";
import { ACTIVITIES_DATA } from "./scenes/activitiesVisuals.js";
import { prefersReducedMotion } from "./utils/webgl.js";
import {
  COMPETITIONS_DATA,
  getCompetitionById,
  parseCompetitionHash,
  initCompetitionDetails
} from "./competitions/competitionDetails.js";
import {
  renderSchoolOpportunitiesSection,
  initSchoolOpportunities
} from "./competitions/schoolOpportunities.js";

gsap.registerPlugin(ScrollTrigger);

const ABOUT_GALLERY_MODULES = import.meta.glob(
  "./assets/about/{1,2,3,4,5,7,8,10,12,13,15,16}.{jpg,JPG,jpeg,JPEG,png,PNG,webp,WEBP}",
  { eager: true, import: "default" }
);

const ABOUT_GALLERY_ITEMS = (() => {
  const byNumber = new Map();
  for (const [filePath, image] of Object.entries(ABOUT_GALLERY_MODULES)) {
    const match = /\/(\d+)\.(jpe?g|png|webp)$/i.exec(filePath);
    if (!match) continue;
    const order = Number(match[1]);
    const ext = match[2].toLowerCase();
    const existing = byNumber.get(order);
    if (!existing || ext === "webp") {
      byNumber.set(order, {
        order,
        fileName: `${match[1]}.${match[2]}`,
        image
      });
    }
  }
  return Array.from(byNumber.values())
    .sort((a, b) => a.order - b.order)
    .map((item, idx) => ({
      ...item,
      displayIndex: idx + 1,
      alt: `Vishawayantar - IRC showcase photo ${idx + 1}`
    }));
})();

function renderPreviousCompetitions() {
  return ABOUT_GALLERY_ITEMS.map(
    (item) => `
      <article class="legacy-card" data-gallery-order="${item.order}">
        <div class="legacy-photo-wrap">
          <div class="legacy-photo-aura" aria-hidden="true"></div>
          <div class="legacy-photo-frame">
            <div class="legacy-photo-parallax">
              <img
                class="legacy-photo-img"
                src="${item.image}"
                alt="${item.alt}"
                loading="lazy"
                decoding="async"
                style="object-position: center 25%;"
              />
            </div>
          </div>
        </div>
        <div class="legacy-caption">
          <span class="legacy-tag">MOMENT · ${String(item.displayIndex).padStart(2, "0")}</span>
        </div>
      </article>
    `
  ).join("");
}

function renderCompetitionShowcase() {
  return COMPETITIONS_DATA.map(
    (item, idx) => `
      <div class="competition-showcase-column">
        <article class="competition-showcase theme-${item.theme}" data-arena="${item.id}" tabindex="0">
          <div class="showcase-media">
            <div class="arena-viewport" data-arena="${item.id}"></div>
            <div class="arena-hud-overlay">
              <span class="arena-index">${item.number}</span>
              <span class="arena-status"><i class="status-pulse"></i> LIVE 3D ARENA</span>
            </div>
          </div>
          <div class="showcase-body">
            <span class="card-label">${item.level}</span>
            <h3>${item.title}</h3>
            <p class="showcase-tagline">${item.tagline}</p>
            <p class="showcase-detail">${item.detail}</p>
            <ul class="showcase-metrics">
              ${item.metrics.map((m) => `<li>${m}</li>`).join("")}
            </ul>
            <div class="showcase-actions">
              <a
                href="#/competitions/${item.id}"
                class="btn-view-details"
                data-view-competition="${item.id}"
                aria-label="View Details for ${item.title}"
              >
                <span>View Details</span>
                <svg class="icon-arrow" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M4 12L12 4M12 4H6M12 4V10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </a>
            </div>
          </div>
        </article>
        ${renderJourneyDockMarkup(item.id, idx)}
      </div>
    `
  ).join("");
}

function renderActivitiesGallery() {
  return ACTIVITIES_DATA.map(
    (act, idx) => `
      <article
        class="activity-panel accent-${act.accent} ${idx === 0 ? "is-featured" : ""}"
        data-activity="${act.id}"
        tabindex="0"
      >
        <div class="activity-visual">
          ${act.artwork}
        </div>
        <div class="activity-meta">
          <div class="activity-topline">
            <span class="activity-num">${act.index}</span>
            <span class="activity-cat">${act.category}</span>
          </div>
          <h3>${act.title}</h3>
          <p class="activity-sub">${act.subtitle}</p>
          <p class="activity-desc">${act.description}</p>
          <div class="activity-specs">
            ${act.specs.map((s) => `<span>${s}</span>`).join("")}
          </div>
        </div>
      </article>
    `
  ).join("");
}

document.querySelector("#app").innerHTML = `
  <div class="ambient-aurora" aria-hidden="true">
    <div class="aurora-orb orb-cyan"></div>
    <div class="aurora-orb orb-blue"></div>
    <div class="aurora-orb orb-violet"></div>
  </div>

  <header class="navbar" id="navbar">
    <a class="brand" href="#home">
      <img class="brand-logo" src="${vsLogo}" alt="VS Tech Horizon Logo" />
      <span class="brand-name">VS TECH <b>HORIZON</b></span>
    </a>

    <button
      class="menu-toggle"
      type="button"
      aria-label="Toggle navigation"
      aria-expanded="false"
      aria-controls="primary-navigation"
    >
      <span class="hamburger-bar"></span>
      <span class="hamburger-bar"></span>
      <span class="hamburger-bar"></span>
    </button>

    <nav class="nav-links" id="primary-navigation" aria-label="Primary">
      <a href="#home">Home</a>
      <a href="#about">About</a>
      <a href="#competitions">Championships</a>
      <a href="#experience">International</a>
      <a href="#activities">Activities</a>
      <a href="#contact">Contact</a>
    </nav>

    <a class="nav-cta" href="#register">
      <span>Register Now</span>
      <svg class="icon-arrow" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M4 12L12 4M12 4H6M12 4V10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </a>
  </header>

  <main>
    <!-- 1. HERO SECTION -->
    <section class="hero" id="home">
      <div class="hero-backdrop-grid" aria-hidden="true"></div>
      <div class="hero-glow" aria-hidden="true"></div>
      <div id="hero-canvas" aria-hidden="true"></div>

      <div class="hero-content">
        <div class="eyebrow">
          <span class="live-dot"></span>
          <span>GLOBAL ROBOTICS EVENT · 2026</span>
        </div>

        <p class="hero-kicker">IMAGINE. BUILD. INNOVATE.</p>

        <div class="hero-title-wrap">
          <div class="hero-title-aura" aria-hidden="true"></div>
          <h1 class="hero-headline" aria-label="Vishwayantra – IRC">
            <span class="hero-title-main">VISHWAYANTRA – IRC</span>
          </h1>
          <p class="hero-subtitle">INTERNATIONAL ROBOTICS CHAMPIONSHIP</p>
          <p class="hero-tagline">THE FUTURE <em class="accent-text">IS ROBOTIC.</em></p>
        </div>

        <p class="hero-description">
          A global stage where young innovators transform bold ideas into
          intelligent machines and shape the next era of autonomous engineering.
        </p>

        <div class="hero-actions">
          <a href="#competitions" class="button-primary magnetic-btn">
            <span>Explore Competitions</span>
            <svg class="icon-arrow" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 12L12 4M12 4H6M12 4V10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </a>
          <a href="#register" class="button-secondary">
            <span>Register Now</span>
            <span class="btn-ring" aria-hidden="true">↓</span>
          </a>
        </div>

        <div class="hero-note">
          <span class="note-line"></span>
          <span>POWERED BY VS TECH HORIZON</span>
        </div>
      </div>

      <div class="hero-side-label" aria-hidden="true">INNOVATION HAS NO LIMITS</div>

      <a href="#about" class="scroll-indicator" aria-label="Scroll to About section">
        <span class="scroll-track"><i class="scroll-thumb"></i></span>
        <span>SCROLL TO EXPLORE</span>
      </a>

      <div class="hero-index" aria-hidden="true">01 <i>/</i> 06</div>
    </section>

    <!-- 2. ABOUT SECTION — PREVIOUS YEAR'S COMPETITION SHOWCASE -->
    <section class="about-story" id="about">
      <div class="about-atmosphere" aria-hidden="true"></div>

      <div class="about-legacy">
        <div class="about-legacy-header">
          <div class="section-tag">02 / ABOUT</div>
          <h3 class="about-legacy-title">Built. Battled. Achieved.</h3>
          <p class="about-legacy-lead">
            A look back at the innovation, creativity and achievements that shaped our robotics journey.
          </p>
        </div>

        <div class="about-legacy-grid">
          ${renderPreviousCompetitions()}
        </div>
      </div>
    </section>

    <!-- 3. COMPETITION SECTION — LIVE 3D ARENAS -->
    <section class="competition-section" id="competitions">
      <div class="competitions-webgl-wrap" aria-hidden="true">
        <canvas id="competitions-webgl"></canvas>
      </div>

      <div class="section-header-split">
        <div>
          <div class="section-tag">03 / THE CHALLENGE</div>
          <h2>Build. Compete.<br /><span class="accent-text">Make history.</span></h2>
        </div>
        <p>
          Explore three signature robotics arenas engineered to test algorithmic precision,
          sensor intelligence, and real-time autonomous strategy.
        </p>
      </div>

      <div class="competition-showcases">
        ${renderCompetitionShowcase()}
      </div>
    </section>

    <!-- 3B. SCHOOL RECOGNITION AND OPPORTUNITIES -->
    ${renderSchoolOpportunitiesSection()}

    <!-- 4. INTERNATIONAL EXPERIENCE — 3D GLOBE (INDIA <-> PHILIPPINES) -->
    <section class="international-section" id="experience">
      <div class="international-grid">
        <div class="international-copy">
          <div class="section-tag">04 / INTERNATIONAL EXPERIENCE</div>
          <h2>Two Nations.<br /><span class="accent-text">One Robotics Horizon.</span></h2>
          <p class="international-lead">
            Connecting young innovators, mentors, and robotics pioneers between
            <strong>India</strong> and the <strong>Philippines</strong> through an
            international exchange of engineering excellence.
          </p>

          <div class="corridor-nodes">
            <button type="button" class="corridor-btn is-active" data-globe-focus="bridge">
              <span class="node-badge cyan"></span>
              <div>
                <strong>Global Bridge</strong>
                <small>India ↔ Philippines Link</small>
              </div>
            </button>
            <button type="button" class="corridor-btn" data-globe-focus="india">
              <span class="node-badge cyan"></span>
              <div>
                <strong>India Hub</strong>
                <small>20.59° N · 78.96° E</small>
              </div>
            </button>
            <button type="button" class="corridor-btn" data-globe-focus="philippines">
              <span class="node-badge violet"></span>
              <div>
                <strong>Philippines Hub</strong>
                <small>14.59° N · 120.98° E</small>
              </div>
            </button>
          </div>

          <div class="international-highlights">
            <div class="highlight-item">
              <span class="highlight-kicker">CROSS-BORDER COLLABORATION</span>
              <p>Joint qualifying rounds, shared engineering standards, and live international finals.</p>
            </div>
            <div class="highlight-item">
              <span class="highlight-kicker">GLOBAL RECOGNITION</span>
              <p>Teams represent their schools and nations on an international STEM stage.</p>
            </div>
          </div>
        </div>

        <div class="globe-stage">
          <div class="globe-aura" aria-hidden="true"></div>
          <div id="globe-canvas" aria-label="Interactive 3D globe showing animated connection between India and the Philippines"></div>
          <div class="globe-legend" aria-label="Country marker color legend">
            <span class="globe-legend-item">
              <span class="globe-legend-dot is-india" aria-hidden="true"></span>
              <span class="globe-legend-name">India</span>
            </span>
            <span class="globe-legend-divider" aria-hidden="true"></span>
            <span class="globe-legend-item">
              <span class="globe-legend-dot is-philippines" aria-hidden="true"></span>
              <span class="globe-legend-name">Philippines</span>
            </span>
          </div>
          <div class="globe-hint">DRAG TO ORBIT · CLICK HUB TO FOCUS</div>
        </div>
      </div>
    </section>

    <!-- 5. ACTIVITIES AND GALLERY -->
    <section class="activities-section" id="activities">
      <div class="section-header-split">
        <div>
          <div class="section-tag">05 / BEYOND THE COMPETITION</div>
          <h2>More than a competition.<br /><span class="accent-text">A world of discovery.</span></h2>
        </div>
        <p>
          Step inside interactive technology zones showcasing combat robotics,
          autonomous speed, precision kinematics, spatial computing, and aerial flight.
        </p>
      </div>

      <div class="activities-gallery">
        ${renderActivitiesGallery()}
      </div>
    </section>

    <!-- 6. REGISTRATION CTA -->
    <section class="register-section" id="register">
      <div class="register-energy-field" aria-hidden="true">
        <div class="energy-ring r1"></div>
        <div class="energy-ring r2"></div>
      </div>
      <div class="register-inner">
        <div class="section-tag">06 / YOUR JOURNEY STARTS HERE</div>
        <h2>Ready to build<br />the <span class="accent-text">future?</span></h2>
        <p>
          Assemble your team, engineer your machine, and step onto the international robotics stage.
          Official team registration portal opens soon.
        </p>
        <div class="register-actions">
          <a
            id="register-cta"
            class="button-primary register-cta-btn magnetic-btn"
            href="#/portal"
            data-registration-url=""
          >
            <span class="btn-glow-layer" aria-hidden="true"></span>
            <span>Register Now</span>
            <svg class="icon-arrow" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 12L12 4M12 4H6M12 4V10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </a>
        </div>
        <span class="register-meta">INDIA ↔ PHILIPPINES · INTERNATIONAL ROBOTICS CHAMPIONSHIP 2026</span>
      </div>

      <div class="support-assistance-wrap" id="support-assistance" aria-labelledby="support-assistance-heading">
        <div class="support-assistance-header">
          <span class="section-tag">SUPPORT &amp; HELPLINE</span>
          <h3 id="support-assistance-heading">NEED ASSISTANCE?</h3>
          <p>
            Our support team is here to help you with technical issues and registration-related queries.
          </p>
        </div>

        <div class="support-assistance-grid">
          <article class="support-card theme-cyan">
            <div class="support-card-glow" aria-hidden="true"></div>
            <div class="support-card-top">
              <div class="support-card-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 13a8 8 0 0 1 16 0" />
                  <path d="M4 13v3a2 2 0 0 0 2 2h1a1 1 0 0 0 1-1v-4a1 1 0 0 0-1-1H4Z" />
                  <path d="M20 13v3a2 2 0 0 1-2 2h-1a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h3Z" />
                  <path d="M18 18v1a3 3 0 0 1-3 3h-3" />
                </svg>
              </div>
              <div class="support-card-heading-group">
                <span class="support-card-kicker">WEBSITE &amp; PORTAL HELP</span>
                <h4>Technical Support</h4>
              </div>
            </div>

            <p class="support-card-desc">
              For website-related issues, technical difficulties, or problems accessing the registration portal.
            </p>

            <div class="support-card-footer">
              <div class="support-phone-block">
                <span class="support-phone-label">HELPLINE NUMBER</span>
                <span class="support-phone-number">8208886220</span>
              </div>
              <a class="support-call-btn support-call-cyan" href="tel:8208886220" aria-label="Call Technical Support at 8208886220">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3.5 4.5a1.5 1.5 0 0 1 1.5-1.5h2.1a1 1 0 0 1 .96.73l.72 2.52a1 1 0 0 1-.34 1.07l-1.2 1a10.5 10.5 0 0 0 4.44 4.44l1-1.2a1 1 0 0 1 1.07-.34l2.52.72a1 1 0 0 1 .73.96V15a1.5 1.5 0 0 1-1.5 1.5h-.75C8.55 16.5 3.5 11.45 3.5 5.25V4.5Z" />
                </svg>
                <span>Call Now</span>
              </a>
            </div>
          </article>

          <article class="support-card theme-violet">
            <div class="support-card-glow" aria-hidden="true"></div>
            <div class="support-card-top">
              <div class="support-card-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M19 8v6" />
                  <path d="M16 11h6" />
                </svg>
              </div>
              <div class="support-card-heading-group">
                <span class="support-card-kicker">SUBMISSION &amp; TEAM QUERIES</span>
                <h4>Registration Support</h4>
              </div>
            </div>

            <p class="support-card-desc">
              For registration difficulties, form submission queries, or assistance with your participant registration.
            </p>

            <div class="support-card-footer">
              <div class="support-phone-block">
                <span class="support-phone-label">HELPLINE NUMBER</span>
                <span class="support-phone-number">9325360357</span>
              </div>
              <a class="support-call-btn support-call-violet" href="tel:9325360357" aria-label="Call Registration Support at 9325360357">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3.5 4.5a1.5 1.5 0 0 1 1.5-1.5h2.1a1 1 0 0 1 .96.73l.72 2.52a1 1 0 0 1-.34 1.07l-1.2 1a10.5 10.5 0 0 0 4.44 4.44l1-1.2a1 1 0 0 1 1.07-.34l2.52.72a1 1 0 0 1 .73.96V15a1.5 1.5 0 0 1-1.5 1.5h-.75C8.55 16.5 3.5 11.45 3.5 5.25V4.5Z" />
                </svg>
                <span>Call Now</span>
              </a>
            </div>
          </article>
        </div>
      </div>
    </section>
  </main>

  <footer id="contact">
    <a class="brand footer-brand" href="#home">
      <img class="brand-logo" src="${vsLogo}" alt="VS Tech Horizon Logo" />
      <span class="brand-name">VS TECH <b>HORIZON</b></span>
    </a>
    <p class="footer-motto">INNOVATION STARTS WITH AN IDEA.</p>
    <div class="footer-meta-actions">
      <span class="footer-copy">© 2026 VS Tech Horizon. All rights reserved.</span>
      <a href="#/admin" class="footer-admin-link" id="footer-admin-link">Admin Login</a>
    </div>
  </footer>

  <!-- Registration Integration Preview Modal (ready for future registration URL hook) -->
  <div class="portal-modal" id="portal-modal" role="dialog" aria-modal="true" aria-labelledby="portal-modal-title" hidden>
    <div class="portal-modal-backdrop" data-close-modal></div>
    <div class="portal-modal-panel">
      <button type="button" class="portal-modal-close" data-close-modal aria-label="Close dialog">×</button>
      <span class="section-tag">REGISTRATION PORTAL</span>
      <h3 id="portal-modal-title">Registration Opening Soon</h3>
      <p>
        Team registration for the <strong>VS Tech Horizon International Robotics Championship</strong>
        (India &amp; Philippines) is being finalized. Stay tuned for official team slots,
        rulebooks, and qualifier dates.
      </p>
      <div class="portal-modal-actions">
        <a href="#competitions" class="button-primary" data-close-modal>
          <span>Review Categories</span>
        </a>
        <button type="button" class="button-ghost" data-close-modal>Close</button>
      </div>
    </div>
  </div>

  <!-- Dedicated Competition Details Root -->
  <div id="competition-detail-root" hidden></div>

  <!-- Dedicated Registration Portal Root -->
  <div id="registration-portal-root"></div>

  <!-- Dedicated Admin Dataset Portal Root -->
  <div id="admin-portal-root"></div>
`;

// Mobile navigation drawer
const menuToggle = document.querySelector(".menu-toggle");
const navLinks = document.querySelector(".nav-links");
const navbar = document.querySelector("#navbar");

if (menuToggle && navLinks) {
  const closeMobileMenu = () => {
    navLinks.classList.remove("open");
    menuToggle.classList.remove("is-open");
    menuToggle.setAttribute("aria-expanded", "false");
  };

  menuToggle.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = navLinks.classList.toggle("open");
    menuToggle.classList.toggle("is-open", isOpen);
    menuToggle.setAttribute("aria-expanded", String(isOpen));
  });

  navLinks.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", closeMobileMenu);
  });

  document.addEventListener("click", (e) => {
    if (navLinks.classList.contains("open") && navbar && !navbar.contains(e.target)) {
      closeMobileMenu();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && navLinks.classList.contains("open")) {
      closeMobileMenu();
      menuToggle.focus();
    }
  });
}

// Navbar scrolled state
window.addEventListener(
  "scroll",
  () => {
    if (navbar) {
      navbar.classList.toggle("is-scrolled", window.scrollY > 36);
    }
  },
  { passive: true }
);

// Initialize 3D scenes: hero immediately, below-the-fold scenes when idle.
let heroController = null;
let journeyController = null;

import("./scenes/heroRobot.js").then((heroModule) => {
  heroController = heroModule.initHeroRobotScene(
    document.querySelector("#hero-canvas")
  );
});

const scheduleBelowFoldScenes =
  typeof window.requestIdleCallback === "function"
    ? (cb) => window.requestIdleCallback(cb, { timeout: 250 })
    : (cb) => window.setTimeout(cb, 80);

scheduleBelowFoldScenes(() => {
  Promise.all([
    import("./scenes/competitionsArena.js"),
    import("./scenes/competitionJourneys.js"),
    import("./scenes/globeExperience.js")
  ]).then(([arenasModule, journeysModule, globeModule]) => {
    arenasModule.initCompetitionArenas(document.querySelector("#competitions"));
    const { initCompetitionJourneys } = journeysModule;
    const initializeCompetitionJourneys = () =>
      initCompetitionJourneys(document.querySelector("#competitions"));
    journeyController = initializeCompetitionJourneys();
    const globeController = globeModule.initGlobeExperience(
      document.querySelector("#globe-canvas")
    );

    document.querySelectorAll("[data-globe-focus]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-globe-focus]").forEach((b) => {
          b.classList.remove("is-active");
        });
        btn.classList.add("is-active");
        globeController.focusHub(btn.dataset.globeFocus);
      });
    });
  });
});

initSchoolOpportunities(document.querySelector("#school-opportunity"));

// Activities gallery hover/click spotlight
document.querySelectorAll(".activity-panel").forEach((panel) => {
  panel.addEventListener("click", () => {
    document.querySelectorAll(".activity-panel").forEach((p) => p.classList.remove("is-featured"));
    panel.classList.add("is-featured");
  });
});

// Registration Portal & existing Register Now buttons
const registerCta = document.querySelector("#register-cta");
const portalModal = document.querySelector("#portal-modal");

let portalControllerImpl = null;
let portalControllerPromise = null;

function loadPortalController() {
  if (!portalControllerPromise) {
    portalControllerPromise = import("./portal/portalView.js").then(
      ({ initRegistrationPortal }) => {
        portalControllerImpl = initRegistrationPortal({
          onClose: () => {
            if (
              window.location.hash.startsWith("#/portal") ||
              window.location.hash === "#/register"
            ) {
              history.replaceState(null, "", "#home");
            }
            ScrollTrigger.refresh();
          }
        });
        return portalControllerImpl;
      }
    );
  }
  return portalControllerPromise;
}

let adminControllerImpl = null;
let adminControllerPromise = null;

function loadAdminController() {
  if (!adminControllerPromise) {
    adminControllerPromise = import("./portal/adminDashboardView.js").then(
      ({ initAdminDashboard }) => {
        adminControllerImpl = initAdminDashboard({
          onClose: () => {
            if (window.location.hash === "#/admin") {
              history.replaceState(null, "", "#home");
            }
            ScrollTrigger.refresh();
          }
        });
        return adminControllerImpl;
      }
    );
  }
  return adminControllerPromise;
}

const portalController = {
  close: () => portalControllerImpl?.close(),
  isOpen: () => portalControllerImpl?.isOpen() ?? false,
  open: (tab, options) => {
    loadPortalController().then((controller) => controller.open(tab, options));
  }
};

const adminController = {
  close: () => adminControllerImpl?.close(),
  isOpen: () => adminControllerImpl?.isOpen() ?? false,
  open: () => {
    loadAdminController().then((controller) => controller.open());
  }
};

const competitionDetailController = initCompetitionDetails({
  rootEl: document.querySelector("#competition-detail-root"),
  onBack: () => {
    competitionDetailController.close();
    if (window.location.hash.startsWith("#/competitions/")) {
      history.replaceState(null, "", "#competitions");
    }
    ScrollTrigger.refresh();
    document.querySelector("#competitions")?.scrollIntoView({ behavior: "auto" });
  },
  onRegister: (competition) => {
    competitionDetailController.close();
    openPortalView("register", { competition });
  }
});

function openCompetitionView(competitionId) {
  const comp = getCompetitionById(competitionId);
  if (!comp) return;
  journeyController?.collapseAll();
  portalController.close();
  adminController.close();
  const targetHash = `#/competitions/${comp.id}`;
  if (window.location.hash !== targetHash) {
    history.pushState(null, "", targetHash);
  }
  competitionDetailController.open(comp);
}

document.querySelectorAll("[data-view-competition]").forEach((btn) => {
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    openCompetitionView(btn.dataset.viewCompetition);
  });
});

function openPortalView(tab = "register", options = {}) {
  journeyController?.collapseAll();
  adminController.close();
  competitionDetailController.close();
  const targetHash =
    tab === "login" ? "#/portal/login" : tab === "entry" ? "#/register" : "#/portal";
  if (window.location.hash !== targetHash) {
    history.pushState(null, "", targetHash);
  }
  portalController.open(tab, options);
}

document.querySelectorAll('.nav-cta, .hero-actions a[href="#register"]').forEach((btn) => {
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    openPortalView("entry");
  });
});

function closeModal() {
  if (!portalModal) return;
  portalModal.hidden = true;
  document.body.classList.remove("modal-open");
}

if (registerCta) {
  registerCta.addEventListener("click", (e) => {
    const targetUrl = registerCta.dataset.registrationUrl?.trim();
    if (targetUrl) {
      registerCta.setAttribute("href", targetUrl);
      return;
    }
    e.preventDefault();
    openPortalView("register");
  });
}

if (portalModal) {
  portalModal.querySelectorAll("[data-close-modal]").forEach((el) => {
    el.addEventListener("click", closeModal);
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !portalModal.hidden) closeModal();
  });
}

window.addEventListener("hashchange", () => {
  const matchedComp = parseCompetitionHash(window.location.hash);
  if (window.location.hash === "#/admin") {
    competitionDetailController.close();
    portalController.close();
    adminController.open();
  } else if (window.location.hash === "#/register") {
    competitionDetailController.close();
    adminController.close();
    portalController.open("entry");
  } else if (window.location.hash === "#/portal/login") {
    competitionDetailController.close();
    adminController.close();
    portalController.open("login");
  } else if (window.location.hash === "#/portal") {
    competitionDetailController.close();
    adminController.close();
    portalController.open("register");
  } else if (matchedComp) {
    portalController.close();
    adminController.close();
    competitionDetailController.open(matchedComp);
  } else {
    if (competitionDetailController.isOpen()) competitionDetailController.close();
    if (portalController.isOpen()) portalController.close();
    if (adminController.isOpen()) adminController.close();
  }
});

const initialMatchedComp = parseCompetitionHash(window.location.hash);
if (window.location.hash === "#/admin") {
  adminController.open();
} else if (window.location.hash === "#/register") {
  portalController.open("entry");
} else if (window.location.hash === "#/portal/login") {
  portalController.open("login");
} else if (window.location.hash === "#/portal") {
  portalController.open("register");
} else if (initialMatchedComp) {
  competitionDetailController.open(initialMatchedComp);
}

// Magnetic subtle button motion (desktop pointer only)
if (!prefersReducedMotion() && window.matchMedia("(pointer: fine)").matches) {
  document.querySelectorAll(".magnetic-btn").forEach((btn) => {
    btn.addEventListener("pointermove", (e) => {
      const r = btn.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) * 0.18;
      const dy = (e.clientY - (r.top + r.height / 2)) * 0.22;
      gsap.to(btn, { x: dx, y: dy, duration: 0.3, ease: "power2.out" });
    });
    btn.addEventListener("pointerleave", () => {
      gsap.to(btn, { x: 0, y: 0, duration: 0.45, ease: "elastic.out(1, 0.5)" });
    });
  });
}

// GSAP Cinematic Entrance & ScrollTrigger Choreography
const isReduced = prefersReducedMotion();

if (!isReduced) {
  // Hero entrance
  const heroTl = gsap.timeline({ defaults: { ease: "power3.out" } });
  heroTl
    .from(".navbar", { y: -28, opacity: 0, duration: 0.8 })
    .from(".hero .eyebrow, .hero-kicker", { y: 20, opacity: 0, duration: 0.7, stagger: 0.1 }, "-=0.45")
    .from(".hero-headline", { y: 24, scale: 0.94, opacity: 0, duration: 0.95, ease: "power3.out", clearProps: "transform" }, "-=0.35")
    .from(".hero-subtitle, .hero-tagline", { y: 16, opacity: 0, duration: 0.7, stagger: 0.1 }, "-=0.55")
    .from(".hero-description, .hero-actions, .hero-note", { y: 24, opacity: 0, duration: 0.75, stagger: 0.1 }, "-=0.5")
    .from(".hero-side-label, .scroll-indicator, .hero-index", { opacity: 0, duration: 0.8 }, "-=0.4");

  // Hero scroll parallax
  ScrollTrigger.create({
    trigger: ".hero",
    start: "top top",
    end: "bottom top",
    scrub: true,
    onUpdate: (self) => {
      heroController?.setScrollProgress(self.progress);
      gsap.set(".hero-content", { y: self.progress * 55, opacity: 1 - self.progress * 0.55 });
    }
  });

  // About Section: Previous Year's Competition Showcase animations
  gsap.from(".about-legacy-header > *", {
    scrollTrigger: {
      trigger: ".about-legacy",
      start: "top 80%"
    },
    y: 34,
    opacity: 0,
    duration: 0.85,
    stagger: 0.12,
    ease: "power3.out"
  });

  gsap.utils.toArray(".legacy-card").forEach((card, idx) => {
    gsap.from(card, {
      scrollTrigger: {
        trigger: card,
        start: "top 88%"
      },
      y: 44,
      opacity: 0,
      duration: 0.75,
      delay: (idx % 3) * 0.08,
      ease: "power3.out"
    });
  });

  gsap.utils.toArray(".legacy-photo-parallax").forEach((layer) => {
    gsap.fromTo(
      layer,
      { yPercent: -4, scale: 1.07 },
      {
        yPercent: 4,
        scale: 1,
        ease: "none",
        scrollTrigger: {
          trigger: layer.closest(".legacy-card"),
          start: "top bottom",
          end: "bottom top",
          scrub: true
        }
      }
    );
  });

  // Competitions entrance
  gsap.from(".competition-showcase-column", {
    scrollTrigger: {
      trigger: ".competition-showcases",
      start: "top 80%"
    },
    y: 55,
    opacity: 0,
    duration: 0.85,
    stagger: 0.16,
    ease: "power3.out"
  });

  // School recognition & opportunities entrance
  gsap.from(".school-opportunity-header > *", {
    scrollTrigger: {
      trigger: ".school-opportunity-section",
      start: "top 84%"
    },
    y: 28,
    opacity: 0,
    duration: 0.78,
    stagger: 0.1,
    ease: "power3.out",
    clearProps: "transform"
  });

  gsap.from(".school-opportunity-card", {
    scrollTrigger: {
      trigger: ".school-opportunities-grid",
      start: "top 84%"
    },
    y: 42,
    scale: 0.96,
    opacity: 0,
    duration: 0.82,
    stagger: { amount: 0.42, from: "start" },
    ease: "power3.out",
    clearProps: "transform"
  });

  // International section entrance
  gsap.from(".international-copy > *, .globe-stage", {
    scrollTrigger: {
      trigger: ".international-section",
      start: "top 78%"
    },
    y: 40,
    opacity: 0,
    duration: 0.85,
    stagger: 0.12,
    ease: "power3.out"
  });

  // Activities staggered reveal
  gsap.from(".activity-panel", {
    scrollTrigger: {
      trigger: ".activities-gallery",
      start: "top 82%"
    },
    y: 45,
    opacity: 0,
    duration: 0.8,
    stagger: 0.12,
    ease: "power3.out"
  });

  // Registration CTA reveal
  gsap.from(".register-inner > *", {
    scrollTrigger: {
      trigger: ".register-section",
      start: "top 80%"
    },
    y: 36,
    opacity: 0,
    duration: 0.85,
    stagger: 0.12,
    ease: "power3.out"
  });

  window.addEventListener("load", () => ScrollTrigger.refresh());
}
