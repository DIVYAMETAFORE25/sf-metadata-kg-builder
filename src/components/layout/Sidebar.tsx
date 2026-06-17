import { NavLink, useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Workflow,
  FileText,
  Fingerprint,
  Share2,
  BookOpen,
  Settings,
  Plus,
  Database,
  type LucideIcon,
} from "lucide-react";
import { RUN_PHASES } from "@/lib/run/phases";
import { usePipeline } from "@/store/PipelineContext";
import { cn } from "@/lib/utils";

function NavItem({
  to,
  icon: Icon,
  label,
  end = false,
}: {
  to: string;
  icon: LucideIcon;
  label: string;
  end?: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={end || to === "/"}
      className={({ isActive }) =>
        cn(
          "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
          isActive
            ? "bg-gray-100 text-gray-900"
            : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
        )
      }
    >
      <Icon size={18} className="shrink-0 text-gray-400 group-hover:text-gray-600" />
      <span className="truncate">{label}</span>
    </NavLink>
  );
}

export default function Sidebar() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { reset } = usePipeline();

  // The "Migration Run" gateway is active whenever you're on any run-phase route.
  const onRun = RUN_PHASES.some((p) => p.route === pathname);

  const newRun = () => {
    reset();
    navigate("/upload");
  };

  return (
    <aside className="flex h-screen w-64 shrink-0 flex-col border-r border-gray-200 bg-white">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-700 text-base font-bold text-white">
          M
        </div>
        <div className="leading-tight">
          <div className="text-sm font-bold text-gray-900">Metafore</div>
          <div className="eyebrow text-[9px] font-semibold text-gray-400">
            Knowledge Graph
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
        <NavItem to="/" icon={LayoutDashboard} label="Overview" />

        {/* Gateway into the 7-phase run (active on any phase route). */}
        <button
          onClick={() => navigate("/upload")}
          className={cn(
            "group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors",
            onRun
              ? "bg-brand-50 text-brand-700 ring-1 ring-brand-100"
              : "text-gray-700 hover:bg-gray-50"
          )}
        >
          <Workflow
            size={18}
            className={cn(
              "shrink-0",
              onRun ? "text-brand-600" : "text-gray-400 group-hover:text-gray-600"
            )}
          />
          <span className="truncate">Migration Run</span>
          <span className="ml-auto text-[9px] font-bold text-gray-300">7</span>
        </button>

        <div className="px-3 pb-1 pt-4">
          <span className="eyebrow text-[9px] font-semibold text-gray-400">
            Outputs
          </span>
        </div>
        <NavItem to="/brd" icon={FileText} label="Business Spec" />
        <NavItem to="/lineage" icon={Fingerprint} label="Lineage" />

        <div className="px-3 pb-1 pt-4">
          <span className="eyebrow text-[9px] font-semibold text-gray-400">
            Automation
          </span>
        </div>
        <NavItem to="/workflows" icon={Workflow} label="Workflows" />

        <div className="px-3 pb-1 pt-4">
          <span className="eyebrow text-[9px] font-semibold text-gray-400">
            Reference
          </span>
        </div>
        <NavItem to="/ontology" icon={Share2} label="Graph Ontology" />
        <NavItem to="/falkordb" icon={Database} label="Graph Database" />
      </nav>

      <div className="space-y-1 border-t border-gray-200 px-3 py-3">
        <NavItem to="/docs" icon={BookOpen} label="Documentation" />
        <NavItem to="/settings" icon={Settings} label="Settings" />
      </div>

      <div className="px-3 pb-4">
        <button
          onClick={newRun}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-800"
        >
          <Plus size={16} />
          New Run
        </button>
      </div>
    </aside>
  );
}
