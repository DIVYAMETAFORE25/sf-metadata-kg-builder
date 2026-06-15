/**
 * Pipeline phase strip — a numbered, status-dotted map of the 7 stages, adapted
 * from Phoenix's PhaseStrip into our Tailwind system. Shows at a glance which
 * stages are built, which are still locked, and where you are. Cells link to
 * their stage.
 */
import { useNavigate } from "react-router-dom";
import { Check, Lock } from "lucide-react";
import { PIPELINE_STAGES } from "@/lib/pipeline";
import { cn } from "@/lib/utils";

export default function PhaseStrip({ currentId }: { currentId?: string }) {
  const navigate = useNavigate();
  return (
    <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
      {PIPELINE_STAGES.map((s) => {
        const built = s.implemented;
        const current = s.id === currentId;
        return (
          <button
            key={s.id}
            onClick={() => navigate(s.route)}
            title={s.name}
            className={cn(
              "flex flex-col items-start gap-1 rounded-lg border px-2.5 py-2 text-left transition-colors",
              current
                ? "border-brand-600 bg-brand-50 ring-1 ring-brand-200"
                : built
                  ? "border-gray-200 bg-white hover:bg-gray-50"
                  : "border-dashed border-gray-200 bg-gray-50/60 hover:bg-gray-100/60"
            )}
          >
            <div className="flex w-full items-center justify-between">
              <span
                className={cn(
                  "eyebrow text-[9px] font-bold",
                  built ? "text-brand-600" : "text-gray-400"
                )}
              >
                {String(s.number).padStart(2, "0")}
              </span>
              {built ? (
                <Check size={11} className="text-brand-600" />
              ) : (
                <Lock size={10} className="text-gray-300" />
              )}
            </div>
            <span
              className={cn(
                "text-[11px] font-semibold leading-tight",
                built ? "text-gray-800" : "text-gray-400"
              )}
            >
              {s.short}
            </span>
          </button>
        );
      })}
    </div>
  );
}
