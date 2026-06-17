import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Award,
  CheckCircle2,
  PauseCircle,
  ShieldCheck,
  UploadCloud,
  Printer,
  Copy,
  Check,
  Loader2,
  Lock,
  BadgeCheck,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  InfoTip,
  TechnicalDetail,
  ErrorNotice,
} from "@/components/ui";
import { usePipeline } from "@/store/PipelineContext";
import { cn } from "@/lib/utils";
import { buildKnowledgeGraph } from "@/lib/graph";
import { mapObjectsToConcepts } from "@/lib/concept-mapping";
import { runVerification } from "@/lib/verification";
import { toPhoenixGraph } from "@/lib/shacl";
import {
  buildLedger,
  issueCertificate,
  verifyCertificate,
  type Certificate as Cert,
  type VerifyResult,
} from "@/lib/certificate";

const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  .cert-print, .cert-print * { visibility: visible !important; }
  .cert-print { position: absolute; left: 0; top: 0; width: 100%; padding: 24px; }
  .no-print { display: none !important; }
}`;

/** Clip a long hash/ID for display (~20 chars) — full value rides on title=. */
function truncateHash(v: string, max = 20) {
  return v.length > max ? `${v.slice(0, max)}…` : v;
}

export default function CertificatePage() {
  const navigate = useNavigate();
  const { metadata, status, bundleName } = usePipeline();

  const { report, ledgerInput } = useMemo(() => {
    if (!metadata) return { report: null, ledgerInput: null };
    const graph = buildKnowledgeGraph(metadata, {
      includeFields: true,
      includeFlows: true,
      includeApex: true,
      includeRecordTypes: true,
      includeSecurity: true,
    });
    const mapping = mapObjectsToConcepts(metadata);
    const rep = runVerification(graph, mapping);
    const phoenixGraph = toPhoenixGraph(graph, mapping);
    return { report: rep, ledgerInput: { graph, phoenixGraph } };
  }, [metadata]);

  const [cert, setCert] = useState<Cert | null>(null);
  const [issuing, setIssuing] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);
  const [verifyState, setVerifyState] = useState<VerifyResult | "checking" | null>(null);
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const verified = report?.verdict === "verified";

  // Issue the certificate once verification passes.
  useEffect(() => {
    if (!metadata || !report || !ledgerInput || !verified) {
      setCert(null);
      return;
    }
    let cancelled = false;
    setIssuing(true);
    setIssueError(null);
    setVerifyState(null);
    const ledger = buildLedger(metadata, ledgerInput.graph, {
      tenant: bundleName || "Salesforce Org",
      method: bundleName?.startsWith("org:") ? "live org" : "uploaded bundle",
      compliant: true,
    });
    // Attach the Phoenix graph so the server re-runs SHACL at issuance time and
    // binds the fresh conformance hash into the certificate signature.
    ledger.phoenixGraph = ledgerInput.phoenixGraph;
    issueCertificate(ledger)
      .then((c) => !cancelled && setCert(c))
      .catch((e) => !cancelled && setIssueError((e as Error).message))
      .finally(() => !cancelled && setIssuing(false));
    return () => {
      cancelled = true;
    };
  }, [metadata, report, ledgerInput, verified, bundleName]);

  if (status !== "ready" || !report) {
    return (
      <AppLayout>
        <PageHeader
          eyebrow="Proof · Certificate"
          title="Migration Completeness Certificate"
          description="A signed proof that the migration was complete, faithful, and compliant."
        />
        <EmptyState
          icon={Award}
          title="No migration to certify yet"
          description="Connect or upload a Salesforce org, then verify it — the signed certificate is issued here."
          action={
            <Button icon={UploadCloud} onClick={() => navigate("/upload")}>
              Connect & Retrieve
            </Button>
          }
        />
      </AppLayout>
    );
  }

  // Gate: only a Verified graph can be certified.
  if (!verified) {
    return (
      <AppLayout>
        <PageHeader
          eyebrow="Proof · Certificate"
          title="Migration Completeness Certificate"
          description="A signed proof that the migration was complete, faithful, and compliant."
        />
        <Card className="flex flex-col items-center justify-center gap-3 border-warning-200 bg-warning-50 px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-warning-500 text-white">
            <Lock size={24} />
          </div>
          <h3 className="text-lg font-semibold text-warning-800">
            Held — can't certify yet
          </h3>
          <p className="max-w-md text-sm text-warning-700">
            {report.stats.blockingFailed} blocking{" "}
            {report.stats.blockingFailed === 1 ? "check" : "checks"} must pass
            before a certificate can be issued. A certificate is only signed for a
            graph that is Verified.
          </p>
          <Button icon={ShieldCheck} onClick={() => navigate("/validation")}>
            Go to Verification
          </Button>
        </Card>
      </AppLayout>
    );
  }

  const runVerify = async () => {
    if (!cert) return;
    setVerifyState("checking");
    try {
      setVerifyState(await verifyCertificate(cert));
    } catch (e) {
      setVerifyState({ valid: false, reason: (e as Error).message });
    }
  };

  const copyId = async () => {
    if (!cert) return;
    try {
      await navigator.clipboard.writeText(cert.certificateId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  const pillars = cert
    ? [
        {
          key: "complete",
          label: "Complete",
          ok: cert.complete,
          blurb: "Nothing from the source was dropped.",
        },
        {
          key: "faithful",
          label: "Faithful",
          ok: cert.faithful,
          blurb: "Every field preserved (set checksums match).",
        },
        {
          key: "compliant",
          label: "Compliant",
          ok: cert.compliant,
          blurb: cert.shacl
            ? "Passed verification + SHACL conformance."
            : "Passed verification; full provenance.",
        },
      ]
    : [];

  return (
    <AppLayout>
      <style>{PRINT_CSS}</style>
      <PageHeader
        eyebrow="Proof · Certificate"
        title="Migration Completeness Certificate"
        description="A cryptographically signed proof that the migration was complete, faithful, and compliant — re-verifiable offline by anyone with the evidence key."
        actions={
          cert && (
            <div className="no-print flex items-center gap-2">
              <Button variant="secondary" icon={copied ? Check : Copy} onClick={copyId}>
                {copied ? "Copied" : "Copy ID"}
              </Button>
              <Button icon={Printer} onClick={() => window.print()}>
                Save as PDF
              </Button>
            </div>
          )
        }
      />

      {issuing && (
        <Card className="flex items-center gap-3 px-4 py-6 text-sm text-gray-600">
          <Loader2 size={18} className="animate-spin text-brand-600" />
          Reconciling source against the graph and signing the certificate…
        </Card>
      )}

      {issueError && (
        <ErrorNotice title="Could not issue the certificate" message={issueError} />
      )}

      {cert && (
        <>
          {/* Verdict summary — three pillars, each expandable to its evidence. */}
          <div className="no-print grid grid-cols-1 gap-4 sm:grid-cols-3">
            {pillars.map((p) => (
              <PillarButton
                key={p.key}
                label={p.label}
                blurb={p.blurb}
                ok={p.ok}
                open={open === p.key}
                onClick={() => setOpen(open === p.key ? null : p.key)}
              />
            ))}
          </div>

          {/* Pillar evidence */}
          {open && (
            <Card className="no-print mt-4 p-4">
              {open === "complete" && <DimensionTable cert={cert} />}
              {open === "faithful" && <ChecksumList cert={cert} />}
              {open === "compliant" && <ComplianceDetail cert={cert} report={report} />}
            </Card>
          )}

          {/* The formal certificate (this is what prints to PDF). */}
          <div className="cert-print mt-5">
            <Card className="overflow-hidden p-0">
              <div className="flex items-center justify-between gap-4 border-b border-gray-100 bg-gradient-to-r from-brand-700 to-brand-600 px-6 py-5 text-white">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/30">
                    <Award size={24} />
                  </div>
                  <div>
                    <div className="eyebrow text-[10px] font-semibold text-brand-100">
                      Metafore · Proof of Migration
                    </div>
                    <h2 className="text-lg font-bold tracking-tight">
                      Migration Completeness Certificate
                    </h2>
                  </div>
                </div>
                <Badge tone="success" className="shrink-0 bg-white/90">
                  <BadgeCheck size={13} /> Signed &amp; verifiable
                </Badge>
              </div>

              <div className="px-6 py-5">
                <p className="text-sm leading-relaxed text-gray-700">
                  This certifies that the migration of{" "}
                  <span className="font-semibold text-gray-900">{cert.tenant}</span>{" "}
                  ({cert.vendor}, via {cert.method}) was assessed and found{" "}
                  <ClaimWord ok={cert.complete}>Complete</ClaimWord>,{" "}
                  <ClaimWord ok={cert.faithful}>Faithful</ClaimWord>, and{" "}
                  <ClaimWord ok={cert.compliant}>Compliant</ClaimWord>.
                </p>

                {/* Parity table */}
                <div className="mt-4 overflow-x-auto rounded-xl border border-gray-100">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-100 bg-gray-50 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                        <th className="px-4 py-2.5">Dimension</th>
                        <th className="px-4 py-2.5 text-right">Source</th>
                        <th className="px-4 py-2.5 text-right">Graph</th>
                        <th className="px-4 py-2.5 text-right">Matched</th>
                        <th className="px-4 py-2.5 text-right">Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cert.dimensions.map((d) => (
                        <tr
                          key={d.name}
                          className="border-b border-gray-50 transition-colors last:border-0 hover:bg-gray-50/60"
                        >
                          <td className="px-4 py-2.5 font-medium text-gray-800">{d.name}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-gray-600">{d.sourceCount}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-gray-600">{d.graphCount}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-gray-600">{d.matched}</td>
                          <td className="px-4 py-2.5 text-right">
                            {d.complete ? (
                              <span className="font-semibold text-success-700">✓ complete</span>
                            ) : (
                              <span className="font-semibold text-error-700">
                                {d.sourceCount - d.matched} dropped
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Signature block */}
                <div className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 rounded-xl bg-gray-50 px-4 py-3 text-xs sm:grid-cols-2">
                  <Field
                    label="Certificate ID"
                    mono
                    value={truncateHash(cert.certificateId)}
                    title={cert.certificateId}
                  />
                  <Field label="Signed at" value={new Date(cert.signedAt).toLocaleString()} />
                  <Field label="Algorithm" value={cert.algorithm} />
                  <Field
                    label="Evidence key"
                    mono
                    value={truncateHash(cert.keyId)}
                    title={cert.keyId}
                  />
                  <Field
                    label="Graph fingerprint"
                    mono
                    value={truncateHash(cert.graphSha)}
                    title={cert.graphSha}
                  />
                  <Field
                    label="Ledger hash"
                    mono
                    value={truncateHash(cert.ledgerHash)}
                    title={cert.ledgerHash}
                  />
                  {cert.shacl && (
                    <>
                      <Field label="SHACL suite" value={cert.shacl.shapeSuiteVersion} />
                      <Field
                        label="SHACL report"
                        mono
                        value={truncateHash(cert.shacl.validationReportHash.replace(/^sha256:/, ""))}
                        title={cert.shacl.validationReportHash}
                      />
                    </>
                  )}
                </div>

                <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-snug text-gray-400">
                  <Lock size={12} className="mt-0.5 shrink-0" />
                  Deterministic &amp; re-verifiable offline: anyone with the evidence
                  key can recompute this HMAC-SHA256 signature and confirm the
                  certificate was not altered.
                </p>

                <TechnicalDetail label="signature & per-entity checksums" className="no-print mt-3">
                  <div className="break-all">signature: {cert.signature}</div>
                  <div className="break-all">graphSha: {cert.graphSha}</div>
                  <div className="break-all">ledgerHash: {cert.ledgerHash}</div>
                </TechnicalDetail>
              </div>
            </Card>
          </div>

          {/* Verify control */}
          <div className="no-print mt-4 flex flex-wrap items-center gap-3">
            <Button variant="secondary" icon={ShieldCheck} onClick={runVerify}>
              Verify this certificate
            </Button>
            {verifyState === "checking" && (
              <span className="flex items-center gap-1.5 text-sm text-gray-500">
                <Loader2 size={14} className="animate-spin" /> Checking…
              </span>
            )}
            {verifyState && verifyState !== "checking" && (
              <span
                className={cn(
                  "flex items-center gap-1.5 text-sm font-medium",
                  verifyState.valid ? "text-success-700" : "text-error-700"
                )}
              >
                {verifyState.valid ? (
                  <>
                    <BadgeCheck size={15} /> Signature valid — certificate is authentic.
                  </>
                ) : (
                  <>
                    <PauseCircle size={15} /> {verifyState.reason}
                  </>
                )}
              </span>
            )}
          </div>
        </>
      )}
    </AppLayout>
  );
}

function ClaimWord({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <span className={cn("font-semibold", ok ? "text-success-700" : "text-error-700")}>
      {children}
    </span>
  );
}

/** One of the three proof pillars (Complete / Faithful / Compliant). */
function PillarButton({
  label,
  blurb,
  ok,
  open,
  onClick,
}: {
  label: string;
  blurb: string;
  ok: boolean;
  open: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-2xl border p-4 text-left transition-colors",
        ok
          ? "border-success-200 bg-success-50 hover:bg-success-100/60"
          : "border-error-200 bg-error-50 hover:bg-error-100/60"
      )}
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-bold text-gray-900">
          {ok ? (
            <CheckCircle2 size={18} className="text-success-600" />
          ) : (
            <PauseCircle size={18} className="text-error-600" />
          )}
          {label}
        </span>
        <span className="text-[11px] font-semibold text-gray-400">
          {open ? "hide" : "details"}
        </span>
      </div>
      <p className="mt-1 text-xs text-gray-600">{blurb}</p>
    </button>
  );
}

function Field({
  label,
  value,
  mono,
  title,
}: {
  label: string;
  value: string;
  mono?: boolean;
  /** Full untruncated value, surfaced on hover for clipped hashes/IDs. */
  title?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="shrink-0 text-gray-500">{label}</span>
      <span
        title={title}
        className={cn(
          "min-w-0 truncate text-right font-medium text-gray-800",
          mono && "font-mono"
        )}
      >
        {value}
      </span>
    </div>
  );
}

function ComplianceDetail({
  cert,
  report,
}: {
  cert: Cert;
  report: { stats: { blockingTotal: number } };
}) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600">
        The graph passed all {report.stats.blockingTotal} blocking verification
        checks and every node carries provenance, so the migration is compliant
        with the structural rules.
      </p>
      {cert.shacl ? (
        <div className="rounded-xl border border-gray-100 bg-gray-50 p-3">
          <h4 className="flex items-center gap-1 text-sm font-semibold text-gray-900">
            SHACL conformance
            <InfoTip text="A formal SHACL shape suite is run server-side over the final graph (serialized to RDF). Its normalized report is hashed and bound into the certificate signature, so any tampering is detectable." />
          </h4>
          <div className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
            <Field
              label="Result"
              value={cert.shacl.conforms ? "Conforms ✓" : "Failed"}
            />
            <Field label="Shape suite" value={cert.shacl.shapeSuiteVersion} />
            <Field
              label="Blocking violations"
              value={String(cert.shacl.blockingViolationCount)}
            />
            <Field
              label="Advisory warnings"
              value={String(cert.shacl.advisoryWarningCount)}
            />
          </div>
          <p
            className="mt-2 truncate font-mono text-[11px] text-gray-400"
            title={cert.shacl.validationReportHash}
          >
            {truncateHash(cert.shacl.validationReportHash)}
          </p>
        </div>
      ) : (
        <p className="text-xs text-gray-400">
          SHACL evidence not attached to this certificate.
        </p>
      )}
    </div>
  );
}

function DimensionTable({ cert }: { cert: Cert }) {
  return (
    <div>
      <h4 className="flex items-center gap-1 text-sm font-semibold text-gray-900">
        Reconciliation — source vs graph
        <InfoTip text="An independent count taken straight from the parsed source, compared against the built graph. 'Complete' means nothing was dropped." />
      </h4>
      <div className="mt-2 space-y-1.5">
        {cert.dimensions.map((d) => (
          <div key={d.name} className="flex items-center justify-between text-sm">
            <span className="text-gray-700">{d.name}</span>
            <span className="text-gray-500">
              {d.matched}/{d.sourceCount} matched ·{" "}
              {d.complete ? (
                <span className="font-semibold text-success-700">complete</span>
              ) : (
                <span className="font-semibold text-error-700">
                  {d.droppedSamples.join(", ") || `${d.sourceCount - d.matched} dropped`}
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ChecksumList({ cert }: { cert: Cert }) {
  const entries = Object.entries(cert.entityChecksums);
  return (
    <div>
      <h4 className="flex items-center gap-1 text-sm font-semibold text-gray-900">
        Per-entity field-set checksums
        <InfoTip text="A SHA-256 over each entity's set of field names. A dropped or renamed field changes the hash — so a match proves the fields were preserved." />
      </h4>
      <div className="mt-2 max-h-60 space-y-1 overflow-y-auto">
        {entries.map(([entity, sum]) => (
          <div key={entity} className="flex items-center justify-between gap-3 text-xs">
            <span className="shrink-0 font-medium text-gray-700">{entity}</span>
            <span
              className="truncate font-mono text-[11px] text-gray-400"
              title={sum}
            >
              {truncateHash(sum)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
