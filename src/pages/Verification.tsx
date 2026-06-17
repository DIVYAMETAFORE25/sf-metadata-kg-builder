import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  UploadCloud,
  Download,
  Wrench,
  PauseCircle,
  Loader2,
  FileCheck2,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import { Badge, Button, Card, EmptyState, StatTile, InfoTip } from "@/components/ui";
import PhaseStrip from "@/components/PhaseStrip";
import { usePipeline } from "@/store/PipelineContext";
import { downloadJson, cn } from "@/lib/utils";
import { buildKnowledgeGraph } from "@/lib/graph";
import { mapObjectsToConcepts } from "@/lib/concept-mapping";
import { runVerification, type CheckResult } from "@/lib/verification";
import {
  toPhoenixGraph,
  validateShacl,
  type ShaclValidationResponse,
} from "@/lib/shacl";

export default function Verification() {
  const navigate = useNavigate();
  const { metadata, status } = usePipeline();

  const { report, phoenixGraph } = useMemo(() => {
    if (!metadata) return { report: null, phoenixGraph: null };
    const graph = buildKnowledgeGraph(metadata, {
      includeFields: true,
      includeFlows: true,
      includeApex: true,
      includeRecordTypes: true,
      includeSecurity: true,
    });
    const mapping = mapObjectsToConcepts(metadata);
    return { report: runVerification(graph, mapping), phoenixGraph: toPhoenixGraph(graph, mapping) };
  }, [metadata]);

  const [shacl, setShacl] = useState<ShaclValidationResponse | "loading" | null>(null);
  const [shaclError, setShaclError] = useState<string | null>(null);

  useEffect(() => {
    if (!phoenixGraph) {
      setShacl(null);
      return;
    }
    let cancelled = false;
    setShacl("loading");
    setShaclError(null);
    validateShacl(phoenixGraph)
      .then((r) => !cancelled && setShacl(r))
      .catch((e) => {
        if (cancelled) return;
        setShacl(null);
        setShaclError((e as Error).message);
      });
    return () => {
      cancelled = true;
    };
  }, [phoenixGraph]);

  if (status !== "ready" || !report) {
    return (
      <AppLayout>
        <PageHeader
          eyebrow="Stage 06 · Verification"
          title="Verification"
          description="Checks the graph is well-formed and complete, then decides whether it is ready to certify."
        />
        <EmptyState
          icon={ShieldCheck}
          title="Nothing to verify yet"
          description="Connect or upload a Salesforce org first — then we verify the graph before it can be certified."
          action={
            <Button icon={UploadCloud} onClick={() => navigate("/upload")}>
              Connect & Retrieve
            </Button>
          }
        />
      </AppLayout>
    );
  }

  const { verdict, stats, checks } = report;
  const blocking = checks.filter((c) => c.severity === "blocking");
  const advisory = checks.filter((c) => c.severity === "advisory");
  const verified = verdict === "verified";

  return (
    <AppLayout>
      <PageHeader
        eyebrow="Stage 06 · Verification"
        title="Verification"
        description="A quality gate before certifying: blocking checks must pass; advisory checks are quality flags that don't block."
        actions={
          <Button
            variant="secondary"
            icon={Download}
            onClick={() =>
              downloadJson({ ...report, generatedAt: new Date().toISOString() }, "verification_report.json")
            }
          >
            Export report
          </Button>
        }
      />

      <div className="mb-5">
        <PhaseStrip currentId="validation" />
      </div>

      {/* Verdict banner */}
      <div
        className={cn(
          "flex flex-col gap-3 rounded-2xl border p-5 sm:flex-row sm:items-center sm:justify-between",
          verified
            ? "border-success-200 bg-success-50"
            : "border-warning-300 bg-warning-50"
        )}
      >
        <div className="flex items-start gap-3.5">
          <div
            className={cn(
              "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white",
              verified ? "bg-success-600" : "bg-warning-500"
            )}
          >
            {verified ? <CheckCircle2 size={26} /> : <PauseCircle size={26} />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2
                className={cn(
                  "text-xl font-bold tracking-tight",
                  verified ? "text-success-800" : "text-warning-800"
                )}
              >
                {verified ? "Verified — ready to certify" : "Held — not ready to certify"}
              </h2>
            </div>
            <p
              className={cn(
                "mt-0.5 text-sm",
                verified ? "text-success-700" : "text-warning-700"
              )}
            >
              {verified
                ? `All ${stats.blockingTotal} blocking checks passed.`
                : `${stats.blockingFailed} of ${stats.blockingTotal} blocking checks failed — resolve them before certifying.`}
              {stats.advisoryFlagged > 0 &&
                ` ${stats.advisoryFlagged} advisory ${
                  stats.advisoryFlagged === 1 ? "flag" : "flags"
                } to review.`}
            </p>
          </div>
        </div>
        {verified && (
          <Button icon={ShieldCheck} onClick={() => navigate("/certificate")}>
            Continue to certificate
          </Button>
        )}
      </div>

      {/* Stat tiles */}
      <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile code="VERDICT" value={verified ? "Verified" : "Held"} label="Eligibility" icon={verified ? CheckCircle2 : PauseCircle} highlight />
        <StatTile code="BLOCKING" value={`${stats.blockingPassed}/${stats.blockingTotal}`} label="Blocking passed" caption={stats.blockingFailed ? `${stats.blockingFailed} failed` : "all clear"} icon={ShieldCheck} />
        <StatTile code="ADVISORY" value={stats.advisoryFlagged} label="Advisory flags" caption={`of ${stats.advisoryTotal} checks`} icon={AlertTriangle} />
        <StatTile code="CHECKS" value={checks.length} label="Total checks run" />
      </div>

      {/* SHACL conformance */}
      <ShaclCard shacl={shacl} error={shaclError} />

      {/* Blocking */}
      <SectionHeader
        title="Blocking checks"
        hint="Must pass to certify"
        tip="A single failure here holds the graph — it cannot be certified until resolved."
      />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {blocking.map((c) => (
          <CheckCard key={c.id} check={c} />
        ))}
      </div>

      {/* Advisory */}
      <SectionHeader
        title="Advisory checks"
        hint="Quality flags · don't block"
        tip="Driven by our confidence model — these never block certifying, they tell you what to review."
      />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {advisory.map((c) => (
          <CheckCard key={c.id} check={c} />
        ))}
      </div>
    </AppLayout>
  );
}

function ShaclCard({
  shacl,
  error,
}: {
  shacl: ShaclValidationResponse | "loading" | null;
  error: string | null;
}) {
  const [showFindings, setShowFindings] = useState(false);

  if (error) {
    return (
      <Card className="mt-4 border-gray-200 p-4">
        <div className="flex items-center gap-2.5">
          <FileCheck2 size={18} className="shrink-0 text-gray-400" />
          <div>
            <h4 className="text-sm font-semibold text-gray-900">
              SHACL structural conformance
            </h4>
            <p className="mt-0.5 text-xs text-gray-500">
              Couldn't reach the SHACL validator: {error}
            </p>
          </div>
        </div>
      </Card>
    );
  }

  if (shacl === "loading" || shacl === null) {
    return (
      <Card className="mt-4 border-gray-200 p-4">
        <div className="flex items-center gap-2.5 text-sm text-gray-500">
          <Loader2 size={18} className="animate-spin text-brand-600" />
          Running the SHACL shape suite over the graph…
        </div>
      </Card>
    );
  }

  const conforms = shacl.conforms;
  const findings = [...shacl.blockingFailures, ...shacl.advisories];

  return (
    <Card
      className={cn(
        "mt-4 p-4",
        conforms ? "border-success-200 bg-success-50/40" : "border-error-200 bg-error-50/40"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {conforms ? (
            <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-success-600" />
          ) : (
            <XCircle size={18} className="mt-0.5 shrink-0 text-error-600" />
          )}
          <div>
            <h4 className="flex items-center gap-1 text-sm font-semibold text-gray-900">
              SHACL: {conforms ? "Conforms" : "Failed"}
              <InfoTip text="A formal SHACL shape suite validates the graph's structure (serialized to RDF) before certification. Blocking violations hold the certificate; advisories are flagged but don't block." />
            </h4>
            <p className="mt-0.5 text-xs text-gray-600">
              {shacl.summary.blockingViolationCount} blocking{" "}
              {shacl.summary.blockingViolationCount === 1 ? "violation" : "violations"} ·{" "}
              {shacl.summary.advisoryWarningCount} advisory ·{" "}
              <span className="font-medium">{shacl.summary.shapeSuiteVersion}</span>
            </p>
            <p className="mt-0.5 break-all font-mono text-[11px] text-gray-400">
              {shacl.summary.validationReportHash}
            </p>
          </div>
        </div>
        {findings.length > 0 && (
          <button
            onClick={() => setShowFindings((s) => !s)}
            className="shrink-0 text-[11px] font-semibold text-brand-600 hover:underline"
          >
            {showFindings ? "hide" : "inspect"}
          </button>
        )}
      </div>

      {showFindings && findings.length > 0 && (
        <div className="mt-3 overflow-x-auto rounded-xl border border-gray-100 bg-white">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50 text-left text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                <th className="px-3 py-2">Severity</th>
                <th className="px-3 py-2">Node</th>
                <th className="px-3 py-2">Path</th>
                <th className="px-3 py-2">Message</th>
              </tr>
            </thead>
            <tbody>
              {findings.map((f) => (
                <tr key={f.id} className="border-b border-gray-50 last:border-0">
                  <td className="px-3 py-1.5">
                    <Badge tone={f.severity === "Violation" ? "error" : "warning"}>
                      {f.severity === "Violation" ? "Blocking" : "Advisory"}
                    </Badge>
                  </td>
                  <td className="px-3 py-1.5 font-mono text-[11px] text-gray-700">
                    {f.focusNode}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-[11px] text-gray-500">
                    {f.resultPath ?? "—"}
                  </td>
                  <td className="px-3 py-1.5 text-gray-600">{f.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function SectionHeader({
  title,
  hint,
  tip,
}: {
  title: string;
  hint: string;
  tip: string;
}) {
  return (
    <div className="mb-3 mt-7 flex items-center gap-2">
      <h3 className="text-sm font-bold uppercase tracking-wide text-gray-500">
        {title}
      </h3>
      <Badge tone="gray">{hint}</Badge>
      <InfoTip text={tip} />
    </div>
  );
}

function CheckCard({ check }: { check: CheckResult }) {
  const pass = check.status === "pass";
  const fail = check.status === "fail";
  const tone = pass
    ? { ring: "border-success-200", icon: "text-success-600", Icon: CheckCircle2 }
    : fail
      ? { ring: "border-error-200", icon: "text-error-600", Icon: XCircle }
      : { ring: "border-warning-200", icon: "text-warning-600", Icon: AlertTriangle };

  return (
    <Card className={cn("p-4", tone.ring)}>
      <div className="flex items-start gap-2.5">
        <tone.Icon size={18} className={cn("mt-0.5 shrink-0", tone.icon)} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-gray-900">{check.title}</h4>
            <span className="shrink-0 text-[11px] font-medium text-gray-400">
              {check.checked} checked
            </span>
          </div>
          <p className="mt-0.5 text-xs text-gray-500">{check.description}</p>

          {pass ? (
            <p className="mt-2 text-xs font-medium text-success-700">
              {check.severity === "advisory" ? "No flags." : "Passed."}
            </p>
          ) : (
            <div className="mt-2.5 space-y-1.5">
              {check.findings.map((f, i) => (
                <div
                  key={i}
                  className={cn(
                    "rounded-lg border px-2.5 py-1.5 text-xs",
                    fail
                      ? "border-error-100 bg-error-50"
                      : "border-warning-100 bg-warning-50"
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] font-semibold text-gray-700">
                      {f.where}
                    </span>
                  </div>
                  <p className="mt-0.5 text-gray-600">{f.message}</p>
                  {f.fix && (
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-gray-500">
                      <Wrench size={11} className="shrink-0" /> {f.fix}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
