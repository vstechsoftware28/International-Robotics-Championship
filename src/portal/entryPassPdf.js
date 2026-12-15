import { jsPDF } from "jspdf";
import { buildPassVerificationPayload, generateQRMatrix } from "./qrCode.js";

function sanitizeFilenameSegment(value) {
  return String(value || "UNCONFIRMED")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function loadImageAsPngDataUrl(src) {
  if (!src || typeof Image === "undefined" || typeof document === "undefined") {
    return null;
  }

  if (src.startsWith("data:image/png")) {
    return src;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || 256;
        canvas.height = img.naturalHeight || 256;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Generates a dedicated, printable Official Event Entry Pass PDF for ONLY
 * the provided authenticated team record. Never screenshots the dashboard.
 */
export async function buildEntryPassPdfDocument(team, logoSrc = "") {
  if (!team || !team.isVerifiedSession || !team.registrationId) {
    throw new Error("AUTHENTICATED_TEAM_REQUIRED");
  }

  const regId = team.registrationId;
  const teamName = team.teamName || "Registered Team";
  const schoolName = team.schoolName || "Not Specified";
  const schoolBoard = team.schoolBoard || "Not Specified";
  const regStatus = team.registrationInfo?.status || "Submitted";
  const category = team.registrationInfo?.competitionCategory || "Robotics Competition";
  const paymentState = team.paymentStatus?.state || "Pending";
  const qrPayload = buildPassVerificationPayload(team);

  // Landscape A5 pass dimensions (210mm x 148mm) for clean event badge proportions
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a5"
  });

  const W = 210;
  const H = 148;

  // Dark Navy Background
  doc.setFillColor(3, 8, 22);
  doc.rect(0, 0, W, H, "F");

  // Subtle corner accent bands (Electric Blue + Violet)
  doc.setFillColor(8, 22, 54);
  doc.rect(0, 0, W, 32, "F");
  doc.setFillColor(0, 240, 255);
  doc.rect(0, 32, W, 0.8, "F");

  // Outer Neon-Style Pass Frame
  doc.setDrawColor(0, 220, 255);
  doc.setLineWidth(0.7);
  doc.roundedRect(6, 6, W - 12, H - 12, 4, 4, "S");

  doc.setDrawColor(41, 121, 255);
  doc.setLineWidth(0.3);
  doc.roundedRect(8.5, 8.5, W - 17, H - 17, 3, 3, "S");

  // Original VS Tech Horizon Logo (preserved 1:1 aspect ratio)
  const logoDataUrl = await loadImageAsPngDataUrl(logoSrc);
  if (logoDataUrl) {
    doc.addImage(logoDataUrl, "PNG", 13, 10.5, 17, 17);
  } else {
    doc.setDrawColor(0, 240, 255);
    doc.circle(21.5, 19, 8.5, "S");
  }

  // Header Brand & Event Title
  doc.setTextColor(0, 240, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("VS TECH HORIZON", 34, 15.5);

  doc.setTextColor(244, 248, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("INTERNATIONAL ROBOTICS CHAMPIONSHIP", 34, 22.5);

  doc.setTextColor(169, 185, 212);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(
    team.isDemoRecord
      ? "OFFICIAL TEAM DIGITAL ENTRY PASS (FRONTEND DEMO PREVIEW)"
      : "OFFICIAL TEAM DIGITAL ENTRY PASS",
    34,
    27.5
  );

  // Registration Status Pill (Top Right)
  doc.setFillColor(12, 34, 72);
  doc.setDrawColor(0, 240, 255);
  doc.setLineWidth(0.35);
  doc.roundedRect(W - 56, 12.5, 43, 11, 5, 5, "FD");
  doc.setTextColor(0, 240, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text(regStatus.toUpperCase(), W - 34.5, 19.3, { align: "center" });

  // Left Info Column
  const leftX = 14;
  const maxTextW = 118;

  doc.setTextColor(123, 144, 181);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("TEAM NAME", leftX, 44);

  doc.setTextColor(246, 249, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  const teamLines = doc.splitTextToSize(teamName, maxTextW);
  doc.text(teamLines.slice(0, 2), leftX, 51);

  const afterTeamY = 51 + Math.min(2, teamLines.length) * 6.5 + 4;

  doc.setTextColor(123, 144, 181);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("UNIQUE REGISTRATION ID", leftX, afterTeamY);

  doc.setTextColor(0, 240, 255);
  doc.setFont("courier", "bold");
  doc.setFontSize(14);
  doc.text(regId, leftX, afterTeamY + 6.5);

  const schoolY = afterTeamY + 17;
  doc.setTextColor(123, 144, 181);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("SCHOOL NAME & BOARD", leftX, schoolY);

  doc.setTextColor(230, 238, 252);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  const schoolLines = doc.splitTextToSize(`${schoolName} (${schoolBoard})`, maxTextW);
  doc.text(schoolLines.slice(0, 2), leftX, schoolY + 5.5);

  const metaY = schoolY + Math.min(2, schoolLines.length) * 5 + 10;
  doc.setTextColor(123, 144, 181);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("CATEGORY", leftX, metaY);
  doc.text("PAYMENT STATUS", leftX + 64, metaY);

  doc.setTextColor(215, 228, 250);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(doc.splitTextToSize(category, 58).slice(0, 1), leftX, metaY + 5.5);
  doc.text(paymentState, leftX + 64, metaY + 5.5);

  // Right QR Verification Box
  const qrBoxX = W - 64;
  const qrBoxY = 40;
  const qrBoxSize = 50;

  doc.setFillColor(246, 250, 255);
  doc.setDrawColor(0, 240, 255);
  doc.setLineWidth(0.5);
  doc.roundedRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize + 11, 3, 3, "FD");

  const matrix = generateQRMatrix(qrPayload);
  const count = matrix.length;
  const pad = 4;
  const cellSize = (qrBoxSize - pad * 2) / count;

  doc.setFillColor(3, 8, 22);
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (matrix[r][c]) {
        doc.rect(
          qrBoxX + pad + c * cellSize,
          qrBoxY + pad + r * cellSize,
          cellSize,
          cellSize,
          "F"
        );
      }
    }
  }

  doc.setTextColor(8, 24, 58);
  doc.setFont("courier", "bold");
  doc.setFontSize(7);
  doc.text("SCAN TO VERIFY", qrBoxX + qrBoxSize / 2, qrBoxY + qrBoxSize + 4.5, {
    align: "center"
  });
  doc.setFontSize(6.5);
  doc.text(regId, qrBoxX + qrBoxSize / 2, qrBoxY + qrBoxSize + 8.5, {
    align: "center"
  });

  // Footer Verification Line
  doc.setDrawColor(41, 121, 255);
  doc.setLineWidth(0.25);
  doc.line(14, H - 18, W - 14, H - 18);

  doc.setTextColor(123, 144, 181);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text(
    "Valid only for the registered team named above. Subject to official check-in verification.",
    14,
    H - 12.5
  );

  const filename = `Entry-Pass-${sanitizeFilenameSegment(regId)}.pdf`;
  return { doc, filename, qrPayload };
}

export async function downloadEntryPassPdf(team, logoSrc = "") {
  const { doc, filename, qrPayload } = await buildEntryPassPdfDocument(team, logoSrc);
  doc.save(filename);
  return { ok: true, filename, qrPayload };
}
