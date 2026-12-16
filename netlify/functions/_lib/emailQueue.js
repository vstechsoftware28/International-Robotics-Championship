const BREVO_DAILY_HARD_LIMIT = 300;
const OTP_DAILY_RESERVE = 40;
const CONFIRMATION_DAILY_SOFT_LIMIT = BREVO_DAILY_HARD_LIMIT - OTP_DAILY_RESERVE; // 260 confirmations/day max
const MAX_OUTBOX_ATTEMPTS = 8;

function getUtcDateKey(ms = Date.now()) {
  return new Date(ms).toISOString().slice(0, 10);
}

function getUtcMonthKey(ms = Date.now()) {
  return new Date(ms).toISOString().slice(0, 7);
}

function getNextUtcMidnightMs(ms = Date.now()) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 5, 0, 0);
}

function computeBackoffMs(attempts) {
  const stepMinutes = [5, 15, 30, 60, 180, 360, 720, 1440];
  const mins = stepMinutes[Math.min(Math.max(0, attempts), stepMinutes.length - 1)];
  return mins * 60 * 1000;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getPaymentInstruction(paymentAmountPaise) {
  if (!Number.isSafeInteger(paymentAmountPaise) || paymentAmountPaise < 100) {
    return "Complete the payment amount shown in your participant dashboard. The official Entry Pass becomes available only after Razorpay confirms successful payment.";
  }
  const amount = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2
  }).format(paymentAmountPaise / 100);
  return `Complete the ₹${amount} payment from your participant dashboard. The official Entry Pass becomes available only after Razorpay confirms successful payment.`;
}

function buildConfirmationEmailContent({
  toEmail,
  teamName,
  schoolName,
  grade,
  registrationId,
  paymentAmountPaise = null,
  loginUrl = "https://international-robotics-comp.netlify.app/#/portal/login"
}) {
  const safeLoginUrl = String(loginUrl || "https://international-robotics-comp.netlify.app/#/portal/login").trim();
  const competitionName = "Vishawayantar - IRC";
  const paymentInstruction = getPaymentInstruction(paymentAmountPaise);

  // Strict security: NEVER include passwords, OTPs, Firebase credentials, or other students' PII.
  return {
    to: toEmail,
    subject: `${competitionName} — Registration Confirmed - ${teamName} (${registrationId})`,
    text: [
      `${competitionName} — Official Registration Confirmation`,
      "Presented by VS Tech Horizon",
      "",
      "Congratulations! Your team registration has been completed successfully.",
      "",
      `Official Competition: ${competitionName}`,
      `Team Name (Login Username): ${teamName}`,
      `School Name: ${schoolName}`,
      `Grade Category: ${grade}`,
      `Unique Team Registration ID: ${registrationId}`,
      `Team Leader Registered Email: ${toEmail}`,
      "",
      `Participant Login Link: ${safeLoginUrl}`,
      "",
      "Login Instructions:",
      "1. Open the Participant Login page using the link above.",
      `2. Enter Team Name (Username): ${teamName}`,
      "3. Enter the Password you created during registration.",
      `4. Enter your Unique Team Registration ID: ${registrationId}`,
      "- All four team members share these common login credentials to view the team dashboard and download the Entry Pass.",
      "",
      "Payment & Entry Pass:",
      paymentInstruction,
      "",
      "Security Reminder: Your password and OTPs are never sent in confirmation emails. Keep your self-created password saved safely."
    ].join("\n"),
    html: `
      <div style="font-family: Arial, sans-serif; background:#030816; color:#eaf6ff; padding:24px; border-radius:12px;">
        <p style="margin:0 0 6px 0; font-size:11px; letter-spacing:2px; text-transform:uppercase; color:#9eb8d9;">VS Tech Horizon Presents</p>
        <h1 style="color:#00f0ff; font-size:24px; margin:0 0 6px 0;">${escapeHtml(competitionName)}</h1>
        <h2 style="color:#eaf6ff; font-size:16px; font-weight:600; margin:0 0 14px 0;">Official Team Registration Confirmation</h2>
        <p>Congratulations! Your team registration for <strong>${escapeHtml(competitionName)}</strong> has been completed successfully.</p>
        <table style="border-collapse:collapse; width:100%; max-width:560px; margin:16px 0;">
          <tr><td style="padding:6px 0; color:#9eb8d9;">Official Competition:</td><td><strong style="color:#00f0ff;">${escapeHtml(competitionName)}</strong></td></tr>
          <tr><td style="padding:6px 0; color:#9eb8d9;">Team Name (Login Username):</td><td><strong>${escapeHtml(teamName)}</strong></td></tr>
          <tr><td style="padding:6px 0; color:#9eb8d9;">School Name:</td><td><strong>${escapeHtml(schoolName)}</strong></td></tr>
          <tr><td style="padding:6px 0; color:#9eb8d9;">Grade Category:</td><td><strong>${escapeHtml(grade)}</strong></td></tr>
          <tr><td style="padding:6px 0; color:#9eb8d9;">Team Registration ID:</td><td style="color:#00f0ff;"><strong>${escapeHtml(registrationId)}</strong></td></tr>
          <tr><td style="padding:6px 0; color:#9eb8d9;">Team Leader Email:</td><td><strong>${escapeHtml(toEmail)}</strong></td></tr>
        </table>
        <div style="background:#091738; border:1px solid #1e3f7a; border-radius:8px; padding:14px 16px; margin:16px 0;">
          <p style="margin:0 0 8px 0; color:#00f0ff;"><strong>Login Instructions</strong></p>
          <ol style="margin:0; padding-left:18px; color:#eaf6ff; line-height:1.6;">
            <li>Open the Participant Login page: <a href="${escapeHtml(safeLoginUrl)}" style="color:#00f0ff;">${escapeHtml(safeLoginUrl)}</a></li>
            <li>Enter <strong>Team Name (Username):</strong> ${escapeHtml(teamName)}</li>
            <li>Enter the <strong>Password</strong> you created during registration.</li>
            <li>Enter your <strong>Team Registration ID:</strong> ${escapeHtml(registrationId)}</li>
          </ol>
        </div>
        <p style="color:#9eb8d9; font-size:13px;"><strong>Payment &amp; Entry Pass:</strong> ${escapeHtml(paymentInstruction)}</p>
        <p style="color:#9eb8d9; font-size:13px;"><strong>Security Reminder:</strong> For your safety, your password is never included in this email. Keep it stored securely.</p>
      </div>
    `
  };
}

async function reserveEmailSlot(db, { kind = "confirmation", nowMs = Date.now(), FieldValue }) {
  const dateKey = getUtcDateKey(nowMs);
  const monthKey = getUtcMonthKey(nowMs);
  const dailyRef = db.collection("dailyEmailLedger").doc(dateKey);
  const monthlyRef = db.collection("monthlyEmailLedger").doc(monthKey);

  return await db.runTransaction(async (tx) => {
    const [dailySnap, monthlySnap] = await Promise.all([tx.get(dailyRef), tx.get(monthlyRef)]);
    const daily = dailySnap.exists
      ? dailySnap.data()
      : { dateKey, confirmationsSent: 0, otpSent: 0, totalSent: 0 };
    const monthly = monthlySnap.exists
      ? monthlySnap.data()
      : { monthKey, totalSent: 0 };

    const monthlyTotal = Number(monthly.totalSent || 0);
    const dailyTotal = Number(daily.totalSent || 0);
    const dailyConfirmations = Number(daily.confirmationsSent || 0);
    const dailyOtps = Number(daily.otpSent || 0);

    if (dailyTotal >= BREVO_DAILY_HARD_LIMIT) {
      return {
        allowed: false,
        reason: "daily_hard_limit",
        message: "Brevo Free daily limit reached (300 emails/day)."
      };
    }

    if (
      kind === "confirmation" &&
      (dailyConfirmations >= CONFIRMATION_DAILY_SOFT_LIMIT || dailyTotal >= CONFIRMATION_DAILY_SOFT_LIMIT)
    ) {
      return {
        allowed: false,
        reason: "otp_reserve_reached",
        message: `Confirmation email queued to protect the ${OTP_DAILY_RESERVE}/day Forgot Password OTP reserve (of 300/day Brevo Free quota).`
      };
    }

    tx.set(dailyRef, {
      dateKey,
      confirmationsSent: kind === "confirmation" ? dailyConfirmations + 1 : dailyConfirmations,
      otpSent: kind === "otp" ? dailyOtps + 1 : dailyOtps,
      totalSent: dailyTotal + 1,
      updatedAt: FieldValue?.serverTimestamp ? FieldValue.serverTimestamp() : nowMs
    });

    tx.set(monthlyRef, {
      monthKey,
      totalSent: monthlyTotal + 1,
      updatedAt: FieldValue?.serverTimestamp ? FieldValue.serverTimestamp() : nowMs
    });

    return { allowed: true, dateKey, monthKey };
  });
}

async function markQuotaOrReleaseSlot(
  db,
  { kind = "confirmation", quotaExceeded = false, nowMs = Date.now(), FieldValue }
) {
  const dateKey = getUtcDateKey(nowMs);
  const monthKey = getUtcMonthKey(nowMs);
  const dailyRef = db.collection("dailyEmailLedger").doc(dateKey);
  const monthlyRef = db.collection("monthlyEmailLedger").doc(monthKey);

  await db.runTransaction(async (tx) => {
    const [dailySnap, monthlySnap] = await Promise.all([tx.get(dailyRef), tx.get(monthlyRef)]);
    if (dailySnap.exists) {
      const d = dailySnap.data();
      if (quotaExceeded) {
        tx.set(dailyRef, {
          ...d,
          totalSent: BREVO_DAILY_HARD_LIMIT,
          quotaExhaustedAtMs: nowMs,
          updatedAt: FieldValue?.serverTimestamp ? FieldValue.serverTimestamp() : nowMs
        });
      } else {
        tx.set(dailyRef, {
          ...d,
          confirmationsSent:
            kind === "confirmation"
              ? Math.max(0, Number(d.confirmationsSent || 0) - 1)
              : Number(d.confirmationsSent || 0),
          otpSent:
            kind === "otp"
              ? Math.max(0, Number(d.otpSent || 0) - 1)
              : Number(d.otpSent || 0),
          totalSent: Math.max(0, Number(d.totalSent || 0) - 1),
          updatedAt: FieldValue?.serverTimestamp ? FieldValue.serverTimestamp() : nowMs
        });
      }
    }
    if (monthlySnap.exists && !quotaExceeded) {
      const m = monthlySnap.data();
      tx.set(monthlyRef, {
        ...m,
        totalSent: Math.max(0, Number(m.totalSent || 0) - 1),
        updatedAt: FieldValue?.serverTimestamp ? FieldValue.serverTimestamp() : nowMs
      });
    }
  });
}

async function dispatchOrQueueConfirmationEmail({
  db,
  sendEmail,
  brevoConfig,
  FieldValue,
  registrationId,
  toEmail,
  teamName,
  schoolName,
  grade,
  paymentAmountPaise = null,
  loginUrl,
  nowMs = Date.now()
}) {
  const resolvedLoginUrl =
    loginUrl ||
    brevoConfig?.portalLoginUrl ||
    "https://international-robotics-comp.netlify.app/#/portal/login";
  const jobId = `confirm_${registrationId}`;
  const outboxRef = db.collection("emailOutbox").doc(jobId);

  // Idempotency: never double-send an already delivered or actively in-flight confirmation email.
  const existingSnap = await outboxRef.get();
  if (existingSnap.exists) {
    const existingData = existingSnap.data();
    if (existingData?.status === "sent") {
      return {
        emailSent: true,
        emailQueued: false,
        emailQuotaExceeded: false,
        message: `Confirmation email already delivered to Team Leader (${toEmail}).`
      };
    }
    if (
      existingData?.processingAtMs &&
      nowMs - Number(existingData.processingAtMs) < 2 * 60 * 1000
    ) {
      return {
        emailSent: false,
        emailQueued: true,
        emailQuotaExceeded: false,
        message: "Confirmation email delivery is already in progress."
      };
    }
  }

  const priorAttempts = existingSnap.exists ? Number(existingSnap.data()?.attempts || 0) : 0;

  async function writeOutboxPending({
    status = "pending",
    attempts = priorAttempts,
    lastError = "",
    nextRetryAtMs
  }) {
    await outboxRef.set({
      jobId,
      type: "registration_confirmation",
      to: toEmail,
      registrationId,
      teamName,
      schoolName,
      grade,
      paymentAmountPaise,
      loginUrl: resolvedLoginUrl,
      status,
      attempts,
      maxAttempts: MAX_OUTBOX_ATTEMPTS,
      nextRetryAtMs: nextRetryAtMs ?? nowMs,
      processingAtMs: null,
      lastError,
      createdAtMs: existingSnap.exists ? existingSnap.data()?.createdAtMs || nowMs : nowMs,
      updatedAtMs: nowMs
    });
  }

  if (!brevoConfig || !brevoConfig.configured) {
    await writeOutboxPending({
      status: "pending",
      lastError: "Brevo email provider not configured.",
      nextRetryAtMs: nowMs + 15 * 60 * 1000
    });
    return {
      emailSent: false,
      emailQueued: true,
      emailQuotaExceeded: false,
      message:
        "Registration completed! Confirmation email is queued (pending Brevo email provider configuration) and will be sent to the Team Leader once configured."
    };
  }

  const slot = await reserveEmailSlot(db, { kind: "confirmation", nowMs, FieldValue });
  if (!slot.allowed) {
    await writeOutboxPending({
      status: "pending",
      lastError: slot.message,
      nextRetryAtMs: getNextUtcMidnightMs(nowMs)
    });
    return {
      emailSent: false,
      emailQueued: true,
      emailQuotaExceeded: true,
      message:
        "Registration completed! Daily Brevo email reserve reached (300/day); confirmation email is safely queued and will retry automatically after quota reset."
    };
  }

  const content = buildConfirmationEmailContent({
    toEmail,
    teamName,
    schoolName,
    grade,
    registrationId,
    paymentAmountPaise,
    loginUrl: resolvedLoginUrl
  });
  const result = await sendEmail(brevoConfig, content);

  if (result?.sent) {
    await outboxRef.set({
      jobId,
      type: "registration_confirmation",
      to: toEmail,
      registrationId,
      teamName,
      schoolName,
      grade,
      paymentAmountPaise,
      loginUrl: resolvedLoginUrl,
      status: "sent",
      provider: "brevo",
      providerMessageId: result.id || null,
      attempts: priorAttempts + 1,
      maxAttempts: MAX_OUTBOX_ATTEMPTS,
      sentAtMs: nowMs,
      processingAtMs: null,
      lastError: "",
      createdAtMs: existingSnap.exists ? existingSnap.data()?.createdAtMs || nowMs : nowMs,
      updatedAtMs: nowMs
    });
    return {
      emailSent: true,
      emailQueued: false,
      emailQuotaExceeded: false,
      message: `Confirmation email sent to Team Leader (${toEmail}).`
    };
  }

  await markQuotaOrReleaseSlot(db, {
    kind: "confirmation",
    quotaExceeded: Boolean(result?.quotaExceeded),
    nowMs,
    FieldValue
  });

  await writeOutboxPending({
    status: "retrying",
    attempts: priorAttempts + 1,
    lastError: result?.message || "Email delivery failed.",
    nextRetryAtMs: result?.quotaExceeded
      ? getNextUtcMidnightMs(nowMs)
      : nowMs + computeBackoffMs(priorAttempts + 1)
  });

  return {
    emailSent: false,
    emailQueued: true,
    emailQuotaExceeded: Boolean(result?.quotaExceeded),
    message: result?.quotaExceeded
      ? "Registration completed! Brevo Free daily limit reached; confirmation email is queued and will send automatically when quota resets."
      : `Registration completed! Confirmation email delivery delayed (${result?.message || "temporary error"}) and queued for retry.`
  };
}

async function drainConfirmationOutbox({
  db,
  sendEmail,
  brevoConfig,
  FieldValue,
  batchSize = 10,
  nowMs = Date.now(),
  registrationId = "",
  ignoreBackoff = false,
  includeFailedPermanent = false,
  dryRun = false
}) {
  const cleanRegId = String(registrationId || "").trim().toUpperCase();

  if (!dryRun && (!brevoConfig || !brevoConfig.configured)) {
    return {
      ok: false,
      processed: 0,
      sent: 0,
      deferred: 0,
      skippedAlreadySent: 0,
      stoppedByQuota: false,
      results: [],
      message: "Brevo email provider is not configured."
    };
  }

  const candidates = [];
  let skippedAlreadySent = 0;

  if (cleanRegId) {
    const jobId = `confirm_${cleanRegId}`;
    const snap = await db.collection("emailOutbox").doc(jobId).get();
    if (snap.exists) {
      const data = snap.data();
      if (data?.status === "sent") {
        skippedAlreadySent += 1;
      } else if (
        (data?.status !== "failed_permanent" || includeFailedPermanent) &&
        (ignoreBackoff || Number(data?.nextRetryAtMs || 0) <= nowMs)
      ) {
        candidates.push({ id: jobId, data });
      }
    }
  } else {
    const queries = [
      db.collection("emailOutbox").where("status", "==", "pending").limit(batchSize).get(),
      db.collection("emailOutbox").where("status", "==", "retrying").limit(batchSize).get()
    ];
    if (includeFailedPermanent) {
      queries.push(
        db
          .collection("emailOutbox")
          .where("status", "==", "failed_permanent")
          .limit(batchSize)
          .get()
      );
    }

    const snaps = await Promise.all(queries);
    const seen = new Set();
    for (const snap of snaps) {
      for (const d of snap.docs || []) {
        if (seen.has(d.id)) continue;
        seen.add(d.id);
        const data = d.data();
        if (data?.status === "sent") {
          skippedAlreadySent += 1;
          continue;
        }
        if (ignoreBackoff || Number(data?.nextRetryAtMs || 0) <= nowMs) {
          candidates.push({ id: d.id, data });
        }
      }
    }
  }

  candidates.sort((a, b) => Number(a.data.createdAtMs || 0) - Number(b.data.createdAtMs || 0));
  const queueBatch = candidates.slice(0, batchSize);

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      brevoConfigured: Boolean(brevoConfig?.configured),
      eligibleCount: queueBatch.length,
      skippedAlreadySent,
      eligibleJobs: queueBatch.map((item) => ({
        jobId: item.id,
        registrationId: item.data?.registrationId || "",
        status: item.data?.status || "pending",
        attempts: Number(item.data?.attempts || 0),
        lastError: item.data?.lastError || ""
      }))
    };
  }

  let processed = 0;
  let sent = 0;
  let deferred = 0;
  let stoppedByQuota = false;
  const results = [];

  for (const item of queueBatch) {
    const outboxRef = db.collection("emailOutbox").doc(item.id);

    // Lease lock via transaction prevents duplicate sends across concurrent retries
    const lease = await db.runTransaction(async (tx) => {
      const snap = await tx.get(outboxRef);
      if (!snap.exists) return null;
      const cur = snap.data();
      if (cur.status === "sent") {
        skippedAlreadySent += 1;
        return null;
      }
      if (!includeFailedPermanent && cur.status === "failed_permanent") return null;
      if (cur.processingAtMs && nowMs - cur.processingAtMs < 2 * 60 * 1000) return null;
      if (!ignoreBackoff && Number(cur.nextRetryAtMs || 0) > nowMs) return null;
      tx.update(outboxRef, { processingAtMs: nowMs, updatedAtMs: nowMs });
      return cur;
    });

    if (!lease) continue;
    processed += 1;

    const slot = await reserveEmailSlot(db, { kind: "confirmation", nowMs, FieldValue });
    if (!slot.allowed) {
      stoppedByQuota = true;
      await outboxRef.update({
        processingAtMs: null,
        nextRetryAtMs: getNextUtcMidnightMs(nowMs),
        lastError: slot.message,
        updatedAtMs: nowMs
      });
      deferred += 1;
      results.push({
        jobId: item.id,
        registrationId: lease.registrationId || "",
        status: lease.status || "pending",
        quotaExceeded: true
      });
      break;
    }

    const emailContent = buildConfirmationEmailContent({
      toEmail: lease.to,
      teamName: lease.teamName,
      schoolName: lease.schoolName,
      grade: lease.grade,
      registrationId: lease.registrationId,
      paymentAmountPaise: lease.paymentAmountPaise,
      loginUrl: lease.loginUrl || brevoConfig?.portalLoginUrl
    });
    const sendRes = await sendEmail(brevoConfig, emailContent);

    if (sendRes?.sent) {
      await outboxRef.update({
        status: "sent",
        provider: "brevo",
        providerMessageId: sendRes.id || null,
        sentAtMs: nowMs,
        processingAtMs: null,
        attempts: Number(lease.attempts || 0) + 1,
        lastError: "",
        updatedAtMs: nowMs
      });
      sent += 1;
      results.push({
        jobId: item.id,
        registrationId: lease.registrationId || "",
        status: "sent",
        quotaExceeded: false
      });
      continue;
    }

    await markQuotaOrReleaseSlot(db, {
      kind: "confirmation",
      quotaExceeded: Boolean(sendRes?.quotaExceeded),
      nowMs,
      FieldValue
    });

    const nextAttempts = Number(lease.attempts || 0) + 1;
    const isPermanent = nextAttempts >= Number(lease.maxAttempts || MAX_OUTBOX_ATTEMPTS);
    const nextStatus = isPermanent ? "failed_permanent" : "retrying";

    await outboxRef.update({
      status: nextStatus,
      attempts: nextAttempts,
      processingAtMs: null,
      nextRetryAtMs: sendRes?.quotaExceeded
        ? getNextUtcMidnightMs(nowMs)
        : nowMs + computeBackoffMs(nextAttempts),
      lastError: sendRes?.message || "Delivery failed.",
      updatedAtMs: nowMs
    });

    deferred += 1;
    results.push({
      jobId: item.id,
      registrationId: lease.registrationId || "",
      status: nextStatus,
      quotaExceeded: Boolean(sendRes?.quotaExceeded)
    });
    if (sendRes?.quotaExceeded) {
      stoppedByQuota = true;
      break;
    }
  }

  return {
    ok: true,
    processed,
    sent,
    deferred,
    skippedAlreadySent,
    stoppedByQuota,
    results
  };
}

module.exports = {
  BREVO_DAILY_HARD_LIMIT,
  OTP_DAILY_RESERVE,
  CONFIRMATION_DAILY_SOFT_LIMIT,
  MAX_OUTBOX_ATTEMPTS,
  getUtcDateKey,
  getUtcMonthKey,
  buildConfirmationEmailContent,
  reserveEmailSlot,
  markQuotaOrReleaseSlot,
  dispatchOrQueueConfirmationEmail,
  drainConfirmationOutbox
};
