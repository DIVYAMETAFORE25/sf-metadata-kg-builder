import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Building2,
  GitBranch,
  Columns3,
  Workflow,
  Code2,
  ShieldCheck,
  Lock,
  AlertTriangle,
  Download,
  UploadCloud,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import { Badge, Button, Card, SectionTitle, StatTile } from "@/components/ui";
import { usePipeline } from "@/store/PipelineContext";
import { formatNumber, downloadJson, cn } from "@/lib/utils";
import { formatIRSummary, relationshipBreakdown } from "@/lib/ir";

// ---- small helper components ---------------------------------------------------

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-2">
      <span className="text-sm text-gray-500">{label}</span>
      <span className="font-mono text-xs text-gray-900">{value}</span>
    </div>
  );
}

function WarningRow({
  type,
  severity,
  message,
  artifact,
}: {
  type: string;
  severity: "low" | "medium" | "high";
  message: string;
  artifact?: string;
}) {
  const toneMap = {
    high: "error",
    medium: "warning",
    low: "gray",
  } as const;
  return (
    <div className="grid grid-cols-[80px_1fr_auto] items-start gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm">
      <Badge tone={toneMap[severity]}>{severity}</Badge>
      <div className="min-w-0">
        <div className="font-medium text-gray-900 truncate">{type}</div>
        <div className="mt-0.5 text-gray-500 text-xs leading-relaxed">{message}</div>
      </div>
      {artifact && (
        <span className="font-mono text-[11px] text-gray-400 truncate max-w-[160px]">
          {artifact}
        </span>
      )}
    </div>
  );
}

// ---- page ----------------------------------------------------------------------

export default function CanonicalIRPage() {
  const navigate = useNavigate();
  const { canonicalIR, status } = usePipeline();

  const [jsonExpanded, setJsonExpanded] = useState(false);

  // ---- empty state -------------------------------------------------------------
  if (!canonicalIR) {
    return (
      <AppLayout>
        <PageHeader
          eyebrow="STAGE 02 · Canonical JSON Builder"
          title="Canonical IR"
          description="Platform-neutral intermediate representation built from your Salesforce metadata."
        />
        <Card className="mt-2 p-12">
          <div className="flex flex-col items-center justify-center text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-50 text-gray-400 ring-1 ring-gray-200">
              <Building2 size={26} />
            </div>
            <h3 className="mt-4 text-base font-semibold text-gray-900">
              No Canonical IR yet
            </h3>
            <p className="mt-1 max-w-sm text-sm text-gray-500">
              {status === "parsing"
                ? "Building Canonical IR — please wait…"
                : "Upload a Salesforce metadata bundle to run Stage 1 and generate the Canonical IR automatically."}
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

  // ---- data derivation ---------------------------------------------------------
  const { stats, metadata: irMeta, warnings } = canonicalIR;
  const breakdown = relationshipBreakdown(canonicalIR);
  const summary = formatIRSummary(canonicalIR);
  const jsonStr = JSON.stringify(canonicalIR, null, 2);
  const previewLines = 60;
  const jsonLines = jsonStr.split("\n");
  const isLong = jsonLines.length > previewLines;
  const displayedJson = jsonExpanded
    ? jsonStr
    : jsonLines.slice(0, previewLines).join("\n") + (isLong ? "\n…" : "");

  return (
    <AppLayout>
      <PageHeader
        eyebrow="STAGE 02 · Canonical JSON Builder"
        title="Canonical IR"
        description="Platform-neutral intermediate representation. All downstream stages — relationship inference, classifier, graph generator, and validator — consume this contract, not raw Salesforce metadata."
        actions={
          <Button
            icon={Download}
            variant="secondary"
            onClick={() => downloadJson(canonicalIR, "canonical-ir.json")}
          >
            Download canonical-ir.json
          </Button>
        }
      />

      {/* ── Summary strip ──────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-8">
        <StatTile
          code="STAGE 02"
          value={formatNumber(stats.entityCount)}
          label="Entities"
          caption="Objects / tables"
          icon={Building2}
        />
        <StatTile
          code="STAGE 02"
          value={formatNumber(stats.fieldCount)}
          label="Fields"
          caption="Attributes"
          icon={Columns3}
        />
        <StatTile
          code="STAGE 02"
          value={formatNumber(stats.relationshipCount)}
          label="Relationships"
          caption={`${breakdown.explicit} explicit`}
          icon={GitBranch}
        />
        <StatTile
          code="STAGE 02"
          value={formatNumber(stats.processCount)}
          label="Processes"
          caption="Flows / automations"
          icon={Workflow}
        />
        <StatTile
          code="STAGE 02"
          value={formatNumber(stats.codeAssetCount)}
          label="Code Assets"
          caption="Apex & scripts"
          icon={Code2}
        />
        <StatTile
          code="STAGE 02"
          value={formatNumber(stats.roleCount)}
          label="Roles"
          caption="Profiles & perm sets"
          icon={Lock}
        />
        <StatTile
          code="STAGE 02"
          value={formatNumber(stats.permissionCount)}
          label="Permissions"
          caption="Object & field"
          icon={ShieldCheck}
        />
        <StatTile
          code="STAGE 02"
          value={formatNumber(stats.warningCount)}
          label="Warnings"
          caption="Carried from Stage 1"
          icon={AlertTriangle}
          highlight={stats.warningCount > 0}
        />
      </div>

      {/* ── IR metadata ────────────────────────────────────────────────────── */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-gray-900">IR Metadata</h2>
          <div className="mt-3 divide-y divide-gray-100">
            <MetaRow label="Vendor" value={irMeta.vendor} />
            <MetaRow label="Source system" value={irMeta.sourceSystem} />
            {irMeta.tenant && <MetaRow label="Tenant" value={irMeta.tenant} />}
            <MetaRow
              label="Generated at"
              value={new Date(irMeta.generatedAt).toLocaleString()}
            />
            <MetaRow label="IR version" value={irMeta.irVersion} />
          </div>
          <div className="mt-4 rounded-xl bg-gray-50 px-4 py-3">
            <p className="font-mono text-[11px] leading-relaxed text-gray-500 break-all">
              {summary}
            </p>
          </div>
        </Card>

        {/* Relationship breakdown */}
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-gray-900">
            Relationship derivation
          </h2>
          <p className="mt-1 text-xs text-gray-400">
            Stage 3 (Relationship Inference) will add inferred edges to the
            existing explicit set.
          </p>
          <div className="mt-4 space-y-2">
            {[
              { label: "Explicit (from metadata)", value: breakdown.explicit, tone: "success" as const },
              { label: "Inferred (Stage 3)", value: breakdown.inferred, tone: "brand" as const },
              { label: "Structural", value: breakdown.structural, tone: "gray" as const },
              { label: "LLM-proposed", value: breakdown.llm, tone: "gray" as const },
              { label: "Hybrid (rules + LLM)", value: breakdown.hybrid, tone: "gray" as const },
            ].map(({ label, value, tone }) => (
              <div
                key={label}
                className="flex items-center justify-between rounded-lg px-3 py-2 bg-gray-50"
              >
                <span className="text-sm text-gray-600">{label}</span>
                <Badge tone={value > 0 ? tone : "gray"}>
                  {formatNumber(value)}
                </Badge>
              </div>
            ))}
            <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-white px-3 py-2">
              <span className="text-sm font-medium text-gray-900">Total</span>
              <span className="text-sm font-bold text-gray-900">
                {formatNumber(breakdown.total)}
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* ── Warnings ───────────────────────────────────────────────────────── */}
      {warnings.length > 0 && (
        <div className="mt-6">
          <SectionTitle
            title="Warnings"
            description={`${warnings.length} issue${warnings.length === 1 ? "" : "s"} carried forward from Stage 1 parsing`}
          />
          <div className="mt-3 space-y-2">
            {warnings.map((w, i) => (
              <WarningRow
                key={i}
                type={w.type}
                severity={w.severity}
                message={w.message}
                artifact={w.artifact}
              />
            ))}
          </div>
        </div>
      )}

      {/* ── JSON preview ───────────────────────────────────────────────────── */}
      <div className="mt-6">
        <div className="flex items-center justify-between">
          <SectionTitle
            title="JSON Preview"
            description="canonical-ir.json — the Stage 2 output contract"
          />
          <Button
            variant="secondary"
            icon={Download}
            onClick={() => downloadJson(canonicalIR, "canonical-ir.json")}
          >
            Download
          </Button>
        </div>

        <Card className="mt-3 overflow-hidden">
          <pre
            className={cn(
              "overflow-x-auto overflow-y-auto bg-gray-950 p-5 text-[11px] leading-relaxed text-gray-300",
              !jsonExpanded && "max-h-[440px]"
            )}
          >
            <code>{displayedJson}</code>
          </pre>

          {isLong && (
            <button
              onClick={() => setJsonExpanded((v) => !v)}
              className="flex w-full items-center justify-center gap-1.5 border-t border-gray-800 bg-gray-900 py-2.5 text-xs font-medium text-gray-400 hover:text-gray-200 transition-colors"
            >
              {jsonExpanded ? (
                <>
                  <ChevronUp size={14} /> Collapse
                </>
              ) : (
                <>
                  <ChevronDown size={14} />
                  Show full JSON ({formatNumber(jsonLines.length)} lines)
                </>
              )}
            </button>
          )}
        </Card>
      </div>

      {/* ── Downstream pipeline hint ───────────────────────────────────────── */}
      <Card className="mt-6 p-5">
        <div className="flex items-start gap-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <CheckCircle2 size={20} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-gray-900">
              Stage 2 complete
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              The Canonical IR is ready. Stages 3 (Relationship Inference) and
              4 (Classifier) will annotate and enrich it. Stage 5 will convert
              it into a typed knowledge graph.
            </p>
            <div className="mt-3 flex gap-3">
              <Button
                variant="secondary"
                onClick={() => navigate("/relationships")}
              >
                Stage 3 — Relationship Inference →
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </AppLayout>
  );
}
