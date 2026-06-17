/**
 * Real email sending for workflows — SMTP via nodemailer.
 *
 * Credentials live server-side in .env (never in the browser or the workflow
 * JSON). A workflow's `email.send` step calls sendEmail(); the transport is
 * built lazily from the SMTP_* env vars so the server still boots when email
 * isn't configured (the step then fails with a clear, actionable message).
 *
 * Env:
 *   SMTP_HOST     e.g. smtp.gmail.com
 *   SMTP_PORT     e.g. 587 (STARTTLS) or 465 (implicit TLS)
 *   SMTP_SECURE   "true" for port 465, else "false"
 *   SMTP_USER     SMTP username
 *   SMTP_PASS     SMTP password / app password
 *   SMTP_FROM     default From address, e.g. "Metafore <noreply@acme.com>"
 */
import nodemailer from "nodemailer";

function clean(value) {
  return value && String(value).trim() ? String(value).trim() : null;
}

/** True when the minimum SMTP settings are present. */
export function emailConfigured() {
  return Boolean(clean(process.env.SMTP_HOST) && clean(process.env.SMTP_FROM));
}

let cachedTransport = null;

function getTransport() {
  if (cachedTransport) return cachedTransport;
  const host = clean(process.env.SMTP_HOST);
  if (!host) {
    throw new Error(
      "Email is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM in the server .env and restart."
    );
  }
  const port = Number(process.env.SMTP_PORT || 587);
  const secure =
    clean(process.env.SMTP_SECURE) === "true" || port === 465;
  const user = clean(process.env.SMTP_USER);
  const pass = clean(process.env.SMTP_PASS);

  cachedTransport = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: user && pass ? { user, pass } : undefined,
  });
  return cachedTransport;
}

/** Basic email-address validation for the recipient list. */
function normalizeRecipients(to) {
  const list = Array.isArray(to)
    ? to
    : String(to ?? "")
        .split(/[,;]/)
        .map((s) => s.trim());
  const valid = list.filter((addr) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr));
  if (!valid.length) {
    throw new Error(`No valid recipient email address in "${to}".`);
  }
  return valid;
}

/**
 * Send an email. Returns { sent, messageId, to, accepted, rejected }.
 * `text` is the plain body; `html` is optional. If only `text` is given we also
 * derive a simple HTML version so the message renders nicely in clients.
 */
export async function sendEmail({ to, subject, text, html, from }) {
  const recipients = normalizeRecipients(to);
  const sender = clean(from) || clean(process.env.SMTP_FROM);
  if (!sender) {
    throw new Error("No From address. Set SMTP_FROM in the server .env.");
  }
  if (!clean(subject)) {
    throw new Error("Email subject is required.");
  }

  const transport = getTransport();
  const info = await transport.sendMail({
    from: sender,
    to: recipients.join(", "),
    subject: String(subject),
    text: text != null ? String(text) : undefined,
    html: html != null ? String(html) : textToHtml(text),
  });

  return {
    sent: true,
    messageId: info.messageId,
    to: recipients,
    accepted: info.accepted ?? recipients,
    rejected: info.rejected ?? [],
  };
}

/** Minimal text -> HTML so newlines survive in HTML-only mail clients. */
function textToHtml(text) {
  if (text == null) return undefined;
  const escaped = String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:14px;line-height:1.6;color:#1f2937;white-space:pre-wrap">${escaped}</div>`;
}
