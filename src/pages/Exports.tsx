import { useMemo } from "react";
import {
  PackageOpen,
  Download,
  FileJson,
  FileCode2,
  Network,
  ShieldCheck,
  Database,
  CheckCircle2,
  Lock,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import { Badge, Card, Button } from "@/components/ui";
import { usePipeline } from "@/store/PipelineContext";
import { downloadJson, downloadText, formatNumber } from "@/lib/utils";
import { buildKnowledgeGraph } from "@/lib/graph";

// ── Default graph build options (mirrors KnowledgeGraph page defaults) ─────────
const DEFAULT_GRAPH_OPTIONS = {
  includeFields: false,
  includeRecordTypes: true,
  includeFlows: true,
  includeApex: true,
  includeSecurity: true,
};

// ── Artifact card ──────────────────────────────────────────────────────────────

interface ArtifactCardProps {
  icon: typeof FileJson;
  title: string;
  filename: string;
  description: string;
  available: boolean;
  sizeHint?: string;
  onDownload: () => void;
}

function ArtifactCard({
  icon: Icon,
  title,
  filename,
  description,
  available,
  sizeHint,
  onDownload,
}: ArtifactCardProps) {
  return (
    <Card
      className={`flex flex-col gap-4 p-5 transition-opacity ${!available ? "opacity-50" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ${
              available
                ? "bg-brand-50 text-brand-600 ring-brand-100"
                : "bg-gray-50 text-gray-300 ring-gray-100"
            }`}
          >
            <Icon size={20} />
          </div>
          <div>
            <div className="text-sm font-semibold text-gray-900">{title}</div>
            <div className="font-mono text-[11px] text-gray-400">{filename}</div>
          </div>
        </div>
        {available ? (
          <Badge tone="success">
            <CheckCircle2 size={11} /> Ready
          </Badge>
        ) : (
          <Badge tone="gray">
            <Lock size={11} /> Not yet
          </Badge>
        )}
      </div>

      <p className="text-xs leading-relaxed text-gray-500">{description}</p>

      {sizeHint && available && (
        <div className="rounded-lg bg-gray-50 px-3 py-2 font-mono text-[11px] text-gray-500">
          {sizeHint}
        </div>
      )}

      <Button
        icon={Download}
        variant="secondary"
        className="mt-auto w-full"
        onClick={onDownload}
        disabled={!available}
      >
        Download {filename}
      </Button>
    </Card>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function ExportsPage() {
  const { metadata, canonicalIR, ontologyTTL, validationReport } = usePipeline();

  // Build the knowledge graph on-demand for export (same defaults as the KG page).
  const knowledgeGraph = useMemo(() => {
    if (!metadata) return null;
    return buildKnowledgeGraph(metadata, DEFAULT_GRAPH_OPTIONS);
  }, [metadata]);

  // ── Size hints ─────────────────────────────────────────────────────────────
  const metaSizeHint = metadata
    ? `${formatNumber(metadata.objects.length)} objects · ${formatNumber(metadata.fields.length)} fields · ${formatNumber(metadata.stats.filesParsed)} files parsed`
    : undefined;

  const irSizeHint = canonicalIR
    ? `${formatNumber(canonicalIR.stats.entityCount)} entities · ${formatNumber(canonicalIR.stats.fieldCount)} fields · ${formatNumber(canonicalIR.stats.relationshipCount)} relationships`
    : undefined;

  const ttlSizeHint = ontologyTTL
    ? `${formatNumber(ontologyTTL.split("\n").length)} lines · ${formatNumber(Math.round(ontologyTTL.length / 1024))} KB`
    : undefined;

  const graphSizeHint = knowledgeGraph
    ? `${formatNumber(knowledgeGraph.stats.nodeCount)} nodes · ${formatNumber(knowledgeGraph.stats.edgeCount)} edges`
    : undefined;

  const valSizeHint = validationReport
    ? `${validationReport.status} · ${formatNumber(validationReport.summary.errorCount)} errors · ${formatNumber(validationReport.summary.warningCount)} warnings`
    : undefined;

  const readyCount = [metadata, canonicalIR, ontologyTTL, knowledgeGraph, validationReport].filter(Boolean).length;

  return (
    <AppLayout>
      <PageHeader
        eyebrow="Pipeline Exports"
        title="Export Center"
        description="Download all pipeline artifacts produced by this run. Artifacts are available once the corresponding pipeline stage has completed."
        actions={
          <Badge tone={readyCount === 5 ? "success" : readyCount > 0 ? "brand" : "gray"}>
            <PackageOpen size={12} />
            {readyCount} / 5 artifacts ready
          </Badge>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* ── Stage 1: Parsed Metadata ─────────────────────────────────────── */}
        <ArtifactCard
          icon={Database}
          title="Parsed Metadata"
          filename="parsed-metadata.json"
          description="Stage 1 output — all Salesforce objects, fields, flows, Apex classes, profiles, and permission sets extracted from the uploaded bundle."
          available={!!metadata}
          sizeHint={metaSizeHint}
          onDownload={() => metadata && downloadJson(metadata, "parsed-metadata.json")}
        />

        {/* ── Stage 2: Canonical IR ─────────────────────────────────────────── */}
        <ArtifactCard
          icon={FileJson}
          title="Canonical IR"
          filename="canonical-ir.json"
          description="Stage 2 output — vendor-neutral intermediate representation. Entities, fields, relationships, processes, code assets, roles, and permissions in a stable contract."
          available={!!canonicalIR}
          sizeHint={irSizeHint}
          onDownload={() => canonicalIR && downloadJson(canonicalIR, "canonical-ir.json")}
        />

        {/* ── Stage 5: Generated Ontology ───────────────────────────────────── */}
        <ArtifactCard
          icon={FileCode2}
          title="Generated Ontology"
          filename="metafore-salesforce-ontology.ttl"
          description="Stage 5 output — ec: RDF triple store serialised as Turtle. Ready to POST into a Fuseki/TDB2 endpoint or load into any RDF tool."
          available={!!ontologyTTL}
          sizeHint={ttlSizeHint}
          onDownload={() =>
            ontologyTTL &&
            downloadText(ontologyTTL, "metafore-salesforce-ontology.ttl", "text/turtle")
          }
        />

        {/* ── Stage 5: Knowledge Graph ─────────────────────────────────────── */}
        <ArtifactCard
          icon={Network}
          title="Knowledge Graph"
          filename="knowledge-graph.json"
          description="Stage 5 output — typed nodes and confidence-scored edges from the rule engine (default options: no raw fields, includes flows, Apex, security). LLM enrichment is not included here."
          available={!!knowledgeGraph}
          sizeHint={graphSizeHint}
          onDownload={() =>
            knowledgeGraph &&
            downloadJson(
              { nodes: knowledgeGraph.nodes, edges: knowledgeGraph.edges, stats: knowledgeGraph.stats },
              "knowledge-graph.json"
            )
          }
        />

        {/* ── Stage 6: Validation Report ───────────────────────────────────── */}
        <ArtifactCard
          icon={ShieldCheck}
          title="Validation Report"
          filename="validation-report.json"
          description="Stage 6 output — IR and ontology validation findings: errors, warnings, and info items with rule ids, artifact references, and suggested fixes."
          available={!!validationReport}
          sizeHint={valSizeHint}
          onDownload={() =>
            validationReport && downloadJson(validationReport, "validation-report.json")
          }
        />
      </div>

      {/* ── Quick download all ──────────────────────────────────────────────── */}
      {readyCount >= 2 && (
        <Card className="mt-6 p-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-gray-900">
                Download all available artifacts
              </h3>
              <p className="mt-0.5 text-sm text-gray-500">
                {readyCount} of 5 artifacts are ready to download individually above.
              </p>
            </div>
            <Button
              icon={PackageOpen}
              onClick={() => {
                if (metadata) downloadJson(metadata, "parsed-metadata.json");
                if (canonicalIR) downloadJson(canonicalIR, "canonical-ir.json");
                if (ontologyTTL) downloadText(ontologyTTL, "metafore-salesforce-ontology.ttl", "text/turtle");
                if (knowledgeGraph)
                  downloadJson(
                    { nodes: knowledgeGraph.nodes, edges: knowledgeGraph.edges, stats: knowledgeGraph.stats },
                    "knowledge-graph.json"
                  );
                if (validationReport) downloadJson(validationReport, "validation-report.json");
              }}
            >
              Download all ({readyCount})
            </Button>
          </div>
        </Card>
      )}
    </AppLayout>
  );
}
