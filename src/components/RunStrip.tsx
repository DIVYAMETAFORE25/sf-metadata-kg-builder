/**
 * Migration Run strip — the hero element atop every run page. A clean,
 * single-surface stepper (no nested boxes): an eyebrow + the current stage
 * title, a circular node track for the 7 phases with plain one-word labels,
 * and a status/control bar with the approval-gate actions. No label toggle —
 * plain names only.
 */
import { useLocation, useNavigate } from "react-router-dom";
import { Check, CircleCheck, Octagon, Play } from "lucide-react";
import { RUN_PHASES, phaseForRoute } from "@/lib/run/phases";
import { usePipeline } from "@/store/PipelineContext";
import { cn } from "@/lib/utils";

type CellState = "done" | "current" | "pending" | "stopped" | "idle";

const STATE_WORD: Record<CellState, string> = {
  done: "Completed",
  current: "In progress",
  pending: "Upcoming",
  stopped: "Stopped",
  idle: "Not started",
};

export default function RunStrip() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { run, approvePhase, stopRun, resumeRun } = usePipeline();

  const viewed = phaseForRoute(pathname);
  const viewedIdx = viewed ? RUN_PHASES.indexOf(viewed) : -1;

  // Gate index (0-based). complete → past the end (all done); else currentPhase-1.
  const gate = run
    ? run.status === "complete"
      ? RUN_PHASES.length
      : run.currentPhase - 1
    : -1;

  const cellState = (i: number): CellState => {
    if (!run) return "idle";
    if (run.status === "complete") return "done";
    if (i < gate) return "done";
    if (i === gate) return run.status === "stopped" ? "stopped" : "current";
    return "pending";
  };

  const viewedState = viewedIdx >= 0 ? cellState(viewedIdx) : "idle";

  const onApprove = () => {
    if (!run) return;
    const nextPhase = RUN_PHASES[run.currentPhase]; // index = currentPhase ⇒ next
    approvePhase();
    if (nextPhase) navigate(nextPhase.route);
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="px-6 pb-7 pt-5">
        {/* Tier 1 — eyebrow + current stage title */}
        <div className="mb-7 flex items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="eyebrow text-[10px] font-bold text-brand-700">
              Migration Run
            </div>
            <h2 className="mt-1 truncate text-xl font-bold tracking-tight text-gray-900">
              {viewed
                ? viewed.title
                : run?.status === "complete"
                  ? "Run complete"
                  : "Migration Run"}
            </h2>
          </div>
          {viewed && (
            <div className="shrink-0 text-right">
              <div className="text-sm font-bold tracking-tight text-gray-900">
                Step {viewed.number}
                <span className="font-semibold text-gray-400">
                  {" "}
                  / {RUN_PHASES.length}
                </span>
              </div>
              <div className="eyebrow mt-0.5 text-[10px] font-semibold text-gray-400">
                {STATE_WORD[viewedState]}
              </div>
            </div>
          )}
        </div>

        {/* Tier 2 — the stepper: circular nodes on a single connecting track */}
        <div className="flex">
          {RUN_PHASES.map((p, i) => {
            const state = cellState(i);
            const isViewed = i === viewedIdx;
            const leftFilled = i > 0 && i <= gate;
            const rightFilled = i < gate;
            return (
              <button
                key={p.id}
                onClick={() => navigate(p.route)}
                title={p.blurb}
                className="group relative flex flex-1 flex-col items-center outline-none"
              >
                {/* connecting track (drawn behind the node) */}
                {i !== 0 && (
                  <span
                    className={cn(
                      "absolute left-0 top-[18px] h-[3px] w-1/2 -translate-y-1/2 rounded-full transition-colors",
                      leftFilled ? "bg-brand-500" : "bg-gray-200"
                    )}
                  />
                )}
                {i !== RUN_PHASES.length - 1 && (
                  <span
                    className={cn(
                      "absolute right-0 top-[18px] h-[3px] w-1/2 -translate-y-1/2 rounded-full transition-colors",
                      rightFilled ? "bg-brand-500" : "bg-gray-200"
                    )}
                  />
                )}

                {/* node */}
                <span
                  className={cn(
                    "relative z-10 flex h-9 w-9 items-center justify-center rounded-full border-2 text-sm font-bold transition-all group-hover:scale-105",
                    state === "done" && "border-brand-600 bg-brand-600 text-white",
                    state === "current" &&
                      "border-brand-600 bg-brand-600 text-white shadow-md",
                    state === "stopped" &&
                      "border-error-500 bg-error-500 text-white",
                    (state === "pending" || state === "idle") &&
                      "border-gray-300 bg-white text-gray-400 group-hover:border-gray-400",
                    isViewed && state !== "current" && "ring-4 ring-brand-100"
                  )}
                >
                  {state === "done" ? (
                    <Check size={16} strokeWidth={3} />
                  ) : state === "stopped" ? (
                    <Octagon size={14} />
                  ) : (
                    p.number
                  )}
                  {state === "current" && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-3 w-3">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-400 opacity-70" />
                      <span className="relative inline-flex h-3 w-3 rounded-full bg-brand-500 ring-2 ring-white" />
                    </span>
                  )}
                </span>

                {/* plain one-word label */}
                <span
                  className={cn(
                    "mt-2.5 text-center text-xs leading-tight transition-colors",
                    isViewed
                      ? "font-bold text-gray-900"
                      : state === "current"
                        ? "font-semibold text-brand-700"
                        : state === "done"
                          ? "font-semibold text-gray-700"
                          : state === "stopped"
                            ? "font-semibold text-error-600"
                            : "font-medium text-gray-400"
                  )}
                >
                  {p.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tier 3 — status / control bar (approval gate actions) */}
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

    let statusWord = "Awaiting approval";
    let statusColor = "text-amber-300";
    if (complete) {
      statusWord = "Run complete";
      statusColor = "text-teal-300";
    } else if (stopped) {
      statusWord = "Run stopped";
      statusColor = "text-red-300";
    } else if (approvedAlready) {
      statusWord = "Approved";
      statusColor = "text-teal-300";
    } else if (!atGate) {
      statusWord = "Pending";
      statusColor = "text-gray-400";
    }

    return (
      <div className="flex flex-wrap items-center gap-3 bg-gray-900 px-6 py-3.5 text-white">
        <div className="min-w-0">
          <div
            className={cn(
              "eyebrow text-[10px] font-bold tracking-wider",
              statusColor
            )}
          >
            {statusWord}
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
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-sm font-bold text-gray-900 transition-transform hover:bg-gray-100 active:scale-[0.97]"
            >
              <Play size={14} /> Resume
            </button>
          ) : atGate ? (
            <>
              <button
                onClick={onApprove}
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-sm font-bold text-gray-900 transition-transform hover:bg-gray-100 active:scale-[0.97]"
              >
                <Check size={15} /> Approve &amp; Continue
              </button>
              <button
                onClick={stopRun}
                className="inline-flex items-center gap-1.5 rounded-full border border-gray-600 px-3.5 py-1.5 text-sm font-semibold text-gray-200 transition-colors hover:bg-gray-800"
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
