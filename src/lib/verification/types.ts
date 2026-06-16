/**
 * Stage 6 — Verification type contracts.
 *
 * Verification answers one question before we certify: "is the graph sound
 * enough?". It runs a HYBRID set of checks (mirroring Phoenix's blocking /
 * advisory split, powered by our structural rules + our confidence model):
 *
 *  - blocking checks  — structural must-pass rules. Any failure => the graph is
 *    HELD and cannot be certified.
 *  - advisory checks  — quality flags from the confidence model. They never
 *    block; they tell a reviewer what to look at.
 *
 * Eligibility rule (same as Phoenix): VERIFIED iff every blocking check passes.
 */

export type CheckSeverity = "blocking" | "advisory";

/** blocking → pass | fail; advisory → pass | flagged (never blocks). */
export type CheckStatus = "pass" | "fail" | "flagged";

export interface Finding {
  /** Where the issue is, e.g. "Account.Industry" or an edge id. */
  where: string;
  /** Plain-English description of what's wrong / flagged. */
  message: string;
  /** Plain-English next action to resolve it. */
  fix?: string;
}

export interface CheckResult {
  id: string;
  title: string;
  /** Plain-English description of what this check verifies. */
  description: string;
  severity: CheckSeverity;
  status: CheckStatus;
  /** How many items the check examined. */
  checked: number;
  /** Failures (blocking) or flags (advisory). */
  findings: Finding[];
}

export type Verdict = "verified" | "held";

export interface VerificationReport {
  verdict: Verdict;
  checks: CheckResult[];
  stats: {
    blockingTotal: number;
    blockingPassed: number;
    blockingFailed: number;
    advisoryTotal: number;
    advisoryFlagged: number;
  };
  generatedAt?: string;
}
