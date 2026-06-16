import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Layers,
  UploadCloud,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Boxes,
  Table as TableIcon,
  Share2,
  Sparkles,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  StatTile,
  InfoTip,
} from "@/components/ui";
import PhaseStrip from "@/components/PhaseStrip";
import { usePipeline } from "@/store/PipelineContext";
import { cn } from "@/lib/utils";
import {
  mapObjectsToConcepts,
  conceptById,
  type ConceptMapping,
} from "@/lib/concept-mapping";
import { confidenceBand, confidencePct } from "@/lib/glossary";

type View = "table" | "diagram";
type Filter = "all" | "mapped" | "review";

const DOMAIN_TONE: Record<string, string> = {
  CRM: "bg-brand-50 text-brand-700 ring-brand-200",
  ITSM: "bg-sky-50 text-sky-700 ring-sky-200",
  HCM: "bg-violet-50 text-violet-700 ring-violet-200",
  Generic: "bg-gray-100 text-gray-600 ring-gray-200",
};

export default function ConceptMapping() {
  const navigate = useNavigate();
  const { metadata, status } = usePipeline();
  const [view, setView] = useState<View>("table");
  const [filter, setFilter] = useState<Filter>("all");

  const result = useMemo(
    () => (metadata ? mapObjectsToConcepts(metadata) : null),
    [metadata]
  );

  const filtered = useMemo(() => {
    if (!result) return [];
    if (filter === "all") return result.mappings;
    return result.mappings.filter((m) => m.status === filter);
  }, [result, filter]);

  if (status !== "ready" || !result) {
    return (
      <AppLayout>
        <PageHeader
          eyebrow="Stage 04 · Classification"
          title="Concept Mapping"
          description="Each Salesforce object is mapped to a shared business concept in the ec: model. Confirm anything flagged for review."
        />
        <EmptyState
          icon={Layers}
          title="No metadata to map yet"
          description="Connect or upload a Salesforce org first — then every object is mapped to a shared concept here."
          action={
            <Button icon={UploadCloud} onClick={() => navigate("/upload")}>
              Connect & Retrieve
            </Button>
          }
        />
      </AppLayout>
    );
  }

  const { stats, coverage } = result;

  return (
    <AppLayout>
      <PageHeader
        eyebrow="Stage 04 · Classification"
        title="Concept Mapping"
        description="Each Salesforce object is mapped to a shared business concept in the ec: model. Strong, standard matches are mapped automatically; anything uncertain is flagged for review."
        actions={
          <Badge tone={stats.review ? "warning" : "success"}>
            {stats.mapped}/{stats.total} mapped
          </Badge>
        }
      />

      <div className="mb-5">
        <PhaseStrip currentId="classification" />
      </div>

      {/* Summary tiles */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile code="OBJECTS" value={stats.total} label="Salesforce objects" icon={Boxes} />
        <StatTile code="MAPPED" value={stats.mapped} label="Mapped to a concept" caption="High confidence" icon={CheckCircle2} />
        <StatTile code="REVIEW" value={stats.review} label="Need review" caption="Confirm or remap" icon={AlertTriangle} highlight={stats.review > 0} />
        <StatTile code="CONCEPTS" value={stats.conceptsUsed} label="ec: concepts used" icon={Share2} />
      </div>

      {/* Type-agnostic coverage note */}
      <Card className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 px-4 py-3 text-xs text-gray-600">
        <span className="flex items-center gap-1.5 font-semibold text-gray-700">
          <Sparkles size={14} className="text-brand-600" /> Also mapped
          <InfoTip text="Beyond objects, the other Salesforce artifacts map to their fixed ec: structural class — so the whole org is covered, not just the objects." />
        </span>
        <CoverageStat n={coverage.fields} label="fields → ec:Field" />
        <CoverageStat n={coverage.relationships} label="relationships → ec:Relationship" />
        <CoverageStat n={coverage.recordTypes} label="record types → ec:EntityVariant" />
        <CoverageStat n={coverage.flows} label="flows → ec:Process" />
        <CoverageStat n={coverage.apexClasses} label="apex → ec:BehaviorRule" />
      </Card>

      {/* Controls */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          options={[
            { id: "all", label: `All (${stats.total})` },
            { id: "mapped", label: `Mapped (${stats.mapped})` },
            { id: "review", label: `Needs review (${stats.review})` },
          ]}
          value={filter}
          onChange={(v) => setFilter(v as Filter)}
        />
        <Segmented
          options={[
            { id: "table", label: "Table", icon: TableIcon },
            { id: "diagram", label: "Diagram", icon: Share2 },
          ]}
          value={view}
          onChange={(v) => setView(v as View)}
        />
      </div>

      {/* View */}
      <div className="mt-4">
        {view === "table" ? (
          <MappingTable rows={filtered} />
        ) : (
          <MappingDiagram rows={filtered} />
        )}
      </div>
    </AppLayout>
  );
}

function CoverageStat({ n, label }: { n: number; label: string }) {
  return (
    <span>
      <span className="font-semibold text-gray-800">{n}</span>{" "}
      <span className="text-gray-500">{label}</span>
    </span>
  );
}

function Segmented({
  options,
  value,
  onChange,
}: {
  options: { id: string; label: string; icon?: typeof TableIcon }[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5">
      {options.map((o) => {
        const Icon = o.icon;
        const active = o.id === value;
        return (
          <button
            key={o.id}
            onClick={() => onChange(o.id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
              active ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-50"
            )}
          >
            {Icon && <Icon size={13} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function DomainChip({ domain }: { domain: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset",
        DOMAIN_TONE[domain] ?? DOMAIN_TONE.Generic
      )}
    >
      {domain}
    </span>
  );
}

function ConfidencePill({ value }: { value: number }) {
  const band = confidenceBand(value);
  return (
    <span title={`Confidence: ${confidencePct(value)}`} className="inline-flex">
      <Badge tone={band.tone}>
        <span
          className="inline-block h-2 w-2 rounded-full"
          style={{ background: band.color }}
        />
        {band.label}
      </Badge>
    </span>
  );
}

function StatusPill({ status }: { status: ConceptMapping["status"] }) {
  return status === "mapped" ? (
    <Badge tone="success">
      <CheckCircle2 size={12} /> Mapped
    </Badge>
  ) : (
    <Badge tone="warning">
      <AlertTriangle size={12} /> Needs review
    </Badge>
  );
}

function ConceptLabel({ id, label }: { id: string; label: string }) {
  const c = conceptById(id);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="font-semibold text-gray-900">{label}</span>
      <InfoTip
        text={
          <>
            <span className="font-mono">{id}</span>
            {c?.comment ? ` — ${c.comment}` : ` — the shared “${label}” concept.`}
          </>
        }
      />
    </span>
  );
}

function MappingTable({ rows }: { rows: ConceptMapping[] }) {
  if (!rows.length) {
    return (
      <Card className="px-4 py-10 text-center text-sm text-gray-400">
        Nothing in this view.
      </Card>
    );
  }
  return (
    <Card className="overflow-hidden p-0">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400">
              <th className="px-4 py-2.5">Salesforce object</th>
              <th className="px-2 py-2.5" />
              <th className="px-4 py-2.5">Shared concept</th>
              <th className="px-4 py-2.5">Confidence</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5">Suggestions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.sourceId} className="border-b border-gray-50 align-top hover:bg-gray-50/60">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[13px] font-semibold text-gray-900">
                      {m.sourceApiName}
                    </span>
                    {m.custom && <Badge tone="gray">Custom</Badge>}
                  </div>
                  {m.sourceLabel !== m.sourceApiName && (
                    <div className="mt-0.5 text-xs text-gray-400">{m.sourceLabel}</div>
                  )}
                  <div className="mt-1 text-xs text-gray-500">{m.reason}</div>
                </td>
                <td className="px-2 py-3 text-gray-300">
                  <ArrowRight size={16} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <ConceptLabel id={m.targetClassId} label={m.targetLabel} />
                    <DomainChip domain={m.targetDomain} />
                  </div>
                </td>
                <td className="px-4 py-3">
                  <ConfidencePill value={m.confidence} />
                </td>
                <td className="px-4 py-3">
                  <StatusPill status={m.status} />
                </td>
                <td className="px-4 py-3">
                  {m.status === "mapped" || m.suggestions.length === 0 ? (
                    <span className="text-xs text-gray-300">—</span>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {m.suggestions.map((s) => (
                        <span
                          key={s.classId}
                          title={`${confidencePct(s.score)} match`}
                          className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-700"
                        >
                          {s.label}
                          <span className="text-gray-400">{confidencePct(s.score)}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** Bipartite Salesforce-object → ec:-concept diagram. */
function MappingDiagram({ rows }: { rows: ConceptMapping[] }) {
  if (!rows.length) {
    return (
      <Card className="px-4 py-10 text-center text-sm text-gray-400">
        Nothing in this view.
      </Card>
    );
  }

  const rowH = 46;
  const padY = 32;
  const leftX = 188;
  const rightX = 560;
  const W = 748;

  // Unique concepts in first-appearance order.
  const concepts: { id: string; label: string }[] = [];
  const conceptY: Record<string, number> = {};
  for (const m of rows) {
    if (!(m.targetClassId in conceptY)) {
      conceptY[m.targetClassId] = 0;
      concepts.push({ id: m.targetClassId, label: m.targetLabel });
    }
  }
  concepts.forEach((c, i) => (conceptY[c.id] = padY + i * rowH + 14));

  const H = padY * 2 + Math.max(rows.length, concepts.length) * rowH;

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2.5 text-xs text-gray-500">
        <span className="flex items-center gap-1.5 font-semibold text-gray-700">
          <Share2 size={14} className="text-brand-600" /> Objects → shared concepts
        </span>
        <span className="flex items-center gap-3">
          <LegendDot color="#16a34a" label="Mapped" />
          <LegendDot color="#d97706" label="Needs review" dashed />
        </span>
      </div>
      <div className="max-h-[640px] overflow-y-auto bg-gray-50/50">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ minHeight: 220 }}>
          {/* links */}
          {rows.map((m, i) => {
            const y1 = padY + i * rowH + 14;
            const y2 = conceptY[m.targetClassId];
            const review = m.status === "review";
            const color = review ? "#d97706" : "#16a34a";
            const midX = (leftX + rightX) / 2;
            return (
              <path
                key={m.sourceId}
                d={`M ${leftX} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${rightX} ${y2}`}
                fill="none"
                stroke={color}
                strokeWidth={1.6}
                strokeDasharray={review ? "5 5" : undefined}
                opacity={0.75}
              />
            );
          })}

          {/* object nodes (left) */}
          {rows.map((m, i) => {
            const y = padY + i * rowH + 14;
            return (
              <g key={`o-${m.sourceId}`}>
                <rect x={8} y={y - 13} width={180} height={26} rx={7} fill="#fff" stroke="#e2e8f0" />
                <text x={18} y={y + 4} fontSize={12} fontWeight={600} fill="#0f172a">
                  {truncate(m.sourceApiName, 22)}
                </text>
                <circle cx={leftX} cy={y} r={3} fill={m.status === "review" ? "#d97706" : "#16a34a"} />
              </g>
            );
          })}

          {/* concept nodes (right) */}
          {concepts.map((c) => {
            const y = conceptY[c.id];
            return (
              <g key={`c-${c.id}`}>
                <circle cx={rightX} cy={y} r={3} fill="#4338ca" />
                <rect x={rightX + 6} y={y - 13} width={170} height={26} rx={13} fill="#eef2ff" stroke="#c7d2fe" />
                <text x={rightX + 18} y={y + 4} fontSize={12} fontWeight={700} fill="#3730a3">
                  {truncate(c.label, 20)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </Card>
  );
}

function LegendDot({
  color,
  label,
  dashed,
}: {
  color: string;
  label: string;
  dashed?: boolean;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <svg width="20" height="6">
        <line x1="0" y1="3" x2="20" y2="3" stroke={color} strokeWidth="2" strokeDasharray={dashed ? "4 3" : undefined} />
      </svg>
      {label}
    </span>
  );
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}
