import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  FileJson,
  Boxes,
  Columns3,
  GitBranch,
  Download,
  UploadCloud,
  ChevronRight,
  Share2,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  SectionHeading,
  StatTile,
  TechnicalDetail,
} from "@/components/ui";
import { usePipeline } from "@/store/PipelineContext";
import { downloadJson, cn } from "@/lib/utils";
import { buildCanonicalModel, type CanonicalEntity } from "@/lib/canonical";

export default function CanonicalJson() {
  const navigate = useNavigate();
  const { metadata, status } = usePipeline();
  const [openEntity, setOpenEntity] = useState<string | null>(null);

  const model = useMemo(
    () => (metadata ? buildCanonicalModel(metadata) : null),
    [metadata]
  );

  if (status !== "ready" || !model) {
    return (
      <AppLayout>
        <PageHeader
          eyebrow="Stage 02 · Canonical JSON"
          title="Canonical JSON"
          description="Converts parsed Salesforce metadata into a stable, platform-neutral contract every downstream stage builds on."
        />
        <EmptyState
          icon={FileJson}
          title="No canonical model yet"
          description="Connect or upload a Salesforce org first — its metadata is normalized into the canonical contract here."
          action={
            <Button icon={UploadCloud} onClick={() => navigate("/upload")}>
              Connect & Retrieve
            </Button>
          }
        />
      </AppLayout>
    );
  }

  const { source, entities } = model;

  return (
    <AppLayout>
      <PageHeader
        eyebrow="Stage 02 · Canonical JSON"
        title="Canonical JSON"
        description="A normalized, vendor-neutral model of the org: Salesforce field types and relationships are standardized and each entity is tagged with its shared ec: concept."
        actions={
          <Button
            icon={Download}
            onClick={() => downloadJson(model, "canonical_metadata.json")}
          >
            Export JSON
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile code="ENTITIES" value={source.entityCount} label="Canonical entities" icon={Boxes} highlight />
        <StatTile code="FIELDS" value={source.fieldCount} label="Normalized fields" icon={Columns3} />
        <StatTile code="RELATIONSHIPS" value={source.relationshipCount} label="Typed links" icon={GitBranch} />
        <StatTile code="CONCEPTS" value={new Set(entities.map((e) => e.concept.id)).size} label="ec: concepts" icon={Share2} />
      </div>

      <Card accent className="mt-5 overflow-hidden p-0">
        <div className="border-b border-gray-100 px-4 py-3">
          <SectionHeading
            className="mb-0"
            title="Canonical entities"
            tip="Each Salesforce object normalized into a vendor-neutral entity, tagged with its shared ec: concept."
          />
        </div>
        <div className="divide-y divide-gray-50">
          {entities.map((e) => (
            <EntityRow
              key={e.apiName}
              entity={e}
              open={openEntity === e.apiName}
              onToggle={() =>
                setOpenEntity(openEntity === e.apiName ? null : e.apiName)
              }
            />
          ))}
        </div>
      </Card>

      <TechnicalDetail label="raw canonical_metadata.json" className="mt-5">
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all text-[11px] leading-relaxed">
          {JSON.stringify(model, null, 2)}
        </pre>
      </TechnicalDetail>
    </AppLayout>
  );
}

const TYPE_TONE: Record<string, string> = {
  reference: "bg-violet-50 text-violet-700 ring-violet-200",
  enum: "bg-amber-50 text-amber-700 ring-amber-200",
  formula: "bg-sky-50 text-sky-700 ring-sky-200",
  id: "bg-gray-50 text-gray-700 ring-gray-200",
  unknown: "bg-error-50 text-error-700 ring-error-200",
};

function EntityRow({
  entity,
  open,
  onToggle,
}: {
  entity: CanonicalEntity;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div>
      <button
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50/60"
      >
        <ChevronRight
          size={15}
          className={cn("shrink-0 text-gray-400 transition-transform", open && "rotate-90")}
        />
        <span className="font-mono text-[13px] font-semibold text-gray-900">
          {entity.apiName}
        </span>
        {entity.custom && <Badge tone="gray">Custom</Badge>}
        <Badge tone="brand">{entity.concept.label}</Badge>
        <span className="ml-auto text-xs text-gray-400">
          {entity.fields.length} fields · {entity.relationships.length} rels
        </span>
      </button>
      {open && (
        <div className="bg-gray-50/50 px-4 pb-3 pt-1">
          <div className="overflow-x-auto rounded-lg border border-gray-100 bg-white">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                  <th className="px-3 py-2">Field</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Source type</th>
                  <th className="px-3 py-2">Req.</th>
                  <th className="px-3 py-2">Detail</th>
                </tr>
              </thead>
              <tbody>
                {entity.fields.map((f) => (
                  <tr
                    key={f.name}
                    className="border-b border-gray-50 transition-colors last:border-0 hover:bg-gray-50/60"
                  >
                    <td className="px-3 py-1.5 font-mono text-gray-800">{f.name}</td>
                    <td className="px-3 py-1.5">
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ring-1 ring-inset",
                          TYPE_TONE[f.type] ?? "bg-gray-50 text-gray-700 ring-gray-200"
                        )}
                      >
                        {f.type}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 text-gray-400">{f.sourceType ?? "—"}</td>
                    <td className="px-3 py-1.5 text-gray-500">{f.required ? "yes" : "—"}</td>
                    <td className="px-3 py-1.5 text-gray-500">
                      {f.referenceTo?.length
                        ? `→ ${f.referenceTo.join(", ")}`
                        : f.values?.length
                          ? `${f.values.length} values`
                          : "—"}
                    </td>
                  </tr>
                ))}
                {entity.fields.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-3 text-center text-gray-400">
                      No fields parsed for this entity.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
