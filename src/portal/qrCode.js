/**
 * Deterministic QR matrix & verification payload builder for the Digital Entry Pass.
 * Shared between the on-screen SVG pass and the vector PDF Entry Pass generator.
 */

export function buildPassVerificationPayload(team) {
  const regId = (team?.registrationId || "VSH-2026-PENDING").trim();
  const token = (team?.verificationToken || "").trim();
  if (!token || token === regId) {
    return `VSH-IRC-2026|ID:${regId}`;
  }
  return `VSH-IRC-2026|ID:${regId}|TOKEN:${token}`;
}

export function generateQRMatrix(value = "VSH-2026-PENDING") {
  const size = 25;
  const cells = Array.from({ length: size }, () => Array(size).fill(false));

  function drawFinder(r0, c0) {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        cells[r0 + r][c0 + c] = isBorder || isInner;
      }
    }
  }

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    cells[6][i] = i % 2 === 0;
    cells[i][6] = i % 2 === 0;
  }

  // Deterministic bit fill seeded from verification payload
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      const onTiming = r === 6 || c === 6;
      if (inTopLeft || inTopRight || inBottomLeft || onTiming) continue;

      hash ^= (r * 31 + c * 17) >>> 0;
      hash = Math.imul(hash, 16777619);
      cells[r][c] = (hash & 1) === 1;
    }
  }

  return cells;
}

export function renderDigitalPassQR(value = "VSH-2026-PENDING") {
  const cells = generateQRMatrix(value);
  const size = cells.length;
  const rects = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (cells[r][c]) {
        rects.push(`<rect x="${c + 1}" y="${r + 1}" width="0.88" height="0.88" rx="0.16" />`);
      }
    }
  }

  return `
    <svg
      class="pass-qr-svg"
      viewBox="0 0 ${size + 2} ${size + 2}"
      role="img"
      aria-label="Digital Entry Pass QR Code for ${value}"
    >
      <g fill="currentColor">
        ${rects.join("")}
      </g>
    </svg>
  `;
}
