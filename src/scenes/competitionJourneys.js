import * as THREE from "three";
import { isWebGLAvailable, observeVisibility, prefersReducedMotion } from "../utils/webgl.js";
import { COMPETITION_JOURNEYS, getJourneyConfig, renderCompactTeaserSvg } from "./competitionJourneysData.js";
import { buildMazeIsroJourney } from "./mazeIsroJourney.js";
import { buildPhilippinesJourney } from "./philippinesJourney.js";

/**
 * Controller managing lazy WebGL rendering (at most ONE 3D journey active at a time),
 * hover expand/collapse on desktop, tap toggle on touch/mobile, Replay & Day controls,
 * and reduced motion / non-WebGL accessibility compliance.
 */
export function initCompetitionJourneys(section) {
  if (!section) return { destroy() {} };

  const docks = Array.from(section.querySelectorAll(".journey-dock[data-journey-card]"));
  if (!docks.length) return { destroy() {} };

  const webglReady = isWebGLAvailable();
  const reducedMotion = prefersReducedMotion();
  const isTouchLike = () =>
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(hover: none), (pointer: coarse)").matches;

  // One shared WebGLRenderer allocated lazily only on first user expansion
  let sharedRenderer = null;
  const sceneCache = new Map();
  let activeId = null;
  let rafId = null;
  let isSectionVisible = true;
  const timer = new THREE.Timer();
  timer.connect(document);

  function getOrCreateRenderer() {
    if (!webglReady) return null;
    if (sharedRenderer) return sharedRenderer;

    sharedRenderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });
    sharedRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    sharedRenderer.shadowMap.enabled = true;
    sharedRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sharedRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    sharedRenderer.toneMappingExposure = 1.15;
    return sharedRenderer;
  }

  function updateBenefitsReveal(dock, compId, stepIndex = -1) {
    const cfg = getJourneyConfig(compId);
    if (!cfg) return;
    dock.querySelectorAll("[data-journey-benefit-index]").forEach((li) => {
      const idx = Number(li.dataset.journeyBenefitIndex);
      li.classList.toggle("is-revealed", stepIndex >= 0 && idx <= stepIndex);
    });
    const closingEl = dock.querySelector("[data-journey-closing]");
    if (closingEl) {
      const showTagline = Boolean(cfg.closingTagline) && stepIndex >= cfg.benefits.length - 1;
      closingEl.hidden = !showTagline;
      closingEl.textContent = showTagline ? cfg.closingTagline : "";
    }
  }

  function updateProgressUi(dock, fraction = 0, labelSuffix = "") {
    const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
    const fill = dock.querySelector("[data-journey-progress-fill]");
    const text = dock.querySelector("[data-journey-progress-text]");
    if (fill && fill.style) fill.style.width = `${pct}%`;
    if (text) text.textContent = labelSuffix ? `${labelSuffix} · ${pct}%` : `${pct}%`;
  }

  function updateHudChapter(dock, compId, chapterIndex) {
    const cfg = getJourneyConfig(compId);
    if (!cfg || !cfg.scenes[chapterIndex]) return;
    const sc = cfg.scenes[chapterIndex];
    const headline = dock.querySelector("[data-journey-headline]");
    const caption = dock.querySelector("[data-journey-caption]");
    const badge = dock.querySelector("[data-journey-badge]");

    if (headline) headline.textContent = sc.headline;
    if (caption) caption.textContent = sc.caption;
    if (badge) badge.textContent = `${sc.step} · ${sc.label}`;

    dock.querySelectorAll("[data-journey-chapter]").forEach((btn, idx) => {
      const active = idx === chapterIndex;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    const isBenefitsStage = chapterIndex === cfg.scenes.length - 1;
    const benefitsBox = dock.querySelector("[data-journey-benefits]");
    if (benefitsBox) {
      benefitsBox.classList.toggle("is-highlighted", isBenefitsStage);
    }
    if (!isBenefitsStage) {
      updateBenefitsReveal(dock, compId, -1);
    }
    if (cfg.showProgress) {
      const stepFrac = chapterIndex / Math.max(1, cfg.scenes.length - 1);
      updateProgressUi(dock, stepFrac, sc.step);
    }
  }

  function buildSceneFor(compId, dock) {
    if (sceneCache.has(compId)) return sceneCache.get(compId);
    const onChapter = (idx) => updateHudChapter(dock, compId, idx);
    const onBenefitStep = (bIdx) => updateBenefitsReveal(dock, compId, bIdx);
    let built = null;
    if (compId === "maze") built = buildMazeIsroJourney(onChapter, onBenefitStep);
    else if (compId === "obstacle") built = buildPhilippinesJourney("obstacle", onChapter, onBenefitStep);
    else if (compId === "soccer") built = buildPhilippinesJourney("soccer", onChapter, onBenefitStep);
    if (built) sceneCache.set(compId, built);
    return built;
  }

  function syncRendererSize(host) {
    if (!sharedRenderer || !host) return;
    const rect = host.getBoundingClientRect();
    const rawW = Math.max(220, Math.round(rect.width));
    const rawH = Math.max(138, Math.round(rect.height));
    const targetAspect = 16 / 10;
    const fitW = Math.max(220, Math.round(Math.min(rawW, rawH * targetAspect)));
    const fitH = Math.max(138, Math.round(fitW / targetAspect));
    const maxDpr = rawW <= 560 ? 1.4 : 1.75;
    sharedRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    sharedRenderer.setSize(fitW, fitH, false);
    const activeScene = sceneCache.get(activeId);
    if (activeScene) {
      activeScene.camera.aspect = fitW / fitH;
      activeScene.camera.updateProjectionMatrix();
    }
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function renderFrame() {
    if (!activeId || !sharedRenderer) return;
    const entry = sceneCache.get(activeId);
    if (!entry) return;
    timer.update();
    const dt = Math.min(0.05, timer.getDelta());
    const elapsed = timer.getElapsed();
    entry.update(elapsed, dt);
    const activeDock = docks.find((d) => d.dataset.journeyCard === activeId);
    const activeCfg = getJourneyConfig(activeId);
    if (activeDock && activeCfg?.showProgress && typeof entry.timeline?.progress === "function") {
      updateProgressUi(activeDock, entry.timeline.progress());
    }
    sharedRenderer.render(entry.scene, entry.camera);
  }

  function animateLoop() {
    if (!activeId || !isSectionVisible || reducedMotion) {
      rafId = null;
      return;
    }
    rafId = requestAnimationFrame(animateLoop);
    renderFrame();
  }

  function clearDepthClasses(dock) {
    const col = typeof dock.closest === "function" ? dock.closest(".competition-showcase-column") : null;
    dock.classList.remove("is-expanded", "is-receded-near", "is-receded-far", "is-receded-left", "is-receded-right");
    col?.classList.remove("is-foreground", "is-receded");
  }

  function collapseAll(exceptId = null) {
    docks.forEach((dock) => {
      const id = dock.dataset.journeyCard;
      if (id === exceptId) return;

      const shell = dock.querySelector("[data-journey-shell]");
      const expanded = dock.querySelector("[data-journey-expanded]");
      const toggle = dock.querySelector("[data-journey-toggle]");
      clearDepthClasses(dock);
      shell?.classList.remove("is-expanded");
      shell?.setAttribute("aria-expanded", "false");
      expanded?.setAttribute("aria-hidden", "true");
      toggle?.setAttribute("aria-expanded", "false");

      const cached = sceneCache.get(id);
      if (cached) cached.timeline.pause();
    });

    if (!exceptId) {
      activeId = null;
      stopLoop();
    }
  }

  function expandJourney(compId) {
    const activeIdx = docks.findIndex((d) => d.dataset.journeyCard === compId);
    const dock = activeIdx >= 0 ? docks[activeIdx] : null;
    if (!dock) return;

    collapseAll(compId);
    activeId = compId;

    // Apply 3D foreground/background carousel depth classes across all horizontal items
    docks.forEach((otherDock, idx) => {
      clearDepthClasses(otherDock);
      const col =
        typeof otherDock.closest === "function"
          ? otherDock.closest(".competition-showcase-column")
          : null;
      if (idx === activeIdx) {
        otherDock.classList.add("is-expanded");
        col?.classList.add("is-foreground");
      } else {
        const dist = Math.abs(idx - activeIdx);
        otherDock.classList.add(dist <= 1 ? "is-receded-near" : "is-receded-far");
        otherDock.classList.add(idx < activeIdx ? "is-receded-left" : "is-receded-right");
        col?.classList.add("is-receded");
      }
    });

    const shell = dock.querySelector("[data-journey-shell]");
    const expanded = dock.querySelector("[data-journey-expanded]");
    const toggle = dock.querySelector("[data-journey-toggle]");
    const host = dock.querySelector(`[data-journey-canvas-host="${compId}"]`);

    shell?.classList.add("is-expanded");
    shell?.setAttribute("aria-expanded", "true");
    expanded?.setAttribute("aria-hidden", "false");
    toggle?.setAttribute("aria-expanded", "true");

    const renderer = getOrCreateRenderer();
    if (!renderer || !host) {
      if (host && !host.querySelector(".journey-fallback-box")) {
        host.innerHTML = `<div class="journey-fallback-box">${renderCompactTeaserSvg(compId)}</div>`;
      }
      return;
    }

    if (renderer.domElement.parentElement !== host) {
      host.innerHTML = "";
      host.appendChild(renderer.domElement);
      renderer.domElement.className = "journey-webgl-canvas";
    }

    const built = buildSceneFor(compId, dock);
    if (!built) return;

    requestAnimationFrame(() => syncRendererSize(host));
    setTimeout(() => {
      if (activeId === compId) syncRendererSize(host);
    }, 240);
    setTimeout(() => {
      if (activeId === compId) syncRendererSize(host);
    }, 480);

    if (reducedMotion) {
      built.timeline.pause(0);
      updateHudChapter(dock, compId, 0);
      renderFrame();
    } else {
      built.timeline.play();
      if (isSectionVisible && !rafId) {
        animateLoop();
      }
    }
  }

  function replayJourney(compId) {
    const dock = docks.find((d) => d.dataset.journeyCard === compId);
    if (!dock) return;
    if (activeId !== compId) {
      expandJourney(compId);
    }
    updateBenefitsReveal(dock, compId, -1);
    updateHudChapter(dock, compId, 0);
    const built = sceneCache.get(compId);
    if (!built) return;
    if (reducedMotion) {
      built.timeline.pause(0);
      renderFrame();
    } else {
      built.timeline.restart();
      if (isSectionVisible && !rafId) {
        animateLoop();
      }
    }
  }

  const cleanups = [];
  docks.forEach((dock) => {
    const compId = dock.dataset.journeyCard;
    const shell = dock.querySelector("[data-journey-shell]");
    const toggleBtn = dock.querySelector("[data-journey-toggle]");
    const replayBtn = dock.querySelector("[data-journey-replay]");
    const closeBtn = dock.querySelector("[data-journey-close]");

    if (shell) {
      const onPointerEnter = (e) => {
        if (e.pointerType === "touch" || isTouchLike()) return;
        expandJourney(compId);
      };
      const onPointerLeave = (e) => {
        if (e.pointerType === "touch" || isTouchLike()) return;
        if (activeId === compId) collapseAll();
      };
      shell.addEventListener("pointerenter", onPointerEnter);
      shell.addEventListener("pointerleave", onPointerLeave);

      const onShellClick = (e) => {
        if (
          e.target.closest(
            "[data-journey-chapter], [data-journey-close], [data-journey-toggle], [data-journey-replay]"
          )
        ) {
          return;
        }
        if (isTouchLike() || !dock.classList.contains("is-expanded")) {
          if (dock.classList.contains("is-expanded")) {
            collapseAll();
          } else {
            expandJourney(compId);
          }
        }
      };
      shell.addEventListener("click", onShellClick);

      const onKeyDown = (e) => {
        if (e.key === "Escape" && dock.classList.contains("is-expanded")) {
          collapseAll();
          shell.focus();
        }
      };
      shell.addEventListener("keydown", onKeyDown);

      cleanups.push(() => {
        shell.removeEventListener("pointerenter", onPointerEnter);
        shell.removeEventListener("pointerleave", onPointerLeave);
        shell.removeEventListener("click", onShellClick);
        shell.removeEventListener("keydown", onKeyDown);
      });
    }

    if (toggleBtn) {
      const onToggle = (e) => {
        e.stopPropagation();
        if (dock.classList.contains("is-expanded")) collapseAll();
        else expandJourney(compId);
      };
      toggleBtn.addEventListener("click", onToggle);
      cleanups.push(() => toggleBtn.removeEventListener("click", onToggle));
    }

    if (replayBtn) {
      const onReplay = (e) => {
        e.stopPropagation();
        replayJourney(compId);
      };
      replayBtn.addEventListener("click", onReplay);
      cleanups.push(() => replayBtn.removeEventListener("click", onReplay));
    }

    if (closeBtn) {
      const onClose = (e) => {
        e.stopPropagation();
        collapseAll();
      };
      closeBtn.addEventListener("click", onClose);
      cleanups.push(() => closeBtn.removeEventListener("click", onClose));
    }

    const selectChapter = (idx) => {
      const cfg = getJourneyConfig(compId);
      const boundedIdx = cfg ? Math.max(0, Math.min(cfg.scenes.length - 1, idx)) : idx;
      const built = sceneCache.get(compId);
      if (built) {
        built.timeline.seek(`scene-${boundedIdx}`, false);
        updateHudChapter(dock, compId, boundedIdx);
        if (cfg && boundedIdx === cfg.scenes.length - 1) {
          updateBenefitsReveal(dock, compId, cfg.benefits.length - 1);
        }
        renderFrame();
      } else {
        updateHudChapter(dock, compId, boundedIdx);
        if (cfg && boundedIdx === cfg.scenes.length - 1) {
          updateBenefitsReveal(dock, compId, cfg.benefits.length - 1);
        }
      }
    };

    const canvasStage = dock.querySelector(`[data-journey-canvas-host="${compId}"]`);
    if (canvasStage) {
      let touchStartX = 0;
      let touchStartY = 0;
      const onTouchStart = (e) => {
        if (!e.touches || !e.touches.length) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      };
      const onTouchEnd = (e) => {
        if (!e.changedTouches || !e.changedTouches.length || !dock.classList.contains("is-expanded")) {
          return;
        }
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) < 42 || Math.abs(dx) <= Math.abs(dy)) return;
        const activeBtn = dock.querySelector("[data-journey-chapter].is-active");
        const currentIdx = activeBtn ? Number(activeBtn.dataset.journeyChapter) : 0;
        selectChapter(dx < 0 ? currentIdx + 1 : currentIdx - 1);
      };
      canvasStage.addEventListener("touchstart", onTouchStart, { passive: true });
      canvasStage.addEventListener("touchend", onTouchEnd, { passive: true });
      cleanups.push(() => {
        canvasStage.removeEventListener("touchstart", onTouchStart);
        canvasStage.removeEventListener("touchend", onTouchEnd);
      });
    }

    dock.querySelectorAll("[data-journey-chapter]").forEach((chBtn) => {
      const idx = Number(chBtn.dataset.journeyChapter);
      const onSelectChapter = (e) => {
        e.stopPropagation();
        selectChapter(idx);
      };
      chBtn.addEventListener("click", onSelectChapter);
      cleanups.push(() => chBtn.removeEventListener("click", onSelectChapter));
    });
  });

  const onWindowResize = () => {
    if (!activeId) return;
    const host = section.querySelector(`[data-journey-canvas-host="${activeId}"]`);
    if (host) syncRendererSize(host);
  };
  window.addEventListener("resize", onWindowResize);

  const stopObserving = observeVisibility(section, (visible) => {
    isSectionVisible = visible;
    if (!visible) {
      stopLoop();
      if (activeId) sceneCache.get(activeId)?.timeline?.pause();
    } else if (activeId && !reducedMotion) {
      sceneCache.get(activeId)?.timeline?.play();
      if (!rafId) animateLoop();
    }
  });

  return {
    expandJourney,
    replayJourney,
    collapseAll,
    getActiveJourneyId: () => activeId,
    getLoadedSceneIds: () => Array.from(sceneCache.keys()),
    destroy() {
      collapseAll();
      stopObserving();
      window.removeEventListener("resize", onWindowResize);
      cleanups.forEach((fn) => fn());
      sceneCache.forEach((entry) => entry.timeline?.kill());
      sceneCache.clear();
      timer.dispose();
      if (sharedRenderer) {
        sharedRenderer.dispose();
        sharedRenderer = null;
      }
    }
  };
}

export { COMPETITION_JOURNEYS };
