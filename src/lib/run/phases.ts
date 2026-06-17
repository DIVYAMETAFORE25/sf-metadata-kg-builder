/**
 * Migration Run — the 7 run phases.
 *
 * Each phase is a processing *action* (a cell in the top run strip). Deliverable
 * *artifacts* (Certificate, Business Spec, Lineage) are NOT phases — they live in
 * the sidebar "Outputs" group.
 *
 * Names default to our accurate vocabulary; a Phoenix alias is available as an
 * optional label mode (approximate — Ori's `behavioral`/`runtime` phases have no
 * peer in our metadata-only model).
 */
import type { ComponentType } from "react";
import {
  PlugZap,
  FileJson,
  GitBranch,
  Layers,
  Network,
  ShieldCheck,
  Award,
} from "lucide-react";

export type LabelMode = "plain" | "phoenix";

type IconType = ComponentType<{ size?: number | string; className?: string }>;

export interface RunPhase {
  /** 1..7 */
  number: number;
  id: string;
  /** One-word strip label (default). */
  name: string;
  /** Fuller page title (used on the stage page header). */
  title: string;
  /** Approximate Phoenix/Ori alias (optional label mode). */
  alias: string;
  /** Primary route the phase opens. */
  route: string;
  /** Extra routes that belong to this phase (e.g. the Canonical sub-view). */
  subRoutes?: string[];
  /** One-line plain description for the control bar / tooltip. */
  blurb: string;
  icon: IconType;
}

export const RUN_PHASES: RunPhase[] = [
  { number: 1, id: "connect", name: "Connect", title: "Connect & Upload", alias: "OAuth", route: "/upload", blurb: "Connect the org or upload a bundle", icon: PlugZap },
  { number: 2, id: "parse", name: "Parse", title: "Parse & Canonical", alias: "Discovery", route: "/parser", subRoutes: ["/canonical"], blurb: "Read metadata → normalized model", icon: FileJson },
  { number: 3, id: "relationships", name: "Relationships", title: "Relationship Inference", alias: "Definitional", route: "/relationships", blurb: "Direct + inferred links", icon: GitBranch },
  { number: 4, id: "concept", name: "Mapping", title: "Concept Mapping", alias: "Mapping", route: "/classification", blurb: "Map objects → ec: concepts", icon: Layers },
  { number: 5, id: "graph", name: "Graph", title: "Knowledge Graph", alias: "Materialization", route: "/graph", blurb: "Build the typed graph + provenance", icon: Network },
  { number: 6, id: "verification", name: "Verification", title: "Verification", alias: "Validation", route: "/validation", blurb: "Checks → Verified / Held", icon: ShieldCheck },
  { number: 7, id: "certify", name: "Certify", title: "Certify", alias: "Certification", route: "/certificate", blurb: "Reconcile + sign the certificate", icon: Award },
];

/** Resolve the phase for a route path (primary route or a sub-route). */
export function phaseForRoute(pathname: string): RunPhase | undefined {
  return RUN_PHASES.find(
    (p) => pathname === p.route || p.subRoutes?.includes(pathname)
  );
}

/** Display label for a phase under the active label mode. */
export function phaseLabel(p: RunPhase, mode: LabelMode): string {
  return mode === "phoenix" ? p.alias : p.name;
}

// --- Label-mode persistence (Plain | Phoenix) ------------------------------

const LS_LABEL_MODE = "mf.run.labelMode";

export function getLabelMode(): LabelMode {
  try {
    return localStorage.getItem(LS_LABEL_MODE) === "phoenix" ? "phoenix" : "plain";
  } catch {
    return "plain";
  }
}

export function setLabelMode(mode: LabelMode): void {
  try {
    localStorage.setItem(LS_LABEL_MODE, mode);
  } catch {
    /* ignore */
  }
}
