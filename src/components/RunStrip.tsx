/**
 * Migration Run strip — the Ori-style horizontal 7-phase bar shown atop the run
 * pages. Each cell is a processing phase; clicking it opens that phase. A label
 * toggle switches between our one-word names (default) and the Phoenix aliases.
 *
 * Status is position-based for now (done / current / pending by where you are);
 * it becomes run-state-driven (approval gates) when the run engine lands.
 */
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import {
  RUN_PHASES,
  phaseForRoute,
  phaseLabel,
  getLabelMode,
  setLabelMode,
  type LabelMode,
} from "@/lib/run/phases";
import { cn } from "@/lib/utils";

export default function RunStrip() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mode, setMode] = useState<LabelMode>(getLabelMode());

  const current = phaseForRoute(pathname);
  const currentIdx = current ? RUN_PHASES.indexOf(current) : -1;

  const choose = (m: LabelMode) => {
    setMode(m);
    setLabelMode(m);
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-3 shadow-xs">
      <div className="mb-2 flex items-center justify-between">
        <span className="eyebrow text-[10px] font-bold text-brand-700">
          Migration Run
        </span>
        <div className="inline-flex items-center gap-1 rounded-full border border-gray-200 p-0.5 text-[10px] font-bold">
          {(["plain", "phoenix"] as LabelMode[]).map((m) => (
            <button
              key={m}
              onClick={() => choose(m)}
              className={cn(
                "rounded-full px-2 py-0.5 transition-colors",
                mode === m ? "bg-gray-900 text-white" : "text-gray-400 hover:text-gray-600"
              )}
            >
              {m === "plain" ? "Plain" : "Phoenix"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
        {RUN_PHASES.map((p, i) => {
          const state =
            currentIdx < 0
              ? "idle"
              : i < currentIdx
                ? "done"
                : i === currentIdx
                  ? "current"
                  : "pending";
          return (
            <button
              key={p.id}
              onClick={() => navigate(p.route)}
              title={p.blurb}
              className={cn(
                "flex flex-col items-start gap-1 rounded-lg border px-2.5 py-2 text-left transition-colors",
                state === "current"
                  ? "border-brand-600 bg-brand-50 ring-1 ring-brand-200"
                  : state === "done"
                    ? "border-teal-200 bg-teal-50 hover:bg-teal-100/60"
                    : "border-gray-200 bg-white hover:bg-gray-50"
              )}
            >
              <div className="flex w-full items-center justify-between">
                <span
                  className={cn(
                    "eyebrow text-[9px] font-bold",
                    state === "current"
                      ? "text-brand-700"
                      : state === "done"
                        ? "text-teal-700"
                        : "text-gray-400"
                  )}
                >
                  {String(p.number).padStart(2, "0")}
                </span>
                {state === "done" && <Check size={11} className="text-teal-600" />}
              </div>
              <span
                className={cn(
                  "text-[11px] font-semibold leading-tight",
                  state === "pending" ? "text-gray-500" : "text-gray-800"
                )}
              >
                {phaseLabel(p, mode)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
