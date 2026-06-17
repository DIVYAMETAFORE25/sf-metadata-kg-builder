/**
 * Migration Run state — the client-side run + approval-gate machine.
 *
 * A run advances one phase at a time; each phase is "approved" to continue
 * (soft gates — you can still navigate freely, the gate pointer only moves on
 * approve). The run is persisted with the session so it survives a refresh.
 * The backend (Postgres + signed approvals + SSE) swaps in behind this later.
 */
import { RUN_PHASES } from "./phases";

export type RunStatus = "awaiting_approval" | "complete" | "stopped";

export interface RunApproval {
  /** Phase number (1..7) that was approved. */
  phase: number;
  at: string;
}

export interface RunState {
  id: string;
  status: RunStatus;
  /** The gate position — the phase currently awaiting approval (1..7). */
  currentPhase: number;
  approvals: RunApproval[];
}

const LAST = RUN_PHASES.length; // 7

function newId(): string {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `run_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
}

export function initialRun(): RunState {
  return { id: newId(), status: "awaiting_approval", currentPhase: 1, approvals: [] };
}

/** Approve the current gate and advance; the last phase completes the run. */
export function approveRun(run: RunState): RunState {
  const approvals = [
    ...run.approvals,
    { phase: run.currentPhase, at: new Date().toISOString() },
  ];
  if (run.currentPhase >= LAST) {
    return { ...run, status: "complete", approvals };
  }
  return {
    ...run,
    currentPhase: run.currentPhase + 1,
    status: "awaiting_approval",
    approvals,
  };
}

export function stopRun(run: RunState): RunState {
  return { ...run, status: "stopped" };
}

/** Resume a stopped run at its current gate. */
export function resumeRun(run: RunState): RunState {
  return { ...run, status: run.status === "stopped" ? "awaiting_approval" : run.status };
}
