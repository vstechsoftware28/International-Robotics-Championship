import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  SCHOOL_OPPORTUNITY_HEADER,
  SCHOOL_OPPORTUNITIES,
  renderSchoolOpportunitiesSection,
  initSchoolOpportunities
} from "../src/competitions/schoolOpportunities.js";

function createFakeCard() {
  const listeners = new Map();
  const styles = new Map();
  const classes = new Set();
  return {
    getBoundingClientRect: () => ({ left: 100, top: 200, width: 200, height: 100 }),
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    removeEventListener(type) {
      listeners.delete(type);
    },
    dispatch(type, event = {}) {
      const fn = listeners.get(type);
      if (fn) fn(event);
    },
    classList: {
      add: (cls) => classes.add(cls),
      remove: (cls) => classes.delete(cls),
      contains: (cls) => classes.has(cls)
    },
    style: {
      setProperty: (k, v) => styles.set(k, v),
      getPropertyValue: (k) => styles.get(k) || ""
    },
    listeners
  };
}

test("SCHOOL_OPPORTUNITIES defines the 4 combined school recognition and opportunity items", () => {
  assert.equal(SCHOOL_OPPORTUNITIES.length, 4);
  assert.deepEqual(
    SCHOOL_OPPORTUNITIES.map((item) => item.title),
    [
      "International Coverage",
      "Start Robotics at Your School",
      "School Participation Trophy",
      "Regular-Size Standee Promotion"
    ]
  );
  assert.equal(SCHOOL_OPPORTUNITIES[1].subheading, "Robotics Training & Lab Support");

  const headingCombined = `${SCHOOL_OPPORTUNITY_HEADER.kicker} ${SCHOOL_OPPORTUNITY_HEADER.titlePlain} ${SCHOOL_OPPORTUNITY_HEADER.titleAccent} ${SCHOOL_OPPORTUNITY_HEADER.subtitle}`;
  assert.ok(headingCombined.includes("A New Opportunity"));
  assert.ok(headingCombined.includes("for Your School"));
  assert.ok(
    !headingCombined.toLowerCase().includes("benefits"),
    "Heading area must not contain the word Benefits"
  );
});

test("renderSchoolOpportunitiesSection renders 4 cards with combined Robotics Training & Lab Support and 50-group ₹50,000 criteria", () => {
  const html = renderSchoolOpportunitiesSection();

  assert.ok(html.includes('id="school-opportunity"'));
  assert.ok(html.includes("A New Opportunity"));
  assert.ok(html.includes("for Your School"));
  assert.ok(
    html.includes(
      "Be part of an international robotics journey and bring new opportunities, recognition, and robotics exposure to your school."
    )
  );
  assert.ok(
    html.includes(
      "Give your school an opportunity to gain international recognition through participation in a global robotics competition. Showcase your school's talent, innovation, and achievements to a wider international audience."
    )
  );
  assert.ok(html.includes("GLOBAL RECOGNITION"));
  assert.ok(html.includes("INTERNATIONAL EXPOSURE"));
  assert.ok(
    html.includes(
      "Showcase your school's participation and robotics achievements on an international platform."
    )
  );
  assert.ok(!html.includes(">null<"));
  assert.ok(html.includes("Start Robotics at Your School"));
  assert.ok(html.includes("Robotics Training &amp; Lab Support") || html.includes("Robotics Training & Lab Support"));
  assert.ok(html.includes("Special Eligibility Criteria"));
  assert.ok(html.includes("MIN. 50 GROUPS"));
  assert.ok(html.includes("₹50,000 ROBOTICS KIT / LAB"));
  assert.ok(
    html.includes(
      "If a minimum of 50 groups register from your school, the school will receive a Robotics Kit/Lab worth ₹50,000."
    )
  );
  assert.ok(
    html.includes(
      "Your school will receive a special participation trophy in recognition of its involvement."
    )
  );
  assert.ok(
    html.includes(
      "Get promotional visibility for your school through a regular-size standee."
    )
  );
  assert.ok(!html.includes('data-school-opportunity="robotics-training-lab"'));
  assert.equal(html.match(/class="school-opportunity-card /g)?.length, 4);
  assert.ok(html.includes("school-opp-border-glow"));
  assert.ok(html.includes("school-opp-spotlight"));
  assert.ok(html.includes("school-opp-visual"));
  assert.ok(html.includes("school-opp-svg"));
  assert.ok(html.includes("oppGlobeFill"));
  assert.ok(html.includes("oppLabGlow"));
  assert.ok(html.includes("oppTrophyGlow"));
  assert.ok(html.includes("oppStandeeGlow"));
  assert.ok(html.includes("<svg"));
});

test("initSchoolOpportunities drives 3D pointer tilt and respects reduced-motion accessibility", () => {
  const card = createFakeCard();
  const root = { querySelectorAll: () => [card] };

  const disabledController = initSchoolOpportunities(root, {
    reducedMotion: true,
    finePointer: true
  });
  assert.equal(card.listeners.size, 0);
  disabledController.destroy();

  const controller = initSchoolOpportunities(root, {
    reducedMotion: false,
    finePointer: true,
    maxTiltDeg: 6
  });
  card.dispatch("pointermove", { clientX: 250, clientY: 225 });
  assert.equal(card.classList.contains("is-tilting"), true);
  assert.equal(card.style.getPropertyValue("--opp-tilt-y"), "3.00deg");
  assert.equal(card.style.getPropertyValue("--opp-tilt-x"), "3.00deg");
  assert.equal(card.style.getPropertyValue("--opp-spot-x"), "75.0%");
  assert.equal(card.style.getPropertyValue("--opp-spot-y"), "25.0%");

  card.dispatch("pointerleave");
  assert.equal(card.classList.contains("is-tilting"), false);
  assert.equal(card.style.getPropertyValue("--opp-tilt-x"), "0deg");
  assert.equal(card.style.getPropertyValue("--opp-tilt-y"), "0deg");

  controller.destroy();
  assert.equal(card.listeners.size, 0);
});

test("src/main.js wires School Recognition section and controller below #competitions without altering 3D Explorer", () => {
  const mainSource = fs.readFileSync(
    path.resolve("src/main.js"),
    "utf8"
  );
  const cssSource = fs.readFileSync(
    path.resolve("src/style.css"),
    "utf8"
  );

  const compShowcasesIdx = mainSource.indexOf('<div class="competition-showcases">');
  const oppIdx = mainSource.indexOf("${renderSchoolOpportunitiesSection()}");
  const intlIdx = mainSource.indexOf('<section class="international-section" id="experience">');

  assert.ok(compShowcasesIdx > 0);
  assert.ok(oppIdx > compShowcasesIdx);
  assert.ok(intlIdx > oppIdx);
  assert.ok(mainSource.includes("initSchoolOpportunities(document.querySelector(\"#school-opportunity\"))"));
  assert.ok(mainSource.includes('clearProps: "transform"'));
  assert.ok(mainSource.includes("renderJourneyDockMarkup(item.id, idx)"));

  assert.ok(cssSource.includes(".school-opportunity-section"));
  assert.ok(cssSource.includes(".school-opp-border-glow"));
  assert.ok(cssSource.includes("@keyframes oppBorderFlow"));
  assert.ok(cssSource.includes("@keyframes oppIconFloat"));
  assert.ok(cssSource.includes(".school-opp-value-pill"));
  assert.ok(cssSource.includes(".school-opp-visual"));
  assert.ok(cssSource.includes(".school-opp-svg"));
});
