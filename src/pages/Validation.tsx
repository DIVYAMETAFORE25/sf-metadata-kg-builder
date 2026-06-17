import { useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  AlertTriangle,
  AlertCircle,
  Info,
  UploadCloud,
  Download,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import { Badge, Button, Card, SectionTitle, StatTile } from "@/components/ui";
import { usePipeline } from "@/store/PipelineContext";
import { downloadJson, formatNumber, cn } from "@/lib/utils";
import type { ValidationIssue, IssueSeverity } from "@/lib/validation";

// ---- helpers ------------------------------------------------------------------

const STATUS_CONFIG = {
  complete: {
    label: "Complete",
    tone: "success" as const,
    Icon: CheckCircle2,
    color: "text-success-600",
    bg: "bg-success-50 border-success-200",
  },
  complete_with_warnings: {
    label: "Complete with warnings",
    tone: "warning" as const,
    Icon: AlertTriangle,
    color: "text-warning-600",
    bg: "bg-warning-50 border-warning-200",
  },
  failed: {
    label: "Failed",
    tone: "error" as const,
    Icon: XCircle,
    color: "text-error-600",
    bg: "bg-error-50 border-error-200",
  },
};

const SEVERITY_CONFIG: Record<
  IssueSeverity,
  { tone: "error" | "warning" | "gray"; Icon: typeof Info }
> = {
  error:   { tone: "error",   Icon: AlertCircle },
  warning: { tone: "warning", Icon: AlertTriangle },
  info:    { tone: "gray",    Icon: Info },
};

function IssueRow({ issue }: { issue: ValidationIssue }) {
  const { tone, Icon } = SEVERITY_CONFIG[issue.severity];
  return (
    <tr className="border-b border-gray-50 hover:bg-gray-50/60 transition-colors">
      <td className="px-4 py-3">
        <Badge tone={tone}>
          <Icon size={11} />
          {issue.severity}
        </Badge>
      </td>
      <td className="px-4 py-3">
        <span className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[11px] text-gray-600">
          {issue.category}
        </span>
      </td>
      <td className="px-4 py-3">
        {issue.artifactId ? (
          <span className="font-mono text-[11px] text-gray-500 truncate max-w-[160px] block">
            {issue.artifactId}
          </span>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </td>
      <td className="px-4 py-3 text-sm text-gray-700 max-w-xs">
        <p>{issue.message}</p>
        {issue.suggestion && (
          <p className="mt-0.5 text-xs text-gray-400 italic">{issue.suggestion}</p>
        )}
      </td>
      <td className="px-4 py-3">
        <span className="font-mono text-[10px] text-gray-400">{issue.id}</span>
      </td>
    </tr>
  );
}

// ---- page ---------------------------------------------------------------------

export default function ValidationPage() {
  const navigate = useNavigate();
  const { validationReport, status } = usePipeline();

  if (!validationReport) {
    return (
      <AppLayout>
        <PageHeader
          eyebrow="STAGE 06 · Graph Validator"
          title="Validation Report"
          description="Checks completeness, consistency, provenance, and referential integrity across the Canonical IR and the ec: ontology graph."
        />
        <Card className="mt-2 p-12">
          <div className="flex flex-col items-center justify-center text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-50 text-gray-400 ring-1 ring-gray-200">
              <ShieldCheck size={26} />
            </div>
            <h3 className="mt-4 text-base font-semibold text-gray-900">
              No validation report yet
            </h3>
            <p className="mt-1 max-w-sm text-sm text-gray-500">
              {status === "parsing"
                ? "Running validation — please wait…"
                : "Upload a Salesforce metadata bundle. Validation runs automatically after Stages 2 and 5 complete."}
            </p>
            {status !== "parsing" && (
              <Button
                className="mt-5"
                icon={UploadCloud}
                onClick={() => navigate("/upload")}
              >
                Upload metadata
              </Button>
            )}
          </div>
        </Card>
      </AppLayout>
    );
  }

  const { status: valStatus, summary, issues, generatedAt } = validationReport;
  const statusCfg = STATUS_CONFIG[valStatus];
  const { Icon: StatusIcon, color, bg, label, tone } = statusCfg;

  const errors   = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");
  const infos    = issues.filter((i) => i.severity === "info");

  return (
    <AppLayout>
      <PageHeader
        eyebrow="STAGE 06 · Graph Validator"
        title="Validation Report"
        description="Lightweight TypeScript checks on the Canonical IR and ec: ontology graph. A future phase will add SHACL shapes + SPARQL audit queries against Fuseki."
        actions={
          <>
            <Badge tone={tone}>
              <StatusIcon size={12} />
              {label}
            </Badge>
            <Button
              variant="secondary"
              icon={Download}
              onClick={() => downloadJson(validationReport, "validation-report.json")}
            >
              Download report
            </Button>
          </>
        }
      />

      {/* ── Status banner ──────────────────────────────────────────────────── */}
      <div className={cn("mb-5 flex items-center gap-3 rounded-xl border px-5 py-4", bg)}>
        <StatusIcon size={22} className={color} />
        <div>
          <p className={cn("text-sm font-semibold", color)}>{label}</p>
          <p className="text-xs text-gray-500">
            Generated {new Date(generatedAt).toLocaleString()}
          </p>
        </div>
      </div>

      {/* ── Summary tiles ──────────────────────────────────────────────────── */}
      <div className="grid grid-cols-3 gap-4">
        <StatTile
          code="STAGE 06"
          value={formatNumber(summary.errorCount)}
          label="Errors"
          caption="Must fix before cutover"
          icon={AlertCircle}
          highlight={summary.errorCount > 0}
        />
        <StatTile
          code="STAGE 06"
          value={formatNumber(summary.warningCount)}
          label="Warnings"
          caption="Advisories to review"
          icon={AlertTriangle}
        />
        <StatTile
          code="STAGE 06"
          value={formatNumber(summary.infoCount)}
          label="Info"
          caption="Coverage notes"
          icon={Info}
        />
      </div>

      {/* ── Issue table ────────────────────────────────────────────────────── */}
      <div className="mt-6">
        <div className="flex items-center justify-between">
          <SectionTitle
            title={`Issues (${formatNumber(issues.length)})`}
            description="Sorted by severity — errors first, then warnings, then info."
          />
          <Button
            variant="secondary"
            icon={Download}
            onClick={() => downloadJson(validationReport, "validation-report.json")}
          >
            Download JSON
          </Button>
        </div>

        <Card className="mt-3 overflow-hidden p-0">
          {issues.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <CheckCircle2 size={28} className="text-success-500" />
              <p className="mt-3 text-sm font-medium text-gray-700">
                No issues found
              </p>
              <p className="mt-1 text-xs text-gray-400">
                The Canonical IR and ontology graph passed all checks.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                    <th className="px-4 py-2.5">Severity</th>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5">Artifact</th>
                    <th className="px-4 py-2.5">Message / Suggestion</th>
                    <th className="px-4 py-2.5">Rule</th>
                  </tr>
                </thead>
                <tbody>
                  {[...errors, ...warnings, ...infos].map((issue, idx) => (
                    <IssueRow key={`${issue.id}-${idx}`} issue={issue} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* ── Next steps hint ────────────────────────────────────────────────── */}
      {valStatus !== "failed" && (
        <Card className="mt-6 p-5">
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success-50 text-success-600">
              <CheckCircle2 size={20} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-gray-900">
                Stage 6 complete
              </h3>
              <p className="mt-1 text-sm text-gray-500">
                {valStatus === "complete"
                  ? "All checks passed. The graph is clean and ready for Stage 7 (BRD View Generator)."
                  : "Warnings present — review them before proceeding to Stage 7. Errors must be resolved first."}
              </p>
              <Button
                className="mt-3"
                variant="secondary"
                onClick={() => navigate("/brd")}
              >
                Stage 7 — BRD Output →
              </Button>
            </div>
          </div>
        </Card>
      )}
    </AppLayout>
  );
}
