function isBrevoQuotaResponse(status, data = {}) {
  if (status === 429 || status === 402) return true;
  const code = String(data?.code || "").toLowerCase();
  const message = String(data?.message || "").toLowerCase();
  return (
    code === "too_many_requests" ||
    code === "not_enough_credits" ||
    message.includes("quota") ||
    message.includes("credit") ||
    message.includes("daily limit") ||
    message.includes("rate limit")
  );
}

async function sendEmailViaBrevo(
  brevoConfig,
  { to, subject, text, html },
  fetchImpl = globalThis.fetch
) {
  if (!brevoConfig || !brevoConfig.configured) {
    return {
      sent: false,
      quotaExceeded: false,
      reason: "BREVO_UNCONFIGURED",
      message:
        "Email delivery provider (Brevo) is not configured on the backend."
    };
  }

  try {
    const response = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": brevoConfig.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({
        sender: {
          email: brevoConfig.senderEmail,
          name: brevoConfig.senderName || "VS Tech Horizon IRC"
        },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html
      })
    });

    const data = await response.json().catch(() => ({}));

    if (isBrevoQuotaResponse(response.status, data)) {
      return {
        sent: false,
        quotaExceeded: true,
        reason: "BREVO_QUOTA_EXCEEDED",
        message:
          "Brevo Free daily limit reached (300 emails/day). Stopping safely without enabling paid billing."
      };
    }

    const messageId = data?.messageId || (Array.isArray(data?.messageIds) ? data.messageIds[0] : "");
    if (!response.ok || !messageId) {
      return {
        sent: false,
        quotaExceeded: false,
        reason: "BREVO_REJECTED",
        message:
          data?.message ||
          `Email provider rejected delivery (HTTP ${response.status}).`
      };
    }

    return {
      sent: true,
      quotaExceeded: false,
      id: messageId,
      message: `Email delivered cleanly via Brevo (${messageId}).`
    };
  } catch (err) {
    return {
      sent: false,
      quotaExceeded: false,
      reason: "BREVO_NETWORK_ERROR",
      message: `Unable to reach Brevo email service: ${err.message}`
    };
  }
}

module.exports = {
  sendEmailViaBrevo
};
