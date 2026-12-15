export const MAX_STUDENT_IMAGE_DIMENSION = 1200;
export const STUDENT_IMAGE_JPEG_QUALITY = 0.82;

const COMPRESSIBLE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png"
]);

export function computeScaledDimensions(width, height, maxDimension = MAX_STUDENT_IMAGE_DIMENSION) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return { width: 0, height: 0, resized: false };
  }
  if (w <= maxDimension && h <= maxDimension) {
    return { width: Math.round(w), height: Math.round(h), resized: false };
  }
  const scale = maxDimension / Math.max(w, h);
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    resized: true
  };
}

export function isCompressibleStudentImage(file) {
  if (!file) return false;
  const type = String(file.type || "").toLowerCase();
  const name = String(file.name || "").toLowerCase();
  if (type === "application/pdf" || name.endsWith(".pdf")) {
    return false;
  }
  if (COMPRESSIBLE_MIME_TYPES.has(type)) {
    return true;
  }
  return /\.(jpg|jpeg|png)$/i.test(name);
}

function toJpgFilename(originalName = "document.jpg") {
  const trimmed = String(originalName || "document.jpg").trim();
  if (!trimmed) return "document.jpg";
  return trimmed.replace(/\.(png|jpeg|jpg)$/i, "") + ".jpg";
}

function defaultLoadImage(file) {
  if (
    typeof Image === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore cleanup failure.
      }
      resolve(img);
    };
    img.onerror = () => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore cleanup failure.
      }
      resolve(null);
    };
    img.src = objectUrl;
  });
}

function defaultCanvasToJpegBlob(img, width, height, quality) {
  if (typeof document === "undefined") {
    return Promise.resolve(null);
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);

  // Fill white backing before drawing so transparent PNG IDs/photos stay clean in JPEG
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== "function") {
      resolve(null);
      return;
    }
    canvas.toBlob((blob) => resolve(blob || null), "image/jpeg", quality);
  });
}

/**
 * Resizes and JPEG-compresses student passport photos & image School IDs
 * (`maxDimension = 1200`, `quality = 0.82`) prior to Cloudinary upload.
 * Preserves PDFs untouched and never discards a document if compression is unavailable.
 */
export async function optimizeStudentDocumentFile(
  file,
  {
    maxDimension = MAX_STUDENT_IMAGE_DIMENSION,
    quality = STUDENT_IMAGE_JPEG_QUALITY,
    imageLoader = defaultLoadImage,
    blobEncoder = defaultCanvasToJpegBlob
  } = {}
) {
  if (!file) {
    return { file: null, compressed: false, reason: "empty" };
  }

  if (!isCompressibleStudentImage(file)) {
    return {
      file,
      compressed: false,
      reason: "preserved-non-image",
      originalBytes: Number(file.size || 0),
      optimizedBytes: Number(file.size || 0)
    };
  }

  try {
    const img = await imageLoader(file);
    if (!img) {
      return {
        file,
        compressed: false,
        reason: "fallback-no-image-loader",
        originalBytes: Number(file.size || 0),
        optimizedBytes: Number(file.size || 0)
      };
    }

    const srcW = Number(img.naturalWidth || img.width || 0);
    const srcH = Number(img.naturalHeight || img.height || 0);
    const target = computeScaledDimensions(srcW, srcH, maxDimension);
    if (!target.width || !target.height) {
      return {
        file,
        compressed: false,
        reason: "fallback-invalid-dimensions",
        originalBytes: Number(file.size || 0),
        optimizedBytes: Number(file.size || 0)
      };
    }

    const blob = await blobEncoder(img, target.width, target.height, quality);
    if (!blob || !blob.size) {
      return {
        file,
        compressed: false,
        reason: "fallback-encode-failed",
        originalBytes: Number(file.size || 0),
        optimizedBytes: Number(file.size || 0)
      };
    }

    if (blob.size >= Number(file.size || 0) && !target.resized) {
      return {
        file,
        compressed: false,
        reason: "original-already-optimal",
        originalBytes: Number(file.size || 0),
        optimizedBytes: Number(file.size || 0)
      };
    }

    const outName = toJpgFilename(file.name);
    const optimizedFile =
      typeof File !== "undefined"
        ? new File([blob], outName, {
            type: "image/jpeg",
            lastModified: file.lastModified || Date.now()
          })
        : Object.assign(blob, {
            name: outName,
            type: "image/jpeg"
          });

    return {
      file: optimizedFile,
      compressed: true,
      originalBytes: Number(file.size || 0),
      optimizedBytes: Number(optimizedFile.size || blob.size),
      width: target.width,
      height: target.height
    };
  } catch {
    return {
      file,
      compressed: false,
      reason: "fallback-exception",
      originalBytes: Number(file.size || 0),
      optimizedBytes: Number(file.size || 0)
    };
  }
}
