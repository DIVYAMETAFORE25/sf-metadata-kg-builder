/**
 * Migration Completeness Certificate — server-side hashing + HMAC signing.
 *
 * The browser sends a reconciliation ledger; we compute the canonical hashes
 * (per-entity field-set checksums, ledger hash, graph fingerprint) and sign the
 * verdict with HMAC-SHA256 under the evidence key (PHOENIX_CERT_KEY). The key
 * never leaves the server, and the certificate is deterministic — anyone with
 * the key can re-verify it offline, months later. This is the non-repudiation
 * guarantee behind the product's central claim.
 */
import crypto from "node:crypto";

const EVIDENCE_KEY =
  process.env.PHOENIX_CERT_KEY || "phoenix-dev-cert-key-change-me";
const ALGORITHM = "HMAC-SHA256";

function sha256(input) {
  return crypto.createHash("sha256").update(input).digest("hex");
}

function hmac(input) {
  return crypto.createHmac("sha256", EVIDENCE_KEY).update(input).digest("hex");
}

/** Short, non-secret fingerprint of the evidence key (to identify which key signed). */
function keyId() {
  return sha256(`keyid:${EVIDENCE_KEY}`).slice(0, 8);
}

/** Canonical JSON with sorted keys, so the ledger hash is stable. */
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

/** The exact string the signature covers (verdict-bound + SHACL-bound). */
function signingInput(certificateId, ledgerHash, graphSha, verdict, shaclHash) {
  return [
    certificateId,
    ledgerHash,
    graphSha,
    verdict ? "1" : "0",
    shaclHash || "none",
  ].join("|");
}

/** Normalize the SHACL evidence the browser computed/validated, if present. */
function normalizeShaclEvidence(shacl) {
  if (!shacl || typeof shacl !== "object") return null;
  return {
    shapeSuiteVersion: String(shacl.shapeSuiteVersion || "phoenix-shacl-v1"),
    conforms: Boolean(shacl.conforms),
    validationReportHash: String(shacl.validationReportHash || ""),
    blockingViolationCount: Number(shacl.blockingViolationCount || 0),
    advisoryWarningCount: Number(shacl.advisoryWarningCount || 0),
  };
}

/** Hash + sign a reconciliation ledger into a certificate. */
export function issueCertificate(ledger) {
  if (!ledger || !Array.isArray(ledger.dimensions)) {
    throw new Error("Invalid reconciliation ledger.");
  }
  const tenant = String(ledger.tenant || "tenant");
  const vendor = String(ledger.vendor || "Salesforce");
  const complete = Boolean(ledger.complete);
  const faithful = Boolean(ledger.faithful);

  // SHACL is the structural backbone of the "Compliant" claim: the certificate
  // may not be signed compliant unless the graph conforms to the shape suite.
  const shacl = normalizeShaclEvidence(ledger.shacl);
  if (shacl && !shacl.conforms) {
    const err = new Error(
      "SHACL validation failed — the graph has blocking structural violations and cannot be certified."
    );
    err.code = "CERTIFICATE_BLOCKED";
    throw err;
  }

  const compliant = Boolean(ledger.compliant) && (!shacl || shacl.conforms);
  const verdict = complete && faithful && compliant;

  // Per-entity field-set checksums (order-independent: the set is pre-sorted).
  const entityChecksums = {};
  const fieldSets = ledger.entityFieldSets || {};
  for (const entity of Object.keys(fieldSets)) {
    const set = (fieldSets[entity] || []).slice().sort();
    entityChecksums[entity] = sha256(`${entity}:${set.join(",")}`);
  }

  const ledgerHash = sha256(
    canonical({
      tenant,
      vendor,
      dimensions: ledger.dimensions,
      entityChecksums,
      complete,
      faithful,
      compliant,
    })
  );
  const graphSha = sha256(String(ledger.graphFingerprintInput || ""));
  const shaclHash = shacl ? shacl.validationReportHash : null;
  const certificateId = sha256(
    `${tenant}|${vendor}|${ledgerHash}|${graphSha}`
  ).slice(0, 24);
  const signature = hmac(
    signingInput(certificateId, ledgerHash, graphSha, verdict, shaclHash)
  );

  return {
    tenant,
    vendor,
    method: String(ledger.method || "uploaded bundle"),
    complete,
    faithful,
    compliant,
    dimensions: ledger.dimensions,
    entityChecksums,
    shacl,
    certificateId,
    ledgerHash,
    graphSha,
    signature,
    algorithm: ALGORITHM,
    keyId: keyId(),
    signedAt: new Date().toISOString(),
  };
}

/** Re-verify a certificate's signature with the server's evidence key. */
export function verifyCertificate(cert) {
  if (!cert || !cert.certificateId || !cert.signature) {
    return { valid: false, reason: "Malformed certificate." };
  }
  if (cert.keyId && cert.keyId !== keyId()) {
    return {
      valid: false,
      reason: "Signed with a different evidence key than this server holds.",
    };
  }
  const verdict =
    Boolean(cert.complete) && Boolean(cert.faithful) && Boolean(cert.compliant);
  const shaclHash =
    cert.shacl && cert.shacl.validationReportHash
      ? cert.shacl.validationReportHash
      : null;
  const expected = hmac(
    signingInput(cert.certificateId, cert.ledgerHash, cert.graphSha, verdict, shaclHash)
  );
  const a = Buffer.from(expected);
  const b = Buffer.from(String(cert.signature));
  const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
  return valid
    ? { valid: true }
    : { valid: false, reason: "Signature does not match — the certificate was altered." };
}
