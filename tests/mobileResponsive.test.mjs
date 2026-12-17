import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

test("Header navigation contains single Register Now CTA on the right and mobile drawer closes cleanly", () => {
  const mainSource = fs.readFileSync(path.resolve("src/main.js"), "utf8");
  const headerMatch = mainSource.match(/<header class="navbar"[\s\S]*?<\/header>/);
  assert.ok(headerMatch, "Navbar markup must exist");
  const headerMarkup = headerMatch[0];

  assert.equal(headerMarkup.match(/Register Now/g)?.length, 1);
  assert.ok(!headerMarkup.includes("nav-mobile-cta"));
  assert.ok(headerMarkup.includes('<a class="nav-cta" href="#register">'));
  assert.ok(mainSource.includes("closeMobileMenu"));
  assert.ok(mainSource.includes("!navbar.contains(e.target)"));
  assert.ok(mainSource.includes('e.key === "Escape"'));
  assert.ok(mainSource.includes('aria-expanded'));
});

test("Hero 3D robot aligns responsive centering with CSS <=820px and <=520px breakpoints and caps mobile DPR", () => {
  const mainSource = fs.readFileSync(path.resolve("src/main.js"), "utf8");
  const heroSource = fs.readFileSync(path.resolve("src/scenes/heroRobot.js"), "utf8");

  assert.ok(mainSource.includes("heroController?.setScrollProgress(self.progress)"));
  assert.ok(heroSource.includes("w > 1080"));
  assert.ok(heroSource.includes("w > 820"));
  assert.ok(heroSource.includes("w > 520"));
  assert.ok(heroSource.includes("stageGroup.position.set(0, 0.88, -0.55)"));
  assert.ok(heroSource.includes("stageGroup.position.set(0, 0.94, -1.05)"));
  assert.ok(heroSource.includes("w <= 820 ? 1.5 : 2"));
});

test("3D Explorer syncs 16:10 aspect ratio without cropping, caps mobile DPR, and supports touch swipe chapters", () => {
  const journeySource = fs.readFileSync(
    path.resolve("src/scenes/competitionJourneys.js"),
    "utf8"
  );

  assert.ok(journeySource.includes("const targetAspect = 16 / 10;"));
  assert.ok(journeySource.includes("rawW <= 560 ? 1.4 : 1.75"));
  assert.ok(journeySource.includes("touchstart"));
  assert.ok(journeySource.includes("touchend"));
  assert.ok(journeySource.includes("selectChapter("));
});

test("style.css enforces overflow-x: clip, mobile/tablet breakpoints (320px-1080px), tap targets, and reduced-motion guards", () => {
  const cssSource = fs.readFileSync(path.resolve("src/style.css"), "utf8");

  assert.ok(cssSource.includes("overflow-x: clip;"));
  assert.ok(cssSource.includes("@media (max-width: 1080px)"));
  assert.ok(cssSource.includes("@media (max-width: 820px)"));
  assert.ok(cssSource.includes("@media (max-width: 680px)"));
  assert.ok(cssSource.includes("@media (max-width: 600px)"));
  assert.ok(cssSource.includes("@media (max-width: 480px)"));
  assert.ok(cssSource.includes("@media (hover: none), (pointer: coarse)"));
  assert.ok(cssSource.includes("aspect-ratio: 16 / 10;"));
  assert.ok(!cssSource.includes(".nav-mobile-cta"));
  assert.ok(cssSource.includes("overflow-x: auto;"));
});

test("portal.css optimizes mobile form inputs (16px no-zoom), touch buttons, student assets, and admin overlays", () => {
  const portalCss = fs.readFileSync(path.resolve("src/portal/portal.css"), "utf8");
  const portalView = fs.readFileSync(path.resolve("src/portal/portalView.js"), "utf8");

  assert.ok(portalCss.includes("font-size: 16px;"));
  assert.ok(portalCss.includes("min-height: 46px;"));
  assert.ok(portalCss.includes(".dash-student-assets"));
  assert.ok(portalCss.includes(".admin-detail-overlay"));
  assert.ok(portalCss.includes(".portal-entry-card"));
  assert.ok(portalCss.includes(".portal-entry-actions"));
  assert.ok(portalCss.includes(".payment-pay-btn"));
  assert.ok(portalCss.includes(".payment-fee-note"));
  assert.ok(portalView.includes('currentTeam.paymentStatus?.state !== "Paid"'));
  assert.ok(portalView.includes("Pay ₹${formatRupees(fee.totalPayablePaise)} &amp; Unlock Entry Pass"));
});

test("Contact/Registration CTA (#register-cta) displays Register Now and opens the registration portal", () => {
  const mainSource = fs.readFileSync(path.resolve("src/main.js"), "utf8");
  const registerMatch = mainSource.match(/<section class="register-section"[\s\S]*?<\/section>/);
  assert.ok(registerMatch, "Register CTA section markup must exist");
  const registerMarkup = registerMatch[0];

  assert.ok(registerMarkup.includes('id="register-cta"'));
  assert.ok(registerMarkup.includes('href="#/portal"'));
  assert.ok(registerMarkup.includes("<span>Register Now</span>"));
  assert.ok(!registerMarkup.includes("Registration Coming Soon"));
  assert.ok(!mainSource.includes("Registration Coming Soon"));
  assert.match(mainSource, /if\s*\(registerCta\)\s*\{[\s\S]*?openPortalView\("register"\)/);
  assert.match(mainSource, /window\.location\.hash === "#\/portal"[\s\S]*?portalController\.open\("register"\)/);

  assert.ok(registerMarkup.includes("NEED ASSISTANCE?"));
  assert.ok(
    registerMarkup.includes(
      "Our support team is here to help you with technical issues and registration-related queries."
    )
  );
  assert.ok(registerMarkup.includes("Technical Support"));
  assert.ok(registerMarkup.includes("8208886220"));
  assert.ok(registerMarkup.includes('href="tel:8208886220"'));
  assert.ok(registerMarkup.includes("Registration Support"));
  assert.ok(registerMarkup.includes("9325360357"));
  assert.ok(registerMarkup.includes('href="tel:9325360357"'));
  assert.equal(registerMarkup.match(/<span>Call Now<\/span>/g)?.length, 2);

  const cssSource = fs.readFileSync(path.resolve("src/style.css"), "utf8");
  assert.ok(cssSource.includes(".support-assistance-grid"));
  assert.ok(cssSource.includes("grid-template-columns: repeat(2, minmax(0, 1fr));"));
  assert.ok(cssSource.includes(".support-card"));
});
