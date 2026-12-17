import { jsPDF } from "jspdf";

function sanitizeFilenameSegment(value) {
  return String(value || "UNCONFIRMED")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function detectImageFormatFromSrcOrType(src = "", mimeType = "") {
  const cleanMime = String(mimeType || "").toLowerCase();
  if (cleanMime.includes("jpeg") || cleanMime.includes("jpg")) return "JPEG";
  if (cleanMime.includes("png")) return "PNG";
  if (String(src).startsWith("data:image/jpeg") || String(src).startsWith("data:image/jpg")) {
    return "JPEG";
  }
  return "PNG";
}

async function resolveImageAsDataUrl(src, mimeType = "") {
  if (!src) return null;
  if (typeof src === "string" && src.startsWith("data:image/")) {
    return {
      dataUrl: src,
      format: detectImageFormatFromSrcOrType(src, mimeType)
    };
  }
  if (typeof Image === "undefined" || typeof document === "undefined") {
    return null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || 300;
        canvas.height = img.naturalHeight || 300;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const dataUrl = canvas.toDataURL("image/png");
        resolve({ dataUrl, format: "PNG" });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawPageHeader(doc, { W, regId, logoData, isDemoRecord }) {
  // Subtle dark slate-navy background card header matching VS Tech Horizon theme
  doc.setFillColor(3, 8, 22);
  doc.rect(0, 0, W, 30, "F");
  doc.setFillColor(0, 240, 255);
  doc.rect(0, 30, W, 0.8, "F");

  if (logoData?.dataUrl) {
    try {
      doc.addImage(logoData.dataUrl, logoData.format || "PNG", 12, 6, 17, 17);
    } catch {
      doc.setDrawColor(0, 240, 255);
      doc.circle(20.5, 14.5, 8.5, "S");
    }
  } else {
    doc.setDrawColor(0, 240, 255);
    doc.circle(20.5, 14.5, 8.5, "S");
  }

  doc.setTextColor(0, 240, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("VS TECH HORIZON", 33, 11.5);

  doc.setTextColor(246, 250, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("INTERNATIONAL ROBOTICS CHAMPIONSHIP", 33, 18);

  doc.setTextColor(169, 185, 212);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(
    isDemoRecord
      ? "SUBMITTED TEAM REGISTRATION FORM (DEMO PREVIEW)"
      : "OFFICIAL SUBMITTED TEAM REGISTRATION FORM",
    33,
    24
  );

  // Registration ID pill cleanly embedded in every page header
  doc.setFillColor(10, 28, 64);
  doc.setDrawColor(0, 240, 255);
  doc.setLineWidth(0.35);
  doc.roundedRect(W - 56, 8.5, 44, 13, 3, 3, "FD");
  doc.setTextColor(145, 178, 220);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  doc.text("REGISTRATION ID", W - 34, 13, { align: "center" });
  doc.setTextColor(0, 240, 255);
  doc.setFont("courier", "bold");
  doc.setFontSize(11);
  doc.text(regId, W - 34, 19, { align: "center" });
}

function drawSectionHeading(doc, x, y, width, title) {
  doc.setFillColor(10, 24, 56);
  doc.setDrawColor(41, 121, 255);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, width, 8.5, 1.5, 1.5, "FD");
  doc.setTextColor(0, 240, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text(title.toUpperCase(), x + 4, y + 5.7);
  return y + 12;
}

function drawKeyValueRow(doc, x, y, label, value, maxWidth = 84) {
  doc.setTextColor(92, 112, 146);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text(label.toUpperCase(), x, y);

  doc.setTextColor(17, 29, 58);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  const lines = doc.splitTextToSize(String(value || "—"), maxWidth);
  doc.text(lines, x, y + 4.3);
  return lines.length * 4.2 + 6.8;
}

async function resolveStudentImageAsset(docMeta, assetLoader) {
  if (!docMeta) return null;
  const fileType = String(docMeta.fileType || docMeta.contentType || "").toLowerCase();
  const isImage =
    fileType.startsWith("image/") ||
    /\.(jpg|jpeg|png)$/i.test(String(docMeta.fileName || ""));
  if (!isImage) return null;

  let rawSrc = docMeta.previewDataUrl || "";
  const assetKey = docMeta.publicId || docMeta.storagePath || "";
  if (!rawSrc && assetKey && typeof assetLoader === "function") {
    try {
      rawSrc = (await assetLoader(assetKey, docMeta)) || "";
    } catch {
      rawSrc = "";
    }
  }
  if (!rawSrc) return null;

  return await resolveImageAsDataUrl(rawSrc, fileType);
}

/**
 * Generates an A4 Portrait Complete Registration Form PDF containing ONLY the
 * authenticated team's submitted registration details, students (1–4), and uploaded photos.
 * Never includes passwords, OTPs, or authentication credentials.
 */
export async function buildRegistrationFormPdfDocument(
  team,
  { logoSrc = "", assetLoader = null } = {}
) {
  if (!team || !team.isVerifiedSession || !team.registrationId) {
    throw new Error("AUTHENTICATED_TEAM_REQUIRED");
  }

  const regId = team.registrationId;
  const teamName = team.teamName || "Registered Team";
  const schoolName = team.schoolName || "Not Specified";
  const schoolBoard = team.schoolBoard || "Not Specified";
  const category = team.registrationInfo?.competitionCategory || "Not Specified";
  const teamEmail = team.teamLoginEmail || team.leaderEmail || "Not Specified";
  const regDate = team.registrationInfo?.submittedAt || "Submitted";
  const regStatus = team.registrationInfo?.status || "Submitted";
  const paymentState = team.paymentStatus?.state || "Pending";
  const paymentAmount = team.paymentStatus?.amount || "Pending Fee Rule";
  const paymentRef = team.paymentStatus?.gatewayRef || "Not Available";

  const enrolledStudents = (Array.isArray(team.students) ? team.students : []).filter(
    (s) => s && s.enrolled
  );

  const logoData = await resolveImageAsDataUrl(logoSrc, "image/png");

  // Pre-resolve student photos cleanly before laying out pages
  const studentMedia = new Map();
  for (const st of enrolledStudents) {
    const passportImg = await resolveStudentImageAsset(st.passportPhotoDocument, assetLoader);
    const schoolIdImg = await resolveStudentImageAsset(st.schoolIdDocument, assetLoader);
    studentMedia.set(st.index, { passportImg, schoolIdImg });
  }

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4"
  });

  const W = 210;
  const H = 297;
  const margin = 14;
  const contentW = W - margin * 2;
  const footerReserve = 18;

  function ensureSpace(currentY, neededHeight) {
    if (currentY + neededHeight <= H - footerReserve) {
      return currentY;
    }
    doc.addPage();
    drawPageHeader(doc, {
      W,
      regId,
      logoData,
      isDemoRecord: Boolean(team.isDemoRecord)
    });
    return 38;
  }

  // Page 1 Header
  drawPageHeader(doc, {
    W,
    regId,
    logoData,
    isDemoRecord: Boolean(team.isDemoRecord)
  });

  let y = 38;

  // Section 1: Team, School & Registration Summary
  y = drawSectionHeading(doc, margin, y, contentW, "1. Team & Registration Details");

  const summaryBoxStartY = y;
  const leftColX = margin + 4;
  const rightColX = margin + contentW / 2 + 4;
  const colW = contentW / 2 - 8;

  let leftY = summaryBoxStartY + 5;
  leftY += drawKeyValueRow(doc, leftColX, leftY, "Unique Registration ID", regId, colW);
  leftY += drawKeyValueRow(doc, leftColX, leftY, "Team Name", teamName, colW);
  leftY += drawKeyValueRow(doc, leftColX, leftY, "School Name", schoolName, colW);
  leftY += drawKeyValueRow(doc, leftColX, leftY, "School Board", schoolBoard, colW);
  leftY += drawKeyValueRow(doc, leftColX, leftY, "Registered Team Email ID", teamEmail, colW);

  let rightY = summaryBoxStartY + 5;
  rightY += drawKeyValueRow(doc, rightColX, rightY, "Grade / Competition Category", category, colW);
  rightY += drawKeyValueRow(doc, rightColX, rightY, "Registration Date", regDate, colW);
  rightY += drawKeyValueRow(doc, rightColX, rightY, "Registration Status", regStatus, colW);
  rightY += drawKeyValueRow(doc, rightColX, rightY, "Payment Status", paymentState, colW);
  rightY += drawKeyValueRow(
    doc,
    rightColX,
    rightY,
    "Payment Fee / Reference",
    `${paymentAmount} (${paymentRef})`,
    colW
  );

  const summaryHeight = Math.max(leftY, rightY) - summaryBoxStartY + 2;
  doc.setDrawColor(186, 206, 236);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, summaryBoxStartY, contentW, summaryHeight, 2.5, 2.5, "S");

  y = summaryBoxStartY + summaryHeight + 8;

  // Section 2: Registered Team Members (Student 1 to Student 4)
  y = ensureSpace(y, 24);
  y = drawSectionHeading(
    doc,
    margin,
    y,
    contentW,
    `2. Registered Team Members (${enrolledStudents.length} Submitted)`
  );

  for (const st of enrolledStudents) {
    const media = studentMedia.get(st.index) || {};
    const cardHeight = 68;
    y = ensureSpace(y, cardHeight + 6);

    // Card frame & accent header bar
    doc.setFillColor(248, 251, 255);
    doc.setDrawColor(170, 196, 232);
    doc.setLineWidth(0.35);
    doc.roundedRect(margin, y, contentW, cardHeight, 2.5, 2.5, "FD");

    doc.setFillColor(12, 32, 72);
    doc.rect(margin, y, contentW, 8, "F");
    doc.setTextColor(0, 240, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(
      `STUDENT ${st.index} · ${String(st.role || "Member").toUpperCase()}`,
      margin + 4,
      y + 5.4
    );
    if (st.grade) {
      doc.setTextColor(225, 238, 255);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.text(st.grade, W - margin - 4, y + 5.4, { align: "right" });
    }

    // Left details column inside card
    const textCol1X = margin + 4;
    const textCol2X = margin + 62;
    let cy1 = y + 14;
    let cy2 = y + 14;

    cy1 += drawKeyValueRow(doc, textCol1X, cy1, "Full Name", st.fullName || "—", 54);
    cy1 += drawKeyValueRow(doc, textCol1X, cy1, "Parent / Guardian Name", st.parentName || "—", 54);

    cy2 += drawKeyValueRow(doc, textCol2X, cy2, "Contact Number", st.contactNumber || "—", 54);
    cy2 += drawKeyValueRow(doc, textCol2X, cy2, "Email ID", st.emailId || "—", 54);

    const passportDoc = st.passportPhotoDocument;
    const schoolIdDoc = st.schoolIdDocument;
    const docSummaryY = Math.max(cy1, cy2) + 1;

    doc.setTextColor(92, 112, 146);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.text("UPLOADED DOCUMENTS", textCol1X, docSummaryY);

    doc.setTextColor(28, 44, 78);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    const passName = passportDoc?.fileName || "Not Uploaded";
    const idName = schoolIdDoc?.fileName || "Not Uploaded";
    doc.text(
      doc.splitTextToSize(`Passport Photo: ${passName}`, 110).slice(0, 1),
      textCol1X,
      docSummaryY + 4
    );
    doc.text(
      doc.splitTextToSize(`School ID: ${idName}`, 110).slice(0, 1),
      textCol1X,
      docSummaryY + 8
    );

    // Right Photo Thumbnails Box (Passport + School ID)
    const thumbAreaX = margin + 122;
    const thumbY = y + 11.5;

    // Passport Photo box (24 x 30 mm)
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(0, 200, 230);
    doc.setLineWidth(0.3);
    doc.roundedRect(thumbAreaX, thumbY, 24, 30, 1.5, 1.5, "FD");
    if (media.passportImg?.dataUrl) {
      try {
        doc.addImage(
          media.passportImg.dataUrl,
          media.passportImg.format || "JPEG",
          thumbAreaX + 0.6,
          thumbY + 0.6,
          22.8,
          28.8
        );
      } catch {
        doc.setFontSize(6.5);
        doc.text("Passport", thumbAreaX + 12, thumbY + 16, { align: "center" });
      }
    } else {
      doc.setTextColor(120, 138, 168);
      doc.setFontSize(6.5);
      doc.text("Passport", thumbAreaX + 12, thumbY + 14, { align: "center" });
      doc.text("File Saved", thumbAreaX + 12, thumbY + 18, { align: "center" });
    }
    doc.setTextColor(70, 92, 130);
    doc.setFontSize(6.5);
    doc.text("PASSPORT PHOTO", thumbAreaX + 12, thumbY + 34, { align: "center" });

    // School ID box (30 x 30 mm)
    const idThumbX = thumbAreaX + 27;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(41, 121, 255);
    doc.roundedRect(idThumbX, thumbY, 30, 30, 1.5, 1.5, "FD");
    if (media.schoolIdImg?.dataUrl) {
      try {
        doc.addImage(
          media.schoolIdImg.dataUrl,
          media.schoolIdImg.format || "JPEG",
          idThumbX + 0.6,
          thumbY + 0.6,
          28.8,
          28.8
        );
      } catch {
        doc.setFontSize(6.5);
        doc.text("School ID", idThumbX + 15, thumbY + 16, { align: "center" });
      }
    } else {
      doc.setTextColor(41, 95, 190);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      const isPdf = String(schoolIdDoc?.fileType || schoolIdDoc?.contentType || "").includes("pdf");
      doc.text(isPdf ? "PDF SCHOOL ID" : "SCHOOL ID", idThumbX + 15, thumbY + 13.5, {
        align: "center"
      });
      doc.setTextColor(100, 118, 150);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(5.8);
      const shortName = doc.splitTextToSize(idName, 26).slice(0, 2);
      doc.text(shortName, idThumbX + 15, thumbY + 18, { align: "center" });
    }
    doc.setTextColor(70, 92, 130);
    doc.setFontSize(6.5);
    doc.text("SCHOOL ID", idThumbX + 15, thumbY + 34, { align: "center" });

    y += cardHeight + 5;
  }

  // Add page numbers & verification footer across ALL generated pages
  const totalPages = doc.getNumberOfPages();
  for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
    doc.setPage(pageNum);
    doc.setDrawColor(41, 121, 255);
    doc.setLineWidth(0.25);
    doc.line(margin, H - 14, W - margin, H - 14);

    doc.setTextColor(105, 124, 158);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(
      `VS Tech Horizon · International Robotics Championship · Official Record (${regId})`,
      margin,
      H - 9
    );
    doc.text(`Page ${pageNum} of ${totalPages}`, W - margin, H - 9, { align: "right" });
  }

  const filename = `Registration-Form-${sanitizeFilenameSegment(regId)}.pdf`;
  return { doc, filename };
}

export async function downloadRegistrationFormPdf(team, options = {}) {
  const { doc, filename } = await buildRegistrationFormPdfDocument(team, options);
  doc.save(filename);
  return { ok: true, filename };
}
