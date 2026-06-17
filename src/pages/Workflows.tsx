import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Workflow as WorkflowIcon,
  Sparkles,
  Play,
  Loader2,
  UploadCloud,
  Trash2,
  Save,
  CheckCircle2,
  XCircle,
  ChevronRight,
  AlertTriangle,
  Mail,
  Copy,
  Check,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorNotice,
  InfoTip,
} from "@/components/ui";
import { usePipeline } from "@/store/PipelineContext";
import { cn } from "@/lib/utils";
import { buildKnowledgeGraph } from "@/lib/graph";
import { mapObjectsToConcepts } from "@/lib/concept-mapping";
import { toPhoenixGraph } from "@/lib/shacl";
import {
  getWorkflowTools,
  planWorkflow,
  runWorkflow,
  type RunLogEntry,
  type ToolSpec,
  type Workflow,
} from "@/lib/workflow";

const STORE_KEY = "metafore.workflows.v1";

interface SavedWorkflow {
  id: string;
  savedAt: string;
  workflow: Workflow;
}

function loadSaved(): SavedWorkflow[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? (JSON.parse(raw) as SavedWorkflow[]) : [];
  } catch {
    return [];
  }
}

function persist(list: SavedWorkflow[]) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(list));
  } catch {
    /* storage full / blocked */
  }
}

export default function Workflows() {
  const navigate = useNavigate();
  const { metadata, status } = usePipeline();

  // Build the runtime context once from the parsed metadata.
  const context = useMemo(() => {
    if (!metadata) return null;
    const graph = buildKnowledgeGraph(metadata, {
      includeFields: true,
      includeFlows: true,
      includeApex: true,
      includeRecordTypes: true,
      includeSecurity: true,
    });
    const mapping = mapObjectsToConcepts(metadata);
    const phoenixGraph = toPhoenixGraph(graph, mapping);
    return {
      graph: { nodes: graph.nodes, edges: graph.edges },
      phoenixGraph,
      metadataSummary: {
        objects: metadata.objects.length,
        fields: metadata.fields.length,
        flows: metadata.flows.length,
        apexClasses: metadata.apexClasses.length,
      },
    };
  }, [metadata]);

  const [tools, setTools] = useState<ToolSpec[]>([]);
  const [llmConfigured, setLlmConfigured] = useState(true);
  const [emailConfigured, setEmailConfigured] = useState(true);
  const [goal, setGoal] = useState("");
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [planning, setPlanning] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<RunLogEntry[] | null>(null);
  const [runOk, setRunOk] = useState<boolean | null>(null);
  const [saved, setSaved] = useState<SavedWorkflow[]>(() => loadSaved());

  useEffect(() => {
    getWorkflowTools()
      .then((r) => {
        setTools(r.tools);
        setLlmConfigured(r.llmConfigured);
        setEmailConfigured(r.emailConfigured);
      })
      .catch(() => setTools([]));
  }, []);

  if (status !== "ready" || !context) {
    return (
      <AppLayout>
        <PageHeader
          eyebrow="Automation · Workflows"
          title="Agent Workflows"
          description="Describe what you want and an agent drafts a runnable workflow over your knowledge graph — no static code."
        />
        <EmptyState
          icon={WorkflowIcon}
          title="No graph to build workflows on yet"
          description="Connect or upload a Salesforce org first — workflows run over the built knowledge graph."
          action={
            <Button icon={UploadCloud} onClick={() => navigate("/upload")}>
              Connect & Retrieve
            </Button>
          }
        />
      </AppLayout>
    );
  }

  const draft = async () => {
    if (!goal.trim()) return;
    setPlanning(true);
    setError(null);
    setLog(null);
    setRunOk(null);
    try {
      const { workflow: wf } = await planWorkflow(goal.trim(), {
        available: context.metadataSummary,
      });
      setWorkflow(wf);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPlanning(false);
    }
  };

  const run = async () => {
    if (!workflow) return;
    setRunning(true);
    setError(null);
    setLog(null);
    setRunOk(null);
    try {
      const res = await runWorkflow(workflow, context);
      setLog(res.log);
      setRunOk(res.ok);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  };

  const save = () => {
    if (!workflow) return;
    const entry: SavedWorkflow = {
      id: `wf_${Date.now()}`,
      savedAt: new Date().toISOString(),
      workflow,
    };
    const next = [entry, ...saved].slice(0, 25);
    setSaved(next);
    persist(next);
  };

  const removeSaved = (id: string) => {
    const next = saved.filter((s) => s.id !== id);
    setSaved(next);
    persist(next);
  };

  const removeStep = (id: string) => {
    if (!workflow) return;
    setWorkflow({
      ...workflow,
      steps: workflow.steps
        .filter((s) => s.id !== id)
        .map((s) => ({ ...s, dependsOn: s.dependsOn.filter((d) => d !== id) })),
    });
  };

  return (
    <AppLayout>
      <PageHeader
        eyebrow="Automation · Workflows"
        title="Agent Workflows"
        description="Describe a goal in plain English. The planner agent drafts a runnable workflow from a fixed tool catalog; you review it, then run it deterministically over your graph."
      />

      {!llmConfigured && (
        <ErrorNotice
          tone="warning"
          title="No LLM configured"
          message="Add an ANTHROPIC_API_KEY or OPENAI_API_KEY to the server .env and restart to let the agent draft workflows. You can still run a saved or hand-built workflow."
        />
      )}

      {!emailConfigured && (
        <ErrorNotice
          tone="warning"
          title="Email sending is off"
          message="To actually send emails from a workflow, set SMTP_HOST, SMTP_USER, SMTP_PASS, and SMTP_FROM in the server .env and restart. Until then, an 'email.send' step will fail with a clear message."
        />
      )}

      {/* Goal box */}
      <Card className="mt-4 p-4">
        <label className="flex items-center gap-1 text-sm font-semibold text-gray-900">
          What should this workflow do?
          <InfoTip text="The agent can only compose the tools in the catalog below. It drafts a JSON workflow you can review and edit before running." />
        </label>
        <textarea
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          rows={3}
          placeholder="e.g. List every object that maps to a Custom concept, then count how many fields each has."
          className="mt-2 w-full resize-y rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button icon={planning ? Loader2 : Sparkles} onClick={draft} disabled={planning || !goal.trim()}>
            {planning ? "Drafting…" : "Draft with agent"}
          </Button>
          {tools.length > 0 && (
            <span className="text-xs text-gray-400">
              {tools.length} tools available
            </span>
          )}
        </div>
      </Card>

      {error && <ErrorNotice title="Something went wrong" message={error} />}

      {/* Planned workflow */}
      {workflow && (
        <Card className="mt-4 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-gray-900">{workflow.name}</h3>
              {workflow.description && (
                <p className="mt-0.5 text-xs text-gray-500">{workflow.description}</p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button variant="secondary" icon={Save} onClick={save}>
                Save
              </Button>
              <Button icon={running ? Loader2 : Play} onClick={run} disabled={running}>
                {running ? "Running…" : "Run"}
              </Button>
            </div>
          </div>

          <ol className="mt-3 space-y-2">
            {workflow.steps.map((step, i) => (
              <li
                key={step.id}
                className="rounded-xl border border-gray-100 bg-gray-50/60 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-100 text-[11px] font-bold text-brand-700">
                      {i + 1}
                    </span>
                    <span className="text-sm font-semibold text-gray-900">
                      {step.label}
                    </span>
                    <Badge tone="gray">{step.type}</Badge>
                  </div>
                  <button
                    onClick={() => removeStep(step.id)}
                    className="text-gray-300 hover:text-error-500"
                    title="Remove step"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                {step.dependsOn.length > 0 && (
                  <p className="mt-1 pl-8 text-[11px] text-gray-400">
                    depends on: {step.dependsOn.join(", ")}
                  </p>
                )}
                {Object.keys(step.params).length > 0 && (
                  <pre className="mt-2 ml-8 overflow-x-auto rounded-lg bg-white p-2 text-[11px] text-gray-600 ring-1 ring-gray-100">
                    {JSON.stringify(step.params, null, 2)}
                  </pre>
                )}
              </li>
            ))}
          </ol>
        </Card>
      )}

      {/* Run log */}
      {log && (
        <Card className="mt-4 p-4">
          <div className="flex items-center gap-2">
            {runOk ? (
              <CheckCircle2 size={18} className="text-success-600" />
            ) : (
              <XCircle size={18} className="text-error-600" />
            )}
            <h3 className="text-sm font-bold text-gray-900">
              {runOk ? "Run completed" : "Run stopped on an error"}
            </h3>
          </div>
          <div className="mt-3 space-y-2">
            {log.map((entry) => (
              <RunRow key={entry.id} entry={entry} />
            ))}
          </div>
        </Card>
      )}

      {/* Saved workflows */}
      {saved.length > 0 && (
        <Card className="mt-4 p-4">
          <h3 className="text-sm font-bold text-gray-900">Saved workflows</h3>
          <div className="mt-2 space-y-1.5">
            {saved.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-gray-100 px-3 py-2"
              >
                <button
                  onClick={() => {
                    setWorkflow(s.workflow);
                    setLog(null);
                    setRunOk(null);
                  }}
                  className="flex min-w-0 items-center gap-2 text-left"
                >
                  <ChevronRight size={14} className="shrink-0 text-gray-300" />
                  <span className="truncate text-sm font-medium text-gray-800">
                    {s.workflow.name}
                  </span>
                  <span className="shrink-0 text-[11px] text-gray-400">
                    {s.workflow.steps.length} steps
                  </span>
                </button>
                <button
                  onClick={() => removeSaved(s.id)}
                  className="shrink-0 text-gray-300 hover:text-error-500"
                  title="Delete"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Tool catalog reference */}
      {tools.length > 0 && (
        <Card className="mt-4 p-4">
          <h3 className="flex items-center gap-1 text-sm font-bold text-gray-900">
            Tool catalog
            <InfoTip text="The fixed set of steps the agent can compose. New behaviour comes from combining these — not from new hardcoded routes." />
          </h3>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {tools.map((t) => (
              <div key={t.type} className="rounded-lg border border-gray-100 p-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-gray-900">{t.title}</span>
                  <Badge tone="gray">{t.type}</Badge>
                </div>
                <p className="mt-0.5 text-xs text-gray-500">{t.summary}</p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </AppLayout>
  );
}

function RunRow({ entry }: { entry: RunLogEntry }) {
  const [open, setOpen] = useState(false);
  const ok = entry.status === "ok";
  return (
    <div
      className={cn(
        "rounded-xl border p-3",
        ok ? "border-gray-100 bg-white" : "border-error-200 bg-error-50"
      )}
    >
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-2">
          {ok ? (
            <CheckCircle2 size={16} className="text-success-600" />
          ) : (
            <AlertTriangle size={16} className="text-error-600" />
          )}
          <span className="text-sm font-semibold text-gray-900">{entry.label}</span>
          <Badge tone="gray">{entry.type}</Badge>
        </span>
        <span className="text-[11px] text-gray-400">{entry.ms} ms</span>
      </button>

      {!ok && entry.error && (
        <p className="mt-1.5 pl-6 text-xs text-error-700">{entry.error}</p>
      )}

      {ok && entry.preview && (
        <div className="mt-1.5 pl-6 text-xs text-gray-500">
          {entry.preview.kind === "list" && (
            <span>{entry.preview.count} item(s)</span>
          )}
          {entry.preview.kind === "scalar" &&
            (typeof entry.preview.value === "string" ? (
              <TextResult text={entry.preview.value} />
            ) : (
              <span className="font-mono text-gray-700">
                {JSON.stringify(entry.preview.value)}
              </span>
            ))}
          {entry.preview.kind === "object" &&
            (isSentEmail(entry.preview.value) ? (
              <SentEmailResult value={entry.preview.value as SentEmail} />
            ) : (
              <span>object result</span>
            ))}
          {open && entry.preview.kind !== "scalar" && (
            <pre className="mt-2 max-h-60 overflow-auto rounded-lg bg-gray-50 p-2 text-[11px] text-gray-600 ring-1 ring-gray-100">
              {JSON.stringify(entry.output, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

interface SentEmail {
  sent: boolean;
  messageId?: string;
  to?: string[];
  accepted?: string[];
  rejected?: string[];
}

function isSentEmail(value: unknown): value is SentEmail {
  return (
    !!value &&
    typeof value === "object" &&
    "sent" in (value as Record<string, unknown>) &&
    "to" in (value as Record<string, unknown>)
  );
}

function SentEmailResult({ value }: { value: SentEmail }) {
  const to = (value.to ?? []).join(", ");
  const rejected = value.rejected ?? [];
  return (
    <div className="mt-1 flex items-start gap-2 rounded-xl border border-success-200 bg-success-50 px-3 py-2">
      <Mail size={14} className="mt-0.5 shrink-0 text-success-600" />
      <div className="min-w-0">
        <p className="text-xs font-semibold text-success-800">
          Email sent to {to}
        </p>
        {value.messageId && (
          <p className="mt-0.5 break-all font-mono text-[11px] text-gray-400">
            {value.messageId}
          </p>
        )}
        {rejected.length > 0 && (
          <p className="mt-0.5 text-[11px] text-error-600">
            Rejected: {rejected.join(", ")}
          </p>
        )}
      </div>
    </div>
  );
}

/** Parse a leading "Subject: ..." line out of generated email text. */
function splitEmail(text: string): { subject: string | null; body: string } {
  const match = text.match(/^\s*subject:\s*(.+?)\r?\n/i);
  if (match) {
    return { subject: match[1].trim(), body: text.slice(match[0].length).trimStart() };
  }
  return { subject: null, body: text };
}

/**
 * Render a string step result as readable text (real line breaks, not escaped
 * \n). Email-like output gets a subject header + copy button.
 */
function TextResult({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const { subject, body } = splitEmail(text);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <div className="mt-1 overflow-hidden rounded-xl border border-gray-200 bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-gray-100 bg-gray-50 px-3 py-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <Mail size={13} className="shrink-0 text-brand-600" />
          <span className="truncate text-xs font-semibold text-gray-800">
            {subject ?? "Text result"}
          </span>
        </span>
        <button
          onClick={copy}
          className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-brand-600 hover:underline"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="max-h-80 overflow-auto px-4 py-3">
        <p className="whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed text-gray-700">
          {body}
        </p>
      </div>
    </div>
  );
}
