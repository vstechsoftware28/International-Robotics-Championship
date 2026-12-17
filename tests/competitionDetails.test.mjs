import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  COMPETITIONS_DATA,
  getCompetitionById,
  parseCompetitionHash,
  renderCompetitionDetailsMarkup,
  initCompetitionDetails
} from "../src/competitions/competitionDetails.js";

const ROOT = path.resolve(import.meta.dirname, "..");

test("COMPETITIONS_DATA defines three isolated robotics competitions", () => {
  assert.equal(COMPETITIONS_DATA.length, 3);
  assert.deepEqual(
    COMPETITIONS_DATA.map((c) => c.id),
    ["maze", "obstacle", "soccer"]
  );

  assert.equal(getCompetitionById("maze")?.title, "Maze Solver");
  assert.equal(getCompetitionById("obstacle")?.title, "Escape Through the Obstacle");
  assert.equal(getCompetitionById("soccer")?.title, "Clash Arena");
  assert.equal(getCompetitionById("unknown"), null);

  assert.equal(parseCompetitionHash("#/competitions/maze")?.id, "maze");
  assert.equal(parseCompetitionHash("#/competitions/obstacle")?.id, "obstacle");
  assert.equal(parseCompetitionHash("#/competitions/soccer")?.id, "soccer");
  assert.equal(parseCompetitionHash("#/competitions/invalid"), null);
  assert.equal(parseCompetitionHash("#/portal"), null);
});

test("Each rendered competition details page isolates its own information and avoids cross-contamination", () => {
  const mazeHtml = renderCompetitionDetailsMarkup(getCompetitionById("maze"));
  assert.match(mazeHtml, /Maze Solver/);
  assert.match(mazeHtml, /Grades 1–3/);
  assert.match(mazeHtml, /Pathfinding Logic/);
  assert.match(mazeHtml, /Infrared Sensing/);
  assert.match(mazeHtml, /Time-Trial Format/);
  assert.doesNotMatch(mazeHtml, /Escape Through the Obstacle|Obstacle Avoidance/);
  assert.doesNotMatch(mazeHtml, /Clash Arena|Robot Soccer/);
  assert.doesNotMatch(mazeHtml, /Real-Time LiDAR/);
  assert.doesNotMatch(mazeHtml, /2v2 Arena Pitch/);

  const obstacleHtml = renderCompetitionDetailsMarkup(getCompetitionById("obstacle"));
  assert.match(obstacleHtml, /Escape Through the Obstacle/);
  assert.doesNotMatch(obstacleHtml, /Obstacle Avoidance/);
  assert.match(obstacleHtml, /Grades 4–6/);
  assert.match(obstacleHtml, /Real-Time LiDAR/);
  assert.match(obstacleHtml, /Adaptive Steering/);
  assert.match(obstacleHtml, /Dynamic Course/);
  assert.doesNotMatch(obstacleHtml, /Maze Solver/);
  assert.doesNotMatch(obstacleHtml, /Clash Arena|Robot Soccer/);
  assert.doesNotMatch(obstacleHtml, /2v2 Arena Pitch/);

  const soccerHtml = renderCompetitionDetailsMarkup(getCompetitionById("soccer"));
  assert.match(soccerHtml, /Clash Arena/);
  assert.doesNotMatch(soccerHtml, /Robot Soccer/);
  assert.match(soccerHtml, /Grades 7–10/);
  assert.match(soccerHtml, /Multi-Bot Tactics/);
  assert.match(soccerHtml, /Optical Ball Lock/);
  assert.match(soccerHtml, /2v2 Arena Pitch/);
  assert.doesNotMatch(soccerHtml, /Maze Solver/);
  assert.doesNotMatch(soccerHtml, /Escape Through the Obstacle|Obstacle Avoidance/);
  assert.doesNotMatch(soccerHtml, /Time-Trial Format/);
});

test("Details pages display updated Maze Solver, Obstacle Avoidance, and Robot Soccer details without Rules sections", () => {
  const mazeHtml = renderCompetitionDetailsMarkup(getCompetitionById("maze"));
  // 1. Maze Solver remains untouched
  assert.match(mazeHtml, /Eligible Grades/);
  assert.match(mazeHtml, /17 January 2027/);
  assert.match(mazeHtml, /Dnyansagar School, Baramati/);
  assert.match(mazeHtml, /10:00 AM to 5:00 PM/);
  assert.match(mazeHtml, /Competition Prizes and Awards/);
  assert.match(mazeHtml, /Top 10 teams will receive Medals and Certificates\./);
  assert.match(mazeHtml, /Participants will get the opportunity to attend lectures by National and International Scientists\./);
  assert.match(mazeHtml, /Participants will get an opportunity to meet and interact with Scientist Mr\. Pratik Mungekar\./);
  assert.match(mazeHtml, /Every participant will receive a Certificate of Participation\./);
  assert.match(mazeHtml, /class="comp-highlight-icon"/);
  assert.doesNotMatch(mazeHtml, /Top 30 teams will receive Medals and Certificates/);
  assert.doesNotMatch(mazeHtml, /Competition Rules and Technical Specifications/);
  assert.doesNotMatch(mazeHtml, /comp-specs-grid/);
<<<<<<< HEAD
=======
  assert.match(mazeHtml, /<a[^>]*class="button-primary comp-rulebook-btn"[^>]*href="\/rules\/Maze-Solver-Rulebook\.pdf"[^>]*download="Maze-Solver-Rulebook\.pdf"/);
  assert.match(mazeHtml, /Download Rule Book \(PDF\)/);
  assert.doesNotMatch(mazeHtml, /Rule Book Coming Soon/);
  assert.ok(fs.existsSync(path.join(ROOT, "public/rules/Maze-Solver-Rulebook.pdf")));

  const expectedRulebooks = {
    obstacle: {
      pdfUrl: "/rules/Escape-Through-the-Obstacle-Rulebook.pdf",
      filename: "Escape-Through-the-Obstacle-Rulebook.pdf"
    },
    soccer: {
      pdfUrl: "/rules/Clash-Arena-Rulebook.pdf",
      filename: "Clash-Arena-Rulebook.pdf"
    }
  };
>>>>>>> master

  // 2. Obstacle Avoidance & Robot Soccer display updated schedule, awards, 5-day Philippines itinerary & no Rules section
  for (const id of ["obstacle", "soccer"]) {
    const html = renderCompetitionDetailsMarkup(getCompetitionById(id));
<<<<<<< HEAD
=======
    const expectedPdf = expectedRulebooks[id];
>>>>>>> master

    assert.match(html, /Eligible Grades/);
    assert.match(html, /17 January 2027/);
    assert.match(html, /Dnyansagar School, Baramati/);
    assert.match(html, /10:00 AM to 5:00 PM/);

    assert.match(html, /Competition Prizes and Awards/);
    assert.match(html, /Top 30 teams will receive Medals and Certificates\./);
    assert.match(html, /Philippines Visit – 5 Days/);
    assert.match(html, /Day 1[\s\S]*Competition Day/);
    assert.match(html, /Day 2[\s\S]*Meetup with the Education Minister/);
    assert.match(html, /Day 3[\s\S]*Educational School Visit/);
    assert.match(html, /Day 4[\s\S]*University Visit/);
    assert.match(html, /Day 5[\s\S]*Cultural Experience/);
    assert.doesNotMatch(html, /Mr\. Pratik Mungekar/);

    assert.doesNotMatch(html, /Competition Rules and Technical Specifications/);
    assert.doesNotMatch(html, /comp-specs-grid/);

<<<<<<< HEAD
    assert.match(html, /Download Rule Book/);
    assert.match(html, /Rule Book Coming Soon/);
    assert.match(html, /disabled/);
=======
    assert.match(
      html,
      new RegExp(
        `<a[^>]*class="button-primary comp-rulebook-btn"[^>]*href="${expectedPdf.pdfUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*download="${expectedPdf.filename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`
      )
    );
    assert.match(html, /Download Rule Book \(PDF\)/);
    assert.doesNotMatch(html, /Rule Book Coming Soon/);
    assert.ok(fs.existsSync(path.join(ROOT, "public", expectedPdf.pdfUrl.replace(/^\//, ""))));
>>>>>>> master
    assert.match(html, /Back to Championships/);
    assert.match(html, new RegExp(`data-register-competition="${id}"`));
    assert.match(html, /Register for This Competition/);
  }
});

test("Rule book renders real download link only when an actual PDF URL is configured", () => {
  const withPdf = {
    ...getCompetitionById("maze"),
    rulebook: {
      available: true,
      pdfUrl: "/rulebooks/maze-solver.pdf",
      statusLabel: "Available",
      note: "Official Maze Solver PDF"
    }
  };
  const html = renderCompetitionDetailsMarkup(withPdf);
  assert.match(html, /<a[^>]*href="\/rulebooks\/maze-solver\.pdf"[^>]*download/);
  assert.doesNotMatch(html, /is-coming-soon/);
});

test("main.js, portalView.js, and style.css wire View Details, routing, portal context, and responsive CSS", () => {
  const mainJs = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  const portalJs = fs.readFileSync(path.join(ROOT, "src/portal/portalView.js"), "utf8");
  const styleCss = fs.readFileSync(path.join(ROOT, "src/style.css"), "utf8");

  // Cards have View Details button per competition item
  assert.match(mainJs, /class="btn-view-details"/);
  assert.match(mainJs, /data-view-competition="\$\{item\.id\}"/);
  assert.match(mainJs, /#\/competitions\/\$\{item\.id\}/);
  assert.match(mainJs, /id="competition-detail-root"/);
  assert.match(mainJs, /parseCompetitionHash/);
  // Existing admin/portal routes stay intact
  assert.match(mainJs, /window\.location\.hash === "#\/admin"/);
  assert.match(mainJs, /id="admin-portal-root"/);

  // Portal displays selected competition banner cleanly without altering registration logic
  assert.match(portalJs, /id="portal-competition-banner"/);
  assert.match(portalJs, /applySelectedCompetition/);
  assert.match(portalJs, /function open\(initialTab = "register", options = \{\}\)/);

  // Responsive layout breakpoints exist for competition detail view
  assert.match(styleCss, /\.comp-detail-page/);
  assert.match(styleCss, /body\.competition-detail-active/);
  assert.match(styleCss, /@media \(max-width: 1024px\)/);
  assert.match(styleCss, /@media \(max-width: 820px\)/);
  assert.match(styleCss, /@media \(max-width: 600px\)/);
});

test("initCompetitionDetails controller opens, triggers callbacks, and closes cleanly", () => {
  const listeners = new Map();
  const bodyClasses = new Set();
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;

  const makeButton = (id) => ({
    id,
    addEventListener(type, fn) {
      listeners.set(`${id}:${type}`, fn);
    }
  });

  const backBtn = makeButton("back");
  const regBtn = makeButton("register");

  const rootEl = {
    hidden: true,
    innerHTML: "",
    querySelectorAll(selector) {
      if (selector.includes("comp-back-btn")) return [backBtn];
      if (selector.includes("data-register-competition")) return [regBtn];
      return [];
    }
  };

  globalThis.document = {
    body: {
      classList: {
        add: (c) => bodyClasses.add(c),
        remove: (c) => bodyClasses.delete(c)
      }
    }
  };
  globalThis.window = {
    scrollTo() {}
  };

  try {
    let backedComp = null;
    let registeredComp = null;
    const controller = initCompetitionDetails({
      rootEl,
      onBack: (comp) => {
        backedComp = comp;
      },
      onRegister: (comp) => {
        registeredComp = comp;
      }
    });

    assert.equal(controller.isOpen(), false);
    assert.equal(controller.open("nonexistent"), false);

    assert.equal(controller.open("maze"), true);
    assert.equal(controller.isOpen(), true);
    assert.equal(rootEl.hidden, false);
    assert.equal(bodyClasses.has("competition-detail-active"), true);
    assert.match(rootEl.innerHTML, /Maze Solver/);
    assert.match(rootEl.innerHTML, /17 January 2027/);
    assert.match(rootEl.innerHTML, /Dnyansagar School, Baramati/);
    assert.match(rootEl.innerHTML, /10:00 AM to 5:00 PM/);
    assert.match(rootEl.innerHTML, /Mr\. Pratik Mungekar/);
    assert.doesNotMatch(rootEl.innerHTML, /Competition Rules and Technical Specifications/);

    assert.equal(controller.open("obstacle"), true);
    assert.equal(controller.isOpen(), true);
    assert.match(rootEl.innerHTML, /Escape Through the Obstacle/);
    assert.match(rootEl.innerHTML, /17 January 2027/);
    assert.match(rootEl.innerHTML, /Dnyansagar School, Baramati/);
    assert.match(rootEl.innerHTML, /Top 30 teams will receive Medals and Certificates\./);
    assert.match(rootEl.innerHTML, /Philippines Visit – 5 Days/);
    assert.doesNotMatch(rootEl.innerHTML, /Competition Rules and Technical Specifications/);

    assert.equal(controller.open("soccer"), true);
    assert.equal(controller.isOpen(), true);
    assert.equal(rootEl.hidden, false);
    assert.equal(bodyClasses.has("competition-detail-active"), true);
    assert.match(rootEl.innerHTML, /Clash Arena/);
    assert.match(rootEl.innerHTML, /17 January 2027/);
    assert.match(rootEl.innerHTML, /Philippines Visit – 5 Days/);
    assert.doesNotMatch(rootEl.innerHTML, /Competition Rules and Technical Specifications/);

    listeners.get("back:click")?.();
    assert.equal(backedComp?.id, "soccer");

    listeners.get("register:click")?.();
    assert.equal(registeredComp?.id, "soccer");

    controller.close();
    assert.equal(controller.isOpen(), false);
    assert.equal(rootEl.hidden, true);
    assert.equal(rootEl.innerHTML, "");
    assert.equal(bodyClasses.has("competition-detail-active"), false);
  } finally {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  }
});
