import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  FileText,
  Boxes,
  Columns3,
  GitBranch,
  Share2,
  Download,
  FileJson,
  UploadCloud,
  CheckCircle2,
  PauseCircle,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  StatTile,
  TechnicalDetail,
} from "@/components/ui";
import PhaseStrip from "@/components/PhaseStrip";
import { usePipeline } from "@/store/PipelineContext";
import { downloadJson, cn } from "@/lib/utils";
import { buildBusinessSpec } from "@/lib/business-spec";

function downloadMarkdown(text: string, name: string) {
  const blob = new Blob([text], { type: "text/markdown" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export default function BusinessSpec() {
  const navigate = useNavigate();
  const { metadata, status } = usePipeline();

  const spec = useMemo(
    () => (metadata ? buildBusinessSpec(metadata) : null),
    [metadata]
  );

  if (status !== "ready" || !spec) {
    return (
      <AppLayout>
        <PageHeader
          eyebrow="Stage 07 · Business Spec"
          title="Business Spec"
          description="Turns the validated graph into a business-readable specification and a cutover manifest."
        />
        <EmptyState
          icon={FileText}
          title="No specification yet"
          description="Connect or upload a Salesforce org first — the business spec and cutover manifest are generated here."
          action={
            <Button icon={UploadCloud} onClick={() => navigate("/upload")}>
              Connect & Retrieve
            </Button>
          }
        />
      </AppLayout>
    );
  }

  const { model, report, markdown, manifest } = spec;
  const verified = report.verdict === "verified";

  return (
    <AppLayout>
      <PageHeader
        eyebrow="Stage 07 · Business Spec"
        title="Business Spec"
        description="A business-readable specification of the org mapped to the ec: concept model, plus a cutover manifest for landing on the Metafore platform."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              icon={FileJson}
              onClick={() => downloadJson(manifest, "cutover_manifest.json")}
            >
              Manifest
            </Button>
            <Button
              icon={Download}
              onClick={() => downloadMarkdown(markdown, "metafore_business_spec.md")}
            >
              Download .md
            </Button>
          </div>
        }
      />

      <div className="mb-5">
        <PhaseStrip currentId="brd" />
      </div>

      {/* Readiness */}
      <div
        className={cn(
          "mb-4 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm",
          verified
            ? "border-success-200 bg-success-50 text-success-700"
            : "border-warning-200 bg-warning-50 text-warning-700"
        )}
      >
        {verified ? <CheckCircle2 size={18} /> : <PauseCircle size={18} />}
        <span className="font-medium">
          {verified
            ? "Verified — eligible for a signed Migration Completeness Certificate."
            : `Held — ${report.stats.blockingFailed} blocking check(s) to resolve before certifying.`}
        </span>
        <Button
          variant="ghost"
          className="ml-auto"
          onClick={() => navigate(verified ? "/certificate" : "/validation")}
        >
          {verified ? "View certificate" : "Go to Verification"}
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile code="ENTITIES" value={model.source.entityCount} label="Entities" icon={Boxes} highlight />
        <StatTile code="FIELDS" value={model.source.fieldCount} label="Fields" icon={Columns3} />
        <StatTile code="RELATIONSHIPS" value={model.source.relationshipCount} label="Relationships" icon={GitBranch} />
        <StatTile code="CONCEPTS" value={new Set(model.entities.map((e) => e.concept.id)).size} label="ec: concepts" icon={Share2} />
      </div>

      {/* Entities spec */}
      <Card accent className="mt-4 p-5">
        <h2 className="text-base font-semibold text-gray-900">Entities</h2>
        <p className="mt-0.5 text-sm text-gray-500">
          Each Salesforce object, mapped to its shared concept.
        </p>
        <div className="mt-4 space-y-5">
          {model.entities.map((e) => (
            <div key={e.apiName} className="border-t border-gray-100 pt-4 first:border-0 first:pt-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-semibold text-gray-900">{e.apiName}</span>
                <span className="text-gray-300">→</span>
                <Badge tone="brand">{e.concept.label}</Badge>
                {e.custom && <Badge tone="gray">Custom</Badge>}
                <span className="ml-auto text-xs text-gray-400">
                  {e.fields.length} fields · {e.relationships.length} rels
                </span>
              </div>
              {e.fields.length > 0 && (
                <div className="mt-2 overflow-x-auto rounded-lg border border-gray-100">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-gray-100 bg-gray-50 text-left text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                        <th className="px-3 py-1.5">Field</th>
                        <th className="px-3 py-1.5">Type</th>
                        <th className="px-3 py-1.5">Required</th>
                      </tr>
                    </thead>
                    <tbody>
                      {e.fields.map((f) => (
                        <tr key={f.name} className="border-b border-gray-50 last:border-0">
                          <td className="px-3 py-1.5 font-mono text-gray-800">{f.name}</td>
                          <td className="px-3 py-1.5 text-gray-600">{f.type}</td>
                          <td className="px-3 py-1.5 text-gray-500">{f.required ? "Yes" : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {e.relationships.length > 0 && (
                <p className="mt-2 text-xs text-gray-500">
                  <span className="font-semibold text-gray-600">Relationships: </span>
                  {e.relationships.map((r) => `${r.name} (${r.kind}) → ${r.to}`).join("; ")}
                </p>
              )}
            </div>
          ))}
        </div>
      </Card>

      <TechnicalDetail label="raw business spec (Markdown)" className="mt-4">
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap text-[11px] leading-relaxed">
          {markdown}
        </pre>
      </TechnicalDetail>
      <TechnicalDetail label="cutover manifest (JSON)" className="mt-3">
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all text-[11px] leading-relaxed">
          {JSON.stringify(manifest, null, 2)}
        </pre>
      </TechnicalDetail>
    </AppLayout>
  );
}
