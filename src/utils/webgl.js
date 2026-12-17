/**
 * Utility helpers for WebGL detection, reduced-motion accessibility,
 * and viewport-based render throttling.
 */

export function isWebGLAvailable() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") ||
          canvas.getContext("webgl") ||
          canvas.getContext("experimental-webgl"))
    );
  } catch {
    return false;
  }
}

export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Observes an element's intersection with the viewport (plus margin)
 * so 3D render loops pause when scrolled completely out of view.
 */
export function observeVisibility(element, onChange, rootMargin = "200px 0px") {
  if (!element || typeof IntersectionObserver === "undefined") {
    onChange(true);
    return () => {};
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        onChange(entry.isIntersecting);
      }
    },
    { rootMargin }
  );

  observer.observe(element);
  return () => observer.disconnect();
}
