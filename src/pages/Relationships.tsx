import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  GitBranch,
  Boxes,
  Sparkles,
  Download,
  UploadCloud,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import { Badge, Button, Card, EmptyState, StatTile } from "@/components/ui";
import PhaseStrip from "@/components/PhaseStrip";
import { usePipeline } from "@/store/PipelineContext";
import { downloadJson, cn } from "@/lib/utils";
import {
  buildKnowledgeGraph,
  DERIVATION_STYLES,
  DERIVATION_STYLE_LIST,
} from "@/lib/graph";
import { confidenceBand, confidencePct } from "@/lib/glossary";

type Filter = "all" | "direct" | "inferred";

const DIRECT = new Set(["explicit", "structural"]);

interface Row {
  id: string;
  from: string;
  to: string;
  type: string;
  derivation: string;
  confidence: number;
  evidence?: string;
}

export default function Relationships() {
  const navigate = useNavigate();
  const { metadata, status } = usePipeline();
  const [filter, setFilter] = useState<Filter>("all");

  const rows = useMemo<Row[]>(() => {
    if (!metadata) return [];
    const graph = buildKnowledgeGraph(metadata, {
      includeFields: false,
      includeFlows: true,
      includeApex: true,
      includeRecordTypes: true,
      includeSecurity: true,
    });
    const label = new Map(graph.nodes.map((n) => [n.id, n.label]));
    const strip = (id: string) => id.replace(/^[a-z]+:/i, "");
    return graph.edges
      .map((e) => ({
        id: e.id,
        from: label.get(e.source) ?? strip(e.source),
        to: label.get(e.target) ?? strip(e.target),
        type: e.caption ?? e.type,
        derivation: e.derivation,
        confidence: e.confidence,
        evidence: e.rationale ?? e.evidence,
      }))
      .sort((a, b) => b.confidence - a.confidence);
  }, [metadata]);

  const counts = useMemo(() => {
    const direct = rows.filter((r) => DIRECT.has(r.derivation)).length;
    const avg = rows.length
      ? rows.reduce((s, r) => s + r.confidence, 0) / rows.length
      : 0;
    return { total: rows.length, direct, inferred: rows.length - direct, avg };
  }, [rows]);

  const filtered = useMemo(() => {
    if (filter === "all") return rows;
    if (filter === "direct") return rows.filter((r) => DIRECT.has(r.derivation));
    return rows.filter((r) => !DIRECT.has(r.derivation));
  }, [rows, filter]);

  if (status !== "ready" || !metadata) {
    return (
      <AppLayout>
        <PageHeader
          eyebrow="Stage 03 · Relationships"
          title="Relationship Inference"
          description="Identifies direct and inferred links between artifacts, each with a confidence score."
        />
        <EmptyState
          icon={GitBranch}
          title="No relationships yet"
          description="Connect or upload a Salesforce org first — its direct and inferred links are surfaced here."
          action={
            <Button icon={UploadCloud} onClick={() => navigate("/upload")}>
              Connect & Retrieve
            </Button>
          }
        />
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <PageHeader
        eyebrow="Stage 03 · Relationships"
        title="Relationship Inference"
        description="Direct links come straight from the metadata (lookups, record types, access); inferred links are derived from names + keywords and carry a lower confidence."
        actions={
          <Button
            icon={Download}
            onClick={() => downloadJson({ relationships: rows }, "relationships.json")}
          >
            Export JSON
          </Button>
        }
      />

      <div className="mb-5">
        <PhaseStrip currentId="relationships" />
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile code="LINKS" value={counts.total} label="Relationships" icon={GitBranch} highlight />
        <StatTile code="DIRECT" value={counts.direct} label="From metadata" caption="explicit · structural" icon={Boxes} />
        <StatTile code="INFERRED" value={counts.inferred} label="Derived" caption="name/keyword + AI" icon={Sparkles} />
        <StatTile code="CONFIDENCE" value={confidencePct(counts.avg)} label="Avg confidence" />
      </div>

      {/* Filter + legend */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5">
          {([
            { id: "all", label: `All (${counts.total})` },
            { id: "direct", label: `Direct (${counts.direct})` },
            { id: "inferred", label: `Inferred (${counts.inferred})` },
          ] as { id: Filter; label: string }[]).map((o) => (
            <button
              key={o.id}
              onClick={() => setFilter(o.id)}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                filter === o.id ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-50"
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {DERIVATION_STYLE_LIST.map((d) => (
            <span key={d.id} className="flex items-center gap-1.5 text-xs text-gray-600">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />
              {d.label}
            </span>
          ))}
        </div>
      </div>

      <Card accent className="mt-4 overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                <th className="px-4 py-2.5">From</th>
                <th className="px-4 py-2.5">Relationship</th>
                <th className="px-4 py-2.5">To</th>
                <th className="px-4 py-2.5">Source</th>
                <th className="px-4 py-2.5">Confidence</th>
                <th className="px-4 py-2.5">Evidence</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const style = DERIVATION_STYLES[r.derivation as keyof typeof DERIVATION_STYLES];
                const band = confidenceBand(r.confidence);
                return (
                  <tr key={r.id} className="border-b border-gray-50 hover:bg-gray-50/60">
                    <td className="px-4 py-2.5 font-medium text-gray-800">{r.from}</td>
                    <td className="px-4 py-2.5">
                      <span className="font-mono text-[11px] font-semibold text-brand-700">{r.type}</span>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-gray-800">{r.to}</td>
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-1.5 text-xs text-gray-600">
                        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: style?.color ?? "#94a3b8" }} />
                        {style?.label ?? r.derivation}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span title={confidencePct(r.confidence)}>
                        <Badge tone={band.tone}>
                          <span className="inline-block h-2 w-2 rounded-full" style={{ background: band.color }} />
                          {band.label}
                        </Badge>
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-gray-500">{r.evidence ?? "—"}</td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-400">
                    No relationships in this view.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </AppLayout>
  );
}
