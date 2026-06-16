/**
 * Frontend client for the certificate endpoints. The browser builds the
 * reconciliation ledger and asks the server to hash + HMAC-sign it (the evidence
 * key stays server-side). Verification re-checks a certificate's signature.
 */
import type { Certificate, ReconciliationLedger, VerifyResult } from "./types";

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    if (body?.message) return body.message as string;
  } catch {
    /* keep fallback */
  }
  return `${fallback} (${res.status})`;
}

/** Hash + sign a reconciliation ledger into a Migration Completeness Certificate. */
export async function issueCertificate(
  ledger: ReconciliationLedger
): Promise<Certificate> {
  const res = await fetch("/api/certificate/issue", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(ledger),
  });
  if (!res.ok) throw new Error(await readError(res, "Could not issue certificate"));
  return (await res.json()) as Certificate;
}

/** Re-verify a certificate's signature offline (server holds the key). */
export async function verifyCertificate(
  certificate: Certificate
): Promise<VerifyResult> {
  const res = await fetch("/api/certificate/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(certificate),
  });
  if (!res.ok) throw new Error(await readError(res, "Could not verify certificate"));
  return (await res.json()) as VerifyResult;
}
