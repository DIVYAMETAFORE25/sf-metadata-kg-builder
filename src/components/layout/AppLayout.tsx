import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";
import RunStrip from "@/components/RunStrip";
import { phaseForRoute } from "@/lib/run/phases";

export default function AppLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const onRun = !!phaseForRoute(pathname);
  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      <Sidebar />
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1180px] px-8 py-8">
          {/* The Migration Run strip leads on run routes. It sits outside the
              keyed wrapper below, so it renders without the entrance animation —
              it stays put while the page content transitions beneath it. */}
          {onRun && (
            <div className="mb-5">
              <RunStrip />
            </div>
          )}
          {/* key={pathname} re-triggers the entrance animation on each navigation. */}
          <div key={pathname} className="animate-fade-up">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-7 flex items-start justify-between gap-6">
      <div>
        <div className="eyebrow text-[11px] font-bold text-brand-700">
          {eyebrow}
        </div>
        <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-gray-900">
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-gray-500">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
