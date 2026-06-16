/**
 * Stage 7 — Business Spec + cutover manifest.
 *
 * Turns the canonical model + verification verdict into two artifacts:
 *  - a business-readable Markdown specification (what a stakeholder reads), and
 *  - a cutover manifest (JSON) — the language-agnostic contract that describes
 *    the ec: components to stand up on the target platform.
 */
import type { ParsedMetadata } from "@/lib/parser";
import { buildCanonicalModel, type CanonicalModel } from "@/lib/canonical";
import { buildKnowledgeGraph } from "@/lib/graph";
import { mapObjectsToConcepts } from "@/lib/concept-mapping";
import { runVerification, type VerificationReport } from "@/lib/verification";

export interface BusinessSpec {
  model: CanonicalModel;
  report: VerificationReport;
  markdown: string;
  manifest: Record<string, unknown>;
}

function renderMarkdown(model: CanonicalModel, report: VerificationReport): string {
  const { source, entities } = model;
  const concepts = Array.from(new Set(entities.map((e) => e.concept.label)));
  const lines: string[] = [];
  lines.push(`# Business Specification — ${source.bundle ?? "Salesforce org"}`);
  lines.push("");
  lines.push(
    `Generated from Salesforce metadata, mapped to the Metafore **ec:** concept model.`
  );
  lines.push("");
  lines.push("## 1. Overview");
  lines.push("");
  lines.push(`- **Entities:** ${source.entityCount}`);
  lines.push(`- **Fields:** ${source.fieldCount}`);
  lines.push(`- **Relationships:** ${source.relationshipCount}`);
  lines.push(`- **Concepts used:** ${concepts.join(", ")}`);
  lines.push(
    `- **Verification:** ${
      report.verdict === "verified" ? "Verified — ready to certify" : "Held"
    } (${report.stats.blockingPassed}/${report.stats.blockingTotal} blocking checks passed)`
  );
  lines.push("");
  lines.push("## 2. Entities");
  for (const e of entities) {
    lines.push("");
    lines.push(`### ${e.apiName} → ${e.concept.label}${e.custom ? " (custom)" : ""}`);
    lines.push("");
    if (e.fields.length) {
      lines.push("| Field | Type | Required |");
      lines.push("|---|---|---|");
      for (const f of e.fields) {
        lines.push(`| ${f.name} | ${f.type} | ${f.required ? "Yes" : "—"} |`);
      }
    } else {
      lines.push("_No fields._");
    }
    if (e.relationships.length) {
      lines.push("");
      lines.push(
        `Relationships: ${e.relationships
          .map((r) => `${r.name} (${r.kind}) → ${r.to}`)
          .join("; ")}`
      );
    }
  }
  lines.push("");
  lines.push("## 3. Migration readiness");
  lines.push("");
  lines.push(
    report.verdict === "verified"
      ? "All blocking verification checks passed; the graph is eligible for a signed Migration Completeness Certificate."
      : `${report.stats.blockingFailed} blocking check(s) must be resolved before this migration can be certified.`
  );
  if (report.stats.advisoryFlagged > 0) {
    lines.push("");
    lines.push(
      `> ${report.stats.advisoryFlagged} advisory flag(s) are recommended for review (non-blocking).`
    );
  }
  lines.push("");
  return lines.join("\n");
}

function buildManifest(
  model: CanonicalModel,
  report: VerificationReport
): Record<string, unknown> {
  return {
    manifestVersion: "1.0",
    generatedBy: "metafore-business-spec",
    target: "metafore-platform",
    source: model.source,
    verification: {
      verdict: report.verdict,
      blockingPassed: report.stats.blockingPassed,
      blockingTotal: report.stats.blockingTotal,
      advisoryFlagged: report.stats.advisoryFlagged,
    },
    components: {
      entities: model.entities.map((e) => ({
        name: e.apiName,
        concept: e.concept.id,
        custom: e.custom,
        fields: e.fields.map((f) => ({
          name: f.name,
          type: f.type,
          required: f.required,
        })),
        relationships: e.relationships,
      })),
    },
  };
}

export function buildBusinessSpec(metadata: ParsedMetadata): BusinessSpec {
  const model = buildCanonicalModel(metadata);
  const graph = buildKnowledgeGraph(metadata, {
    includeFields: true,
    includeFlows: true,
    includeApex: true,
    includeRecordTypes: true,
    includeSecurity: true,
  });
  const mapping = mapObjectsToConcepts(metadata);
  const report = runVerification(graph, mapping);
  return {
    model,
    report,
    markdown: renderMarkdown(model, report),
    manifest: buildManifest(model, report),
  };
}
