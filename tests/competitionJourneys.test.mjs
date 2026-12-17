import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  COMPETITION_JOURNEYS,
  getJourneyConfig,
  renderJourneyDockMarkup
} from "../src/scenes/competitionJourneysData.js";
import { initCompetitionJourneys } from "../src/scenes/competitionJourneys.js";
import { buildMazeIsroJourney } from "../src/scenes/mazeIsroJourney.js";
import { buildPhilippinesJourney } from "../src/scenes/philippinesJourney.js";

const ROOT = path.resolve(import.meta.dirname, "..");

test("COMPETITION_JOURNEYS defines distinct Maze Solver ISRO, Obstacle Avoidance, and Robot Soccer journeys", () => {
  assert.deepEqual(Object.keys(COMPETITION_JOURNEYS), ["maze", "obstacle", "soccer"]);

  const maze = getJourneyConfig("maze");
  assert.equal(maze.dateLabel, "Date To Be Announced");
  assert.match(maze.disclaimerNote, /subject to confirmation/i);
  assert.equal(maze.scenes.length, 5);
  assert.ok(maze.scenes.some((s) => s.headline.includes("Our Educational Journey Begins")));
  assert.ok(maze.scenes.some((s) => s.headline.includes("Destination: ISRO Centre")));
  assert.ok(maze.scenes.some((s) => s.headline.includes("ISRO – Indian Space Research Organisation")));
  assert.ok(maze.scenes.some((s) => s.headline.includes("Welcome to ISRO Centre")));
  assert.ok(maze.scenes.some((s) => s.headline.includes("Explore. Learn. Innovate.")));
  assert.deepEqual(maze.benefits, [
    "Exposure to Robotics and Technology",
    "Learning about Space Science and Innovation",
    "Educational Exposure and Inspiration",
    "Practical Learning Experience"
  ]);

  const obstacle = getJourneyConfig("obstacle");
  assert.equal(obstacle.dateLabel, "Date To Be Announced");
  assert.equal(obstacle.showProgress, true);
  assert.equal(obstacle.scenes.length, 8);
  assert.equal(obstacle.closingTagline, "Beyond Obstacles. Beyond Borders.");
  assert.ok(obstacle.scenes.some((s) => s.headline === "WELCOME TO THE PHILIPPINES"));
  assert.ok(obstacle.scenes.some((s) => s.headline === "DAY 1 – INTERNATIONAL ROBOTICS CHAMPIONSHIP"));
  assert.ok(obstacle.scenes.some((s) => s.headline === "Meeting with Educational Minister"));
  assert.ok(obstacle.scenes.some((s) => s.headline === "Educational School Visit"));
  assert.ok(obstacle.scenes.some((s) => s.headline === "University Visit"));
  assert.ok(obstacle.scenes.some((s) => s.headline === "Cultural Experiences in the Philippines"));
  assert.deepEqual(obstacle.benefits, [
    "Autonomous Robotics Learning",
    "Problem-Solving Skills",
    "Sensor and Navigation Concepts",
    "Engineering and Practical Experience",
    "International Exposure"
  ]);

  const soccer = getJourneyConfig("soccer");
  assert.equal(soccer.dateLabel, "Date To Be Announced");
  assert.equal(soccer.showProgress, true);
  assert.equal(soccer.scenes.length, 8);
  assert.equal(soccer.closingTagline, "Play. Compete. Connect Globally.");
  assert.ok(soccer.scenes.some((s) => s.headline === "WELCOME TO THE PHILIPPINES"));
  assert.ok(soccer.scenes.some((s) => s.headline === "DAY 1 – INTERNATIONAL ROBOTICS CHAMPIONSHIP"));
  assert.ok(soccer.scenes.some((s) => s.headline === "Meeting with Educational Minister"));
  assert.ok(soccer.scenes.some((s) => s.headline === "Educational School Visit"));
  assert.ok(soccer.scenes.some((s) => s.headline === "University Visit"));
  assert.ok(soccer.scenes.some((s) => s.headline === "Cultural Experiences in the Philippines"));
  assert.deepEqual(soccer.benefits, [
    "Teamwork and Collaboration",
    "Robotics Control and Strategy",
    "Innovation and Creativity",
    "Competitive Experience",
    "International Exposure"
  ]);
});

test("renderJourneyDockMarkup renders compact preview, hover/tap cues, Replay, 5-day progress, Day 1/5..5/5, and isolated benefits", () => {
  const mazeHtml = renderJourneyDockMarkup("maze", 0);
  assert.match(mazeHtml, /Our Educational Journey Begins/);
  assert.match(mazeHtml, /Destination: ISRO Centre/);
  assert.match(mazeHtml, /Hover to Launch 3D Experience/);
  assert.match(mazeHtml, /Tap to Launch 3D Experience/);
  assert.match(mazeHtml, /Date To Be Announced/i);
  assert.match(mazeHtml, /Exposure to Robotics and Technology/);
  assert.match(mazeHtml, /data-journey-benefit-index="0"/);
  assert.doesNotMatch(mazeHtml, /5-DAY PHILIPPINES PROGRAM PROGRESS/);
  assert.doesNotMatch(mazeHtml, /Clash Arena|Robot Soccer/);

  const obstacleHtml = renderJourneyDockMarkup("obstacle", 1);
  assert.match(obstacleHtml, /Autonomous Robotics Learning/);
  assert.match(obstacleHtml, /International Exposure/);
  assert.match(obstacleHtml, /5-DAY PHILIPPINES PROGRAM PROGRESS/);
  assert.match(obstacleHtml, /data-journey-progress-fill/);
  assert.match(obstacleHtml, /Day 1\/5/);
  assert.match(obstacleHtml, /Day 5\/5/);
  assert.match(obstacleHtml, /data-journey-replay="obstacle"/);
  assert.doesNotMatch(obstacleHtml, /Destination: ISRO Centre/);

  const soccerHtml = renderJourneyDockMarkup("soccer", 2);
  assert.match(soccerHtml, /Teamwork and Collaboration/);
  assert.match(soccerHtml, /Competitive Experience/);
  assert.match(soccerHtml, /5-DAY PHILIPPINES PROGRAM PROGRESS/);
  assert.match(soccerHtml, /data-journey-progress-fill/);
  assert.match(soccerHtml, /Day 1\/5/);
  assert.match(soccerHtml, /data-journey-replay="soccer"/);
  assert.doesNotMatch(soccerHtml, /Destination: ISRO Centre/);
});

test("src/main.js, mazeIsroJourney.js, philippinesJourney.js, competitionJourneys.js, and style.css integrate all 3 journeys cleanly", () => {
  const mainJs = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  const journeyJs = fs.readFileSync(path.join(ROOT, "src/scenes/competitionJourneys.js"), "utf8");
  const mazeJourneyJs = fs.readFileSync(path.join(ROOT, "src/scenes/mazeIsroJourney.js"), "utf8");
  const phJourneyJs = fs.readFileSync(path.join(ROOT, "src/scenes/philippinesJourney.js"), "utf8");
  const styleCss = fs.readFileSync(path.join(ROOT, "src/style.css"), "utf8");

  // Cards & View Details preserved intact inside showcase columns
  assert.match(mainJs, /competition-showcase-column/);
  assert.match(mainJs, /renderJourneyDockMarkup\(item\.id, idx\)/);
  assert.match(mainJs, /initCompetitionJourneys\(document\.querySelector\("#competitions"\)\)/);
  assert.match(mainJs, /class="btn-view-details"/);

  // Realistic Maze ISRO procedural models & animations intact
  assert.match(mazeJourneyJs, /ISRO – INDIAN SPACE RESEARCH ORGANISATION/);
  assert.match(mazeJourneyJs, /DESTINATION: ISRO CENTRE/);
  assert.match(mazeJourneyJs, /makeIndianFlagTexture/);
  assert.match(mazeJourneyJs, /buildDetailedCoachBus/);

  // Philippines international airliner flight, digital globe, arrival, judges, scoreboard & 5-day program
  assert.match(phJourneyJs, /buildPassengerAirliner/);
  assert.match(phJourneyJs, /digitalGlobeGroup/);
  assert.match(phJourneyJs, /INDIA → PHILIPPINES/);
  assert.match(phJourneyJs, /WELCOME TO THE PHILIPPINES/);
  assert.match(phJourneyJs, /DAY 1 – INTERNATIONAL ROBOTICS CHAMPIONSHIP/);
  assert.match(phJourneyJs, /judgesDesk/);
  assert.match(phJourneyJs, /digitalScoreboard/);
  assert.match(phJourneyJs, /day1Teammate/);
  assert.match(phJourneyJs, /DAY 2 – MEETING WITH EDUCATIONAL MINISTER/);
  assert.match(phJourneyJs, /DAY 3 – EDUCATIONAL SCHOOL VISIT/);
  assert.match(phJourneyJs, /DAY 4 – UNIVERSITY VISIT/);
  assert.match(phJourneyJs, /DAY 5 – CULTURAL EXPERIENCES IN THE PHILIPPINES/);
  assert.match(phJourneyJs, /SUBJECT TO CONFIRMATION/);

  // Shared lazy Three.js controller
  assert.match(journeyJs, /import \* as THREE from "three"/);
  assert.match(journeyJs, /buildMazeIsroJourney/);
  assert.match(journeyJs, /buildPhilippinesJourney/);
  assert.match(journeyJs, /replayJourney/);
  assert.match(journeyJs, /updateProgressUi/);
  assert.match(journeyJs, /getOrCreateRenderer/);
  assert.match(journeyJs, /targetAspect\s*=\s*16\s*\/\s*10/);
  assert.match(journeyJs, /prefersReducedMotion/);

  // Zoomed-out camera framing & uncropped contain styling
  assert.match(mazeJourneyJs, /PerspectiveCamera\(48,\s*16\s*\/\s*10/);
  assert.match(phJourneyJs, /PerspectiveCamera\(48,\s*16\s*\/\s*10/);
  assert.match(styleCss, /\.journey-webgl-canvas[\s\S]*object-fit:\s*contain/);

  // Responsive layout, 3D carousel depth focus mode & touch layout
  assert.match(styleCss, /\.competition-showcase-column\s*\{[\s\S]*gap:\s*28px/);
  assert.match(styleCss, /perspective:\s*1400px/);
  assert.match(styleCss, /transform-style:\s*preserve-3d/);
  assert.match(styleCss, /translateZ\(115px\)\s*scale\(1\.06\)/);
  assert.match(styleCss, /translateZ\(-75px\)\s*scale\(0\.9\)/);
  assert.match(styleCss, /translateZ\(-135px\)\s*scale\(0\.83\)/);
  assert.match(styleCss, /\.competition-showcase-column\.is-foreground/);
  assert.match(styleCss, /grid-template-columns:\s*minmax\(0,\s*1\.25fr\)\s*390px/);
  assert.match(styleCss, /\.journey-dock\.is-expanded/);
  assert.match(styleCss, /\.journey-stage-shell\.is-expanded/);
  assert.match(styleCss, /\.journey-progress-track/);
  assert.match(styleCss, /\.journey-progress-fill/);
  assert.match(styleCss, /\.journey-replay-btn/);
  assert.match(styleCss, /\.journey-closing-badge/);
  assert.match(styleCss, /@media \(hover: none\), \(pointer: coarse\)/);
  assert.match(styleCss, /@media \(max-width: 1080px\)/);
  assert.match(styleCss, /@media \(max-width: 680px\)/);
});

function createFakeElement(attrs = {}) {
  const classes = new Set(attrs.classes || []);
  const listeners = new Map();
  const el = {
    dataset: { ...(attrs.dataset || {}) },
    attributes: {},
    innerHTML: "",
    textContent: "",
    classList: {
      add: (...cs) => cs.forEach((c) => classes.add(c)),
      remove: (...cs) => cs.forEach((c) => classes.delete(c)),
      contains: (c) => classes.has(c),
      toggle: (c, force) => {
        if (force === undefined) {
          if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        } else if (force) classes.add(c);
        else classes.delete(c);
      }
    },
    setAttribute(k, v) {
      el.attributes[k] = String(v);
    },
    focus() {},
    querySelector() {
      return null;
    },
    closest() {
      return null;
    },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    removeEventListener(type) {
      listeners.delete(type);
    },
    trigger(type, eventObj = {}) {
      listeners.get(type)?.({
        stopPropagation() {},
        target: { closest: () => null },
        ...eventObj
      });
    }
  };
  return el;
}

test("initCompetitionJourneys handles desktop hover expand/collapse, mobile tap toggle, and single-active exclusivity", () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  let touchMode = false;

  globalThis.window = {
    devicePixelRatio: 1,
    addEventListener() {},
    removeEventListener() {},
    matchMedia(query) {
      if (query.includes("prefers-reduced-motion")) return { matches: false };
      if (query.includes("hover: none") || query.includes("pointer: coarse")) {
        return { matches: touchMode };
      }
      return { matches: false };
    }
  };
  globalThis.document = {
    createElement() {
      return {
        getContext() {
          return null; // test fallback path cleanly in headless Node
        }
      };
    }
  };
  globalThis.requestAnimationFrame = (fn) => {
    void fn;
    return 1;
  };
  globalThis.cancelAnimationFrame = () => {};

  const docks = ["maze", "obstacle", "soccer"].map((id) => {
    const shell = createFakeElement({ dataset: { journeyShell: id } });
    const expanded = createFakeElement({ dataset: { journeyExpanded: id } });
    const toggle = createFakeElement({ dataset: { journeyToggle: id } });
    const close = createFakeElement({ dataset: { journeyClose: id } });
    const replay = createFakeElement({ dataset: { journeyReplay: id } });
    const host = createFakeElement({ dataset: { journeyCanvasHost: id } });
    const headline = createFakeElement();
    const caption = createFakeElement();
    const badge = createFakeElement();
    const benefits = createFakeElement();
    const closing = createFakeElement();
    const progressFill = { ...createFakeElement(), style: {} };
    const progressText = createFakeElement();
    const benefitItems = [0, 1, 2, 3, 4].map((i) =>
      createFakeElement({ dataset: { journeyBenefitIndex: String(i) } })
    );
    const chapters = [0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
      createFakeElement({ dataset: { journeyChapter: String(i) } })
    );

    const dock = createFakeElement({ dataset: { journeyCard: id } });
    dock.children = {
      shell,
      expanded,
      toggle,
      close,
      replay,
      host,
      headline,
      caption,
      badge,
      benefits,
      closing,
      progressFill,
      progressText,
      benefitItems,
      chapters
    };
    dock.querySelector = (sel) => {
      if (sel.includes("journey-shell")) return shell;
      if (sel.includes("journey-expanded")) return expanded;
      if (sel.includes("journey-toggle")) return toggle;
      if (sel.includes("journey-close")) return close;
      if (sel.includes("journey-replay")) return replay;
      if (sel.includes("journey-canvas-host")) return host;
      if (sel.includes("journey-headline")) return headline;
      if (sel.includes("journey-caption")) return caption;
      if (sel.includes("journey-badge")) return badge;
      if (sel.includes("journey-benefits")) return benefits;
      if (sel.includes("journey-closing")) return closing;
      if (sel.includes("journey-progress-fill")) return progressFill;
      if (sel.includes("journey-progress-text")) return progressText;
      return null;
    };
    dock.querySelectorAll = (sel) => {
      if (sel.includes("journey-chapter")) return chapters;
      if (sel.includes("journey-benefit-index")) return benefitItems;
      return [];
    };
    return dock;
  });

  const mockSection = {
    querySelector: (sel) => {
      const m = /data-journey-canvas-host="([^"]+)"/.exec(sel);
      return m ? docks.find((d) => d.dataset.journeyCard === m[1])?.children.host || null : null;
    },
    querySelectorAll: (sel) => (sel.includes("journey-dock") ? docks : [])
  };

  try {
    const controller = initCompetitionJourneys(mockSection);
    assert.equal(controller.getActiveJourneyId(), null);

    // 1. Desktop hover expand & leave collapse on Maze Solver
    docks[0].children.shell.trigger("pointerenter", { pointerType: "mouse" });
    assert.equal(controller.getActiveJourneyId(), "maze");
    assert.equal(docks[0].classList.contains("is-expanded"), true);
    assert.equal(docks[0].children.shell.attributes["aria-expanded"], "true");

    docks[0].children.shell.trigger("pointerleave", { pointerType: "mouse" });
    assert.equal(controller.getActiveJourneyId(), null);
    assert.equal(docks[0].classList.contains("is-expanded"), false);

    // 2. Touch tap expand/collapse on Obstacle Avoidance
    touchMode = true;
    docks[1].children.shell.trigger("click");
    assert.equal(controller.getActiveJourneyId(), "obstacle");
    assert.equal(docks[1].classList.contains("is-expanded"), true);

    // Expanding Robot Soccer automatically collapses Obstacle Avoidance
    docks[2].children.toggle.trigger("click");
    assert.equal(controller.getActiveJourneyId(), "soccer");
    assert.equal(docks[1].classList.contains("is-expanded"), false);
    assert.equal(docks[2].classList.contains("is-expanded"), true);

    // Tapping Robot Soccer chapter 7 updates progress bar, closing tagline & benefits without WebGL crash
    docks[2].children.chapters[7].trigger("click");
    assert.equal(docks[2].children.headline.textContent, "Play. Compete. Connect Globally.");
    assert.equal(docks[2].children.benefits.classList.contains("is-highlighted"), true);
    assert.equal(docks[2].children.closing.textContent, "Play. Compete. Connect Globally.");
    assert.equal(docks[2].children.progressFill.style.width, "100%");
    assert.match(docks[2].children.progressText.textContent, /100%/);

    // Replay resets chapter & progress bar back to kickoff intro
    docks[2].children.replay.trigger("click");
    assert.equal(docks[2].children.headline.textContent, "Clash Arena — Kickoff & Goal Showcase");
    assert.equal(docks[2].children.closing.hidden, true);
    assert.equal(docks[2].children.progressFill.style.width, "0%");

    // Close button collapses active journey
    docks[2].children.close.trigger("click");
    assert.equal(controller.getActiveJourneyId(), null);

    controller.destroy();
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});

function withMockCanvasDocument(fn) {
  const prevDocument = globalThis.document;
  const noop = () => {};
  globalThis.document = {
    createElement() {
      return {
        width: 512,
        height: 512,
        getContext() {
          return {
            fillStyle: "",
            strokeStyle: "",
            lineWidth: 1,
            font: "",
            textAlign: "",
            textBaseline: "",
            fillRect: noop,
            strokeRect: noop,
            beginPath: noop,
            closePath: noop,
            arc: noop,
            moveTo: noop,
            lineTo: noop,
            stroke: noop,
            fill: noop,
            fillText: noop,
            createLinearGradient: () => ({ addColorStop: noop })
          };
        }
      };
    }
  };
  try {
    return fn();
  } finally {
    globalThis.document = prevDocument;
  }
}

test("buildMazeIsroJourney executes all 5 GSAP scenes, chapter callbacks, benefits reveal, and frame updates cleanly", () => {
  withMockCanvasDocument(() => {
    const chaptersSeen = [];
    const benefitsSeen = [];
    const built = buildMazeIsroJourney(
      (idx) => chaptersSeen.push(idx),
      (bIdx) => benefitsSeen.push(bIdx)
    );

    assert.ok(built.scene);
    assert.ok(built.camera);
    assert.ok(built.timeline);

    for (let i = 0; i < 5; i++) {
      built.timeline.seek(`scene-${i}`, false);
      built.update(i * 5 + 0.5, 0.016);
      assert.equal(Number.isFinite(built.camera.position.x), true);
      assert.equal(Number.isFinite(built.camera.position.y), true);
      assert.equal(Number.isFinite(built.camera.position.z), true);
    }

    built.timeline.time(6.5, false);
    assert.ok(chaptersSeen.includes(1));
    assert.ok(chaptersSeen.includes(4));
    assert.ok(benefitsSeen.includes(0));
    built.timeline.time(28.5, false);
    built.update(28.5, 0.016);
    assert.ok(benefitsSeen.includes(3));
    built.timeline.kill();
  });
});

test("buildPhilippinesJourney executes all 8 chapters (Flight + Days 1-5 + Benefits) cleanly for both Obstacle Avoidance and Robot Soccer", () => {
  withMockCanvasDocument(() => {
    for (const variant of ["obstacle", "soccer"]) {
      const chaptersSeen = [];
      const benefitsSeen = [];
      const built = buildPhilippinesJourney(
        variant,
        (idx) => chaptersSeen.push(idx),
        (bIdx) => benefitsSeen.push(bIdx)
      );

      assert.ok(built.scene);
      assert.ok(built.camera);
      assert.ok(built.timeline);

      for (let i = 0; i < 8; i++) {
        built.timeline.seek(`scene-${i}`, false);
        built.update(i * 6 + 0.5, 0.016);
        assert.equal(Number.isFinite(built.camera.position.x), true);
        assert.equal(Number.isFinite(built.camera.position.y), true);
        assert.equal(Number.isFinite(built.camera.position.z), true);
      }

      // Sweep through flight altitude (y ~ 10.2) and Day 5 photo flash & 5 benefits
      built.timeline.time(12.2, false);
      built.update(12.2, 0.016);
      built.timeline.time(49.5, false);
      built.update(49.5, 0.016);

      assert.ok(chaptersSeen.includes(1), `${variant} should emit Flight chapter`);
      assert.ok(chaptersSeen.includes(2), `${variant} should emit Day 1 Competition chapter`);
      assert.ok(chaptersSeen.includes(6), `${variant} should emit Day 5 Culture chapter`);
      assert.ok(benefitsSeen.includes(0), `${variant} should reveal benefit 1`);
      assert.ok(benefitsSeen.includes(4), `${variant} should reveal benefit 5`);
      built.timeline.kill();
    }
  });
});

test("Hovering Explore 3D shell (.journey-stage-shell) activates 3D Z-axis foreground/recede depth across all 3 items cleanly", () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  globalThis.window = {
    devicePixelRatio: 1,
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({ matches: false })
  };
  globalThis.document = {
    createElement: () => ({ getContext: () => null })
  };

  const columns = ["maze", "obstacle", "soccer"].map((id) => {
    const col = createFakeElement({ classes: ["competition-showcase-column"] });
    const shell = createFakeElement({ dataset: { journeyShell: id } });
    const expanded = createFakeElement({ dataset: { journeyExpanded: id } });
    const host = createFakeElement({ dataset: { journeyCanvasHost: id } });
    const dock = createFakeElement({ dataset: { journeyCard: id } });
    dock.closest = (sel) => (sel.includes("competition-showcase-column") ? col : null);
    dock.querySelector = (sel) => {
      if (sel.includes("journey-shell")) return shell;
      if (sel.includes("journey-expanded")) return expanded;
      if (sel.includes("journey-canvas-host")) return host;
      return null;
    };
    dock.querySelectorAll = () => [];
    return { id, col, shell, dock };
  });

  const mockSection = {
    querySelector: () => null,
    querySelectorAll: (sel) => (sel.includes("journey-dock") ? columns.map((c) => c.dock) : [])
  };

  try {
    const ctrl = initCompetitionJourneys(mockSection);

    // Hovering Maze (0): Maze forward, Obstacle near-right, Soccer far-right
    columns[0].shell.trigger("pointerenter", { pointerType: "mouse" });
    assert.equal(ctrl.getActiveJourneyId(), "maze");
    assert.equal(columns[0].col.classList.contains("is-foreground"), true);
    assert.equal(columns[1].dock.classList.contains("is-receded-near"), true);
    assert.equal(columns[1].dock.classList.contains("is-receded-right"), true);
    assert.equal(columns[2].dock.classList.contains("is-receded-far"), true);
    assert.equal(columns[2].dock.classList.contains("is-receded-right"), true);

    // Switching hover directly to Obstacle (1): Obstacle forward, Maze near-left, Soccer near-right
    columns[1].shell.trigger("pointerenter", { pointerType: "mouse" });
    assert.equal(ctrl.getActiveJourneyId(), "obstacle");
    assert.equal(columns[1].col.classList.contains("is-foreground"), true);
    assert.equal(columns[0].dock.classList.contains("is-receded-near"), true);
    assert.equal(columns[0].dock.classList.contains("is-receded-left"), true);
    assert.equal(columns[2].dock.classList.contains("is-receded-near"), true);
    assert.equal(columns[2].dock.classList.contains("is-receded-right"), true);

    // Leaving Obstacle restores all 3 items cleanly
    columns[1].shell.trigger("pointerleave", { pointerType: "mouse" });
    assert.equal(ctrl.getActiveJourneyId(), null);
    for (const { col, shell, dock } of columns) {
      assert.equal(dock.classList.contains("is-expanded"), false);
      assert.equal(dock.classList.contains("is-receded-near"), false);
      assert.equal(dock.classList.contains("is-receded-far"), false);
      assert.equal(col.classList.contains("is-foreground"), false);
      assert.equal(shell.classList.contains("is-expanded"), false);
    }

    ctrl.destroy();
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});
