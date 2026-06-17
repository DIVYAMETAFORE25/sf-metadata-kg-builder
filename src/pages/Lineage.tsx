import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Route as RouteIcon,
  Search,
  Boxes,
  Fingerprint,
  UploadCloud,
  Download,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import { Badge, Button, Card, EmptyState, StatTile } from "@/components/ui";
import { usePipeline } from "@/store/PipelineContext";
import { downloadJson } from "@/lib/utils";
import { buildKnowledgeGraph } from "@/lib/graph";
import {
  DERIVATION_LABELS,
  DERIVATION_LABEL_LIST,
  confidenceBand,
  confidencePct,
  type DerivationStatus,
} from "@/lib/glossary";

export default function Lineage() {
  const navigate = useNavigate();
  const { metadata, status } = usePipeline();
  const [query, setQuery] = useState("");

  const data = useMemo(() => {
    if (!metadata) return null;
    const graph = buildKnowledgeGraph(metadata, {
      includeFields: true,
      includeFlows: true,
      includeApex: true,
      includeRecordTypes: true,
      includeSecurity: true,
    });
    const rows = graph.nodes.map((n) => ({
      id: n.id,
      label: n.label,
      kind: n.provenance?.nativeKind ?? n.type,
      sourceArtifact: n.provenance?.sourceArtifact ?? "—",
      derivation: (n.provenance?.status ?? "deterministic") as DerivationStatus,
      confidence: n.provenance?.confidence ?? 0,
      attributable: Boolean(n.provenance),
    }));
    const attributable = rows.filter((r) => r.attributable).length;
    const byStatus = {} as Record<DerivationStatus, number>;
    const byKind: Record<string, number> = {};
    let confSum = 0;
    for (const r of rows) {
      byStatus[r.derivation] = (byStatus[r.derivation] ?? 0) + 1;
      byKind[r.kind] = (byKind[r.kind] ?? 0) + 1;
      confSum += r.confidence;
    }
    return {
      rows,
      total: rows.length,
      attributable,
      coveragePct: rows.length ? attributable / rows.length : 0,
      avgConfidence: rows.length ? confSum / rows.length : 0,
      byStatus,
      byKind,
      distinctSources: new Set(rows.map((r) => r.sourceArtifact)).size,
    };
  }, [metadata]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    if (!q) return data.rows;
    return data.rows.filter(
      (r) =>
        r.label.toLowerCase().includes(q) ||
        r.sourceArtifact.toLowerCase().includes(q) ||
        r.kind.toLowerCase().includes(q)
    );
  }, [data, query]);

  if (status !== "ready" || !data) {
    return (
      <AppLayout>
        <PageHeader
          eyebrow="Proof · Lineage"
          title="Lineage"
          description="The origin trail for every node — where it came from, how it was derived, and how confident we are."
        />
        <EmptyState
          icon={RouteIcon}
          title="No lineage yet"
          description="Connect or upload a Salesforce org first — every graph node's origin is traced here."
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
        eyebrow="Proof · Lineage"
        title="Lineage"
        description="Every node traces back to the exact Salesforce artifact it came from. The coverage census reports how much of the graph is attributable and how it was derived."
        actions={
          <Button
            icon={Download}
            onClick={() =>
              downloadJson(
                {
                  coverage: {
                    total: data.total,
                    attributable: data.attributable,
                    coveragePct: data.coveragePct,
                    byStatus: data.byStatus,
                    byKind: data.byKind,
                  },
                  nodes: data.rows,
                },
                "lineage.json"
              )
            }
          >
            Export
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile code="NODES" value={data.total} label="Graph nodes" icon={Boxes} />
        <StatTile code="ATTRIBUTABLE" value={confidencePct(data.coveragePct)} label="Have an origin" caption={`${data.attributable}/${data.total} nodes`} icon={Fingerprint} highlight />
        <StatTile code="CONFIDENCE" value={confidencePct(data.avgConfidence)} label="Avg confidence" />
        <StatTile code="SOURCES" value={data.distinctSources} label="Distinct source artifacts" />
      </div>

      {/* Coverage census by derivation */}
      <Card accent className="mt-5 p-4">
        <h2 className="text-sm font-semibold text-gray-900">Coverage census</h2>
        <p className="mt-0.5 text-xs text-gray-500">
          How the graph's nodes were derived.
        </p>
        <div className="mt-3 space-y-2">
          {DERIVATION_LABEL_LIST.map((d) => {
            const count = data.byStatus[d.status] ?? 0;
            const pctVal = data.total ? (count / data.total) * 100 : 0;
            return (
              <div key={d.status} className="flex items-center gap-3">
                <span className="w-44 shrink-0 text-xs font-medium text-gray-700">
                  {d.plain}
                </span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${pctVal}%`, background: d.color }}
                  />
                </div>
                <span className="w-12 text-right text-xs tabular-nums text-gray-500">
                  {count}
                </span>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Lineage table */}
      <Card className="mt-5 overflow-hidden p-0">
        <div className="border-b border-gray-100 p-3">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by node, source artifact, or kind…"
              className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            />
          </div>
        </div>
        <div className="max-h-[560px] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-gray-50">
              <tr className="border-b border-gray-100 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                <th className="px-4 py-2.5">Node</th>
                <th className="px-4 py-2.5">Kind</th>
                <th className="px-4 py-2.5">Source artifact</th>
                <th className="px-4 py-2.5">Derived</th>
                <th className="px-4 py-2.5">Confidence</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const d = DERIVATION_LABELS[r.derivation];
                const band = confidenceBand(r.confidence);
                return (
                  <tr
                    key={r.id}
                    className="border-b border-gray-50 transition-colors even:bg-gray-50/40 hover:bg-gray-50/60"
                  >
                    <td className="px-4 py-2.5 font-medium text-gray-800">{r.label}</td>
                    <td className="px-4 py-2.5 text-xs text-gray-500">{r.kind}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-gray-600">{r.sourceArtifact}</td>
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-1.5 text-xs text-gray-600">
                        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />
                        {d.plain}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span title={confidencePct(r.confidence)}>
                        <Badge tone={band.tone}>{band.label}</Badge>
                      </span>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-gray-400">
                    No nodes match “{query}”.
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
