export const SCHOOL_OPPORTUNITY_HEADER = Object.freeze({
  kicker: "SCHOOL RECOGNITION & OPPORTUNITIES",
  titlePlain: "A New Opportunity",
  titleAccent: "for Your School",
  subtitle:
    "Be part of an international robotics journey and bring new opportunities, recognition, and robotics exposure to your school."
});

export const SCHOOL_OPPORTUNITIES = Object.freeze([
  {
    id: "international-coverage",
    number: "01",
    tag: "GLOBAL RECOGNITION",
    theme: "cyan",
    icon: "globe",
    title: "International Coverage",
    subheading: null,
    description:
      "Give your school an opportunity to gain international recognition through participation in a global robotics competition. Showcase your school's talent, innovation, and achievements to a wider international audience.",
    highlight: {
      label: null,
      badge: "GLOBAL RECOGNITION",
      valueBadge: "INTERNATIONAL EXPOSURE",
      text: "Showcase your school's participation and robotics achievements on an international platform."
    }
  },
  {
    id: "start-robotics",
    number: "02",
    tag: "ROBOTICS LAB & TRAINING",
    theme: "cyan",
    icon: "robotics",
    title: "Start Robotics at Your School",
    subheading: "Robotics Training & Lab Support",
    description:
      "Get an opportunity to introduce and start robotics activities at your school with guided robotics training.",
    highlight: {
      label: "Special Eligibility Criteria",
      badge: "MIN. 50 GROUPS",
      valueBadge: "₹50,000 ROBOTICS KIT / LAB",
      text: "If a minimum of 50 groups register from your school, the school will receive a Robotics Kit/Lab worth ₹50,000."
    }
  },
  {
    id: "participation-trophy",
    number: "03",
    tag: "HONOR & AWARD",
    theme: "violet",
    icon: "trophy",
    title: "School Participation Trophy",
    subheading: null,
    description:
      "Your school will receive a special participation trophy in recognition of its involvement.",
    highlight: null
  },
  {
    id: "standee-promotion",
    number: "04",
    tag: "CAMPUS BRANDING",
    theme: "blue",
    icon: "standee",
    title: "Regular-Size Standee Promotion",
    subheading: null,
    description:
      "Get promotional visibility for your school through a regular-size standee.",
    highlight: null
  }
]);

const ICONS = {
  globe: `
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <circle cx="16" cy="16" r="10.5" stroke="currentColor" stroke-width="1.65"/>
      <ellipse cx="16" cy="16" rx="5.2" ry="10.5" stroke="currentColor" stroke-width="1.45"/>
      <path d="M5.8 12.6h20.4M5.8 19.4h20.4" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>
      <path d="M23.2 4.6a7.6 7.6 0 0 1 4.2 4.2" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" opacity="0.72"/>
      <circle cx="25.2" cy="6.8" r="2.2" fill="currentColor"/>
    </svg>
  `,
  robotics: `
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="7" y="9.5" width="18" height="14" rx="4" stroke="currentColor" stroke-width="1.65"/>
      <path d="M16 4.8v4.7M12.5 4.8h7" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"/>
      <circle cx="12.2" cy="15.8" r="1.75" fill="currentColor"/>
      <circle cx="19.8" cy="15.8" r="1.75" fill="currentColor"/>
      <path d="M12 19.8h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M4.2 14.5v3.5M27.8 14.5v3.5M11 23.5v3M21 23.5v3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.8"/>
    </svg>
  `,
  trophy: `
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M10 6h12v7.2a6 6 0 0 1-12 0V6Z" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>
      <path d="M10 8.5H6.5a2.2 2.2 0 0 0-2.2 2.2v1.3a3.6 3.6 0 0 0 3.6 3.6H10M22 8.5h3.5a2.2 2.2 0 0 1 2.2 2.2v1.3a3.6 3.6 0 0 1-3.6 3.6H22" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M16 19.2v4.6M11 26h10" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"/>
      <path d="M16 9.2l.85 1.7 1.85.27-1.35 1.32.32 1.85L16 13.47l-1.67.87.32-1.85-1.35-1.32 1.85-.27L16 9.2Z" fill="currentColor" opacity="0.85"/>
    </svg>
  `,
  standee: `
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="9.2" y="4.5" width="13.6" height="19.2" rx="2.2" stroke="currentColor" stroke-width="1.65"/>
      <path d="M12.4 9.6h7.2M12.4 13.4h7.2M12.4 17.2h4.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M13 23.7v3.1M19 23.7v3.1M10 27h12" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"/>
      <circle cx="19.5" cy="17.2" r="1.2" fill="currentColor"/>
    </svg>
  `
};

const ILLUSTRATIONS = {
  "international-coverage": `
    <svg viewBox="0 0 180 104" fill="none" class="school-opp-svg" aria-hidden="true">
      <defs>
        <radialGradient id="oppGlobeFill" cx="42%" cy="38%" r="60%">
          <stop offset="0%" stop-color="#00f0ff" stop-opacity="0.34"/>
          <stop offset="62%" stop-color="#2979ff" stop-opacity="0.18"/>
          <stop offset="100%" stop-color="#050b1c" stop-opacity="0.05"/>
        </radialGradient>
        <linearGradient id="oppGlobeArc" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#00f0ff" stop-opacity="0.15"/>
          <stop offset="50%" stop-color="#00f0ff" stop-opacity="0.95"/>
          <stop offset="100%" stop-color="#9d5cff" stop-opacity="0.85"/>
        </linearGradient>
      </defs>
      <ellipse cx="90" cy="54" rx="56" ry="38" fill="url(#oppGlobeFill)" opacity="0.55"/>
      <circle cx="90" cy="54" r="31" fill="url(#oppGlobeFill)" stroke="#00f0ff" stroke-opacity="0.65" stroke-width="1.6"/>
      <ellipse cx="90" cy="54" rx="15" ry="31" stroke="#38bdf8" stroke-opacity="0.45" stroke-width="1.2"/>
      <path d="M61 44h58M59 54h62M61 64h58" stroke="#38bdf8" stroke-opacity="0.35" stroke-width="1.1" stroke-linecap="round"/>
      <ellipse cx="90" cy="54" rx="46" ry="15" transform="rotate(-18 90 54)" stroke="url(#oppGlobeArc)" stroke-width="1.5" stroke-dasharray="5 4"/>
      <path d="M72 47 C84 35, 102 36, 112 49" stroke="#86f8ff" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="72" cy="47" r="3" fill="#00f0ff"/>
      <circle cx="112" cy="49" r="3" fill="#9d5cff"/>
      <!-- Broadcast / Media Waves -->
      <path d="M132 30a18 18 0 0 1 8 15" stroke="#00f0ff" stroke-opacity="0.72" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M137 25a25 25 0 0 1 11 21" stroke="#00f0ff" stroke-opacity="0.38" stroke-width="1.3" stroke-linecap="round"/>
      <circle cx="43" cy="36" r="2.2" fill="#00f0ff" fill-opacity="0.8"/>
      <circle cx="137" cy="68" r="2" fill="#9d5cff" fill-opacity="0.85"/>
    </svg>
  `,
  "start-robotics": `
    <svg viewBox="0 0 180 104" fill="none" class="school-opp-svg" aria-hidden="true">
      <defs>
        <radialGradient id="oppLabGlow" cx="50%" cy="54%" r="54%">
          <stop offset="0%" stop-color="#00f0ff" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="#050b1c" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <ellipse cx="90" cy="58" rx="68" ry="34" fill="url(#oppLabGlow)"/>
      <!-- Robotics Kit Case -->
      <rect x="26" y="47" width="54" height="35" rx="6" fill="#0a1a3e" stroke="#00f0ff" stroke-width="1.6"/>
      <path d="M44 47v-4.5a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3V47" stroke="#00f0ff" stroke-width="1.5"/>
      <rect x="33" y="55" width="17" height="14" rx="2.5" fill="#0f295c" stroke="#38bdf8" stroke-opacity="0.7" stroke-width="1.1"/>
      <circle cx="64" cy="60" r="5.5" stroke="#00f0ff" stroke-width="1.4"/>
      <circle cx="64" cy="60" r="1.8" fill="#00f0ff"/>
      <path d="M56 74h17" stroke="#86f8ff" stroke-opacity="0.75" stroke-width="1.4" stroke-linecap="round"/>
      <!-- School Lab Station & Articulated Mini Robotic Arm -->
      <rect x="92" y="64" width="60" height="18" rx="4.5" fill="#0d1e48" stroke="#2979ff" stroke-width="1.5"/>
      <path d="M113 64 L122 41 L142 35" stroke="#00f0ff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="113" cy="64" r="3.4" fill="#00f0ff"/>
      <circle cx="122" cy="41" r="3.2" fill="#86f8ff"/>
      <path d="M142 31l6 2-2 6" stroke="#9d5cff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Sensor Rover Core -->
      <circle cx="104" cy="73" r="2.2" fill="#00f0ff"/>
      <circle cx="113" cy="73" r="2.2" fill="#9d5cff"/>
      <rect x="122" y="70" width="22" height="6" rx="2" fill="#132c63" stroke="#00f0ff" stroke-opacity="0.55"/>
      <rect x="115" y="13" width="48" height="16" rx="8" fill="#07223d" stroke="#00f0ff" stroke-opacity="0.78" stroke-width="1.15"/>
      <text x="139" y="24" text-anchor="middle" fill="#b8fbff" font-family="JetBrains Mono, monospace" font-size="8.5" font-weight="700">₹50K LAB</text>
    </svg>
  `,
  "participation-trophy": `
    <svg viewBox="0 0 180 104" fill="none" class="school-opp-svg" aria-hidden="true">
      <defs>
        <radialGradient id="oppTrophyGlow" cx="50%" cy="46%" r="50%">
          <stop offset="0%" stop-color="#9d5cff" stop-opacity="0.34"/>
          <stop offset="65%" stop-color="#2979ff" stop-opacity="0.14"/>
          <stop offset="100%" stop-color="#050b1c" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="oppCupGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#86f8ff" stop-opacity="0.38"/>
          <stop offset="50%" stop-color="#2979ff" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#9d5cff" stop-opacity="0.45"/>
        </linearGradient>
      </defs>
      <ellipse cx="90" cy="54" rx="60" ry="38" fill="url(#oppTrophyGlow)"/>
      <!-- Laurel Arcs -->
      <path d="M52 72c-10-10-11-26-3-38" stroke="#00f0ff" stroke-opacity="0.45" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="3 4"/>
      <path d="M128 72c10-10 11-26 3-38" stroke="#9d5cff" stroke-opacity="0.5" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="3 4"/>
      <!-- Cup & Handles -->
      <path d="M68 23h44v22c0 12.2-9.8 22-22 22s-22-9.8-22-22V23Z" fill="url(#oppCupGrad)" stroke="#c292ff" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M68 29H55a7 7 0 0 0-7 7v3.5a10.5 10.5 0 0 0 10.5 10.5H68M112 29h13a7 7 0 0 1 7 7v3.5a10.5 10.5 0 0 1-10.5 10.5H112" stroke="#86f8ff" stroke-width="1.6" stroke-linecap="round"/>
      <!-- Star Emblem -->
      <path d="M90 32.5l2.7 5.5 6 .88-4.35 4.24 1.03 5.98L90 46.28l-5.38 2.82 1.03-5.98-4.35-4.24 6-.88L90 32.5Z" fill="#00f0ff" fill-opacity="0.88"/>
      <!-- Pedestal -->
      <path d="M90 67v12" stroke="#c292ff" stroke-width="2.4" stroke-linecap="round"/>
      <rect x="70" y="79" width="40" height="7" rx="2.5" fill="#141e4a" stroke="#9d5cff" stroke-width="1.4"/>
      <rect x="62" y="86" width="56" height="7" rx="3" fill="#0d173a" stroke="#00f0ff" stroke-opacity="0.6" stroke-width="1.3"/>
      <circle cx="56" cy="24" r="1.8" fill="#00f0ff"/>
      <circle cx="126" cy="22" r="2" fill="#c292ff"/>
    </svg>
  `,
  "standee-promotion": `
    <svg viewBox="0 0 180 104" fill="none" class="school-opp-svg" aria-hidden="true">
      <defs>
        <radialGradient id="oppStandeeGlow" cx="50%" cy="54%" r="52%">
          <stop offset="0%" stop-color="#2979ff" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="#050b1c" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="oppBannerGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#0f2f6a"/>
          <stop offset="100%" stop-color="#091534"/>
        </linearGradient>
      </defs>
      <ellipse cx="90" cy="58" rx="64" ry="34" fill="url(#oppStandeeGlow)"/>
      <!-- Campus Event Floor -->
      <ellipse cx="90" cy="88" rx="44" ry="6" fill="#0d2354" fill-opacity="0.6" stroke="#2979ff" stroke-opacity="0.4"/>
      <!-- Promotional Roll-up Standee -->
      <rect x="65" y="14" width="50" height="68" rx="4" fill="url(#oppBannerGrad)" stroke="#00f0ff" stroke-width="1.6"/>
      <rect x="70" y="19" width="40" height="12" rx="2.5" fill="#00f0ff" fill-opacity="0.22" stroke="#00f0ff" stroke-opacity="0.65"/>
      <circle cx="90" cy="43" r="7.5" fill="#133372" stroke="#7ab8ff" stroke-width="1.4"/>
      <circle cx="90" cy="43" r="2.8" fill="#00f0ff"/>
      <path d="M73 57h34M76 63h28M79 69h22" stroke="#b7d4ff" stroke-opacity="0.82" stroke-width="1.6" stroke-linecap="round"/>
      <!-- Aluminum Base Cassette -->
      <rect x="61" y="81" width="58" height="6" rx="3" fill="#162d66" stroke="#7ab8ff" stroke-width="1.4"/>
      <!-- Spotlight Accent Beams -->
      <path d="M40 28l18 10M140 28l-18 10" stroke="#00f0ff" stroke-opacity="0.48" stroke-width="1.3" stroke-linecap="round" stroke-dasharray="3 3"/>
      <circle cx="38" cy="27" r="2.2" fill="#00f0ff"/>
      <circle cx="142" cy="27" r="2.2" fill="#9d5cff"/>
    </svg>
  `
};

export function renderSchoolOpportunityCard(item, index = 0) {
  const iconSvg = ICONS[item.icon] || ICONS.robotics;
  const illustrationSvg = ILLUSTRATIONS[item.id] || "";
  const featuredClass = item.highlight ? " is-featured" : "";
  const subheadingMarkup = item.subheading
    ? `<p class="school-opp-subheading">${item.subheading}</p>`
    : "";
  const highlightBlock = item.highlight
    ? `
        <div class="school-opp-criteria">
          ${
            item.highlight.label || item.highlight.badge
              ? `<div class="school-opp-criteria-top">
            ${
              item.highlight.label
                ? `<span class="school-opp-criteria-label">${item.highlight.label}</span>`
                : ""
            }
            ${
              item.highlight.badge
                ? `<span class="school-opp-criteria-badge">${item.highlight.badge}</span>`
                : ""
            }
          </div>`
              : ""
          }
          <div class="school-opp-value-pill">${item.highlight.valueBadge}</div>
          <p class="school-opp-criteria-text">${item.highlight.text}</p>
        </div>
      `
    : "";

  return `
    <article
      class="school-opportunity-card theme-${item.theme}${featuredClass}"
      data-school-opportunity="${item.id}"
      style="--opp-float-delay: ${(index * 0.45).toFixed(2)}s;"
      tabindex="0"
    >
      <span class="school-opp-border-glow" aria-hidden="true"></span>
      <span class="school-opp-spotlight" aria-hidden="true"></span>
      <div class="school-opp-head">
        <div class="school-opp-icon-wrap" aria-hidden="true">
          <div class="school-opp-icon">
            ${iconSvg}
          </div>
        </div>
        <div class="school-opp-meta">
          <span class="school-opp-tag">${item.tag}</span>
          <span class="school-opp-num">${item.number}</span>
        </div>
      </div>
      <div class="school-opp-visual" aria-hidden="true">
        ${illustrationSvg}
      </div>
      <div class="school-opp-body">
        <h3>${item.title}</h3>
        ${subheadingMarkup}
        <p class="school-opp-desc">${item.description}</p>
        ${highlightBlock}
      </div>
    </article>
  `;
}

export function renderSchoolOpportunitiesSection() {
  return `
    <section
      class="school-opportunity-section"
      id="school-opportunity"
      aria-labelledby="school-opportunity-heading"
    >
      <div class="school-opportunity-aura" aria-hidden="true"></div>
      <div class="school-opportunity-grid-bg" aria-hidden="true"></div>
      <div class="school-opportunity-inner">
        <div class="school-opportunity-header">
          <div class="section-tag">${SCHOOL_OPPORTUNITY_HEADER.kicker}</div>
          <h2 id="school-opportunity-heading">
            ${SCHOOL_OPPORTUNITY_HEADER.titlePlain}
            <span class="accent-text">${SCHOOL_OPPORTUNITY_HEADER.titleAccent}</span>
          </h2>
          <p class="school-opportunity-subtitle">
            ${SCHOOL_OPPORTUNITY_HEADER.subtitle}
          </p>
        </div>

        <div class="school-opportunities-grid">
          ${SCHOOL_OPPORTUNITIES.map((item, idx) => renderSchoolOpportunityCard(item, idx)).join("")}
        </div>
      </div>
    </section>
  `;
}

export function initSchoolOpportunities(root, options = {}) {
  if (!root) return { destroy() {} };

  const cards = Array.from(root.querySelectorAll(".school-opportunity-card"));
  if (!cards.length) return { destroy() {} };

  const prefersReduced =
    typeof options.reducedMotion === "boolean"
      ? options.reducedMotion
      : typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const isFinePointer =
    typeof options.finePointer === "boolean"
      ? options.finePointer
      : typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: fine)").matches;

  if (prefersReduced || !isFinePointer) {
    return { destroy() {} };
  }

  const maxTiltDeg = Number.isFinite(options.maxTiltDeg) ? options.maxTiltDeg : 6.5;
  const cleanups = [];

  for (const card of cards) {
    let rafId = 0;

    const resetTilt = () => {
      if (rafId && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      card.classList.remove("is-tilting");
      card.style.setProperty("--opp-tilt-x", "0deg");
      card.style.setProperty("--opp-tilt-y", "0deg");
      card.style.setProperty("--opp-spot-x", "50%");
      card.style.setProperty("--opp-spot-y", "25%");
    };

    const handleMove = (event) => {
      const rect = card.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;

      const relX = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const relY = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
      const rotateY = ((relX - 0.5) * 2 * maxTiltDeg).toFixed(2);
      const rotateX = ((0.5 - relY) * 2 * maxTiltDeg).toFixed(2);
      const spotX = `${(relX * 100).toFixed(1)}%`;
      const spotY = `${(relY * 100).toFixed(1)}%`;

      const apply = () => {
        rafId = 0;
        card.classList.add("is-tilting");
        card.style.setProperty("--opp-tilt-x", `${rotateX}deg`);
        card.style.setProperty("--opp-tilt-y", `${rotateY}deg`);
        card.style.setProperty("--opp-spot-x", spotX);
        card.style.setProperty("--opp-spot-y", spotY);
      };

      if (typeof requestAnimationFrame === "function") {
        if (rafId && typeof cancelAnimationFrame === "function") {
          cancelAnimationFrame(rafId);
        }
        rafId = requestAnimationFrame(apply);
      } else {
        apply();
      }
    };

    const handleEnter = (event) => {
      handleMove(event);
    };

    card.addEventListener("pointerenter", handleEnter);
    card.addEventListener("pointermove", handleMove);
    card.addEventListener("pointerleave", resetTilt);
    card.addEventListener("pointercancel", resetTilt);

    cleanups.push(() => {
      resetTilt();
      card.removeEventListener("pointerenter", handleEnter);
      card.removeEventListener("pointermove", handleMove);
      card.removeEventListener("pointerleave", resetTilt);
      card.removeEventListener("pointercancel", resetTilt);
    });
  }

  return {
    destroy() {
      cleanups.forEach((fn) => fn());
    }
  };
}
