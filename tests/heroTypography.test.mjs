import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

test("Homepage hero displays VISHWAYANTRA – IRC, INTERNATIONAL ROBOTICS CHAMPIONSHIP, and THE FUTURE IS ROBOTIC. in exact hierarchy", () => {
  const mainSource = fs.readFileSync(path.resolve("src/main.js"), "utf8");

  const titleIdx = mainSource.indexOf('<span class="hero-title-main">VISHWAYANTRA – IRC</span>');
  const subtitleIdx = mainSource.indexOf('<p class="hero-subtitle">INTERNATIONAL ROBOTICS CHAMPIONSHIP</p>');
  const taglineIdx = mainSource.indexOf('<p class="hero-tagline">THE FUTURE <em class="accent-text">IS ROBOTIC.</em></p>');

  assert.ok(titleIdx > 0, "Primary hero title VISHWAYANTRA – IRC missing");
  assert.ok(subtitleIdx > titleIdx, "Subtitle INTERNATIONAL ROBOTICS CHAMPIONSHIP must appear after main title");
  assert.ok(taglineIdx > subtitleIdx, "Tagline THE FUTURE IS ROBOTIC. must appear after subtitle");

  assert.ok(mainSource.includes('id="hero-canvas"'), "Hero 3D robot canvas must be preserved");
  assert.ok(mainSource.includes("initHeroRobotScene("), "Hero 3D robot initialization must be preserved");
  assert.ok(mainSource.includes("Explore Competitions"), "Explore Competitions CTA must be preserved");
  assert.ok(mainSource.includes("Register Now"), "Register Now CTA must be preserved");
  assert.ok(mainSource.includes('clearProps: "transform"'), "Hero title entrance must clear inline transform after animation");
});

test("src/style.css defines futuristic light sweep, neon glow, aura pulse, hierarchy sizing, and mobile responsive hero rules", () => {
  const cssSource = fs.readFileSync(path.resolve("src/style.css"), "utf8");

  assert.ok(cssSource.includes("@keyframes heroTitleSweep"));
  assert.ok(cssSource.includes("@keyframes heroNeonPulse"));
  assert.ok(cssSource.includes("@keyframes heroAuraPulse"));
  assert.ok(cssSource.includes(".hero-title-main"));
  assert.ok(cssSource.includes(".hero-subtitle"));
  assert.ok(cssSource.includes(".hero-tagline"));
  assert.ok(cssSource.includes("font-size: clamp(32px, 4.65vw, 72px)"));
  assert.ok(cssSource.includes("font-size: clamp(13px, 1.45vw, 22px)"));
  assert.ok(cssSource.includes("font-size: clamp(11.5px, 1.05vw, 15px)"));
  assert.ok(cssSource.includes("font-size: clamp(27px, 7.2vw, 48px)"));
  assert.ok(cssSource.includes("font-size: clamp(24px, 7.1vw, 34px)"));
});
