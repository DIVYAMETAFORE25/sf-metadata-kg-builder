/**
 * Migration Run strip — the Ori-style horizontal phase bar + control bar shown
 * atop the run pages. Box-like cells with status colour-coding driven by the
 * run's approval gate (done / current / pending / stopped), transition
 * connectors, a label toggle (our names ⇄ Phoenix aliases), and a control bar
 * with Approve·Continue / Stop / Resume + the current phase's title & blurb.
 */
import { Fragment, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Check, CircleCheck, Octagon, Play } from "lucide-react";
import {
  RUN_PHASES,
  phaseForRoute,
  phaseLabel,
  getLabelMode,
  setLabelMode,
  type LabelMode,
} from "@/lib/run/phases";
import { usePipeline } from "@/store/PipelineContext";
import { cn } from "@/lib/utils";

type CellState = "done" | "current" | "pending" | "stopped" | "idle";

export default function RunStrip() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { run, approvePhase, stopRun, resumeRun } = usePipeline();
  const [mode, setMode] = useState<LabelMode>(getLabelMode());

  const viewed = phaseForRoute(pathname);
  const viewedIdx = viewed ? RUN_PHASES.indexOf(viewed) : -1;

  // Gate index (0-based). complete → past the end (all done); else currentPhase-1.
  const gate = run
    ? run.status === "complete"
      ? RUN_PHASES.length
      : run.currentPhase - 1
    : -1;

  const choose = (m: LabelMode) => {
    setMode(m);
    setLabelMode(m);
  };

  const cellState = (i: number): CellState => {
    if (!run) return "idle";
    if (run.status === "complete") return "done";
    if (i < gate) return "done";
    if (i === gate) return run.status === "stopped" ? "stopped" : "current";
    return "pending";
  };

  const onApprove = () => {
    if (!run) return;
    const nextPhase = RUN_PHASES[run.currentPhase]; // index = currentPhase ⇒ next
    approvePhase();
    if (nextPhase) navigate(nextPhase.route);
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xs">
      <div className="p-4">
        {/* Header — the title tracks the stage you're currently viewing. */}
        <div className="mb-3 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <span className="eyebrow text-[10px] font-bold text-brand-700">
              Migration Run
            </span>
            <div className="mt-0.5 flex items-baseline gap-2">
              {viewed ? (
                <>
                  <span className="font-mono text-[11px] font-bold text-gray-400">
                    {String(viewed.number).padStart(2, "0")} /{" "}
                    {String(RUN_PHASES.length).padStart(2, "0")}
                  </span>
                  <span className="truncate text-base font-bold tracking-tight text-gray-900">
                    {viewed.title}
                  </span>
                </>
              ) : (
                <span className="text-sm font-semibold text-gray-500">
                  {run?.status === "complete"
                    ? "Run complete"
                    : "Select a phase to begin"}
                </span>
              )}
            </div>
          </div>
          <div className="inline-flex items-center gap-1 rounded-full border border-gray-200 p-0.5 text-[10px] font-bold">
            {(["plain", "phoenix"] as LabelMode[]).map((m) => (
              <button
                key={m}
                onClick={() => choose(m)}
                className={cn(
                  "rounded-full px-2.5 py-0.5 transition-colors",
                  mode === m
                    ? "bg-gray-900 text-white"
                    : "text-gray-400 hover:text-gray-600"
                )}
              >
                {m === "plain" ? "Plain" : "Phoenix"}
              </button>
            ))}
          </div>
        </div>

        {/* Phase cells + transition connectors */}
        <div className="flex items-stretch overflow-x-auto pb-1">
          {RUN_PHASES.map((p, i) => {
            const state = cellState(i);
            const Icon = p.icon;
            const isViewed = i === viewedIdx;
            return (
              <Fragment key={p.id}>
                <button
                  onClick={() => navigate(p.route)}
                  title={p.blurb}
                  className={cn(
                    "flex min-w-[112px] flex-1 flex-col gap-1.5 rounded-xl border px-3 py-2.5 text-left transition-all",
                    state === "current" &&
                      "border-brand-600 bg-brand-600 text-white shadow-md ring-2 ring-brand-200",
                    state === "done" &&
                      "border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100",
                    state === "pending" &&
                      "border-dashed border-gray-300 bg-gray-50/70 text-gray-400 hover:bg-gray-100",
                    state === "stopped" &&
                      "border-red-300 bg-red-50 text-red-700",
                    state === "idle" &&
                      "border-gray-200 bg-white text-gray-500 hover:bg-gray-50",
                    // "You are here" — the cell for the page you're viewing pops
                    // with a brand ring (the current run gate is already filled).
                    isViewed &&
                      state !== "current" &&
                      "ring-2 ring-brand-500 ring-offset-2 ring-offset-white shadow-md",
                    isViewed && "scale-[1.015]"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={cn(
                        "text-[10px] font-extrabold tracking-wider",
                        state === "current"
                          ? "text-brand-100"
                          : state === "done"
                            ? "text-teal-600"
                            : state === "stopped"
                              ? "text-red-500"
                              : "text-gray-400"
                      )}
                    >
                      {String(p.number).padStart(2, "0")}
                    </span>
                    {state === "done" ? (
                      <Check size={13} className="text-teal-600" />
                    ) : state === "current" ? (
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-60" />
                        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
                      </span>
                    ) : state === "stopped" ? (
                      <Octagon size={12} className="text-red-500" />
                    ) : (
                      <Icon size={13} className="text-gray-300" />
                    )}
                  </div>
                  <span className="text-[12px] font-bold leading-tight">
                    {phaseLabel(p, mode)}
                  </span>
                  <span
                    className={cn(
                      "text-[9px] font-semibold uppercase tracking-wide",
                      state === "current"
                        ? "text-brand-100"
                        : state === "done"
                          ? "text-teal-600"
                          : state === "stopped"
                            ? "text-red-500"
                            : "text-gray-300"
                    )}
                  >
                    {state === "done"
                      ? "Done"
                      : state === "current"
                        ? "In progress"
                        : state === "stopped"
                          ? "Stopped"
                          : state === "pending"
                            ? "Pending"
                            : ""}
                  </span>
                </button>

                {i < RUN_PHASES.length - 1 && (
                  <div className="flex shrink-0 items-center px-0.5">
                    <div
                      className={cn(
                        "h-[3px] w-4 rounded-full transition-colors",
                        i < gate ? "bg-teal-400" : "bg-gray-200"
                      )}
                    />
                  </div>
                )}
              </Fragment>
            );
          })}
        </div>
      </div>

      {/* Control bar — only on a run-phase page, when a run exists. */}
      {run && viewed && <ControlBar />}
    </div>
  );

  // --- control bar -------------------------------------------------------
  function ControlBar() {
    if (!run || !viewed) return null;
    const complete = run.status === "complete";
    const stopped = run.status === "stopped";
    const atGate = viewedIdx === gate && !complete && !stopped;
    const approvedAlready = viewedIdx < gate || complete;

    let statusWord = "AWAITING APPROVAL";
    let statusColor = "text-amber-300";
    if (complete) {
      statusWord = "RUN COMPLETE";
      statusColor = "text-teal-300";
    } else if (stopped) {
      statusWord = "RUN STOPPED";
      statusColor = "text-red-300";
    } else if (approvedAlready) {
      statusWord = "APPROVED";
      statusColor = "text-teal-300";
    } else if (!atGate) {
      statusWord = "PENDING";
      statusColor = "text-gray-400";
    }

    return (
      <div className="flex flex-wrap items-center gap-3 bg-gray-900 px-4 py-3 text-white">
        <div className="min-w-0">
          <div className={cn("font-mono text-[10px] tracking-wider", statusColor)}>
            STATUS · {statusWord}
          </div>
          <div className="mt-0.5 truncate text-sm font-semibold">
            {viewed.title}
            <span className="ml-2 font-normal text-gray-400">{viewed.blurb}</span>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {complete ? (
            <span className="flex items-center gap-1.5 text-sm font-semibold text-teal-300">
              <CircleCheck size={16} /> Certified
            </span>
          ) : stopped ? (
            <button
              onClick={resumeRun}
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-100"
            >
              <Play size={14} /> Resume
            </button>
          ) : atGate ? (
            <>
              <button
                onClick={onApprove}
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-100"
              >
                <Check size={15} /> Approve · Continue
              </button>
              <button
                onClick={stopRun}
                className="inline-flex items-center gap-1.5 rounded-full border border-gray-600 px-3.5 py-1.5 text-sm font-semibold text-gray-200 hover:bg-gray-800"
              >
                <Octagon size={13} /> Stop
              </button>
            </>
          ) : approvedAlready ? (
            <span className="flex items-center gap-1.5 text-sm font-medium text-teal-300">
              <Check size={15} /> Approved
            </span>
          ) : (
            <span className="text-xs text-gray-400">
              Approve earlier phases first
            </span>
          )}
        </div>
      </div>
    );
  }
}
